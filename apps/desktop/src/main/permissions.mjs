import { memoryPermissions } from "./memory/server.mjs";

export const knownPermissions = [
  "read",
  "list",
  "glob",
  "grep",
  "lsp",
  "edit",
  "bash",
  "task",
  "external_directory",
  "todowrite",
  "question",
  "webfetch",
  "websearch",
  "doom_loop",
  "skill",
  ...memoryPermissions,
];

export const readOnlyPermissions = ["read", "list", "glob", "grep", "lsp", "skill"];

// The agent asking a question is itself the request for the person's input.
// Memory changes are shown in a notification instead, where they can be undone.
const defaultAllowedPermissions = [...readOnlyPermissions, "question", ...memoryPermissions];

export const autoReviewAllowedPermissions = [
  ...defaultAllowedPermissions,
  "edit",
  "todowrite",
  "webfetch",
  "websearch",
];

function permissionRule(permission, action) {
  return {
    permission,
    pattern: "*",
    action,
  };
}

export function normalizePermissionMode(mode) {
  if (mode === "auto-review" || mode === "full-access") {
    return mode;
  }

  return "default";
}

export function permissionRulesForMode(mode) {
  const normalizedMode = normalizePermissionMode(mode);

  if (normalizedMode === "full-access") {
    return knownPermissions.map((permission) => permissionRule(permission, "allow"));
  }

  if (normalizedMode === "auto-review") {
    return knownPermissions.map((permission) =>
      permissionRule(
        permission,
        autoReviewAllowedPermissions.includes(permission) ? "allow" : "ask"
      )
    );
  }

  return knownPermissions.map((permission) =>
    permissionRule(
      permission,
      defaultAllowedPermissions.includes(permission) ? "allow" : "ask"
    )
  );
}

/** Returns the reply a mode gives by itself, or null when the person must decide. */
export function permissionReplyForMode(mode, request) {
  const normalizedMode = normalizePermissionMode(mode);
  const permission = request?.permission;

  if (normalizedMode === "full-access") {
    return "always";
  }

  if (normalizedMode === "auto-review") {
    return autoReviewAllowedPermissions.includes(permission) ? "once" : null;
  }

  return defaultAllowedPermissions.includes(permission) ? "always" : null;
}
