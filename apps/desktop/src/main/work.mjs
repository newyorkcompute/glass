import { open, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { unwrap } from "./opencode-data.mjs";
import {
  canOpenExternally,
  collectTurns,
  fileKind,
  fileUrl,
  isModernOffice,
  mergeTurnFiles,
  pathFromFileUrl,
  visibleMessages,
} from "./work-data.mjs";

const maxTextBytes = 512 * 1024;
const textKinds = ["markdown", "table", "text"];
const maxOfficeBytes = 25 * 1024 * 1024;
const urlKinds = ["html", "image", "pdf", "audio", "video"];

// Pages the agent wrote may run scripts and load libraries, but can't reach
// Glass or send data with requests of their own.
const pagePolicy = [
  "sandbox allow-scripts",
  "default-src glass-file: https: data: blob: 'unsafe-inline' 'unsafe-eval'",
  "connect-src glass-file: data: blob:",
  "form-action 'none'",
].join("; ");

async function fileInfo(filePath) {
  try {
    const info = await stat(filePath);
    return info.isFile() ? { size: info.size, version: Math.round(info.mtimeMs) } : null;
  } catch {
    return null;
  }
}

async function readStart(filePath, length) {
  const file = await open(filePath, "r");
  try {
    const buffer = Buffer.alloc(length);
    let offset = 0;
    while (offset < length) {
      const { bytesRead } = await file.read(buffer, offset, length - offset, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    return buffer.subarray(0, offset);
  } finally {
    await file.close();
  }
}

/** Finished work in a chat: the files it changed, their previews, and undo. */
export function createWork({ getClient, getDirectory, isGitRepo, hasWorkspace, shell, fetchFile }) {
  // The renderer may only read or open files that a chat really changed.
  const knownFiles = new Set();

  function requireKnownFile(filePath) {
    const resolved = path.resolve(String(filePath ?? ""));
    if (!knownFiles.has(resolved)) {
      throw new Error("That file is not part of this chat's work.");
    }
    return resolved;
  }

  async function get(sessionID) {
    const client = await getClient();
    const directory = getDirectory();
    const [session, messages, tracked] = await Promise.all([
      client.session.get({ sessionID, directory }).then((r) => unwrap(r, "Loading session")),
      client.session.messages({ sessionID, directory }).then((r) => unwrap(r, "Loading messages")),
      isGitRepo(directory),
    ]);
    const visible = visibleMessages(messages, session.revert);
    const turns = collectTurns(visible, directory);
    const files = [];

    for (const file of mergeTurnFiles(turns)) {
      const size = (await fileInfo(file.path))?.size ?? null;
      if (size === null && file.status === "added") continue;
      knownFiles.add(file.path);
      files.push({ ...file, size, status: size === null ? "deleted" : file.status });
    }

    const present = new Set(files.map((file) => file.path));

    return {
      sessionID,
      files,
      turns: turns
        .map((turn) => ({ ...turn, files: turn.files.filter((file) => present.has(file.path)) }))
        .filter((turn) => turn.files.length > 0),
      undoneMessages: messages
        .slice(visible.length)
        .filter((message) => message.info.role === "user").length,
      undo: tracked ? "ready" : hasWorkspace() ? "off" : "unavailable",
    };
  }

  async function preview(filePath) {
    const resolved = requireKnownFile(filePath);
    const info = await fileInfo(resolved);
    const kind = fileKind(resolved);
    const base = { path: resolved, name: path.basename(resolved), kind, size: info?.size ?? 0 };

    if (!info) {
      return { ...base, unavailable: "This file no longer exists." };
    }

    if (textKinds.includes(kind)) {
      const bytes = await readStart(resolved, Math.min(info.size, maxTextBytes));
      if (bytes.subarray(0, 8000).includes(0)) {
        return { ...base, unavailable: "Glass can't preview this type of file." };
      }
      return { ...base, text: bytes.toString("utf-8"), truncated: info.size > maxTextBytes };
    }

    if (urlKinds.includes(kind)) {
      return { ...base, url: fileUrl(resolved, info.version) };
    }

    if (!isModernOffice(resolved)) {
      return {
        ...base,
        unavailable: "Glass can't preview this type of file. Open it in its own app.",
      };
    }

    if (info.size > maxOfficeBytes) {
      return { ...base, unavailable: "This file is too large to preview. Open it in its own app." };
    }

    return { ...base, bytes: new Uint8Array(await readStart(resolved, info.size)) };
  }

  /** Serves glass-file: addresses to previews. */
  async function serve(request) {
    let filePath;
    try {
      filePath = requireKnownFile(pathFromFileUrl(request.url));
    } catch {
      return new Response("Not found", { status: 404 });
    }

    const response = await fetchFile(pathToFileURL(filePath).href, { headers: request.headers });
    const headers = new Headers(response.headers);
    if (["html", "image"].includes(fileKind(filePath))) {
      headers.set("Content-Security-Policy", pagePolicy);
    }
    return new Response(response.body, { status: response.status, headers });
  }

  async function openFile(filePath) {
    const resolved = requireKnownFile(filePath);
    if (!canOpenExternally(resolved)) {
      shell.showItemInFolder(resolved);
      return;
    }
    const error = await shell.openPath(resolved);
    if (error) throw new Error(error);
  }

  function revealFile(filePath) {
    shell.showItemInFolder(requireKnownFile(filePath));
  }

  /** Puts files back to how they were before a message, and hides it and everything after. */
  async function undo({ sessionID, messageID } = {}) {
    const client = await getClient();
    const directory = getDirectory();
    const message = unwrap(
      await client.session.message({ sessionID, messageID, directory }),
      "Loading message"
    );
    unwrap(await client.session.revert({ sessionID, messageID, directory }), "Undoing changes");

    return {
      text: message.parts
        .filter((part) => part.type === "text" && !part.synthetic && !part.ignored)
        .map((part) => part.text)
        .join("\n"),
    };
  }

  async function redo(sessionID) {
    const client = await getClient();
    unwrap(
      await client.session.unrevert({ sessionID, directory: getDirectory() }),
      "Restoring changes"
    );
  }

  /** Undo relies on git, so this starts a git repository in the workspace folder. */
  async function enableUndo() {
    if (!hasWorkspace()) {
      throw new Error("Choose a workspace folder first.");
    }
    const client = await getClient();
    unwrap(await client.project.initGit({ directory: getDirectory() }), "Turning on undo");
  }

  return { get, preview, serve, openFile, revealFile, undo, redo, enableUndo };
}
