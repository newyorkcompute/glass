import { memoryPermissions } from "../memory/server.mjs";

// Nobody is there to answer a prompt during a scheduled run, so every rule is
// "allow" or "deny", never "ask". opencode applies the last rule that matches.

const readOnly = [
  "read",
  "list",
  "glob",
  "grep",
  "lsp",
  "webfetch",
  "websearch",
  "skill",
  "todowrite",
];

export const accessLevels = ["read-only", "edit-files", "full-access"];

function rule(permission, action, pattern = "*") {
  return { permission, pattern, action };
}

export function permissionRulesForAccess(access) {
  if (access === "full-access") {
    return [
      rule("*", "allow"),
      rule("question", "deny"),
      // Stops a run that keeps repeating the same tool call.
      rule("doom_loop", "deny"),
      // A page or file read in the run could plant a memory with nobody there to notice.
      ...memoryPermissions.map((permission) => rule(permission, "deny")),
    ];
  }

  const allowed = access === "edit-files" ? [...readOnly, "edit"] : readOnly;

  // Denying everything first also covers commands, subagents, files outside
  // the folder, and tools from connected MCP servers.
  return [
    rule("*", "deny"),
    ...allowed.map((permission) => rule(permission, "allow")),
    rule("read", "deny", "*.env"),
    rule("read", "deny", "*.env.*"),
    rule("read", "allow", "*.env.example"),
  ];
}
