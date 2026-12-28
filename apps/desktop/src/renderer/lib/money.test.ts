import { expect, it } from "vitest";

import { formatCost, formatTokens } from "./money";

it("formats costs and tokens", () => {
  expect([0, 0.0004, 0.049, 1234.5].map(formatCost)).toEqual(["$0.00", "<$0.01", "$0.05", "$1,234.50"]);
  expect([950, 12_340, 2_000_000].map(formatTokens)).toEqual(["950 tokens", "12.3K tokens", "2M tokens"]);
});
