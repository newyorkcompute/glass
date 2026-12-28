import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createPluginPackages, opencodeConfigDir, projectConfigDirs } from "./plugin-packages.mjs";

let root;
let source;
let home;
let configDir;

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "glass-plugin-"));
  source = path.join(root, "source");
  home = path.join(root, "home");
  configDir = path.join(home, ".config", "opencode");
  await mkdir(path.join(source, "node_modules", "pkg"), { recursive: true });
  await mkdir(home);
  await writeFile(path.join(source, "node_modules", "pkg", "index.js"), "ok");
  await writeFile(path.join(source, "package.json"), "{}");
  await writeFile(path.join(source, "package-lock.json"), "{}");
});
afterEach(() => rm(root, { recursive: true, force: true }));

const prepared = ["node_modules", "package-lock.json", "package.json"];

describe("plugin packages", () => {
  it("fills the settings folder and existing project folders", async () => {
    const project = path.join(home, "work", "app");
    await mkdir(path.join(home, "work", ".opencode"), { recursive: true });
    await mkdir(project);
    const packages = createPluginPackages({ source });

    await packages.prepare([project], { configDir, home });

    expect((await readdir(configDir)).sort()).toEqual(prepared);
    expect((await readdir(path.join(home, "work", ".opencode"))).sort()).toEqual(prepared);
    expect(await readdir(project)).toEqual([]);
    expect(
      await readFile(path.join(configDir, "node_modules", "pkg", "index.js"), "utf-8")
    ).toBe("ok");
  });

  it("leaves a folder alone when it has packages of its own", async () => {
    await mkdir(configDir, { recursive: true });
    await writeFile(path.join(configDir, "package.json"), "mine");

    await createPluginPackages({ source }).prepare([], { configDir, home });

    expect(await readdir(configDir)).toEqual(["package.json"]);
    expect(await readFile(path.join(configDir, "package.json"), "utf-8")).toBe("mine");
  });

  it("does nothing when Glass has no copy to give", async () => {
    await createPluginPackages({ source: path.join(root, "none") }).prepare([], {
      configDir,
      home,
    });
    expect(await readdir(home)).toEqual([]);
  });
});

it("finds the folders opencode reads", () => {
  expect(opencodeConfigDir({}, "/h")).toBe(path.join("/h", ".config", "opencode"));
  expect(opencodeConfigDir({ XDG_CONFIG_HOME: "/x" }, "/h")).toBe(path.join("/x", "opencode"));
  expect(projectConfigDirs(path.resolve("/h/a"), path.resolve("/h"))).toEqual([
    path.resolve("/h/a/.opencode"),
    path.resolve("/h/.opencode"),
  ]);
});
