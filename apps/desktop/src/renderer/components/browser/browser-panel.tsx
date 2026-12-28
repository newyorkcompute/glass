import { ArrowLeft, ArrowRight, Eraser, ExternalLink, RotateCw, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ipcErrorMessage } from "@/lib/ipc-error";
import type { BrowserState } from "@/types";

import { usePagePlacement } from "./use-page-placement";

function ToolbarButton({
  children,
  disabled,
  label,
  onClick,
}: {
  children: ReactNode;
  disabled?: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      size="icon-sm"
      title={label}
      variant="ghost"
    >
      {children}
    </Button>
  );
}

function run(action: Promise<void>) {
  action.catch((error) => toast.error(ipcErrorMessage(error)));
}

export function BrowserPanel({ onClose, state }: { onClose: () => void; state: BrowserState }) {
  const [draft, setDraft] = useState<string | null>(null);
  const hasPage = Boolean(state.url) && !state.error;
  const page = usePagePlacement(hasPage);

  return (
    <aside
      aria-label="Browser"
      className="flex w-[calc(50vw-120px)] min-w-[360px] shrink-0 flex-col border-l border-black/6 bg-[#fbf8f2] text-zinc-900 dark:border-white/6 dark:bg-[#131417] dark:text-zinc-100"
    >
      <div className="flex h-14 shrink-0 items-center gap-0.5 border-b border-black/6 px-2 dark:border-white/6">
        <ToolbarButton
          disabled={!state.canGoBack}
          label="Page back"
          onClick={() => run(window.glass.browserBack())}
        >
          <ArrowLeft className="size-4" />
        </ToolbarButton>
        <ToolbarButton
          disabled={!state.canGoForward}
          label="Page forward"
          onClick={() => run(window.glass.browserForward())}
        >
          <ArrowRight className="size-4" />
        </ToolbarButton>
        <ToolbarButton
          disabled={!state.url}
          label="Reload page"
          onClick={() => run(window.glass.browserReload())}
        >
          <RotateCw className={state.loading ? "size-4 animate-spin" : "size-4"} />
        </ToolbarButton>
        <form
          className="mx-1 min-w-0 flex-1"
          onSubmit={(event) => {
            event.preventDefault();
            run(window.glass.browserNavigate(draft ?? state.url));
            (document.activeElement as HTMLElement | null)?.blur();
          }}
        >
          <Input
            aria-label="Web address"
            className="h-8 text-xs"
            onBlur={() => setDraft(null)}
            onChange={(event) => setDraft(event.target.value)}
            onFocus={(event) => event.target.select()}
            placeholder="Search or enter a web address"
            value={draft ?? state.url}
          />
        </form>
        <ToolbarButton
          disabled={!state.url}
          label="Open in your own browser"
          onClick={() => window.open(state.url)}
        >
          <ExternalLink className="size-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Clear cookies and site data"
          onClick={() =>
            run(
              window.glass.clearBrowserData().then(() => {
                toast.success("Signed out of every site in this browser.");
              })
            )
          }
        >
          <Eraser className="size-4" />
        </ToolbarButton>
        <ToolbarButton label="Close browser" onClick={onClose}>
          <X className="size-4" />
        </ToolbarButton>
      </div>
      {state.agentActive && (
        <p
          className="shrink-0 bg-amber-500/15 px-4 py-1.5 text-xs text-amber-900 dark:text-amber-200"
          role="status"
        >
          Glass is using this page.
        </p>
      )}
      <div className="min-h-0 flex-1" ref={page}>
        {!hasPage && (
          <p className="px-8 py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">
            {state.error ??
              "Ask Glass to do something on a website, or open one yourself. Glass can use sites you sign in to here."}
          </p>
        )}
      </div>
    </aside>
  );
}
