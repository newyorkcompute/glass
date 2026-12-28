/** Parses CSV or TSV text, including quoted fields that contain separators or line breaks. */
export function parseTable(text: string, separator: string, maxRows = 1000) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let truncated = false;
  const source = text.replace(/^\uFEFF/, "");

  const endRow = () => {
    row.push(field);
    rows.push(row);
    row = [];
    field = "";
  };

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];

    if (quoted) {
      if (character !== '"') {
        field += character;
      } else if (source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = false;
      }
      continue;
    }

    if (character === '"' && field === "") {
      quoted = true;
    } else if (character === separator) {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && source[index + 1] === "\n") index += 1;
      endRow();
      if (rows.length >= maxRows) {
        truncated = index + 1 < source.length;
        return { rows, truncated };
      }
    } else {
      field += character;
    }
  }

  if (field !== "" || row.length > 0) endRow();

  return { rows, truncated };
}

export type DiffLine = {
  type: "added" | "removed" | "context" | "gap";
  text: string;
};

/** Turns a unified diff into the lines worth showing, without its file headers. */
export function parsePatch(patch: string): DiffLine[] {
  const lines: DiffLine[] = [];
  let inHunk = false;

  for (const line of patch.replace(/\n$/, "").split("\n")) {
    if (line.startsWith("@@")) {
      if (lines.length > 0) lines.push({ type: "gap", text: "" });
      inHunk = true;
    } else if (!inHunk || line.startsWith("\\")) {
      continue;
    } else if (line.startsWith("+")) {
      lines.push({ type: "added", text: line.slice(1) });
    } else if (line.startsWith("-")) {
      lines.push({ type: "removed", text: line.slice(1) });
    } else {
      lines.push({ type: "context", text: line.slice(1) });
    }
  }

  return lines;
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
