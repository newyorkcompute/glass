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
    <span className="shrink-0 font-mono text-xs tabular-nums">
      <span className="text-success">+{file.additions ?? 0}</span>{" "}
      <span className="text-destructive">−{file.deletions ?? 0}</span>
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
      <div className="flex items-center gap-1 border-b px-2 py-2">
        <Button aria-label="All files" onClick={onBack} size="icon-sm" title="All files" variant="ghost">
          <ArrowLeft className="size-4" />
        </Button>
        <span className="min-w-0 flex-1 truncate text-sm font-medium" title={file.path}>
          {file.name}
        </span>
        {!deleted && file.patch && (
          <div className="flex rounded-lg bg-muted p-0.5 text-xs font-medium">
            {(["preview", "changes"] as const).map((option) => (
              <button
                aria-pressed={view === option}
                className={cn(
                  "cursor-pointer rounded-md px-2.5 py-1 text-muted-foreground capitalize",
                  view === option && "bg-background text-foreground shadow-sm"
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
          <p className="p-6 text-center text-sm text-muted-foreground">This file was deleted.</p>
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
      className="flex w-[42%] max-w-180 min-w-80 shrink-0 flex-col border-l bg-background"
    >
      <div className="flex h-14 shrink-0 items-center justify-between border-b pl-4 pr-2">
        <h2 className="text-sm font-semibold">Files</h2>
        <Button aria-label="Close files" onClick={onClose} size="icon-sm" title="Close" variant="ghost">
          <X className="size-4" />
        </Button>
      </div>

      {selected ? (
        <FileDetail file={selected} key={selected.path} onBack={() => onSelect(null)} />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {files.length === 0 && (
            <p className="px-6 py-10 text-center text-sm text-muted-foreground">
              Files that Glass makes or changes in this chat will show up here.
            </p>
          )}
          {files.map((file) => (
            <button
              className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-hover"
              key={file.path}
              onClick={() => onSelect(file.path)}
              type="button"
            >
              <FileIcon className="size-4 shrink-0 text-muted-foreground" kind={file.kind} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{file.name}</span>
                <span className="block truncate text-xs text-muted-foreground" title={file.path}>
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
        <div className="border-t p-4 text-xs text-muted-foreground">
          <p>
            Undo is off for this folder because it isn’t a git repository. Turning it on adds a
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
