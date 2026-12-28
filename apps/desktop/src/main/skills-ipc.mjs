// Connects skills to the window and to opencode. Reading and writing them on
// disk lives in skills.mjs.

import { dialog, ipcMain, shell } from "electron";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  builtinSkillPaths,
  createSkill,
  getSkill,
  importSkill,
  listSkills,
  skillFolderToDelete,
  skillPromptText,
  updateSkill,
} from "./skills.mjs";

// opencode is a separate program and can't read inside an app.asar archive.
function builtinSkillsDir() {
  const packed = fileURLToPath(new URL("../../skills", import.meta.url));
  const unpacked = packed.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
  return existsSync(unpacked) ? unpacked : packed;
}

function skillLocations(workspace) {
  const home = os.homedir();

  return {
    home,
    configHome: process.env.XDG_CONFIG_HOME || path.join(home, ".config"),
    builtin: builtinSkillsDir(),
    workspace,
  };
}

// opencode reads skills once per folder and keeps them. Each change here bumps
// the version, and a folder on an older version is reloaded before its next message.
let skillsVersion = 0;
const loadedVersions = new Map();

export async function reloadSkillsIfChanged(client, directory) {
  const version = skillsVersion;

  if ((loadedVersions.get(directory) ?? 0) === version) {
    return;
  }

  const status = await client.session.status({ directory });

  // Reloading stops running chats in the folder, so it waits until all are idle.
  if (
    status.error ||
    Object.values(status.data ?? {}).some((session) => session.type !== "idle")
  ) {
    return;
  }

  const result = await client.instance.dispose({ directory });

  if (!result.error) {
    loadedVersions.set(directory, version);
  }
}

// Worked out once per launch, because opencode restarts when its config changes.
let skillsConfig;

export function builtinSkillsConfig() {
  skillsConfig ??= builtinSkillPaths(skillLocations(null)).then((paths) => ({
    skills: { paths },
  }));
  return skillsConfig;
}

export async function skillPromptPart(skillPath, workspace) {
  return {
    type: "text",
    // Sent to the model, but not shown as something the person typed.
    synthetic: true,
    text: skillPromptText(await getSkill(skillLocations(workspace), skillPath)),
  };
}

export function registerSkillHandlers({ getWindow, getWorkspace }) {
  const locations = () => skillLocations(getWorkspace());
  const handleChange = (channel, change) =>
    ipcMain.handle(channel, async (_event, payload) => {
      const result = await change(payload);
      skillsVersion += 1;
      return result;
    });

  ipcMain.handle("skills:list", () => listSkills(locations()));
  ipcMain.handle("skills:show", async (_event, skillPath) => {
    shell.showItemInFolder((await getSkill(locations(), skillPath)).path);
  });
  handleChange("skills:create", (payload) => createSkill(locations(), payload));
  handleChange("skills:update", (payload) => updateSkill(locations(), payload));
  handleChange("skills:delete", async (skillPath) => {
    await shell.trashItem(await skillFolderToDelete(locations(), skillPath));
  });
  handleChange("skills:import", async (kind) => {
    const result = await dialog.showOpenDialog(getWindow(), {
      title: "Import a skill",
      ...(kind === "folder"
        ? { properties: ["openDirectory"] }
        : {
            properties: ["openFile"],
            filters: [{ name: "Skill", extensions: ["md"] }],
          }),
    });

    return result.canceled || !result.filePaths[0]
      ? null
      : importSkill(locations(), result.filePaths[0]);
  });
}
