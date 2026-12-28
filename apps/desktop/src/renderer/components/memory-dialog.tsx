import { Brain, Check, FolderOpen, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { MemoryChange, MemoryEntry, MemoryOverview, WorkspaceContext } from "@/types";

const changeTitles: Record<MemoryChange["action"], string> = {
  saved: "Saved to memory",
  updated: "Updated memory",
  forgotten: "Removed from memory",
};

function errorText(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}

export function MemoryDialog({
  onOpenChange,
  open,
  workspace,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  workspace: WorkspaceContext;
}) {
  const workspacePath = workspace.path || null;
  const [memory, setMemory] = useState<MemoryOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const latestLoad = useRef(0);

  const refresh = useCallback(async () => {
    const load = ++latestLoad.current;
    try {
      const next = await window.glass.getMemory(workspacePath);
      if (load !== latestLoad.current) return;
      setMemory(next);
      setLoadError(null);
    } catch (error) {
      if (load === latestLoad.current) setLoadError(errorText(error));
    }
  }, [workspacePath]);

  useEffect(() => {
    if (!open) return;
    setMemory(null);
    void refresh();
    // The files can be edited elsewhere while this window is open.
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [open, refresh]);

  // Memories the assistant saves are always announced, so none are kept
  // without the person seeing them.
  useEffect(
    () =>
      window.glass.onMemoryChanged((change) => {
        void refresh();
        toast(changeTitles[change.action], {
          description: change.text,
          duration: 8000,
          action:
            change.action === "saved"
              ? {
                  label: "Undo",
                  onClick: () => {
                    window.glass
                      .removeMemory({
                        text: change.text,
                        workspacePath: change.workspacePath,
                      })
                      .then(refresh)
                      .catch((error) => toast.error(errorText(error)));
                  },
                }
              : undefined,
        });
      }),
    [refresh]
  );

  const change = async (action: () => Promise<unknown>) => {
    try {
      await action();
      return true;
    } catch (error) {
      toast.error(errorText(error));
      return false;
    } finally {
      await refresh();
    }
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="flex max-h-[82vh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Memory</DialogTitle>
          <DialogDescription>
            What Glass remembers between chats. It is stored as plain files on this
            computer and sent to your chosen model with each message, and with each
            run of automations that use memory.
          </DialogDescription>
        </DialogHeader>

        {loadError ? (
          <p className="py-6 text-sm text-destructive" role="alert">
            Memory could not be read: {loadError}
          </p>
        ) : !memory ? (
          <div className="flex justify-center py-10">
            <Loader2 aria-label="Loading memory" className="size-5 animate-spin" />
          </div>
        ) : (
          <>
            {!memory.enabled && (
              <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                Memory is off. Glass does not use what is saved here or save anything
                new from chats.
              </p>
            )}
            <div className="-mx-1 min-h-0 flex-1 space-y-6 overflow-y-auto px-1 py-1">
              <MemorySection
                change={change}
                emptyText="Nothing yet. Add your role, preferences or how you like answers."
                entries={memory.personal}
                title="About you"
                workspacePath={null}
              />
              {memory.project && (
                <MemorySection
                  change={change}
                  emptyText="Nothing yet. Add decisions, people or facts about this project."
                  entries={memory.project}
                  key={workspacePath}
                  title={`About ${workspace.name}`}
                  workspacePath={workspacePath}
                />
              )}
            </div>
          </>
        )}

        <DialogFooter className="sm:justify-between">
          <Button
            onClick={() => void change(() => window.glass.openMemoryFolder())}
            variant="ghost"
          >
            <FolderOpen className="size-4" />
            Open files
          </Button>
          {memory && (
            <Button
              onClick={() =>
                void change(() => window.glass.setMemoryEnabled(!memory.enabled))
              }
              variant={memory.enabled ? "outline" : "default"}
            >
              <Brain className="size-4" />
              {memory.enabled ? "Turn memory off" : "Turn memory on"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MemorySection({
  change,
  emptyText,
  entries,
  title,
  workspacePath,
}: {
  change: (action: () => Promise<unknown>) => Promise<boolean>;
  emptyText: string;
  entries: MemoryEntry[];
  title: string;
  workspacePath: string | null;
}) {
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ original: string; text: string } | null>(
    null
  );

  const add = async () => {
    if (!draft.trim()) return;
    if (await change(() => window.glass.saveMemory({ text: draft, workspacePath }))) {
      setDraft("");
    }
  };

  const saveEdit = async () => {
    if (!editing?.text.trim()) return;
    const saved = await change(() =>
      window.glass.saveMemory({
        text: editing.text,
        replaces: editing.original,
        workspacePath,
      })
    );
    if (saved) setEditing(null);
  };

  return (
    <section aria-label={title}>
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      {entries.length === 0 ? (
        <p className="mb-3 text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="mb-3 divide-y rounded-lg border">
          {entries.map((entry, index) => (
            <li className="flex items-start gap-1 py-1.5 pr-1.5 pl-3" key={`${index}-${entry.text}`}>
              {editing?.original === entry.text ? (
                <form
                  className="flex flex-1 items-center gap-1"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void saveEdit();
                  }}
                >
                  <Input
                    aria-label="Edit memory"
                    autoFocus
                    onChange={(event) =>
                      setEditing({ original: entry.text, text: event.target.value })
                    }
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.preventDefault();
                        event.stopPropagation();
                        setEditing(null);
                      }
                    }}
                    value={editing.text}
                  />
                  <Button aria-label="Save memory" size="icon-sm" type="submit" variant="ghost">
                    <Check className="size-4" />
                  </Button>
                  <Button
                    aria-label="Cancel editing"
                    onClick={() => setEditing(null)}
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                  >
                    <X className="size-4" />
                  </Button>
                </form>
              ) : (
                <>
                  <div className="min-w-0 flex-1 py-1 text-sm">
                    <p className="break-words">{entry.text}</p>
                    {entry.savedAt && (
                      <p className="text-xs text-muted-foreground">Saved {entry.savedAt}</p>
                    )}
                  </div>
                  <Button
                    aria-label={`Edit: ${entry.text}`}
                    onClick={() => setEditing({ original: entry.text, text: entry.text })}
                    size="icon-sm"
                    variant="ghost"
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button
                    aria-label={`Delete: ${entry.text}`}
                    onClick={() =>
                      void change(() =>
                        window.glass.removeMemory({ text: entry.text, workspacePath })
                      )
                    }
                    size="icon-sm"
                    variant="ghost"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <Input
          aria-label={`Add a memory: ${title}`}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Add a memory"
          value={draft}
        />
        <Button disabled={!draft.trim()} type="submit" variant="outline">
          <Plus className="size-4" />
          Add
        </Button>
      </form>
    </section>
  );
}
