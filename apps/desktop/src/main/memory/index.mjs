import { MEMORY_SERVER_NAME, startMemoryServer } from "./server.mjs";
import { createMemoryStore } from "./store.mjs";

// Everything the main process needs: `prepare` is called before each prompt and
// returns the text to send as its system prompt, or undefined.
export function createMemory({ directory, log = () => {}, onChange }) {
  const store = createMemoryStore({ directory });
  const connectedDirectories = new Set();
  let serverPromise;

  function getServer() {
    serverPromise ??= startMemoryServer({ store, onChange }).catch((error) => {
      serverPromise = undefined;
      throw error;
    });
    return serverPromise;
  }

  // opencode's MCP status leaves out servers added while it runs, and it drops
  // them when it reloads its config, so the tools are added before every prompt.
  async function connectTools(client, chatDirectory, workspacePath) {
    const result = await client.mcp.add({
      directory: chatDirectory,
      name: MEMORY_SERVER_NAME,
      config: (await getServer()).configFor(workspacePath),
    });
    if (result.error) throw result.error;
    connectedDirectories.add(chatDirectory);

    const status = result.data?.[MEMORY_SERVER_NAME];
    if (status?.status !== "connected") {
      throw new Error(status?.error ?? "The memory tools did not connect.");
    }
  }

  async function disconnectTools(client, chatDirectory) {
    if (!connectedDirectories.has(chatDirectory)) return;
    const result = await client.mcp.disconnect({
      directory: chatDirectory,
      name: MEMORY_SERVER_NAME,
    });
    if (result.error) throw result.error;
    connectedDirectories.delete(chatDirectory);
  }

  const report = (error) =>
    log(`Memory problem: ${error?.message ?? JSON.stringify(error)}`);

  // Memory is an extra: a problem with it is logged and the chat carries on.
  async function prepare(client, { directory: chatDirectory, workspacePath = null }) {
    try {
      const enabled = await store.isEnabled();
      await (enabled
        ? connectTools(client, chatDirectory, workspacePath)
        : disconnectTools(client, chatDirectory)
      ).catch(report);
      return enabled ? await store.systemPrompt(workspacePath) : undefined;
    } catch (error) {
      report(error);
      return undefined;
    }
  }

  /** The system prompt text for a scheduled run, or undefined. Adds no tools. */
  async function prepareRun(workspacePath = null) {
    try {
      return (await store.isEnabled())
        ? await store.readOnlySystemPrompt(workspacePath)
        : undefined;
    } catch (error) {
      report(error);
      return undefined;
    }
  }

  async function overview(workspacePath = null) {
    return {
      enabled: await store.isEnabled(),
      personal: await store.list(null),
      project: workspacePath ? await store.list(workspacePath) : null,
    };
  }

  async function close() {
    const server = await serverPromise?.catch(() => undefined);
    await server?.close();
  }

  return { ...store, close, overview, prepare, prepareRun };
}
