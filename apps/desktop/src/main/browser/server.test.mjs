import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, expect, it } from "vitest";

import { createBrowserServer } from "./server.mjs";

let server;
afterEach(() => server?.stop());

it("runs actions for a client with the token, and reports what went wrong", async () => {
  server = createBrowserServer({
    actions: {
      open: async ({ url }) => `Opened ${url}`,
      click: async () => {
        throw new Error("Item 4 is named \"Buy\".");
      },
    },
  });
  const { url, headers } = await server.start();
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }));

  expect((await client.listTools()).tools.map(({ name }) => name)).toEqual([
    "open", "read", "click", "fill", "back",
  ]);
  expect(await client.callTool({ name: "open", arguments: { url: "https://a.example" } })).toMatchObject({
    content: [{ text: "Opened https://a.example" }],
  });
  expect(await client.callTool({ name: "click", arguments: {} })).toMatchObject({ isError: true });
  expect(await client.callTool({ name: "constructor", arguments: {} })).toMatchObject({ isError: true });
  await client.close();

  for (const authorization of [undefined, "Bearer wrong"]) {
    const response = await fetch(url, { method: "POST", headers: authorization ? { authorization } : {}, body: "{}" });
    expect(response.status).toBe(401);
  }
});
