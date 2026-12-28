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
    <div className="mt-2 w-full max-w-md rounded-xl border border-transparent bg-card p-1 shadow-raised">
      {turn.files.slice(0, maxShown).map((file) => (
        <button
          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-hover"
          key={file.path}
          onClick={() => onOpen(file.path)}
          title={file.relativePath}
          type="button"
        >
          <FileIcon className="size-4 shrink-0 text-muted-foreground" kind={file.kind} />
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
    <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-input py-1.5 pr-2 pl-4 text-sm text-muted-foreground">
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
