// Finds, reads and writes skills on disk.
//
// A skill is a folder holding a SKILL.md: YAML frontmatter with a name and a
// description, then the instructions. opencode reads the same folders, so a
// skill saved here also works in the opencode CLI and the other way round.
//
// Parts of this file are adapted from OpenWork (apps/server/src/skills.ts,
// frontmatter.ts and validators.ts), Copyright (c) 2026 Different AI, MIT
// License. See THIRD_PARTY_NOTICES.md at the root of this repository.

import { cp, lstat, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { parse, stringify } from "yaml";

const SKILL_FILE = "SKILL.md";
const SKILL_NAME_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_NAME_LENGTH = 64;
const MAX_DESCRIPTION_LENGTH = 1024;
const MAX_SCAN_DEPTH = 4;
const MAX_IMPORT_FILES = 200;
const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

export function parseFrontmatter(content) {
  const text = content.replace(/^\uFEFF/, "");
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);

  if (!match) {
    return { data: {}, body: text };
  }

  const parsed = parse(match[1]);
  const data =
    typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? parsed
      : {};

  return { data, body: text.slice(match[0].length) };
}

function buildFrontmatter(data) {
  return `---\n${stringify(data).trimEnd()}\n---\n`;
}

export function validateSkillName(name) {
  if (!name || name.length > MAX_NAME_LENGTH || !SKILL_NAME_REGEX.test(name)) {
    throw new Error(
      "Use lowercase letters, numbers and single dashes for the name, such as weekly-update."
    );
  }
}

function validateDescription(description) {
  if (!description) {
    throw new Error("Describe when to use this skill.");
  }

  if (description.length > MAX_DESCRIPTION_LENGTH) {
    throw new Error(`Keep the description under ${MAX_DESCRIPTION_LENGTH} characters.`);
  }
}

async function exists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

function globalConfigSkillsDir(locations) {
  return path.join(locations.configHome, "opencode", "skills");
}

function workspaceSkillsDir(locations) {
  return path.join(locations.workspace, ".opencode", "skills");
}

// Every folder from the workspace up to its git root, root first. A workspace
// outside a git repository only uses its own folder.
async function workspaceRoots(workspace) {
  const roots = [];
  let current = path.resolve(workspace);

  while (true) {
    roots.unshift(current);

    if (await exists(path.join(current, ".git"))) {
      return roots;
    }

    const parent = path.dirname(current);

    if (parent === current) {
      return [path.resolve(workspace)];
    }

    current = parent;
  }
}

// Lowest priority first: when two skills share a name, the later one wins.
async function skillDirectories(locations) {
  const directories = [
    { dir: locations.builtin, scope: "builtin" },
    { dir: path.join(locations.home, ".claude", "skills"), scope: "personal" },
    { dir: path.join(locations.home, ".agents", "skills"), scope: "personal" },
  ];
  const roots = locations.workspace ? await workspaceRoots(locations.workspace) : [];

  for (const root of roots) {
    directories.push(
      { dir: path.join(root, ".claude", "skills"), scope: "workspace" },
      { dir: path.join(root, ".agents", "skills"), scope: "workspace" }
    );
  }

  directories.push(
    { dir: path.join(locations.configHome, "opencode", "skill"), scope: "personal" },
    { dir: globalConfigSkillsDir(locations), scope: "personal" }
  );

  for (const root of roots) {
    directories.push(
      { dir: path.join(root, ".opencode", "skill"), scope: "workspace" },
      { dir: path.join(root, ".opencode", "skills"), scope: "workspace" }
    );
  }

  return directories;
}

async function findSkillFiles(dir, depth = 0) {
  let entries;

  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  if (depth > 0 && entries.some((entry) => entry.name === SKILL_FILE)) {
    return [path.join(dir, SKILL_FILE)];
  }

  if (depth >= MAX_SCAN_DEPTH) {
    return [];
  }

  const nested = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((entry) => findSkillFiles(path.join(dir, entry.name), depth + 1))
  );

  return nested.flat();
}

async function readSkillFile(skillPath, scope) {
  let content;

  try {
    content = await readFile(skillPath, "utf8");
  } catch {
    return null;
  }

  const folderName = path.basename(path.dirname(skillPath));
  const base = { path: skillPath, scope, editable: scope !== "builtin" };

  try {
    const { data, body } = parseFrontmatter(content);
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const description =
      typeof data.description === "string" ? data.description.trim() : "";

    if (name && description) {
      return { ...base, name, description, instructions: body.trim() };
    }

    return {
      ...base,
      name: name || folderName,
      description,
      instructions: body.trim(),
      error: `This skill has no ${name ? "description" : "name"}, so the agent can't find it by itself.`,
    };
  } catch (error) {
    return {
      ...base,
      name: folderName,
      description: "",
      instructions: content,
      error: `The top of SKILL.md could not be read: ${String(error?.message ?? error).split("\n")[0]}`,
    };
  }
}

