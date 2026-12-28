import { randomBytes } from "node:crypto";
import http from "node:http";

import { OAUTH_CALLBACK_PORT, OAUTH_REDIRECT_URL } from "./catalog.mjs";

const SIGN_IN_TIMEOUT_MS = 5 * 60_000;

/**
 * Listens for the browser coming back from a sign-in page. It only runs while a
 * sign-in is open, and only accepts the random `state` of that sign-in.
 */
export function createCallbackListener({
  port = OAUTH_CALLBACK_PORT,
  timeoutMs = SIGN_IN_TIMEOUT_MS,
} = {}) {
  const pending = new Map();
  let servers = [];
  let starting;

  function handle(request, response) {
    const url = new URL(request.url ?? "/", "http://localhost");
    const waiting = pending.get(url.searchParams.get("state") ?? "");

    if (request.method !== "GET" || url.pathname !== "/oauth/callback" || !waiting) {
      response.writeHead(404, { "content-type": "text/plain" });
      response.end("This sign-in link is not valid or has expired. Start again from Glass.");
      return;
    }

    const code = url.searchParams.get("code");
    response.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
      connection: "close",
    });
    response.end(
      `<!doctype html><title>Glass</title><body style="font:16px system-ui;display:grid;place-items:center;height:90vh"><p>${
        code
          ? "Sign-in received. You can close this tab and go back to Glass."
          : "Sign-in was not completed. You can close this tab and try again from Glass."
      }</p>`
    );

    if (code) {
      waiting.resolve(code);
    } else {
      const reason =
        url.searchParams.get("error_description") ?? url.searchParams.get("error");
      waiting.reject(
        new Error(
          reason === "access_denied"
            ? "Sign-in was cancelled in the browser."
            : `Sign-in failed: ${reason ?? "no code was returned"}`
        )
      );
    }
  }

  function listen(host) {
    return new Promise((resolve, reject) => {
      const server = http.createServer(handle);
      server.once("error", reject);
      server.listen(port, host, () => resolve(server));
    });
  }

  async function start() {
    try {
      servers = [await listen("127.0.0.1")];
    } catch (error) {
      starting = undefined;
      throw new Error(
        error?.code === "EADDRINUSE"
          ? `Glass needs port ${port} to finish signing in, but another program is using it. Close that program and try again.`
          : `Could not start the sign-in listener: ${error.message}`
      );
    }

    // Some systems resolve "localhost" to IPv6 first. Not every system has it.
    await listen("::1").then(
      (server) => servers.push(server),
      () => {}
    );
  }

  function stopIfIdle() {
    if (pending.size > 0) return;
    for (const server of servers) server.close();
    servers = [];
    starting = undefined;
  }

  return {
    /** Starts listening and returns the state to send plus a promise for the code. */
    async open(signal) {
      const state = randomBytes(24).toString("hex");
      let settle;
      const code = new Promise((resolve, reject) => {
        settle = { resolve, reject };
      });
      code.catch(() => {});
      pending.set(state, settle);

      const timer = setTimeout(
        () => settle.reject(new Error("Sign-in timed out. Try again.")),
        timeoutMs
      );
      const onAbort = () => settle.reject(new Error("Sign-in was cancelled."));
      signal?.addEventListener("abort", onAbort, { once: true });

      const close = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        pending.delete(state);
        stopIfIdle();
      };

      try {
        starting ??= start();
        await starting;
        signal?.throwIfAborted();
      } catch (error) {
        close();
        throw error;
      }

      return { state, code, close };
    },
  };
}

/**
 * OAuth storage for one connection. `record.oauth` holds what the service gave
 * us, and `save` writes it to the encrypted store.
 *
 * Without `interactive`, an expired sign-in fails instead of opening a browser.
 */
export function createOAuthProvider({
  record,
  app,
  authParams,
  redirectUrl = OAUTH_REDIRECT_URL,
  save,
  interactive,
}) {
  record.oauth ??= {};

  return {
    redirectUrl,
    clientMetadata: {
      client_name: "Glass",
      redirect_uris: [redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    state: () => interactive?.state ?? randomBytes(24).toString("hex"),
    clientInformation() {
      if (!app) return record.oauth.client;
      return {
        client_id: app.clientId,
        ...(app.clientSecret ? { client_secret: app.clientSecret } : {}),
      };
    },
    async saveClientInformation(client) {
      record.oauth.client = client;
      await save();
    },
    tokens: () => record.oauth.tokens,
    async saveTokens(tokens) {
      // Services may leave the refresh token out when it has not changed.
      record.oauth.tokens = {
        ...(record.oauth.tokens?.refresh_token
          ? { refresh_token: record.oauth.tokens.refresh_token }
          : {}),
        ...tokens,
      };
      record.oauth.expiresAt = tokens.expires_in
        ? Date.now() + tokens.expires_in * 1000
        : undefined;
      await save();
    },
    redirectToAuthorization(url) {
      if (!interactive) return;
      for (const [key, value] of Object.entries(authParams ?? {})) {
        url.searchParams.set(key, value);
      }
      return interactive.openUrl(url.toString());
    },
    saveCodeVerifier(verifier) {
      if (interactive) interactive.codeVerifier = verifier;
    },
    codeVerifier: () => interactive?.codeVerifier ?? "",
    discoveryState: () => record.oauth.discovery,
    async saveDiscoveryState(discovery) {
      record.oauth.discovery = discovery;
      await save();
    },
    async invalidateCredentials(scope) {
      if (scope === "all" || scope === "tokens") {
        delete record.oauth.tokens;
        delete record.oauth.expiresAt;
      }
      if (scope === "all" || scope === "client") delete record.oauth.client;
      if (scope === "all" || scope === "discovery") delete record.oauth.discovery;
      await save();
    },
  };
}
