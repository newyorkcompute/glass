import path from "node:path";

import { memoryPermissions } from "../memory/server.mjs";

// Nobody is there to answer a prompt during a scheduled run, so every rule is
// "allow" or "deny", never "ask". opencode applies the last rule that matches.

const readFiles = ["read", "list", "glob", "grep", "lsp", "skill", "todowrite"];
const readWeb = ["webfetch", "websearch"];

const allowedByAccess = {
  "read-only": [...readFiles, ...readWeb],
  // Without the web, instructions hidden in an email or message can't make a run
  // send what it read to someone's site.
  "read-connected": readFiles,
  "edit-files": [...readFiles, ...readWeb, "edit"],
};

export const accessLevels = [...Object.keys(allowedByAccess), "full-access"];

function rule(permission, action, pattern = "*") {
  return { permission, pattern, action };
}

/**
 * Matches the memory files however opencode writes their path: in full, or
 * relative to the project or home folder.
 */
export function memoryFilesPattern(memoryDirectory, homeDirectory) {
  const relative = path.relative(homeDirectory, memoryDirectory);
  const outsideHome = relative.startsWith("..") || path.isAbsolute(relative);
  const location = (outsideHome ? memoryDirectory : relative).replaceAll("\\", "/");
  return `*${location.replace(/^\/+/, "")}/*`;
}

/**
 * `connectedReadTools` are connected tools that only read. `protectedFiles` is
 * a pattern for files that a run may not edit at any level.
 */
export function permissionRulesForAccess(
  access,
  { connectedReadTools = [], protectedFiles } = {}
) {
  const protection = protectedFiles ? [rule("edit", "deny", protectedFiles)] : [];

  if (access === "full-access") {
    return [
      rule("*", "allow"),
      rule("question", "deny"),
      // Stops a run that keeps repeating the same tool call.
      rule("doom_loop", "deny"),
      // A page or file read in the run could plant a memory with nobody there to notice.
      ...memoryPermissions.map((permission) => rule(permission, "deny")),
      ...protection,
    ];
  }

  const allowed = [
    ...allowedByAccess[access],
    ...(access === "read-connected" ? connectedReadTools : []),
  ];

  // Denying everything first also covers commands, subagents, files outside
  // the folder, and any other tool from a connected service.
  return [
    rule("*", "deny"),
    ...allowed.map((permission) => rule(permission, "allow")),
    rule("read", "deny", "*.env"),
    rule("read", "deny", "*.env.*"),
    rule("read", "allow", "*.env.example"),
    ...protection,
  ];
}
