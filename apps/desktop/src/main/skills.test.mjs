import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, test } from "vitest";

import {
  builtinSkillPaths,
  createSkill,
  importSkill,
  listSkills,
  parseFrontmatter,
  skillFolderToDelete,
  skillPromptText,
  updateSkill,
} from "./skills.mjs";

const shippedSkills = fileURLToPath(new URL("../../skills", import.meta.url));

let root;
let locations;

async function putSkill(dir, folder, content) {
  const skillDir = path.join(dir, folder);
  await mkdir(skillDir, { recursive: true });
  await writeFile(path.join(skillDir, "SKILL.md"), content);
  return path.join(skillDir, "SKILL.md");
}

const skillText = (name, description = "When testing") =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\nDo the thing.\n`;

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "glass-skills-"));
  locations = {
    home: path.join(root, "home"),
    configHome: path.join(root, "home", ".config"),
    builtin: path.join(root, "builtin"),
    workspace: path.join(root, "work", "app"),
  };
  await mkdir(locations.workspace, { recursive: true });
  await mkdir(path.join(root, "work", ".git"));
});

afterEach(() => rm(root, { recursive: true, force: true }));

test("the skills that ship with Glass are valid", async () => {
  const skills = await listSkills({ ...locations, builtin: shippedSkills });
  assert.equal(skills.length, 5);
  for (const skill of skills) {
    assert.equal(skill.error, undefined);
    assert.equal(skill.scope, "builtin");
    assert.equal(skill.name, path.basename(path.dirname(skill.path)));
  }
});

test("lists skills from every folder opencode reads", async () => {
  await putSkill(locations.builtin, "a", skillText("a"));
  await putSkill(path.join(locations.home, ".claude/skills"), "b", skillText("b"));
  await putSkill(path.join(locations.home, ".agents/skills"), "c", skillText("c"));
  await putSkill(path.join(root, "work/.opencode/skills/group"), "d", skillText("d"));
  await putSkill(path.join(locations.workspace, ".claude/skills"), "e", skillText("e"));

  const skills = await listSkills(locations);
  assert.deepEqual(
    skills.map((skill) => [skill.name, skill.scope]),
    [["a", "builtin"], ["b", "personal"], ["c", "personal"], ["d", "workspace"], ["e", "workspace"]]
  );
});

test("a person's own skill replaces a built-in one with the same name", async () => {
  await putSkill(locations.builtin, "a", skillText("a", "Built in"));
  await putSkill(locations.builtin, "b", skillText("b"));
  await putSkill(path.join(locations.home, ".claude/skills"), "a", skillText("a", "Mine"));

  const skills = await listSkills(locations);
  assert.equal(skills.find((skill) => skill.name === "a").description, "Mine");
  assert.deepEqual(await builtinSkillPaths(locations), [path.join(locations.builtin, "b")]);
});

test("a broken skill is listed with the reason", async () => {
  await putSkill(path.join(locations.home, ".claude/skills"), "bad", "---\nname: [oops\n---\nBody");
  const [skill] = await listSkills(locations);
  assert.equal(skill.name, "bad");
  assert.match(skill.error, /could not be read/);
});

test("creates, edits and keeps extra settings", async () => {
  const description = 'Use when: "quoted" #and tricky';
  const created = await createSkill(locations, {
    name: "my-skill",
    description,
    instructions: "Step one",
    scope: "personal",
  });
  assert.equal(created.description, description);
  assert.ok(created.path.startsWith(locations.configHome));

  await writeFile(created.path, "---\nname: my-skill\ndescription: Old\nlicense: MIT\n---\nOld");
  const updated = await updateSkill(locations, {
    path: created.path,
    description: "New",
    instructions: "Step two",
  });
  assert.equal(updated.instructions, "Step two");
  assert.deepEqual(parseFrontmatter(await readFile(created.path, "utf8")).data, {
    name: "my-skill",
    description: "New",
    license: "MIT",
  });
});

test("saves into the workspace only when there is one", async () => {
  const payload = { name: "team", description: "d", instructions: "i", scope: "workspace" };
  const skill = await createSkill(locations, payload);
  assert.equal(skill.path, path.join(locations.workspace, ".opencode/skills/team/SKILL.md"));
  await assert.rejects(createSkill({ ...locations, workspace: null }, payload), /workspace folder/);
});

test("rejects unsafe and taken names", async () => {
  const payload = { description: "d", instructions: "i", scope: "personal" };
  for (const name of ["", "../up", "Has Space", "a--b", "x".repeat(65)]) {
    await assert.rejects(createSkill(locations, { ...payload, name }), /lowercase/);
  }
  await putSkill(locations.builtin, "taken", skillText("taken"));
  await assert.rejects(createSkill(locations, { ...payload, name: "taken" }), /already a skill/);
});

test("only listed, editable skills can be changed or deleted", async () => {
  const builtin = await putSkill(locations.builtin, "a", skillText("a"));
  const outside = await putSkill(path.join(root, "elsewhere"), "x", skillText("x"));
  await assert.rejects(skillFolderToDelete(locations, builtin), /can't be deleted/);
  await assert.rejects(skillFolderToDelete(locations, outside), /no longer there/);
  await assert.rejects(
    updateSkill(locations, { path: builtin, description: "d", instructions: "i" }),
    /Make a copy/
  );
});

test("imports a folder with its files but not its links", async () => {
  const source = path.join(root, "download");
  await putSkill(source, "report", skillText("report"));
  await writeFile(path.join(source, "report", "template.md"), "T");
  await writeFile(path.join(root, "secret"), "S");
  await symlink(path.join(root, "secret"), path.join(source, "report", "link"));

  const skill = await importSkill(locations, path.join(source, "report"));
  const dir = path.dirname(skill.path);
  assert.equal(skill.scope, "personal");
  assert.equal(await readFile(path.join(dir, "template.md"), "utf8"), "T");
  await assert.rejects(readFile(path.join(dir, "link")));
  await assert.rejects(importSkill(locations, path.join(source, "report")), /already a skill/);
});

test("imports a single Markdown file without its neighbours", async () => {
  await writeFile(path.join(root, "note.md"), skillText("note"));
  const skill = await importSkill(locations, path.join(root, "note.md"));
  assert.equal(path.basename(skill.path), "SKILL.md");
  await assert.rejects(readFile(path.join(path.dirname(skill.path), "note.md")));
});

test("the prompt names the skill and where its files are", async () => {
  const file = await putSkill(locations.builtin, "a", skillText("a"));
  const [skill] = await listSkills(locations);
  const text = skillPromptText(skill);
  assert.match(text, /Do the thing\./);
  assert.ok(text.includes(path.dirname(file)));
});
