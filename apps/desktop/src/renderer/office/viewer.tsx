import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

import { OfficeSizeLimitError } from "./ooxml-package";

type Parsed<T> = { bytes: Uint8Array; data?: T; error?: unknown };

/** Reads an Office file once per set of bytes. `parse` must keep its identity. */
export function useOfficeFile<T>(bytes: Uint8Array, parse: (bytes: Uint8Array) => Promise<T>) {
  const [parsed, setParsed] = useState<Parsed<T> | null>(null);

  useEffect(() => {
    let current = true;
    parse(bytes).then(
      (data) => current && setParsed({ bytes, data }),
      (error) => current && setParsed({ bytes, error })
    );
    return () => {
      current = false;
    };
  }, [bytes, parse]);

  return parsed?.bytes === bytes ? parsed : null;
}

export function OfficeLoading() {
  return (
    <div className="flex h-full items-center justify-center">
      <Loader2 className="size-4 animate-spin text-zinc-400" />
    </div>
  );
}

export function OfficeMessage({ error }: { error?: unknown }) {
  return (
    <p className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400" role="status">
      {error instanceof OfficeSizeLimitError
        ? "This file is too large to preview. Open it in its own app."
        : error
          ? "Glass couldn't read this file. Try opening it in its own app."
          : "There is nothing to show in this file."}
    </p>
  );
}
