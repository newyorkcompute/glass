import { describe, expect, it } from "vitest";

import { memoryPermissions } from "./memory/server.mjs";
import {
  autoReviewAllowedPermissions,
  knownPermissions,
  normalizePermissionMode,
  permissionReplyForMode,
  permissionRulesForMode,
  readOnlyPermissions,
} from "./permissions.mjs";

const allowed = (mode) =>
  permissionRulesForMode(mode)
    .filter((rule) => rule.action === "allow")
    .map((rule) => rule.permission);

describe("permissionRulesForMode", () => {
  it.each(["default", "auto-review", "full-access"])(
    "covers every known permission in %s mode",
    (mode) => {
      expect(permissionRulesForMode(mode).map((rule) => rule.permission)).toEqual(
        knownPermissions
      );
    }
  );

  it("only allows reading, questions and memory by default", () => {
    expect(allowed("default").sort()).toEqual(
      [...readOnlyPermissions, "question", ...memoryPermissions].sort()
    );
  });

  it("never allows shell commands or outside folders in auto-review", () => {
    expect(allowed("auto-review").sort()).toEqual(
      [...autoReviewAllowedPermissions].sort()
    );
    expect(allowed("auto-review")).not.toContain("bash");
    expect(allowed("auto-review")).not.toContain("external_directory");
  });

  it("allows everything with full access", () => {
    expect(allowed("full-access")).toEqual(knownPermissions);
  });
});

describe("normalizePermissionMode", () => {
  it("falls back to the safest mode for unknown values", () => {
    for (const mode of [undefined, null, "", "root", "FULL-ACCESS"]) {
      expect(normalizePermissionMode(mode)).toBe("default");
    }
  });
});

describe("permissionReplyForMode", () => {
  it.each([
    ["default", "read", "always"],
    ["default", "question", "always"],
    ["default", "bash", null],
    ["auto-review", "edit", "once"],
    ["auto-review", "bash", null],
    ["full-access", "bash", "always"],
    ["unknown", "edit", null],
  ])("in %s mode answers %s with %s", (mode, permission, reply) => {
    expect(permissionReplyForMode(mode, { permission })).toBe(reply);
  });

  it("leaves a request that names no permission to the person", () => {
    expect(permissionReplyForMode("default", undefined)).toBeNull();
    expect(permissionReplyForMode("auto-review", {})).toBeNull();
  });
});