export async function listSkills(locations) {
  const byName = new Map();

  for (const { dir, scope } of await skillDirectories(locations)) {
    for (const skillPath of await findSkillFiles(dir)) {
      const skill = await readSkillFile(skillPath, scope);

      if (skill) {
        byName.set(skill.name, skill);
      }
    }
  }

  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// Only paths that a listing returned are accepted, so the renderer can't use
// these calls to reach other files.
export async function getSkill(locations, skillPath) {
  const skill = (await listSkills(locations)).find((item) => item.path === skillPath);

  if (!skill) {
    throw new Error("That skill is no longer there. Reopen Skills to refresh the list.");
  }

  return skill;
}

function targetDirectory(locations, scope) {
  if (scope !== "workspace") {
    return globalConfigSkillsDir(locations);
  }

  if (!locations.workspace) {
    throw new Error("Open a workspace folder first, or save the skill for yourself.");
  }

  return workspaceSkillsDir(locations);
}

async function assertNameIsFree(locations, name) {
  if ((await listSkills(locations)).some((skill) => skill.name === name)) {
    throw new Error(`There is already a skill called ${name}. Choose another name.`);
  }
}

function normalizeFields(payload) {
  const description = String(payload.description ?? "").trim();
  const instructions = String(payload.instructions ?? "").trim();

  validateDescription(description);

  if (!instructions) {
    throw new Error("Write the instructions for this skill.");
  }

  return { description, instructions };
}

async function writeSkillFile(skillPath, data, instructions) {
  // People often link skills in from a dotfiles repository, so write through links.
  const filePath = (await exists(skillPath)) ? await realpath(skillPath) : skillPath;
  const temporaryPath = `${filePath}.tmp`;
  await writeFile(temporaryPath, `${buildFrontmatter(data)}\n${instructions}\n`, "utf8");
  await rename(temporaryPath, filePath);
}

export async function createSkill(locations, payload) {
  const name = String(payload.name ?? "").trim();
  validateSkillName(name);
  const { description, instructions } = normalizeFields(payload);
  await assertNameIsFree(locations, name);

  const skillDir = path.join(targetDirectory(locations, payload.scope), name);
  const skillPath = path.join(skillDir, SKILL_FILE);

  // A folder can hold a skill under another name, which the check above misses.
  if (await exists(skillPath)) {
    throw new Error(`The folder ${skillDir} already holds a skill. Choose another name.`);
  }

  await mkdir(skillDir, { recursive: true });
  await writeSkillFile(skillPath, { name, description }, instructions);
  return getSkill(locations, skillPath);
}

export async function updateSkill(locations, payload) {
  const skill = await getSkill(locations, payload.path);

  if (!skill.editable) {
    throw new Error("Skills that come with Glass can't be changed. Make a copy instead.");
  }

  const { description, instructions } = normalizeFields(payload);
  let data = {};

  try {
    ({ data } = parseFrontmatter(await readFile(skill.path, "utf8")));
  } catch {
    // Unreadable frontmatter is replaced, which is how it gets repaired.
  }

  await writeSkillFile(
    skill.path,
    { ...data, name: skill.name, description },
    instructions
  );
  return getSkill(locations, skill.path);
}

// Returns the folder to remove. Deleting is left to the caller, which moves it
// to the system trash.
export async function skillFolderToDelete(locations, skillPath) {
  const skill = await getSkill(locations, skillPath);

  if (!skill.editable) {
    throw new Error("Skills that come with Glass can't be deleted.");
  }

  return path.dirname(skill.path);
}

async function measureImport(dir, totals = { files: 0, bytes: 0 }) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const entryPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      await measureImport(entryPath, totals);
    } else if (entry.isFile()) {
      totals.files += 1;
      totals.bytes += (await lstat(entryPath)).size;
    }

    if (totals.files > MAX_IMPORT_FILES || totals.bytes > MAX_IMPORT_BYTES) {
      throw new Error("That folder is too large to be a skill. Choose the folder that holds SKILL.md.");
    }
  }
}

// Accepts a skill folder, or a Markdown file on its own.
export async function importSkill(locations, sourcePath) {
  const source = path.resolve(sourcePath);
  const isFolder = (await stat(source)).isDirectory();
  const isSkillFile = path.basename(source) === SKILL_FILE;
  const sourceFile = isFolder ? path.join(source, SKILL_FILE) : source;

  if (!(await exists(sourceFile))) {
    throw new Error("That folder has no SKILL.md in it.");
  }

  const skill = await readSkillFile(sourceFile, "personal");

  if (!skill || skill.error) {
    throw new Error(skill?.error ?? "That skill could not be read.");
  }

  validateSkillName(skill.name);
  validateDescription(skill.description);
  await assertNameIsFree(locations, skill.name);

  const targetDir = path.join(globalConfigSkillsDir(locations), skill.name);

  if (await exists(targetDir)) {
    throw new Error(`The folder ${targetDir} already exists. Rename or remove it first.`);
  }

  // SKILL.md brings the files beside it. Any other Markdown file comes alone.
  if (isFolder || isSkillFile) {
    const sourceDir = path.dirname(sourceFile);
    await measureImport(sourceDir);

    try {
      await cp(sourceDir, targetDir, {
        recursive: true,
        // Links could point anywhere on the computer, so they are left behind.
        filter: async (entry) =>
          path.basename(entry) !== ".git" && !(await lstat(entry)).isSymbolicLink(),
      });
    } catch (error) {
      await rm(targetDir, { recursive: true, force: true });
      throw error;
    }
  } else {
    await mkdir(targetDir, { recursive: true });
    await cp(sourceFile, path.join(targetDir, SKILL_FILE));
  }

  return getSkill(locations, path.join(targetDir, SKILL_FILE));
}

// Built-in skill folders for opencode's `skills.paths` setting. opencode lets
// these override a person's own skill of the same name, so those are left out.
export async function builtinSkillPaths(locations) {
  return (await listSkills({ ...locations, workspace: null }))
    .filter((skill) => skill.scope === "builtin")
    .map((skill) => path.dirname(skill.path));
}

// What the model reads when a person picks a skill for a message.
export function skillPromptText(skill) {
  return [
    `The user chose the "${skill.name}" skill for this message, written as /${skill.name}. Follow its instructions.`,
    `<skill_content name="${skill.name}">`,
    skill.instructions,
    "",
    `Base directory for this skill: ${path.dirname(skill.path)}`,
    "Relative paths in this skill are relative to that directory.",
    "</skill_content>",
  ].join("\n");
}
