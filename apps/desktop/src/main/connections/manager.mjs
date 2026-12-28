import { createHash } from "node:crypto";

import {
  auth,
  extractWWWAuthenticateParams,
  UnauthorizedError,
} from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  getDefaultEnvironment,
  StdioClientTransport,
} from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  LATEST_PROTOCOL_VERSION,
  ToolListChangedNotificationSchema,
} from "@modelcontextprotocol/sdk/types.js";

import { catalog as defaultCatalog, oauthApps } from "./catalog.mjs";
import { createCallbackListener, createOAuthProvider } from "./oauth.mjs";
import { parseCommand, parseEnvironment, parseServerUrl, slugify } from "./parse.mjs";

const CONNECT_TIMEOUT_MS = 30_000;
const CALL_TIMEOUT_MS = 5 * 60_000;
const REFRESH_EARLY_MS = 60_000;
const RETRY_AFTER_MS = 60_000;

/** opencode names a tool `<server>_<tool>`, and Glass is the only server. */
export const TOOL_PREFIX = "glass_";
// Model providers reject tool names over 64 characters.
const MAX_TOOL_NAME = 64 - TOOL_PREFIX.length;

export function exposedToolName(connectionId, toolName) {
  const name = `${connectionId}_${toolName}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  if (name.length <= MAX_TOOL_NAME) return name;
  const hash = createHash("sha256").update(name).digest("hex").slice(0, 8);
  return `${name.slice(0, MAX_TOOL_NAME - 9)}_${hash}`;
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * A 403 means the account may not do this one thing. Without this, the MCP SDK
 * would treat it as a request to sign in again.
 */
async function fetchKeepingForbidden(url, init) {
  const response = await fetch(url, init);
  if (response.status !== 403 || !response.headers.has("www-authenticate")) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.delete("www-authenticate");
  return new Response(response.body, { status: 403, headers });
}

/**
 * Owns the user's connections: what is set up, whether each one works, and the
 * tools it offers.
 *
 * `load` and `save` read and write one string, which holds sign-ins and must be
 * stored encrypted.
 */
export function createConnectionManager({
  load,
  save,
  openUrl,
  log = () => {},
  onChange = () => {},
  catalog = defaultCatalog,
  callbackListener = createCallbackListener(),
  redirectUrl,
}) {
  let store = { version: 1, connections: [], apps: {} };
  let saveQueue = Promise.resolve();
  let ready;
  const live = new Map();
  const signIns = new Map();

  const catalogEntry = (id) => catalog.find((entry) => entry.id === id) ?? null;
  const findRecord = (id) => store.connections.find((record) => record.id === id);

  function getRecord(id) {
    const record = findRecord(id);
    if (!record) throw new Error("That connection no longer exists.");
    return record;
  }

  function persist() {
    saveQueue = saveQueue
      .catch(() => {})
      .then(() => save(JSON.stringify(store)));
    return saveQueue;
  }

  function setLive(id, patch) {
    live.set(id, { status: "off", error: null, tools: [], client: null, ...live.get(id), ...patch });
    onChange();
  }

  /** What the user can see. Never includes a key, secret or token. */
  function describe(record, entry) {
    const state = record ? live.get(record.id) : undefined;
    const app = entry?.oauthApp;
    return {
      id: record?.id ?? entry.id,
      name: entry?.name ?? record.name,
      description:
        entry?.description ?? record?.url ?? record?.command?.join(" ") ?? "",
      category: entry?.category ?? "custom",
      custom: !entry,
      added: Boolean(record),
      enabled: record?.enabled ?? false,
      status: signIns.has(record?.id) ? "signing-in" : (state?.status ?? "off"),
      error: state?.error ?? null,
      canSignIn: Boolean(record?.url && !record.token),
      tools: (state?.tools ?? []).map((tool) => ({
        name: tool.name,
        title: tool.annotations?.title ?? tool.title ?? tool.name,
        exposedName: tool.exposedName,
        readOnly: tool.readOnly,
      })),
      app: app
        ? {
            id: app,
            name: oauthApps[app].name,
            needsSecret: oauthApps[app].needsSecret,
            ready: Boolean(store.apps[app]?.clientId),
            steps: oauthApps[app].steps.map(({ text, label }) => ({ text, label })),
          }
        : null,
    };
  }

  function list() {
    return [
      ...catalog.map((entry) => describe(findRecord(entry.id), entry)),
      ...store.connections
        .filter((record) => !catalogEntry(record.id))
        .map((record) => describe(record, null)),
    ];
  }

  function providerFor(record, interactive) {
    const entry = catalogEntry(record.id);
    return createOAuthProvider({
      record,
      app: entry?.oauthApp ? store.apps[entry.oauthApp] : undefined,
      authParams: entry?.authParams,
      redirectUrl,
      // A removed connection must not write its tokens back.
      save: async () => {
        if (findRecord(record.id) === record) await persist();
      },
      interactive,
    });
  }

  async function closeClient(id) {
    const state = live.get(id);
    if (!state?.client) return;
    const { client } = state;
    state.client = null;
    client.onclose = undefined;
    await client.close().catch(() => {});
  }

  function createTransport(record) {
    if (record.command) {
      const [command, ...args] = record.command;
      const environment = getDefaultEnvironment();
      if (process.platform !== "win32") {
        // Apps opened from the Dock do not get the terminal's PATH.
        environment.PATH = [environment.PATH, "/opt/homebrew/bin", "/usr/local/bin"]
          .filter(Boolean)
          .join(":");
      }
      const transport = new StdioClientTransport({
        command,
        args,
        env: { ...environment, ...record.env },
        stderr: "pipe",
      });
      transport.stderr?.on("data", (chunk) => log(`${record.name}: ${chunk}`));
      return transport;
    }

    return new StreamableHTTPClientTransport(new URL(record.url), {
      fetch: fetchKeepingForbidden,
      ...(record.token
        ? { requestInit: { headers: { authorization: `Bearer ${record.token}` } } }
        : { authProvider: providerFor(record) }),
    });
  }

  async function fetchTools(record, client) {
    const entry = catalogEntry(record.id);
    const hidden = new Set(entry?.hiddenTools ?? []);
    const tools = [];
    let cursor;

    do {
      const page = await client.listTools(cursor ? { cursor } : {}, {
        timeout: CONNECT_TIMEOUT_MS,
      });
      tools.push(...page.tools);
      cursor = page.nextCursor;
    } while (cursor);

    return tools
      .filter((tool) => !hidden.has(tool.name))
      .map((tool) => ({
        ...tool,
        exposedName: exposedToolName(record.id, tool.name),
        // A service describes its own tools, so only believe "this only reads"
        // from services Glass lists itself.
        readOnly: Boolean(entry) && tool.annotations?.readOnlyHint === true,
      }));
  }

  /** Connects (or reconnects) and resolves once the outcome is known. */
  function connect(id) {
    const current = live.get(id);
    if (current?.connecting) return current.connecting;

    const connecting = (async () => {
      const record = getRecord(id);
      await closeClient(id);

      if (!record.enabled) {
        setLive(id, { status: "off", error: null, tools: [] });
        return;
      }
      // Google lists its tools without a sign-in, so connecting proves nothing.
      if (catalogEntry(id) && !record.oauth?.tokens) {
        setLive(id, { status: "needs-sign-in", error: null, tools: [] });
        return;
      }

      setLive(id, { status: "connecting", error: null });
      const client = new Client({ name: "Glass", version: "0.0.0" });

      try {
        await refreshIfExpiring(record);
        await client.connect(createTransport(record), { timeout: CONNECT_TIMEOUT_MS });
        const tools = await fetchTools(record, client);

        if (findRecord(id) !== record || !record.enabled) {
          await client.close();
          return;
        }

        client.setNotificationHandler(ToolListChangedNotificationSchema, async () => {
          try {
            const nextTools = await fetchTools(record, client);
            if (live.get(id)?.client === client) setLive(id, { tools: nextTools });
          } catch (error) {
            log(`Could not refresh ${record.name} tools: ${errorMessage(error)}`);
          }
        });
        client.onclose = () => {
          if (live.get(id)?.client !== client) return;
          setLive(id, {
            client: null,
            status: "failed",
            error: "The connection closed unexpectedly.",
            tools: [],
          });
        };
        setLive(id, { status: "connected", error: null, tools, client });
      } catch (error) {
        client.onclose = undefined;
        await client.close().catch(() => {});
        if (findRecord(id) !== record) return;
        fail(record, error);
      }
    })().finally(() => {
      const state = live.get(id);
      if (state) state.connecting = undefined;
    });

    setLive(id, { connecting });
    return connecting;
  }

  function fail(record, error) {
    if (error instanceof UnauthorizedError) {
      setLive(record.id, { status: "needs-sign-in", error: null, tools: [] });
      return;
    }
    const message = errorMessage(error);
    log(`${record.name} connection failed: ${message}`);
    setLive(record.id, {
      status: "failed",
      error: message,
      tools: [],
      failedAt: Date.now(),
    });
  }

  const refreshes = new Map();

  /**
   * Renews a sign-in shortly before it expires. Calls made at the same time share
   * one renewal, because some services accept each refresh token only once.
   */
  function refreshIfExpiring(record) {
    const { tokens, expiresAt } = record.oauth ?? {};
    if (!tokens?.refresh_token || !expiresAt) return Promise.resolve();
    if (expiresAt - Date.now() > REFRESH_EARLY_MS) return Promise.resolve();

    if (!refreshes.has(record.id)) {
      refreshes.set(
        record.id,
        auth(providerFor(record), { serverUrl: record.url })
          .then((result) => {
            if (result === "AUTHORIZED") return;
            // The SDK drops the tokens only when the service rejects them.
            if (!record.oauth.tokens) throw new UnauthorizedError();
            throw new Error(`Could not renew your ${record.name} sign-in. Try again shortly.`);
          })
          .finally(() => refreshes.delete(record.id))
      );
    }
    return refreshes.get(record.id);
  }

  /** Asks the server where to sign in. Many only say so when refusing a request. */
  async function probeAuth(url) {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: LATEST_PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: "Glass", version: "0.0.0" },
        },
      }),
      signal: AbortSignal.timeout(CONNECT_TIMEOUT_MS),
    });
    await response.body?.cancel();
    return response.status === 401 ? extractWWWAuthenticateParams(response) : {};
  }

  async function signIn(id) {
    const record = getRecord(id);
    const entry = catalogEntry(id);
    if (!record.url || record.token) {
      throw new Error(`${record.name} does not use a browser sign-in.`);
    }
    if (entry?.oauthApp && !store.apps[entry.oauthApp]?.clientId) {
      throw new Error(`Add your ${oauthApps[entry.oauthApp].name} app details first.`);
    }

    signIns.get(id)?.abort();
    const controller = new AbortController();
    signIns.set(id, controller);
    onChange();

    const previous = { ...record.oauth };
    let signedIn = false;
    let listener;
    try {
      const { resourceMetadataUrl, scope: challengedScope } = await probeAuth(record.url);
      listener = await callbackListener.open(controller.signal);
      // Start clean, so that signing in again can pick another account.
      delete record.oauth?.tokens;
      delete record.oauth?.expiresAt;
      delete record.oauth?.discovery;

      const provider = providerFor(record, { state: listener.state, openUrl });
      const options = {
        serverUrl: record.url,
        scope: entry?.scope ?? challengedScope,
        resourceMetadataUrl,
      };
      await auth(provider, options);
      const authorizationCode = await listener.code;
      if (findRecord(id) !== record) return;
      await auth(provider, { ...options, authorizationCode });
      signedIn = true;
      record.enabled = true;
      await persist();
    } finally {
      // Keep the sign-in that worked before if this one was not finished.
      if (!signedIn) record.oauth = previous;
      listener?.close();
      if (signIns.get(id) === controller) signIns.delete(id);
      onChange();
    }

    await connect(id);
  }

  function cancelSignIn(id) {
    signIns.get(id)?.abort();
  }

  async function saveApp(appId, details = {}) {
    const app = Object.hasOwn(oauthApps, appId) ? oauthApps[appId] : null;
    if (!app) throw new Error("Unknown service.");
    const clientId = String(details.clientId ?? "").trim();
    const clientSecret = String(details.clientSecret ?? "").trim();
    if (!clientId) throw new Error("Paste the client ID.");
    if (app.needsSecret && !clientSecret) throw new Error("Paste the client secret.");
    store.apps[appId] = clientSecret ? { clientId, clientSecret } : { clientId };
    await persist();
    onChange();
  }

  /** Adds a service from the list. It stays off until the user signs in. */
  async function addFromCatalog(id) {
    const entry = catalogEntry(id);
    if (!entry) throw new Error("Unknown service.");
    if (findRecord(id)) return;
    store.connections.push({ id, name: entry.name, url: entry.url, enabled: true });
    await persist();
    setLive(id, { status: "needs-sign-in" });
  }

  async function addCustom(details = {}) {
    const name = String(details.name ?? "").trim().slice(0, 40);
    if (!name) throw new Error("Give the connection a name.");

    const record = { id: uniqueId(name), name, enabled: true };
    if (details.type === "command") {
      record.command = parseCommand(details.command);
      record.env = parseEnvironment(details.environment);
    } else {
      record.url = parseServerUrl(details.url);
      const token = String(details.token ?? "").trim();
      if (token) record.token = token;
    }

    store.connections.push(record);
    await persist();
    await connect(record.id);
    return record.id;
  }

  function uniqueId(name) {
    const base = slugify(name);
    const taken = new Set([
      ...catalog.map((entry) => entry.id),
      ...store.connections.map((record) => record.id),
    ]);
    let id = base;
    for (let suffix = 2; taken.has(id); suffix += 1) id = `${base}-${suffix}`;
    return id;
  }

  async function setEnabled(id, enabled) {
    const record = getRecord(id);
    record.enabled = Boolean(enabled);
    await persist();
    // Let a running attempt finish first, so that it can't undo this change.
    await live.get(id)?.connecting;
    await connect(id);
  }

  async function remove(id) {
    getRecord(id);
    cancelSignIn(id);
    store.connections = store.connections.filter((record) => record.id !== id);
    await persist();
    await closeClient(id);
    live.delete(id);
    onChange();
  }

  function tools() {
    return [...live.entries()].flatMap(([connectionId, state]) =>
      state.status === "connected"
        ? state.tools.map((tool) => ({ ...tool, connectionId }))
        : []
    );
  }

  async function callTool(exposedName, args, { signal } = {}) {
    const tool = tools().find((candidate) => candidate.exposedName === exposedName);
    if (!tool) {
      throw new Error("This tool is not available. Its connection may be off or signed out.");
    }
    const record = getRecord(tool.connectionId);

    try {
      await refreshIfExpiring(record);
      const { client } = live.get(record.id) ?? {};
      if (!client) throw new Error(`${record.name} is not connected.`);
      return await client.callTool({ name: tool.name, arguments: args }, undefined, {
        signal,
        timeout: CALL_TIMEOUT_MS,
      });
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        fail(record, error);
        throw new Error(
          `${record.name} needs you to sign in again. Open Plugins in Glass to do that.`
        );
      }
      throw error;
    }
  }

  return {
    /** Reads the saved connections and starts connecting them in the background. */
    start() {
      ready ??= (async () => {
        const saved = await load();
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            store = {
              version: 1,
              connections: Array.isArray(parsed.connections) ? parsed.connections : [],
              apps: parsed.apps ?? {},
            };
          } catch {
            log("Saved connections could not be read, so none were loaded.");
          }
        }
        for (const record of store.connections) void connect(record.id);
      })();
      return ready;
    },
    /**
     * Retries services that failed a while ago, for example because the computer was
     * offline, then waits for all of them, but never longer than `timeoutMs`.
     */
    async settled(timeoutMs) {
      await ready;
      for (const [id, state] of live) {
        const retry =
          state.status === "failed" && Date.now() - (state.failedAt ?? 0) > RETRY_AFTER_MS;
        if (retry && findRecord(id)?.enabled) void connect(id);
      }
      const connecting = [...live.values()].map((state) => state.connecting).filter(Boolean);
      if (connecting.length === 0) return;
      let timer;
      await Promise.race([
        Promise.all(connecting),
        new Promise((resolve) => {
          timer = setTimeout(resolve, timeoutMs);
        }),
      ]);
      clearTimeout(timer);
    },
    async stop() {
      for (const id of signIns.keys()) cancelSignIn(id);
      await Promise.all([...live.keys()].map(closeClient));
    },
    list,
    tools,
    callTool,
    connect,
    signIn,
    cancelSignIn,
    saveApp,
    addFromCatalog,
    addCustom,
    setEnabled,
    remove,
  };
}
