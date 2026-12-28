// Builds the configuration that Glass hands to opencode when it starts. It is
// passed through OPENCODE_CONFIG_CONTENT, so nothing is written to the user's
// project folder, and it must never contain a real API key.

import { MEMORY_SERVER_NAME } from "./memory/server.mjs";

const builtInProviders = {
  anthropic: {
    baseUrl: "https://api.anthropic.com/v1",
    headers: (apiKey) => ({ "x-api-key": apiKey }),
  },
  openai: {
    baseUrl: "https://api.openai.com/v1",
    headers: (apiKey) => ({ authorization: `Bearer ${apiKey}` }),
  },
  openrouter: {
    baseUrl: "https://openrouter.ai/api/v1",
    headers: (apiKey) => ({ authorization: `Bearer ${apiKey}` }),
  },
};

export const customProviderID = "custom";

const apiKeyPrefix = "apiKey:";

export const knownProviders = [...Object.keys(builtInProviders), customProviderID];

export function apiKeyName(provider) {
  if (!knownProviders.includes(provider)) {
    throw new Error("Choose a model provider first.");
  }

  return `${apiKeyPrefix}${provider}`;
}

export function savedKeys(secrets) {
  return Object.fromEntries(
    knownProviders.map((provider) => [provider, Boolean(secrets[apiKeyName(provider)])])
  );
}

export function normalizeBaseUrl(value) {
  const text = String(value ?? "").trim();
  let url;

  try {
    url = new URL(text);
  } catch {
    throw new Error("Custom providers need a Base URL in Settings, such as http://localhost:11434/v1.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("The Base URL in Settings must start with http:// or https://.");
  }

  return text.replace(/\/+$/, "");
}

/** Where the gateway forwards a provider's requests, and the key it adds. */
export function resolveUpstream(providerID, { secrets, custom }) {
  const known = knownProviders.includes(providerID);
  const apiKey = known ? secrets[apiKeyName(providerID)] : undefined;

  if (providerID === customProviderID && custom?.baseUrl) {
    return {
      baseUrl: custom.baseUrl,
      headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
    };
  }

  const provider = Object.hasOwn(builtInProviders, providerID)
    ? builtInProviders[providerID]
    : null;

  return provider && apiKey
    ? { baseUrl: provider.baseUrl, headers: provider.headers(apiKey) }
    : null;
}

/** A provider with no saved key is left alone, so an existing opencode login keeps working. */
export function buildRuntimeConfig({ secrets, custom, gatewayUrl, gatewayToken, mcp }) {
  const provider = {};

  for (const providerID of Object.keys(builtInProviders)) {
    if (secrets[apiKeyName(providerID)]) {
      provider[providerID] = {
        options: { baseURL: `${gatewayUrl}/${providerID}`, apiKey: gatewayToken },
      };
    }
  }

  if (custom?.baseUrl && custom.models?.length > 0) {
    provider[customProviderID] = {
      npm: "@ai-sdk/openai-compatible",
      name: "Custom endpoint",
      options: { baseURL: `${gatewayUrl}/${customProviderID}`, apiKey: gatewayToken },
      models: Object.fromEntries(
        custom.models.map((model) => [model, { name: model, tool_call: true }])
      ),
    };
  }

  // Subagents don't get the chat's own rules, and opencode allows a tool that no
  // rule names, so connected tools and memory need one that covers every agent.
  const permission = Object.fromEntries(
    [MEMORY_SERVER_NAME, ...Object.keys(mcp ?? {})].map((server) => [`${server}_*`, "ask"])
  );
  return { provider, ...(mcp ? { mcp } : {}), permission };
}
