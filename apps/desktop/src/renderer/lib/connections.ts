import type { Connection } from "@/types";

const TOOL_PREFIX = "glass_";

export const connectionStatusLabels: Record<Connection["status"], string> = {
  off: "Off",
  connecting: "Connecting",
  "signing-in": "Waiting for sign-in",
  "needs-sign-in": "Sign in needed",
  connected: "Connected",
  failed: "Not working",
};

/** Electron puts its own prefix in front of messages from the main process. */
export function readableError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, "");
}

/** Turns "glass_gmail_send_message" into the service and the tool's own title. */
export function describeConnectedTool(permission: string, connections: Connection[]) {
  if (!permission.startsWith(TOOL_PREFIX)) return null;
  const exposedName = permission.slice(TOOL_PREFIX.length);

  for (const connection of connections) {
    const tool = connection.tools.find((item) => item.exposedName === exposedName);
    if (tool) return { service: connection.name, title: tool.title };
  }
  return null;
}
