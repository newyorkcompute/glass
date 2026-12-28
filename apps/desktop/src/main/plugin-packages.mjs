import { constants } from "node:fs";
import { access, copyFile, cp, mkdir, rename, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// opencode installs @opencode-ai/plugin into its settings folder, and into a
// project's .opencode folder, the first time it reads them. It does that inside
// its server, which then stops answering for a minute or more, so the first chat
// on a new computer looks stuck. It skips the install when the files are there,
// so Glass copies in the same packages first.

const exists = (file) =>
  access(file).then(
    () => true,
    () => false
  );

export function opencodeConfigDir(env = process.env, home = os.homedir()) {
  return path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "opencode");
}

/** The .opencode folders that apply to a project: its own and those of its parents. */
export function projectConfigDirs(directory, home = os.homedir()) {
  const dirs = [];
  let current = path.resolve(directory);

  while (true) {
    dirs.push(path.join(current, ".opencode"));
    const parent = path.dirname(current);

    if (parent === current || current === home) {
      return dirs;
    }
    current = parent;
  }
}

/** @param {{ source: string, log?: (message: string) => void }} options */
export function createPluginPackages({ source, log = () => {} }) {
  let queue = Promise.resolve();

  async function prepare(dir) {
    const files = ["node_modules", "package.json", "package-lock.json"];
    const present = await Promise.all(files.map((file) => exists(path.join(dir, file))));

    // Anything already there belongs to the person or to opencode.
    if (present.includes(true)) {
      return;
    }

    const temporary = path.join(dir, `.glass-packages-${process.pid}`);

    try {
      // Clones the files where the disk supports it, so a copy takes no extra room.
      await cp(path.join(source, "node_modules"), temporary, {
        recursive: true,
        mode: constants.COPYFILE_FICLONE,
        verbatimSymlinks: true,
      });
      await copyFile(path.join(source, "package.json"), path.join(dir, "package.json"));
      await copyFile(path.join(source, "package-lock.json"), path.join(dir, "package-lock.json"));
      await rename(temporary, path.join(dir, "node_modules"));
    } catch (error) {
      await rm(temporary, { recursive: true, force: true }).catch(() => {});
      log(`Could not prepare ${dir}: ${error.message}`);
    }
  }

  return {
    /** Prepares opencode's settings folder and every .opencode folder that exists. */
    prepare(directories, { configDir = opencodeConfigDir(), home = os.homedir() } = {}) {
      queue = queue.then(async () => {
        if (!(await exists(path.join(source, "package-lock.json")))) {
          return;
        }

        await mkdir(configDir, { recursive: true }).catch(() => {});
        const candidates = new Set([
          configDir,
          path.join(home, ".opencode"),
          ...directories.flatMap((directory) => projectConfigDirs(directory, home)),
        ]);

        for (const dir of candidates) {
          if (await exists(dir)) {
            await prepare(dir);
          }
        }
      });
      return queue;
    },
  };
}
