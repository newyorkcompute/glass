import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";

import { MessageResponse } from "../../../components/ai-elements/message";
import { cn } from "@/lib/utils";
import { parsePatch, parseTable } from "@/lib/files";
import type { FilePreview as FilePreviewData } from "@/types";

function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">{children}</p>
  );
}

function TablePreview({ preview }: { preview: FilePreviewData }) {
  const { rows, truncated } = useMemo(
    () =>
      parseTable(preview.text ?? "", preview.name.toLowerCase().endsWith(".tsv") ? "\t" : ","),
    [preview]
  );
  const [header, ...body] = rows;

  if (!header) return <Notice>This file is empty.</Notice>;

  return (
    <div>
      <table className="w-max min-w-full border-collapse text-xs">
        <thead className="sticky top-0 bg-[#f3eee6] dark:bg-[#1f2025]">
          <tr>
            {header.map((cell, index) => (
              <th
                className="border-b border-black/8 px-3 py-2 text-left font-medium dark:border-white/8"
                key={index}
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, rowIndex) => (
            <tr className="border-b border-black/4 dark:border-white/4" key={rowIndex}>
              {row.map((cell, index) => (
                <td className="max-w-80 truncate px-3 py-1.5" key={index} title={cell}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {(truncated || preview.truncated) && (
        <Notice>Showing the first {rows.length.toLocaleString()} rows.</Notice>
      )}
    </div>
  );
}

function PreviewBody({ preview }: { preview: FilePreviewData }) {
  if (preview.unavailable) return <Notice>{preview.unavailable}</Notice>;

  switch (preview.kind) {
    case "markdown":
      return (
        <div className="p-5 text-sm">
          <MessageResponse>{preview.text ?? ""}</MessageResponse>
        </div>
      );
    case "table":
      return <TablePreview preview={preview} />;
    case "html":
      return (
        <iframe
          className="h-full w-full border-0 bg-white"
          sandbox="allow-scripts"
          src={preview.url}
          title={preview.name}
        />
      );
    case "pdf":
      return (
        <iframe className="h-full w-full border-0" src={preview.url} title={preview.name} />
      );
    case "image":
      return (
        <div className="flex h-full items-center justify-center p-4">
          <img
            alt={preview.name}
            className="max-h-full max-w-full object-contain"
            src={preview.url}
          />
        </div>
      );
    case "audio":
      return <audio className="w-full p-4" controls src={preview.url} />;
    case "video":
      return <video className="max-h-full w-full" controls src={preview.url} />;
    case "text":
      return (
        <pre className="whitespace-pre-wrap break-words p-4 font-mono text-xs leading-5">
          {preview.text || "This file is empty."}
        </pre>
      );
    default:
      return null;
  }
}

/** `version` changes when the file may have new contents, so the preview reloads. */
export function FilePreview({ path, version }: { path: string; version: unknown }) {
  const [preview, setPreview] = useState<FilePreviewData | null>(null);

  useEffect(() => {
    let current = true;
    window.glass
      .previewFile(path)
      .then((next) => current && setPreview(next))
      .catch(
        () =>
          current &&
          setPreview({
            path,
            name: path,
            kind: "text",
            size: 0,
            unavailable: "Glass couldn't read this file.",
          })
      );
    return () => {
      current = false;
    };
  }, [path, version]);

  if (preview?.path !== path) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="size-4 animate-spin text-zinc-400" />
      </div>
    );
  }

  return (
    <>
      <PreviewBody preview={preview} />
      {preview.truncated && preview.kind !== "table" && (
        <Notice>This is a large file, so only the start is shown.</Notice>
      )}
    </>
  );
}

export function DiffView({ patch }: { patch: string }) {
  const lines = useMemo(() => parsePatch(patch), [patch]);

  if (lines.length === 0) return <Notice>There are no text changes to show.</Notice>;

  return (
    <div className="py-2 font-mono text-xs leading-5">
      {lines.map((line, index) => (
        <div
          className={cn(
            "flex whitespace-pre-wrap break-words px-4",
            line.type === "added" && "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300",
            line.type === "removed" && "bg-red-500/10 text-red-800 dark:text-red-300",
            line.type === "gap" && "my-1 border-t border-dashed border-black/10 dark:border-white/10"
          )}
          key={index}
        >
          {line.type !== "gap" && (
            <>
              <span className="w-4 shrink-0 select-none opacity-60">
                {line.type === "added" ? "+" : line.type === "removed" ? "−" : ""}
              </span>
              <span className="min-w-0">{line.text}</span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
