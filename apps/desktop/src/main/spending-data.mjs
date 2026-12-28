/** What one finished model reply used, or null while there is nothing to count. */
export function usageRecord(info, directory) {
  if (info?.role !== "assistant" || !info.time?.completed) return null;

  const tokens =
    (info.tokens?.input ?? 0) +
    (info.tokens?.output ?? 0) +
    (info.tokens?.reasoning ?? 0) +
    (info.tokens?.cache?.read ?? 0) +
    (info.tokens?.cache?.write ?? 0);
  const cost = Number.isFinite(info.cost) ? info.cost : 0;

  if (tokens === 0 && cost === 0) return null;

  return {
    id: info.id,
    sessionID: info.sessionID,
    directory,
    model: `${info.providerID}/${info.modelID}`,
    at: info.time.created,
    cost,
    tokens,
  };
}

export function totals(records) {
  let cost = 0;
  let tokens = 0;
  let unpricedTokens = 0;

  for (const record of records) {
    cost += record.cost;
    tokens += record.tokens;
    if (record.cost === 0) unpricedTokens += record.tokens;
  }

  return { cost, tokens, unpricedTokens };
}

function groupBy(records, key) {
  const groups = new Map();
  for (const record of records) {
    const name = record[key];
    groups.set(name, [...(groups.get(name) ?? []), record]);
  }
  return [...groups]
    .map(([name, group]) => ({ name, ...totals(group) }))
    .sort((a, b) => b.cost - a.cost || b.tokens - a.tokens);
}

export function monthStart(now) {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), 1).getTime();
}

export function summarizeMonth(records, now) {
  const start = monthStart(now);
  const month = records.filter((record) => record.at >= start);

  return {
    ...totals(month),
    folders: groupBy(month, "directory"),
    models: groupBy(month, "model"),
  };
}

export function parseLimit(value) {
  if (value === null || value === undefined || value === "") return null;
  const limit = Number(value);
  if (!Number.isFinite(limit) || limit <= 0) {
    throw new Error("Enter a monthly limit above $0, or leave it empty for no limit.");
  }
  return limit;
}
