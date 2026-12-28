import { useEffect, useState } from "react";
import { toast } from "sonner";

import type { BrowserState } from "@/types";

const emptyState: BrowserState = {
  url: "",
  title: "",
  loading: false,
  canGoBack: false,
  canGoForward: false,
  agentActive: false,
  error: null,
};

/** The shared page's state. `onShow` runs when the agent starts using it. */
export function useBrowser(onShow: () => void) {
  const [state, setState] = useState(emptyState);

  useEffect(() => {
    window.glass.getBrowser().then(setState).catch(() => {});
    const offState = window.glass.onBrowserState(setState);
    const offShow = window.glass.onBrowserShow(onShow);
    const offNotice = window.glass.onBrowserNotice((message) => toast(message));
    return () => {
      offState();
      offShow();
      offNotice();
    };
  }, [onShow]);

  return state;
}
