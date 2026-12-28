import { useEffect, useState } from "react";

import type { ModelList, ModelProvider } from "@/types";

const empty: ModelList = { options: [], defaultModel: null };

/** Loads what the chosen provider offers. `reloadKey` asks again when it changes. */
export function useModels(provider: ModelProvider, baseUrl: string, reloadKey: unknown) {
  const [state, setState] = useState<{
    source: string;
    list: ModelList;
    error: string | null;
  }>({ source: "", list: empty, error: null });
  const source = provider === "custom" ? `custom ${baseUrl}` : provider;

  useEffect(() => {
    let current = true;
    // Waits for the person to finish typing an address.
    const timer = setTimeout(
      () => {
        window.glass.listModels({ provider, baseUrl }).then(
          (list) => current && setState({ source, list, error: null }),
          (error: unknown) => {
            if (!current) return;
            const message = error instanceof Error ? error.message : String(error);
            setState({
              source,
              list: empty,
              // Electron puts the name of the failed call in front of the message.
              error: message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""),
            });
          }
        );
      },
      provider === "custom" ? 400 : 0
    );

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [baseUrl, provider, reloadKey, source]);

  // Never shows one provider's models under another.
  return state.source === source
    ? { ...state.list, error: state.error, loading: false }
    : { ...empty, error: null, loading: true };
}
