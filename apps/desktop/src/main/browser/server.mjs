import { randomBytes, timingSafeEqual } from "node:crypto";
import http from "node:http";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

export const BROWSER_SERVER_NAME = "glass-browser";

/** The name opencode checks a browser tool's permission under. */
export const browserPermission = (tool) => `${BROWSER_SERVER_NAME}_${tool}`;

const item = {
  item: { type: "integer", description: "The item's number in brackets, from the last page read." },
  name: { type: "string", description: "The item's exact name, as shown in quotes after its number." },
};

const tools = [
  {
    name: "open",
    description:
      "Open a web address in the browser that the person sees in Glass, and read the page. The person may be signed in to sites there. For public pages, webfetch is faster.",
    inputSchema: {
      type: "object",
      properties: { url: { type: "string", description: "A full http or https address." } },
      required: ["url"],
    },
  },
  {
    name: "read",
    description:
      "Read the page that is open in the browser now. Links, buttons and fields are numbered.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "click",
    description: "Click a numbered item on the open page, then read the page again.",
    inputSchema: { type: "object", properties: item, required: ["item", "name"] },
  },
  {
    name: "fill",
    description:
      "Replace the text in a numbered field, or choose an option in a list, then read the page again. Passwords, codes and card details are refused: ask the person to enter those in the browser.",
    inputSchema: {
      type: "object",
      properties: {
        ...item,
        text: { type: "string" },
        submit: { type: "boolean", description: "Press Enter afterwards." },
      },
      required: ["item", "name", "text"],
    },
  },
  {
    name: "back",
    description: "Go back to the previous page and read it.",
    inputSchema: { type: "object", properties: {} },
  },
];

async function readJson(request, maxBytes = 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("Request too large.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf-8"));
}

/**
 * Offers the browser to the local agent as MCP tools. `actions` has one async
 * function per tool, which returns the text to give the agent.
 */
export function createBrowserServer({ actions }) {
  const token = randomBytes(32).toString("hex");
  const expected = Buffer.from(`Bearer ${token}`);
  let listening;
  let httpServer;

  function isAuthorized(request) {
    const actual = Buffer.from(request.headers.authorization ?? "");
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  async function callTool({ params }) {
    const tool = tools.find(({ name }) => name === params.name);
    try {
      if (!tool) throw new Error("Unknown tool.");
      return { content: [{ type: "text", text: await actions[tool.name](params.arguments ?? {}) }] };
    } catch (error) {
      return { content: [{ type: "text", text: error.message }], isError: true };
    }
  }

  async function handle(request, response) {
    if (!isAuthorized(request)) return response.writeHead(401).end();
    if (request.url !== "/mcp") return response.writeHead(404).end();
    if (request.method !== "POST") return response.writeHead(405).end();

    const server = new Server(
      { name: BROWSER_SERVER_NAME, version: "1.0.0" },
      { capabilities: { tools: {} } }
    );
    server.setRequestHandler(ListToolsRequestSchema, () => ({ tools }));
    server.setRequestHandler(CallToolRequestSchema, callTool);

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    response.on("close", () => void server.close());
    await server.connect(transport);
    await transport.handleRequest(request, response, await readJson(request));
  }

  return {
    /** Starts listening if needed, and returns the opencode settings for this server. */
    async start() {
      listening ??= new Promise((resolve, reject) => {
        httpServer = http.createServer((request, response) => {
          handle(request, response).catch(() => {
            if (!response.headersSent) response.writeHead(400);
            response.end();
          });
        });
        httpServer.once("error", reject);
        httpServer.listen(0, "127.0.0.1", resolve);
      });
      await listening;

      return {
        type: "remote",
        url: `http://127.0.0.1:${httpServer.address().port}/mcp`,
        headers: { Authorization: `Bearer ${token}` },
        oauth: false,
        timeout: 60_000,
      };
    },
    stop() {
      httpServer?.closeAllConnections();
      httpServer?.close();
    },
  };
}
