/** Short amounts for labels. Tiny costs never round down to nothing. */
export function formatCost(cost: number) {
  if (cost > 0 && cost < 0.01) return "<$0.01";
  return cost.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function formatTokens(tokens: number) {
  return `${tokens.toLocaleString("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  })} tokens`;
}
