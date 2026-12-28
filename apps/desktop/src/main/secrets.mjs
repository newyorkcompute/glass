import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/** Encrypts values with the OS keychain. `safeStorage` is Electron's. */
export function createSecretStore({ getPath, safeStorage, warn = () => {} }) {
  let queue = Promise.resolve();

  async function readRaw() {
    let raw;

    try {
      raw = await readFile(getPath(), "utf-8");
    } catch (error) {
      if (error.code === "ENOENT") {
        return {};
      }
      throw error;
    }

    try {
      return JSON.parse(raw);
    } catch {
      warn("The saved secrets could not be read. Enter your API keys again in Settings.");
      return {};
    }
  }

  async function read() {
    const secrets = {};

    for (const [name, value] of Object.entries(await readRaw())) {
      if (typeof value !== "string") continue;

      try {
        secrets[name] = safeStorage.isEncryptionAvailable()
          ? safeStorage.decryptString(Buffer.from(value, "base64"))
          : value;
      } catch {
        secrets[name] = value;
      }
    }

    return secrets;
  }

  async function writePatch(patch) {
    const stored = await readRaw();

    for (const [name, value] of Object.entries(patch)) {
      if (typeof value !== "string") continue;

      if (!value) {
        delete stored[name];
      } else if (safeStorage.isEncryptionAvailable()) {
        stored[name] = safeStorage.encryptString(value).toString("base64");
      } else {
        warn("The system keychain is unavailable, so this secret is stored unencrypted.");
        stored[name] = value;
      }
    }

    const file = getPath();
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, JSON.stringify(stored, null, 2), { mode: 0o600 });
    await rename(`${file}.tmp`, file);
  }

  return {
    read,
    /** Merges values into the store. An empty string deletes that value. */
    write(patch) {
      const result = queue.then(() => writePatch(patch));
      queue = result.catch(() => {});
      return result;
    },
  };
}
