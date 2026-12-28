import { randomBytes, timingSafeEqual } from "node:crypto";
import http from "node:http";

import { workspaceKey } from "./store.mjs";

// A small MCP server (streamable HTTP, JSON responses, no sessions) that lets
// the local agent save memories. Each workspace gets its own URL, so a chat can
// only change its own project's memory whichever folder is open in Glass.

export const MEMORY_SERVER_NAME = "glass-memory";

// The names opencode checks permissions under.
export const memoryPermissions = ["remember", "forget"].map(
  (tool) => `${MEMORY_SERVER_NAME}_${tool}`
);

const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26"];
const MAX_BODY_BYTES = 64 * 1024;
const PERSONAL_KEY = "personal";

function toolDefinitions(workspacePath) {
  const scope = {
    type: "string",
    enum: workspacePath ? ["personal", "project"] : ["personal"],
    description: workspacePath
      ? "personal: about the person, used in every chat. project: only about the current project folder."
      : "personal: about the person, used in every chat.",
  };

  return [
    {
      name: "remember",
      description:
        "Save one lasting fact, preference or decision that the person stated, for later chats.",
      inputSchema: {
        type: "object",
        properties: {
          text: { type: "string", description: "One short, self-contained sentence." },
          scope,
          replaces: {
            type: "string",
            description:
              "The exact text of an existing memory in the same scope that this one replaces.",
          },
        },
        required: ["text", "scope"],
      },
    },
    {
      name: "forget",
      description: "Delete one saved memory.",
      inputSchema: {
        type: "object",
        properties: {
          text: { type: "string", description: "The exact text of the memory." },
          scope,
        },
        required: ["text", "scope"],
      },
    },
  ];
}

async function readBody(request) {
  const chunks = [];
  let size = 0;

  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error("Request too large.");
    chunks.push(chunk);
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf-8"));
}

export async function startMemoryServer({ store, onChange = () => {} }) {
  const token = randomBytes(32).toString("hex");
  const expected = Buffer.from(`Bearer ${token}`);
  const workspaces = new Map([[PERSONAL_KEY, null]]);

  function isAuthorized(request) {
    const actual = Buffer.from(request.headers.authorization ?? "");
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  async function callTool(params, workspacePath) {
    const { name, arguments: args = {} } = params ?? {};

    try {
      if (!(await store.isEnabled())) {
        throw new Error("The person has turned memory off.");
      }

      if (args.scope !== "personal" && !(args.scope === "project" && workspacePath)) {
        throw new Error("Choose one of the listed scopes.");
      }

      const target = args.scope === "project" ? workspacePath : null;
      let result;
      let message;

      if (name === "remember") {
        const replaces = args.replaces || undefined;
        result = await store.save(args.text, { workspacePath: target, replaces });
        message = result.changed ? "Saved." : "Already saved.";
      } else if (name === "forget") {
        result = await store.remove(args.text, { workspacePath: target });
        message = "Forgotten.";
      } else {
        throw new Error("Unknown tool.");
      }

      if (result.changed) {
        onChange({
          action: name === "forget" ? "forgotten" : args.replaces ? "updated" : "saved",
          text: result.text,
          workspacePath: target,
        });
      }

      return { content: [{ type: "text", text: message }] };
    } catch (error) {
      return { content: [{ type: "text", text: error.message }], isError: true };
    }
  }

  async function dispatch({ method, params }, workspacePath) {
    switch (method) {
      case "initialize":
        return {
          protocolVersion: PROTOCOL_VERSIONS.includes(params?.protocolVersion)
            ? params.protocolVersion
            : PROTOCOL_VERSIONS[0],
          capabilities: { tools: {} },
          serverInfo: { name: MEMORY_SERVER_NAME, version: "1.0.0" },
        };
      case "ping":
        return {};
      case "tools/list":
        return { tools: toolDefinitions(workspacePath) };
      case "tools/call":
        return callTool(params, workspacePath);
      default:
        return null;
    }
  }

  async function handle(request, response) {
    const reply = (status, body) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(body === undefined ? undefined : JSON.stringify(body));
    };

    if (!isAuthorized(request)) return reply(401);

    const key = request.url?.match(/^\/mcp\/([^/?]+)$/)?.[1];
    if (!key || !workspaces.has(key)) return reply(404);
    if (request.method !== "POST") return reply(405);

    let message;
    try {
      message = await readBody(request);
    } catch {
      return reply(400, {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Invalid request." },
      });
    }

    // Notifications and responses carry no request to answer.
    if (message?.id === undefined || !message.method) return reply(202);

    const result = await dispatch(message, workspaces.get(key));
    return reply(200, {
      jsonrpc: "2.0",
      id: message.id,
      ...(result ? { result } : { error: { code: -32601, message: "Unknown method." } }),
    });
  }

  const server = http.createServer((request, response) => {
    handle(request, response).catch(() => response.destroy());
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  return {
    configFor(workspacePath = null) {
      const key = workspacePath ? workspaceKey(workspacePath) : PERSONAL_KEY;
      workspaces.set(key, workspacePath);
      return {
        type: "remote",
        url: `http://127.0.0.1:${server.address().port}/mcp/${key}`,
        headers: { Authorization: `Bearer ${token}` },
        oauth: false,
      };
    },
    close() {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}
