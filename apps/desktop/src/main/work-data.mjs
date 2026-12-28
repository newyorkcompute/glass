import path from "node:path";

const fileKinds = {
  markdown: ["md", "markdown", "mdx"],
  table: ["csv", "tsv"],
  image: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico", "avif"],
  pdf: ["pdf"],
  html: ["html", "htm"],
  audio: ["mp3", "wav", "ogg", "m4a", "flac"],
  video: ["mp4", "webm", "mov"],
  spreadsheet: ["xlsx", "xls", "ods", "numbers"],
  document: ["docx", "doc", "odt", "rtf", "pages"],
  slides: ["pptx", "ppt", "odp", "key"],
};

const kindByExtension = new Map(
  Object.entries(fileKinds).flatMap(([kind, extensions]) =>
    extensions.map((extension) => [extension, kind])
  )
);

function extensionOf(filePath) {
  return path.extname(filePath).slice(1).toLowerCase();
}

/** What a file is, for picking a preview. Unknown extensions are treated as text. */
export function fileKind(filePath) {
  return kindByExtension.get(extensionOf(filePath)) ?? "text";
}

/** Word, Excel and PowerPoint files that Glass can read. Older formats need their own app. */
export function isModernOffice(filePath) {
  return ["docx", "xlsx", "pptx"].includes(extensionOf(filePath));
}

/**
 * Whether it is safe to hand a file the agent wrote to the operating system.
 * Scripts and programs would run rather than open, so only known document
 * types qualify. Everything else is shown in its folder instead.
 */
export function canOpenExternally(filePath) {
  const extension = extensionOf(filePath);
  return kindByExtension.has(extension) || extension === "txt" || extension === "json";
}

const fileOrigin = "glass-file://local/";

/** The address a preview loads a file from. Links between files keep working. */
export function fileUrl(filePath, version) {
  const encoded = filePath.split(/[\\/]/).map(encodeURIComponent).join("/");
  return `${fileOrigin}${encoded.replace(/^\//, "")}?v=${version}`;
}

export function pathFromFileUrl(url, platform = process.platform) {
  const pathname = decodeURIComponent(new URL(url).pathname).replace(/^\/+/, "");
  return platform === "win32" ? pathname.replaceAll("/", "\\") : `/${pathname}`;
}

/** Messages that are still part of the chat, leaving out the ones that were undone. */
export function visibleMessages(messages, revert) {
  return revert?.messageID
    ? messages.filter((message) => message.info.id < revert.messageID)
    : messages;
}

function countLines(text) {
  return text ? text.replace(/\n$/, "").split("\n").length : 0;
}

/** File changes that a single finished tool call reports about itself. */
function changesFromTool(part) {
  if (part.type !== "tool" || part.state?.status !== "completed") {
    return [];
  }

  const { input = {}, metadata = {} } = part.state;

  if (part.tool === "write" && typeof input.filePath === "string") {
    return [
      {
        file: metadata.filepath ?? input.filePath,
        status: metadata.exists ? "modified" : "added",
        additions: metadata.exists ? undefined : countLines(input.content),
        deletions: metadata.exists ? undefined : 0,
      },
    ];
  }

  if (Array.isArray(metadata.files)) {
    return metadata.files
      .filter((file) => typeof (file.movePath ?? file.filePath) === "string")
      .map((file) => ({
        file: file.movePath ?? file.filePath,
        status:
          file.type === "add" ? "added" : file.type === "delete" ? "deleted" : "modified",
        additions: file.additions,
        deletions: file.deletions,
        patch: file.patch ?? file.diff,
      }));
  }

  if (typeof metadata.filediff?.file === "string") {
    return [{ ...metadata.filediff, status: "modified" }];
  }

  return [];
}

/**
 * Groups a chat into turns (one user message plus the replies to it) and lists
 * the files each turn changed.
 *
 * Opencode's own snapshots are the best source, because they also catch files
 * that commands changed. They only exist in git folders, so tool calls fill in
 * for other folders.
 */
export function collectTurns(messages, directory) {
  const turns = new Map();

  for (const { info, parts = [] } of messages) {
    if (info.role === "user") {
      turns.set(info.id, {
        messageID: info.id,
        assistantMessageIDs: [],
        root: directory,
        snapshot: info.summary?.diffs ?? [],
        reported: [],
        tracked: false,
      });
      continue;
    }

    const turn = turns.get(info.parentID);
    if (!turn) continue;

    turn.assistantMessageIDs.push(info.id);
    if (info.path?.root && info.path.root !== path.parse(info.path.root).root) {
      turn.root = info.path.root;
    }

    for (const part of parts) {
      turn.reported.push(...changesFromTool(part));
      if (part.type === "patch") turn.tracked = true;
    }
  }

  return [...turns.values()].map((turn) => {
    const files = new Map();
    const add = (change, base) => {
      const filePath = path.resolve(base, change.file);
      const previous = files.get(filePath);
      files.set(filePath, {
        path: filePath,
        name: path.basename(filePath),
        relativePath: displayPath(filePath, directory),
        kind: fileKind(filePath),
        status: previous?.status === "added" ? "added" : (change.status ?? "modified"),
        additions: change.additions,
        deletions: change.deletions,
        patch: change.patch,
      });
    };

    for (const change of turn.reported) add(change, directory);
    for (const change of turn.snapshot) {
      // The snapshot covers the whole turn, so it replaces what the tools said.
      files.delete(path.resolve(turn.root, change.file));
      add(change, turn.root);
    }

    return {
      messageID: turn.messageID,
      assistantMessageIDs: turn.assistantMessageIDs,
      canUndo: turn.tracked,
      files: [...files.values()],
    };
  });
}

function displayPath(filePath, directory) {
  const relative = path.relative(directory, filePath);
  return relative && !relative.startsWith("..") && !path.isAbsolute(relative)
    ? relative
    : filePath;
}

/** Every file the chat changed, most recently changed first. */
export function mergeTurnFiles(turns) {
  const files = new Map();

  for (const turn of turns) {
    for (const file of turn.files) {
      const previous = files.get(file.path);
      files.delete(file.path);
      files.set(file.path, {
        ...file,
        status:
          previous?.status === "added" && file.status === "modified" ? "added" : file.status,
      });
    }
  }

  return [...files.values()].reverse();
}
