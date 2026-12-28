import { describe, expect, it } from "vitest";

import { catalogOptions, fetchEndpointModels } from "./models.mjs";

const model = (id, extra = {}) => ({
  id,
  name: id.toUpperCase(),
  release_date: "2026-01-01",
  status: "active",
  capabilities: { toolcall: true },
  ...extra,
});

describe("catalogOptions", () => {
  const provider = {
    models: {
      old: model("old", { release_date: "2025-01-01" }),
      new: model("new"),
      retired: model("retired", { status: "deprecated" }),
      image: model("image", { capabilities: { toolcall: false } }),
    },
  };

  it("lists usable models, newest first", () => {
    expect(catalogOptions(provider, "openai")).toEqual([
      { label: "NEW", value: "openai/new" },
      { label: "OLD", value: "openai/old" },
    ]);
  });

  it("keeps OpenRouter's own model names", () => {
    expect(catalogOptions({ models: { a: model("google/a") } }, "openrouter")[0].value).toBe(
      "google/a"
    );
  });

  it("handles a provider that is not in the catalog", () => {
    expect(catalogOptions(undefined, "openai")).toEqual([]);
  });
});

describe("fetchEndpointModels", () => {
  const baseUrl = "http://localhost:11434/v1";
  const list = (fetch) => fetchEndpointModels({ baseUrl, headers: {}, fetch });

  it("reads the model names", async () => {
    const urls = [];
    const models = await list(async (url) => {
      urls.push(url);
      return Response.json({ data: [{ id: "qwen3" }, { id: "llama" }, { id: "llama" }, {}] });
    });

    expect(models).toEqual(["llama", "qwen3"]);
    expect(urls).toEqual([`${baseUrl}/models`]);
  });

  it.each([
    [() => Promise.reject(new Error("refused")), /Nothing answered/],
    [async () => new Response("", { status: 401 }), /did not accept/],
    [async () => new Response("", { status: 404 }), /HTTP 404/],
    [async () => Response.json({ data: [] }), /no models yet/],
    [async () => new Response("<html>"), /no models yet/],
  ])("explains what went wrong %#", async (fetch, message) => {
    await expect(list(fetch)).rejects.toThrow(message);
  });
});
