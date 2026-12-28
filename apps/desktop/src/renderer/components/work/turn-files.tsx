import { RotateCcw, RotateCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { WorkTurn } from "@/types";
import { FileIcon } from "./file-icon";
import { ChangeCount } from "./work-panel";

const maxShown = 4;

/** The files one reply changed, shown under it. */
export function TurnFiles({
  disabled,
  isLatest,
  onOpen,
  onShowAll,
  onUndo,
  turn,
}: {
  disabled: boolean;
  isLatest: boolean;
  onOpen: (path: string) => void;
  onShowAll: () => void;
  onUndo: () => void;
  turn: WorkTurn;
}) {
  const hidden = turn.files.length - maxShown;

  return (
    <div className="w-full max-w-md rounded-2xl border border-black/8 bg-[#fffdf9] p-1.5 dark:border-white/8 dark:bg-[#1b1c20]">
      {turn.files.slice(0, maxShown).map((file) => (
        <button
          className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition hover:bg-black/4 dark:hover:bg-white/5"
          key={file.path}
          onClick={() => onOpen(file.path)}
          title={file.relativePath}
          type="button"
        >
          <FileIcon className="size-4 shrink-0 text-zinc-500" kind={file.kind} />
          <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
          <ChangeCount file={file} />
        </button>
      ))}
      {(hidden > 0 || turn.canUndo) && (
        <div className="flex items-center justify-between px-1 pt-1">
          {hidden > 0 ? (
            <Button onClick={onShowAll} size="sm" variant="ghost">
              {hidden} more
            </Button>
          ) : (
            <span />
          )}
          {turn.canUndo && (
            <Button
              disabled={disabled}
              onClick={onUndo}
              size="sm"
              title={
                isLatest
                  ? "Put these files back and take back this message"
                  : "Put files back to before this message, and take back everything after it"
              }
              variant="ghost"
            >
              <RotateCcw className="size-3.5" />
              {isLatest ? "Undo" : "Undo from here"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function UndoneNotice({ count, onRedo }: { count: number; onRedo: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-black/12 px-4 py-2.5 text-sm text-zinc-600 dark:border-white/12 dark:text-zinc-400">
      <span>
        {count === 1 ? "1 message was" : `${count} messages were`} undone and the files put back.
        Sending a new message makes this permanent.
      </span>
      <Button onClick={onRedo} size="sm" variant="ghost">
        <RotateCw className="size-3.5" />
        Restore
      </Button>
    </div>
  );
}
