import { describe, expect, it } from "vitest";

import {
  apiKeyName,
  buildRuntimeConfig,
  normalizeBaseUrl,
  resolveUpstream,
  savedKeys,
} from "./runtime-config.mjs";

const secrets = { "apiKey:anthropic": "sk-ant", "apiKey:custom": "sk-custom", other: "x" };
const custom = { baseUrl: "http://localhost:11434/v1", models: ["qwen/qwen3", "llama"] };
const gateway = { gatewayUrl: "http://127.0.0.1:9", gatewayToken: "token" };

describe("buildRuntimeConfig", () => {
  it("points only providers with a key, and the custom endpoint, at the gateway", () => {
    expect(buildRuntimeConfig({ secrets, custom, ...gateway })).toEqual({
      provider: {
        anthropic: { options: { baseURL: "http://127.0.0.1:9/anthropic", apiKey: "token" } },
        custom: {
          npm: "@ai-sdk/openai-compatible",
          name: "Custom endpoint",
          options: { baseURL: "http://127.0.0.1:9/custom", apiKey: "token" },
          models: {
            "qwen/qwen3": { name: "qwen/qwen3", tool_call: true },
            llama: { name: "llama", tool_call: true },
          },
        },
      },
      permission: { "glass-memory_*": "ask" },
    });
  });

  it("never contains a real key", () => {
    expect(JSON.stringify(buildRuntimeConfig({ secrets, custom, ...gateway }))).not.toMatch(/sk-/);
  });

  it("makes connected tools ask in every agent", () => {
    const mcp = { glass: { type: "remote" } };
    const config = buildRuntimeConfig({ secrets: {}, custom: null, ...gateway, mcp });
    expect(config).toEqual({ provider: {}, mcp, permission: { "glass-memory_*": "ask", "glass_*": "ask" } });
  });

  it("only makes subagents ask about memory before anything is set up", () => {
    expect(buildRuntimeConfig({ secrets: {}, custom: null, ...gateway })).toEqual({
      provider: {},
      permission: { "glass-memory_*": "ask" },
    });
  });
});

describe("resolveUpstream", () => {
  it("uses each provider's own key", () => {
    expect(resolveUpstream("anthropic", { secrets, custom })).toEqual({
      baseUrl: "https://api.anthropic.com/v1",
      headers: { "x-api-key": "sk-ant" },
    });
    expect(resolveUpstream("custom", { secrets, custom }).headers).toEqual({
      authorization: "Bearer sk-custom",
    });
    expect(resolveUpstream("openai", { secrets, custom })).toBeNull();
    expect(resolveUpstream("constructor", { secrets, custom })).toBeNull();
  });

  it("lets a local endpoint go without a key", () => {
    expect(resolveUpstream("custom", { secrets: {}, custom })).toEqual({
      baseUrl: custom.baseUrl,
      headers: {},
    });
  });
});

describe("settings", () => {
  it("reports which providers have a key", () => {
    expect(savedKeys(secrets)).toEqual({
      anthropic: true,
      openai: false,
      openrouter: false,
      custom: true,
    });
  });

  it("rejects an unknown provider name", () => {
    expect(() => apiKeyName("__proto__")).toThrow(/Choose a model provider/);
  });

  it("checks the base URL", () => {
    expect(normalizeBaseUrl(" http://localhost:1/v1/ ")).toBe("http://localhost:1/v1");
    expect(() => normalizeBaseUrl("")).toThrow(/need a Base URL/);
    expect(() => normalizeBaseUrl("file:///etc")).toThrow(/http/);
  });
});
