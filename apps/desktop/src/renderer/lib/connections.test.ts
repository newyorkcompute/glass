import { describe, expect, it } from "vitest";

import type { Connection } from "@/types";
import { describeConnectedTool, readableError } from "./connections";

const gmail = {
  name: "Gmail",
  tools: [
    { name: "send_message", title: "Send email", exposedName: "gmail_send_message", readOnly: false },
  ],
} as Connection;

describe("describeConnectedTool", () => {
  it("names the service and the action", () => {
    expect(describeConnectedTool("glass_gmail_send_message", [gmail])).toEqual({
      service: "Gmail",
      title: "Send email",
    });
  });

  it("leaves built-in and unknown permissions alone", () => {
    expect(describeConnectedTool("bash", [gmail])).toBeNull();
    expect(describeConnectedTool("glass_other_tool", [gmail])).toBeNull();
  });
});

describe("readableError", () => {
  it("drops the prefix Electron adds", () => {
    const error = new Error(
      "Error invoking remote method 'connections:run': Error: Paste the client ID."
    );
    expect(readableError(error)).toBe("Paste the client ID.");
  });
});
