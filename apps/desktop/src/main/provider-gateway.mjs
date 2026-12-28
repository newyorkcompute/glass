import { randomBytes, timingSafeEqual } from "node:crypto";
import http from "node:http";
import { Readable } from "node:stream";

// A loopback proxy between opencode and model providers. opencode only ever sees
// this address and a token that is replaced on every launch. The real API key is
// added here, so it never reaches opencode's files, its environment or the
// commands an agent runs.

const strippedRequestHeaders = new Set([
  "accept-encoding",
  "authorization",
  "connection",
  "content-length",
  "expect",
  "host",
  "keep-alive",
  "proxy-authorization",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "x-api-key",
]);

// fetch has already decoded the body, so its original length and encoding no longer apply.
const strippedResponseHeaders = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "set-cookie",
  "transfer-encoding",
]);

function sendError(response, status, message) {
  if (response.headersSent) {
    response.destroy();
    return;
  }

  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify({ error: { type: "glass_gateway_error", message } }));
}

function tokensMatch(received, expected) {
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function readToken(headers) {
  const bearer = /^Bearer\s+(.+)$/i.exec(headers.authorization ?? "")?.[1];
  return String(headers["x-api-key"] ?? bearer ?? "");
}

async function readBody(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  return chunks.length > 0 ? Buffer.concat(chunks) : undefined;
}

/**
 * @param {object} options
 * @param {(providerID: string) => Promise<{ baseUrl: string, headers: Record<string, string> } | null>} options.getUpstream
 * @param {typeof fetch} [options.fetch]
 */
export function createProviderGateway({ getUpstream, fetch: fetchUpstream = fetch }) {
  const token = randomBytes(32).toString("hex");

  async function handle(request, response) {
    if (!tokensMatch(readToken(request.headers), token)) {
      sendError(response, 401, "This request did not come from Glass.");
      return;
    }

    const match = /^\/([^/?]+)(\/[^?]*)?(\?.*)?$/.exec(request.url ?? "");
    const upstream = match ? await getUpstream(decodeURIComponent(match[1])) : null;

    if (!upstream) {
      sendError(response, 404, "Set up this model provider in Glass Settings.");
      return;
    }

    const headers = {};
    for (const [name, value] of Object.entries(request.headers)) {
      if (!strippedRequestHeaders.has(name) && value !== undefined) {
        headers[name] = Array.isArray(value) ? value.join(", ") : value;
      }
    }

    const abort = new AbortController();
    response.once("close", () => abort.abort());

    const body = await readBody(request);
    const url = `${upstream.baseUrl.replace(/\/+$/, "")}${match[2] ?? ""}${match[3] ?? ""}`;
    const result = await fetchUpstream(url, {
      method: request.method,
      headers: { ...headers, ...upstream.headers },
      body,
      credentials: "omit",
      // Following a redirect could send the key to another host.
      redirect: "error",
      signal: abort.signal,
    });

    const responseHeaders = {};
    result.headers.forEach((value, name) => {
      if (!strippedResponseHeaders.has(name)) {
        responseHeaders[name] = value;
      }
    });
    response.writeHead(result.status, responseHeaders);

    if (!result.body) {
      response.end();
      return;
    }

    const stream = Readable.fromWeb(result.body);
    stream.once("error", () => response.destroy());
    stream.pipe(response);
  }

  const server = http.createServer((request, response) => {
    handle(request, response).catch((error) => {
      if (!response.destroyed) {
        sendError(response, 502, `Could not reach the model provider: ${error.message}`);
      }
    });
  });

  return {
    token,
    listen: () =>
      new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
          resolve(`http://127.0.0.1:${server.address().port}`);
        });
      }),
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
