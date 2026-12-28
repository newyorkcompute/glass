import { useCallback, useEffect, useRef, useState } from "react";

import type { SessionWork } from "@/types";

/** Keeps the list of files a chat changed up to date while the agent works. */
export function useSessionWork(sessionID: string | null) {
  const [work, setWork] = useState<SessionWork | null>(null);
  const latestRequest = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++latestRequest.current;

    if (!sessionID) {
      setWork(null);
      return;
    }

    try {
      const next = await window.glass.getWork(sessionID);
      if (request === latestRequest.current) setWork(next);
    } catch {
      // Keep the last known list. The next event refreshes it.
    }
  }, [sessionID]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    void refresh();

    const off = window.glass.onOpencodeEvent((event) => {
      if (!sessionID || event.sessionID !== sessionID) return;

      const finishedTool =
        event.type === "message.part.updated" &&
        event.part.type === "tool" &&
        event.part.state?.status === "completed";

      if (finishedTool || event.type === "session.idle") {
        clearTimeout(timer);
        timer = setTimeout(() => void refresh(), 300);
      }
    });

    return () => {
      clearTimeout(timer);
      off();
    };
  }, [refresh, sessionID]);

  return { work: work?.sessionID === sessionID ? work : null, refresh };
}
