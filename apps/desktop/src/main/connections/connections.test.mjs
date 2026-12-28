import { randomUUID } from "node:crypto";
import http from "node:http";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createGateway } from "./gateway.mjs";
import { createConnectionManager, exposedToolName } from "./manager.mjs";
import { createCallbackListener } from "./oauth.mjs";

const cleanups = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function listen(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  return `http://127.0.0.1:${server.address().port}`;
}

const tools = [
  {
    name: "search",
    inputSchema: { type: "object" },
    annotations: { readOnlyHint: true, title: "Search mail" },
  },
  { name: "send", inputSchema: { type: "object" } },
  { name: "hidden", inputSchema: { type: "object" } },
];

/**
 * A service that behaves like Google's: it lists its tools to anyone, asks for a
 * sign-in only when one is used, and accepts each refresh token once.
 */
async function startService({ listNeedsAuth = false } = {}) {
  const service = {
    accessToken: null,
    refreshToken: null,
    refreshes: 0,
    expiresIn: 3600,
    authorizeUrl: null,
    forbidden: false,
  };

  const json = (response, status, body, headers = {}) =>
    response
      .writeHead(status, { "content-type": "application/json", ...headers })
      .end(JSON.stringify(body));

  service.origin = await listen(async (request, response) => {
    const url = new URL(request.url, service.origin);
    let text = "";
    for await (const chunk of request) text += chunk;

    if (url.pathname.startsWith("/.well-known/oauth-protected-resource")) {
      return json(response, 200, {
        resource: `${service.origin}/mcp`,
        authorization_servers: [service.origin],
        scopes_supported: ["everything"],
      });
    }
    if (url.pathname.startsWith("/.well-known/oauth-authorization-server")) {
      return json(response, 200, {
        issuer: service.origin,
        authorization_endpoint: `${service.origin}/authorize`,
        token_endpoint: `${service.origin}/token`,
        registration_endpoint: `${service.origin}/register`,
        response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"],
      });
    }
    if (url.pathname === "/register") {
      return json(response, 201, { ...JSON.parse(text), client_id: "registered" });
    }
    if (url.pathname === "/token") {
      const form = new URLSearchParams(text);
      service.lastTokenRequest = Object.fromEntries(form);
      if (form.get("grant_type") === "refresh_token") {
        service.refreshes += 1;
        if (form.get("refresh_token") !== service.refreshToken) {
          return json(response, 400, { error: "invalid_grant" });
        }
      }
      service.accessToken = randomUUID();
      service.refreshToken = randomUUID();
      return json(response, 200, {
        access_token: service.accessToken,
        refresh_token: service.refreshToken,
        token_type: "Bearer",
        expires_in: service.expiresIn,
      });
    }

    const body = text ? JSON.parse(text) : undefined;
    const signedIn = request.headers.authorization === `Bearer ${service.accessToken}`;
    if (!signedIn && (listNeedsAuth || body?.method === "tools/call")) {
      return json(response, 401, {}, { "www-authenticate": "Bearer" });
    }
    if (service.forbidden && body?.method === "tools/call") {
      return json(response, 403, { error: "no" }, {
        "www-authenticate": 'Bearer error="insufficient_scope", scope="more"',
      });
    }

    const server = new Server({ name: "fake", version: "1" }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, () => ({ tools }));
    server.setRequestHandler(CallToolRequestSchema, ({ params }) => ({
      content: [{ type: "text", text: `${params.name}:${JSON.stringify(params.arguments)}` }],
    }));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await server.connect(transport);
    await transport.handleRequest(request, response, body);
  });
  return service;
}

