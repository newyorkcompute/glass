import { execFile } from "node:child_process";
import os from "node:os";

const marker = "__GLASS_PATH__";

/** Finds the PATH in a login shell's output, which may also hold a greeting. */
export function parseShellPath(output) {
  return output.split(marker)[1]?.trim() || null;
}

/**
 * An app opened from the Dock or a menu does not get the PATH from the person's
 * terminal, so the agent would not find tools such as git from Homebrew or node.
 */
export function readShellPath({
  shell = process.env.SHELL || os.userInfo().shell,
  timeout = 5000,
} = {}) {
  if (process.platform === "win32" || !shell) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const child = execFile(
      shell,
      ["-ilc", `printf '%s' '${marker}'; printenv PATH; printf '%s' '${marker}'`],
      { timeout, killSignal: "SIGKILL" },
      (_error, stdout) => resolve(parseShellPath(stdout ?? ""))
    );
    child.stdin?.end();
  });
}
