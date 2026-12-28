import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createSecretStore } from "./secrets.mjs";

const reverse = (text) => [...text].reverse().join("");
const keychain = {
  isEncryptionAvailable: () => true,
  encryptString: (value) => Buffer.from(`enc:${reverse(value)}`),
  decryptString: (buffer) => {
    const text = buffer.toString();
    if (!text.startsWith("enc:")) throw new Error("not encrypted");
    return reverse(text.slice(4));
  },
};

let dir;
let file;
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "glass-secrets-"));
  file = path.join(dir, "secrets.json");
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe("secret store", () => {
  it("encrypts, merges and deletes values", async () => {
    const store = createSecretStore({ getPath: () => file, safeStorage: keychain });

    expect(await store.read()).toEqual({});
    await Promise.all([store.write({ a: "secret-a" }), store.write({ b: "secret-b" })]);
    expect(await store.read()).toEqual({ a: "secret-a", b: "secret-b" });
    expect(await readFile(file, "utf-8")).not.toContain("secret-");

    await store.write({ a: "" });
    expect(await store.read()).toEqual({ b: "secret-b" });
  });

  it("warns when there is no keychain", async () => {
    const warnings = [];
    const store = createSecretStore({
      getPath: () => file,
      safeStorage: { isEncryptionAvailable: () => false },
      warn: (message) => warnings.push(message),
    });

    await store.write({ a: "value" });
    expect(await store.read()).toEqual({ a: "value" });
    expect(warnings).toHaveLength(1);
  });

  it("treats a damaged file as empty", async () => {
    await writeFile(file, "{not json");
    const store = createSecretStore({ getPath: () => file, safeStorage: keychain });
    expect(await store.read()).toEqual({});
  });
});