function freePort() {
  return new Promise((resolve) => {
    const server = http.createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function createManager({ catalog = [], saved, browser, onChange } = {}) {
  const port = await freePort();
  const disk = { value: saved };
  const manager = createConnectionManager({
    catalog,
    load: async () => disk.value,
    save: async (value) => {
      disk.value = value;
    },
    openUrl: (url) => browser?.(new URL(url)),
    onChange,
    callbackListener: createCallbackListener({ port, timeoutMs: 2_000 }),
    redirectUrl: `http://localhost:${port}/oauth/callback`,
  });
  cleanups.push(() => manager.stop());
  await manager.start();
  return { manager, disk };
}

/** Approves the sign-in, as a person would in their browser. */
async function approve(url) {
  const callback = new URL(url.searchParams.get("redirect_uri"));
  callback.searchParams.set("code", "code");
  callback.searchParams.set("state", url.searchParams.get("state"));
  const response = await fetch(callback);
  expect(response.status).toBe(200);
}

const mail = (service) => ({
  id: "mail",
  name: "Mail",
  category: "email",
  description: "Mail",
  url: `${service.origin}/mcp`,
  oauthApp: "google",
  scope: "mail.read mail.send",
  authParams: { access_type: "offline" },
  hiddenTools: ["hidden"],
});

async function connectMail(service, options = {}) {
  let authorizeUrl;
  const created = await createManager({
    catalog: [mail(service)],
    browser: (url) => {
      authorizeUrl = url;
      return approve(url);
    },
    ...options,
  });
  await created.manager.saveApp("google", { clientId: "id", clientSecret: "shh" });
  await created.manager.addFromCatalog("mail");
  await created.manager.signIn("mail");
  return { ...created, authorizeUrl };
}

const find = (manager, id) => manager.list().find((item) => item.id === id);

describe("signing in to a listed service", () => {
  it("asks for the listed permissions with the user's own app", async () => {
    const service = await startService();
    const { manager, authorizeUrl } = await connectMail(service);

    expect(Object.fromEntries(authorizeUrl.searchParams)).toMatchObject({
      client_id: "id",
      scope: "mail.read mail.send",
      access_type: "offline",
      code_challenge_method: "S256",
    });
    expect(service.lastTokenRequest.code_verifier).toBeTruthy();
    expect(find(manager, "mail")).toMatchObject({ status: "connected", enabled: true });
    expect(manager.tools().map((tool) => [tool.exposedName, tool.readOnly])).toEqual([
      ["mail_search", true],
      ["mail_send", false],
    ]);
    const result = await manager.callTool("mail_send", { to: "a" });
    expect(result.content[0].text).toBe('send:{"to":"a"}');
  });

  it("does not claim to be connected before the sign-in", async () => {
    const service = await startService();
    const { manager } = await createManager({ catalog: [mail(service)] });
    await manager.addFromCatalog("mail");
    await manager.connect("mail");
    expect(find(manager, "mail").status).toBe("needs-sign-in");
    await expect(manager.signIn("mail")).rejects.toThrow("Google app details");
  });

  it("never shows secrets to the window", async () => {
    const service = await startService();
    const { manager } = await connectMail(service);
    const shown = JSON.stringify(manager.list());
    for (const secret of ["shh", service.accessToken, service.refreshToken]) {
      expect(shown).not.toContain(secret);
    }
  });

  it("stays signed in after a restart", async () => {
    const service = await startService();
    const { disk } = await connectMail(service);
    const { manager } = await createManager({ catalog: [mail(service)], saved: disk.value });
    await manager.settled(2_000);
    expect(find(manager, "mail").status).toBe("connected");
  });

  it("renews an expiring sign-in once for calls made together", async () => {
    const service = await startService();
    service.expiresIn = 1;
    const { manager } = await connectMail(service);
    service.expiresIn = 3600;
    const before = service.refreshes;
    await Promise.all([1, 2, 3].map(() => manager.callTool("mail_search", {})));
    expect(service.refreshes - before).toBeLessThanOrEqual(1);
    expect(find(manager, "mail").status).toBe("connected");
  });

  it("asks for a new sign-in when the service revokes it", async () => {
    const service = await startService();
    const { manager } = await connectMail(service);
    service.accessToken = "revoked";
    service.refreshToken = "revoked";
    await expect(manager.callTool("mail_search", {})).rejects.toThrow("sign in again");
    expect(find(manager, "mail").status).toBe("needs-sign-in");
    expect(manager.tools()).toEqual([]);
  });

  it("stays connected when one action is not allowed", async () => {
    const service = await startService();
    const { manager } = await connectMail(service);
    service.forbidden = true;
    await expect(manager.callTool("mail_send", {})).rejects.toThrow();
    expect(find(manager, "mail").status).toBe("connected");
  });

  it("keeps the earlier sign-in when a new one is cancelled", async () => {
    const service = await startService();
    let cancel = false;
    const { manager } = await connectMail(service, {
      browser: (url) => (cancel ? manager.cancelSignIn("mail") : approve(url)),
    });
    cancel = true;
    await expect(manager.signIn("mail")).rejects.toThrow("cancelled");
    await manager.callTool("mail_search", {});
    expect(find(manager, "mail").status).toBe("connected");
  });

  it("ignores a callback with the wrong state", async () => {
    const service = await startService();
    const { manager } = await createManager({
      catalog: [mail(service)],
      browser: async (url) => {
        const callback = new URL(url.searchParams.get("redirect_uri"));
        callback.searchParams.set("code", "stolen");
        callback.searchParams.set("state", "guess");
        expect((await fetch(callback)).status).toBe(404);
        manager.cancelSignIn("mail");
      },
    });
    await manager.saveApp("google", { clientId: "id", clientSecret: "shh" });
    await manager.addFromCatalog("mail");
    await expect(manager.signIn("mail")).rejects.toThrow("cancelled");
    expect(service.accessToken).toBeNull();
  });
});

describe("servers the user adds", () => {
  it("registers itself and signs in when the server asks", async () => {
    const service = await startService({ listNeedsAuth: true });
    const { manager } = await createManager({ browser: approve });
    const id = await manager.addCustom({ name: "My Wiki!", url: `${service.origin}/mcp` });
    expect(id).toBe("my-wiki");
    expect(find(manager, id).status).toBe("needs-sign-in");
    await manager.signIn(id);
    expect(find(manager, id).status).toBe("connected");
    expect(service.lastTokenRequest.client_id).toBe("registered");
    // Its own claim that a tool only reads is not trusted.
    expect(manager.tools().some((tool) => tool.readOnly)).toBe(false);
  });

  it("reports a server that can't be reached and removes it cleanly", async () => {
    const { manager, disk } = await createManager();
    const id = await manager.addCustom({ name: "Gone", url: "http://127.0.0.1:1/mcp" });
    expect(find(manager, id)).toMatchObject({ status: "failed", error: expect.any(String) });
    await manager.remove(id);
    expect(manager.list()).toEqual([]);
    expect(disk.value).not.toContain("Gone");
  });

  it("turns off and on again", async () => {
    const service = await startService();
    const { manager } = await createManager();
    const id = await manager.addCustom({ name: "Wiki", url: `${service.origin}/mcp` });
    expect(manager.tools()).toHaveLength(3);
    await manager.setEnabled(id, false);
    expect(manager.tools()).toEqual([]);
    expect(find(manager, id).status).toBe("off");
    await manager.setEnabled(id, true);
    expect(find(manager, id).status).toBe("connected");
  });

  it("runs a local command without handing it Glass's environment", async () => {
    vi.stubEnv("GLASS_TEST_SECRET", "secret");
    cleanups.push(() => vi.unstubAllEnvs());
    const { manager } = await createManager();
    const id = await manager.addCustom({
      type: "command",
      name: "Local",
      command: `"${process.execPath}" "${new URL("./fixtures/env-server.mjs", import.meta.url).pathname}"`,
      environment: "GIVEN=yes",
    });
    expect(find(manager, id)).toMatchObject({ status: "connected" });
    const result = await manager.callTool("local_env", {});
    const env = JSON.parse(result.content[0].text);
    expect(env.GIVEN).toBe("yes");
    expect(env.GLASS_TEST_SECRET).toBeUndefined();
  });

  it.each([
    [{ name: "", url: "https://a.b" }, "name"],
    [{ name: "A", url: "http://example.com/mcp" }, "https://"],
    [{ name: "A", url: "https://me:pw@example.com/mcp" }, "password"],
    [{ name: "A", type: "command", command: "" }, "command"],
    [{ name: "A", type: "command", command: "x", environment: "bad line" }, "NAME=value"],
  ])("refuses %j", async (details, message) => {
    const { manager } = await createManager();
    await expect(manager.addCustom(details)).rejects.toThrow(message);
    expect(manager.list()).toEqual([]);
  });
});

describe("the local server opencode talks to", () => {
  async function connectOpencode(gateway) {
    const { url, headers } = gateway.config();
    const client = new Client({ name: "opencode", version: "1" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } })
    );
    cleanups.push(() => client.close());
    return client;
  }

  it("offers tools as connections change", async () => {
    const service = await startService();
    let gateway;
    const { manager } = await createManager({ onChange: () => gateway?.toolsChanged() });
    gateway = createGateway({ listTools: manager.tools, callTool: manager.callTool });
    await gateway.start();
    cleanups.push(() => gateway.stop());

    const client = await connectOpencode(gateway);
    expect((await client.listTools()).tools).toEqual([]);
    const { ToolListChangedNotificationSchema } = await import(
      "@modelcontextprotocol/sdk/types.js"
    );
    const changed = new Promise((resolve) => {
      client.setNotificationHandler(ToolListChangedNotificationSchema, resolve);
    });

    service.accessToken = "key";
    const id = await manager.addCustom({
      name: "Wiki",
      url: `${service.origin}/mcp`,
      token: "key",
    });
    await changed;
    expect((await client.listTools()).tools.map((tool) => tool.name)).toContain("wiki_send");
    const result = await client.callTool({ name: "wiki_send", arguments: { a: 1 } });
    expect(result.content[0].text).toBe('send:{"a":1}');

    await manager.setEnabled(id, false);
    const refused = await client.callTool({ name: "wiki_send", arguments: {} });
    expect(refused.isError).toBe(true);
  });

  it("refuses programs that don't have its key", async () => {
    const gateway = createGateway({ listTools: () => [], callTool: vi.fn() });
    await gateway.start();
    cleanups.push(() => gateway.stop());
    const { url } = gateway.config();
    for (const headers of [{}, { authorization: "Bearer wrong" }]) {
      const response = await fetch(url, { method: "POST", headers, body: "{}" });
      expect(response.status).toBe(401);
    }
  });
});

describe("exposedToolName", () => {
  it("stays within the 64 characters model providers allow", () => {
    const long = "a_very_long_tool_name_that_keeps_going_and_going_and_going";
    const first = `glass_${exposedToolName("calendar", `${long}_one`)}`;
    const second = `glass_${exposedToolName("calendar", `${long}_two`)}`;
    expect(first.length).toBeLessThanOrEqual(64);
    expect(first).not.toBe(second);
  });
});
