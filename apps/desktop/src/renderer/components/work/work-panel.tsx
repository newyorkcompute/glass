import { ArrowLeft, ExternalLink, FolderOpen, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { formatFileSize } from "@/lib/files";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { cn } from "@/lib/utils";
import type { FileChange, SessionWork, WorkFile } from "@/types";
import { FileIcon } from "./file-icon";
import { DiffView, FilePreview } from "./file-preview";

const statusLabels: Record<FileChange["status"], string> = {
  added: "New",
  modified: "Changed",
  deleted: "Deleted",
};

export function ChangeCount({ file }: { file: FileChange }) {
  if (!file.additions && !file.deletions) return null;

  return (
    <span className="shrink-0 font-mono text-[11px]">
      <span className="text-emerald-700 dark:text-emerald-400">+{file.additions ?? 0}</span>{" "}
      <span className="text-red-700 dark:text-red-400">−{file.deletions ?? 0}</span>
    </span>
  );
}

function reportFailure(action: Promise<void>) {
  action.catch((error) =>
    toast.error(ipcErrorMessage(error))
  );
}

function FileDetail({ file, onBack }: { file: WorkFile; onBack: () => void }) {
  const deleted = file.status === "deleted";
  const [view, setView] = useState<"preview" | "changes">(deleted ? "changes" : "preview");
  const showChanges = Boolean(file.patch) && (deleted || view === "changes");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 border-b border-black/6 px-2 py-2 dark:border-white/6">
        <Button aria-label="All files" onClick={onBack} size="icon-sm" title="All files" variant="ghost">
          <ArrowLeft className="size-4" />
        </Button>
        <span className="min-w-0 flex-1 truncate text-sm font-medium" title={file.path}>
          {file.name}
        </span>
        {!deleted && file.patch && (
          <div className="flex rounded-lg bg-black/5 p-0.5 text-xs dark:bg-white/6">
            {(["preview", "changes"] as const).map((option) => (
              <button
                aria-pressed={view === option}
                className={cn(
                  "cursor-pointer rounded-md px-2 py-1 capitalize",
                  view === option && "bg-white shadow-sm dark:bg-white/12"
                )}
                key={option}
                onClick={() => setView(option)}
                type="button"
              >
                {option}
              </button>
            ))}
          </div>
        )}
        {!deleted && (
          <>
            <Button
              aria-label="Open file"
              onClick={() => reportFailure(window.glass.openFile(file.path))}
              size="icon-sm"
              title="Open in its own app"
              variant="ghost"
            >
              <ExternalLink className="size-4" />
            </Button>
            <Button
              aria-label="Show in folder"
              onClick={() => reportFailure(window.glass.revealFile(file.path))}
              size="icon-sm"
              title="Show in folder"
              variant="ghost"
            >
              <FolderOpen className="size-4" />
            </Button>
          </>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {showChanges ? (
          <DiffView patch={file.patch ?? ""} />
        ) : deleted ? (
          <p className="p-6 text-center text-sm text-zinc-500">This file was deleted.</p>
        ) : (
          <FilePreview path={file.path} version={file} />
        )}
      </div>
    </div>
  );
}

export function WorkPanel({
  onClose,
  onEnableUndo,
  onSelect,
  selectedPath,
  work,
}: {
  onClose: () => void;
  onEnableUndo: () => void;
  onSelect: (path: string | null) => void;
  selectedPath: string | null;
  work: SessionWork | null;
}) {
  const files = work?.files ?? [];
  const selected = files.find((file) => file.path === selectedPath);

  useEffect(() => {
    if (selectedPath && work && !selected) onSelect(null);
  }, [onSelect, selected, selectedPath, work]);

  return (
    <aside
      aria-label="Files from this chat"
      className="flex w-[42%] min-w-[320px] max-w-[720px] shrink-0 flex-col border-l border-black/6 bg-[#fbf8f2] text-zinc-900 dark:border-white/6 dark:bg-[#131417] dark:text-zinc-100"
    >
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-black/6 pl-4 pr-2 dark:border-white/6">
        <h2 className="text-sm font-medium">Files</h2>
        <Button aria-label="Close files" onClick={onClose} size="icon-sm" title="Close" variant="ghost">
          <X className="size-4" />
        </Button>
      </div>

      {selected ? (
        <FileDetail file={selected} key={selected.path} onBack={() => onSelect(null)} />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {files.length === 0 && (
            <p className="px-6 py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
              Files that Glass makes or changes in this chat will show up here.
            </p>
          )}
          {files.map((file) => (
            <button
              className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-black/4 dark:hover:bg-white/4"
              key={file.path}
              onClick={() => onSelect(file.path)}
              type="button"
            >
              <FileIcon className="size-5 shrink-0 text-zinc-500" kind={file.kind} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{file.name}</span>
                <span className="block truncate text-xs text-zinc-500" title={file.path}>
                  {statusLabels[file.status]}
                  {file.size !== null && ` · ${formatFileSize(file.size)}`}
                  {file.relativePath !== file.name && ` · ${file.relativePath}`}
                </span>
              </span>
              <ChangeCount file={file} />
            </button>
          ))}
        </div>
      )}

      {work?.undo === "off" && !selected && (
        <div className="border-t border-black/6 p-4 text-xs text-zinc-600 dark:border-white/6 dark:text-zinc-400">
          <p>
            Undo is off for this folder because it isn't a git repository. Turning it on adds a
            hidden .git folder and covers changes from then on.
          </p>
          <Button className="mt-2" onClick={onEnableUndo} size="sm" variant="outline">
            Turn on undo
          </Button>
        </div>
      )}
    </aside>
  );
}
