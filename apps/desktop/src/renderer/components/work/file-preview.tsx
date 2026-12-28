import type { ReactNode } from "react";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";

import { MessageResponse } from "../../../components/ai-elements/message";
import { cn } from "@/lib/utils";
import { parsePatch, parseTable } from "@/lib/files";
import type { FilePreview as FilePreviewData } from "@/types";
import { DataTable } from "./data-table";

const DocxPreview = lazy(() =>
  import("@/office/docx-preview").then((module) => ({ default: module.DocxPreview }))
);
const PptxPreview = lazy(() =>
  import("@/office/pptx-preview").then((module) => ({ default: module.PptxPreview }))
);
const XlsxPreview = lazy(() =>
  import("@/office/xlsx-preview").then((module) => ({ default: module.XlsxPreview }))
);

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

  return <DataTable rows={rows} truncated={truncated || Boolean(preview.truncated)} />;
}

function OfficePreview({ preview }: { preview: FilePreviewData }) {
  const { bytes } = preview;
  if (!bytes) return null;

  return (
    <Suspense fallback={null}>
      {preview.kind === "document" && <DocxPreview bytes={bytes} />}
      {preview.kind === "slides" && <PptxPreview bytes={bytes} />}
      {preview.kind === "spreadsheet" && <XlsxPreview bytes={bytes} />}
    </Suspense>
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
      return <OfficePreview preview={preview} />;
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
