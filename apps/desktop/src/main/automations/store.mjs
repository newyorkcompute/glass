import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/** JSON file holding every automation and its recent runs. */
export function createAutomationStore(filePath) {
  let pendingWrite = Promise.resolve();

  async function load() {
    let raw;

    try {
      raw = await readFile(filePath, "utf-8");
    } catch (error) {
      if (error.code === "ENOENT") {
        return [];
      }
      throw error;
    }

    try {
      const { automations } = JSON.parse(raw);

      if (Array.isArray(automations)) {
        return automations;
      }
    } catch {
      // Handled below, together with valid JSON of the wrong shape.
    }

    // Keep the unreadable file so the next save cannot destroy it.
    await rename(filePath, `${filePath}.unreadable-${Date.now()}`);
    return [];
  }

  function save(automations) {
    const contents = JSON.stringify({ version: 1, automations }, null, 2);

    const write = pendingWrite.then(async () => {
      const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
      await mkdir(path.dirname(filePath), { recursive: true });
      await writeFile(temporaryPath, contents, { encoding: "utf-8", mode: 0o600 });
      await rename(temporaryPath, filePath);
    });

    pendingWrite = write.catch(() => {});
    return write;
  }

  return { load, save };
}
