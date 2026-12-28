import { useCallback, useEffect, useState } from "react";

import type { Connection, ConnectionActions } from "@/types";

/** Keeps the list of connections in step with the main process. */
export function useConnections() {
  const [connections, setConnections] = useState<Connection[]>([]);

  useEffect(() => {
    let stale = false;
    const off = window.glass.onConnectionsChanged((next) => {
      stale = true;
      setConnections(next);
    });
    void window.glass.runConnectionAction("list").then((first) => {
      // An update that arrived in the meantime is newer than this answer.
      if (!stale) setConnections(first);
    });
    return off;
  }, []);

  const run = useCallback(
    async <Action extends keyof ConnectionActions>(
      action: Action,
      payload?: ConnectionActions[Action]
    ) => {
      const next = await window.glass.runConnectionAction(action, payload);
      setConnections(next);
      return next;
    },
    []
  );

  return { connections, run };
}

export type RunConnectionAction = ReturnType<typeof useConnections>["run"];
