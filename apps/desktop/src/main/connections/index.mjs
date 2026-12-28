import { OAUTH_REDIRECT_URL, oauthApps } from "./catalog.mjs";
import { createGateway } from "./gateway.mjs";
import { createConnectionManager, TOOL_PREFIX } from "./manager.mjs";

const SETTLE_TIMEOUT_MS = 5_000;

/** Everything the main process needs to offer the user's connections. */
export function createConnections({ load, save, openUrl, log, onChange }) {
  let lastToolNames = "";

  const manager = createConnectionManager({
    load,
    save,
    openUrl,
    log,
    redirectUrl: OAUTH_REDIRECT_URL,
    onChange() {
      onChange(manager.list());
      const toolNames = JSON.stringify(manager.tools().map((tool) => tool.exposedName));
      if (toolNames !== lastToolNames) {
        lastToolNames = toolNames;
        gateway.toolsChanged();
      }
    },
  });
  const gateway = createGateway({
    listTools: manager.tools,
    callTool: manager.callTool,
    log,
  });

  function openSetupLink(appId, step) {
    const app = Object.hasOwn(oauthApps, appId) ? oauthApps[appId] : null;
    const url = app?.steps[step]?.url;
    if (!url) throw new Error("Unknown link.");
    return openUrl(url);
  }

  const actions = {
    list: () => manager.list(),
    addFromCatalog: ({ id }) => manager.addFromCatalog(id),
    addCustom: (details) => manager.addCustom(details),
    saveApp: ({ appId, ...details }) => manager.saveApp(appId, details),
    openSetupLink: ({ appId, step }) => openSetupLink(appId, step),
    signIn: ({ id }) => manager.signIn(id),
    cancelSignIn: ({ id }) => manager.cancelSignIn(id),
    test: ({ id }) => manager.connect(id),
    setEnabled: ({ id, enabled }) => manager.setEnabled(id, enabled),
    remove: ({ id }) => manager.remove(id),
  };

  return {
    /** Starts the local server and returns its opencode MCP settings. */
    async start() {
      await gateway.start();
      await manager.start();
      return { glass: gateway.config() };
    },
    async stop() {
      await Promise.allSettled([manager.stop(), gateway.stop()]);
    },
    settled: () => manager.settled(SETTLE_TIMEOUT_MS),
    /** Connected tools that only read, by the name opencode asks permission for. */
    readOnlyPermissions: () =>
      manager
        .tools()
        .filter((tool) => tool.readOnly)
        .map((tool) => `${TOOL_PREFIX}${tool.exposedName}`),
    /** Runs an action the window asked for and returns the updated list. */
    async run(action, payload) {
      if (!Object.hasOwn(actions, action)) throw new Error("Unknown action.");
      await manager.start();
      await actions[action](payload ?? {});
      return manager.list();
    },
  };
}
