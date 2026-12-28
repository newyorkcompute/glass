import http from "node:http";
import { afterEach, describe, expect, it } from "vitest";

import { createProviderGateway } from "./provider-gateway.mjs";

const cleanups = [];
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

async function startUpstream(handler) {
  const requests = [];
  const server = http.createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    requests.push({ url: request.url, method: request.method, headers: request.headers, body });
    handler(request, response);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return { requests, baseUrl: `http://127.0.0.1:${server.address().port}/v1` };
}

async function startGateway(getUpstream) {
  const gateway = createProviderGateway({ getUpstream });
  cleanups.push(gateway.close);
  return { url: await gateway.listen(), token: gateway.token };
}

describe("provider gateway", () => {
  it("swaps its token for the real key and forwards the request", async () => {
    const upstream = await startUpstream((_request, response) => {
      response.writeHead(201, { "content-type": "application/json", "x-request-id": "r1" });
      response.end('{"ok":true}');
    });
    const gateway = await startGateway(async (id) =>
      id === "anthropic"
        ? { baseUrl: upstream.baseUrl, headers: { "x-api-key": "real-key" } }
        : null
    );

    const response = await fetch(`${gateway.url}/anthropic/messages?beta=true`, {
      method: "POST",
      headers: { "x-api-key": gateway.token, "anthropic-version": "2023-06-01" },
      body: '{"model":"m"}',
    });

    expect(response.status).toBe(201);
    expect(response.headers.get("x-request-id")).toBe("r1");
    expect(await response.json()).toEqual({ ok: true });
    expect(upstream.requests).toHaveLength(1);
    expect(upstream.requests[0]).toMatchObject({
      url: "/v1/messages?beta=true",
      method: "POST",
      body: '{"model":"m"}',
      headers: { "x-api-key": "real-key", "anthropic-version": "2023-06-01" },
    });
    expect(JSON.stringify(upstream.requests[0])).not.toContain(gateway.token);
  });

  it("passes streamed text on before the response ends", async () => {
    let finish;
    const upstream = await startUpstream((_request, response) => {
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write("data: one\n\n");
      finish = () => response.end("data: two\n\n");
    });
    const gateway = await startGateway(async () => ({ baseUrl: upstream.baseUrl, headers: {} }));

    const response = await fetch(`${gateway.url}/custom/chat`, {
      headers: { authorization: `Bearer ${gateway.token}` },
    });
    const reader = response.body.getReader();

    expect(Buffer.from((await reader.read()).value).toString()).toBe("data: one\n\n");
    finish();
    expect(Buffer.from((await reader.read()).value).toString()).toBe("data: two\n\n");
  });

  it.each([{}, { authorization: "Bearer wrong" }, { "x-api-key": "wrong" }])(
    "refuses a request without its token: %o",
    async (headers) => {
      const upstream = await startUpstream((_request, response) => response.end());
      const gateway = await startGateway(async () => ({ baseUrl: upstream.baseUrl, headers: {} }));

      expect((await fetch(`${gateway.url}/openai/models`, { headers })).status).toBe(401);
      expect(upstream.requests).toHaveLength(0);
    }
  );

  it("does not follow a redirect with the key", async () => {
    const other = await startUpstream((_request, response) => response.end());
    const upstream = await startUpstream((_request, response) => {
      response.writeHead(302, { location: other.baseUrl });
      response.end();
    });
    const gateway = await startGateway(async () => ({
      baseUrl: upstream.baseUrl,
      headers: { "x-api-key": "real-key" },
    }));

    const response = await fetch(`${gateway.url}/openai/models`, {
      headers: { authorization: `Bearer ${gateway.token}` },
    });

    expect(response.status).toBe(502);
    expect(other.requests).toHaveLength(0);
  });

  it("explains an unknown provider", async () => {
    const gateway = await startGateway(async () => null);
    const response = await fetch(`${gateway.url}/nope/models`, {
      headers: { authorization: `Bearer ${gateway.token}` },
    });

    expect(response.status).toBe(404);
    expect((await response.json()).error.message).toMatch(/Glass Settings/);
  });
});
