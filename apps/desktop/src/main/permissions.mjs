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
];

export const readOnlyPermissions = ["read", "list", "glob", "grep", "lsp"];

export const autoReviewAllowedPermissions = [
  ...readOnlyPermissions,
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
      readOnlyPermissions.includes(permission) ? "allow" : "ask"
    )
  );
}

export function permissionReplyForMode(mode, request) {
  const normalizedMode = normalizePermissionMode(mode);
  const permission = request?.permission;

  if (normalizedMode === "full-access") {
    return "always";
  }

  if (normalizedMode === "auto-review") {
    return autoReviewAllowedPermissions.includes(permission) ? "once" : "reject";
  }

  return readOnlyPermissions.includes(permission) ? "always" : "reject";
}
