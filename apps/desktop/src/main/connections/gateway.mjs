import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import http from "node:http";

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  CallToolRequestSchema,
  isInitializeRequest,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const MAX_BODY_BYTES = 32 * 1024 * 1024;

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error("Request is too large.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf-8"));
}

/**
 * A local MCP server that offers opencode the tools of every connection.
 *
 * opencode only ever sees this server, so it never holds the user's sign-ins, and
 * connections can change without restarting it or losing a running chat.
 */
export function createGateway({ listTools, callTool, log = () => {} }) {
  const token = randomBytes(32).toString("hex");
  const expected = Buffer.from(`Bearer ${token}`);
  const sessions = new Map();
  let httpServer;
  let starting;

  function authorized(request) {
    const given = Buffer.from(request.headers.authorization ?? "");
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  function createSession() {
    const server = new Server(
      { name: "glass", version: "0.0.0" },
      { capabilities: { tools: { listChanged: true } } }
    );
    server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: listTools().map(({ exposedName, description, inputSchema, annotations }) => ({
        name: exposedName,
        description,
        inputSchema,
        annotations,
      })),
    }));
    server.setRequestHandler(CallToolRequestSchema, async ({ params }, { signal }) => {
      try {
        return await callTool(params.name, params.arguments ?? {}, { signal });
      } catch (error) {
        const text = error instanceof Error ? error.message : String(error);
        return { isError: true, content: [{ type: "text", text }] };
      }
    });

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: randomUUID,
      onsessioninitialized: (id) => sessions.set(id, { server, transport }),
    });
    transport.onclose = () => sessions.delete(transport.sessionId);
    return { server, transport };
  }

  async function handle(request, response) {
    const refuse = (status) => response.writeHead(status).end();
    if (!authorized(request)) return refuse(401);
    if (request.url !== "/mcp") return refuse(404);

    const body = request.method === "POST" ? await readJson(request) : undefined;
    const sessionId = request.headers["mcp-session-id"];
    let session = sessionId ? sessions.get(sessionId) : undefined;

    if (!session) {
      if (sessionId || !isInitializeRequest(body)) return refuse(sessionId ? 404 : 400);
      session = createSession();
      await session.server.connect(session.transport);
    }
    await session.transport.handleRequest(request, response, body);
  }

  return {
    async start() {
      starting ??= new Promise((resolve, reject) => {
        httpServer = http.createServer((request, response) => {
          handle(request, response).catch((error) => {
            log(`Connections server error: ${error.message}`);
            if (!response.headersSent) response.writeHead(400);
            response.end();
          });
        });
        httpServer.once("error", reject);
        httpServer.listen(0, "127.0.0.1", resolve);
      });
      await starting;
    },
    /** The opencode MCP settings that point at this server. */
    config() {
      return {
        type: "remote",
        url: `http://127.0.0.1:${httpServer.address().port}/mcp`,
        headers: { Authorization: `Bearer ${token}` },
        oauth: false,
        timeout: 5 * 60_000,
      };
    },
    /** Tells opencode to read the tool list again. */
    toolsChanged() {
      for (const { server } of sessions.values()) {
        server.sendToolListChanged().catch(() => {});
      }
    },
    async stop() {
      await Promise.all([...sessions.values()].map(({ transport }) => transport.close()));
      httpServer?.closeAllConnections();
      httpServer?.close();
    },
  };
}
