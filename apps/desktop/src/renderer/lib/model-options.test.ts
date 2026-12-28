import { describe, expect, it } from "vitest";

import { visibleModels } from "./model-options";

const options = ["GPT 5", "GPT 5 Mini", "Claude"].map((label) => ({
  label,
  value: `x/${label.toLowerCase().replaceAll(" ", "-")}`,
}));
const labels = (...args: Parameters<typeof visibleModels>) =>
  visibleModels(...args).map((option) => option.label);

describe("visibleModels", () => {
  it("puts the chosen model first", () => {
    expect(labels(options, "x/claude", "")).toEqual(["Claude", "GPT 5", "GPT 5 Mini"]);
  });

  it("keeps a chosen model that is not in the list", () => {
    expect(labels(options, "x/other", "")[0]).toBe("x/other");
  });

  it("matches every word of a search", () => {
    expect(labels(options, "x/claude", "mini gpt")).toEqual(["GPT 5 Mini"]);
  });

  it("limits long lists", () => {
    expect(labels(options, "", "", 2)).toHaveLength(2);
  });
});
