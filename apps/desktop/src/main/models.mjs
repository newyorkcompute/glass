/** Turns opencode's catalog entry for one provider into picker options, newest first. */
export function catalogOptions(provider, providerID) {
  return Object.values(provider?.models ?? {})
    .filter((model) => model.status !== "deprecated" && model.capabilities?.toolcall !== false)
    .sort(
      (a, b) =>
        String(b.release_date ?? "").localeCompare(String(a.release_date ?? "")) ||
        a.name.localeCompare(b.name)
    )
    .map((model) => ({
      label: model.name,
      value: providerID === "openrouter" ? model.id : `${providerID}/${model.id}`,
    }));
}

/** Asks an OpenAI-compatible endpoint, such as Ollama or LM Studio, what it can run. */
export async function fetchEndpointModels({ baseUrl, headers, fetch }) {
  let response;

  try {
    response = await fetch(`${baseUrl}/models`, {
      headers,
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new Error(`Nothing answered at ${baseUrl}. Check that the model server is running.`);
  }

  if (!response.ok) {
    throw new Error(
      response.status === 401 || response.status === 403
        ? `${baseUrl} did not accept the saved API key.`
        : `${baseUrl} could not list its models (HTTP ${response.status}).`
    );
  }

  const body = await response.json().catch(() => null);
  const ids = Array.isArray(body?.data)
    ? body.data.map((model) => model?.id).filter((id) => typeof id === "string" && id)
    : [];

  if (ids.length === 0) {
    throw new Error(`${baseUrl} has no models yet.`);
  }

  return [...new Set(ids)].sort((a, b) => a.localeCompare(b));
}
