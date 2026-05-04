# Glass

Glass is an AI workspace where employees can chat with company data, run
pre-built skills, and turn useful work into automations.

## Architecture

The first prototype is local-first:

```text
apps/desktop -> Electron main process -> opencode -> configured MCP servers
```

The renderer should not run agents directly. Electron's main process owns
opencode process lifecycle, local ports, logs, approvals, credentials, and
future extraction into a local API.

Longer term, the same runner contract can support a cloud runtime such as
AgentCore:

```text
Glass UI -> Glass API -> agent runner interface -> local opencode or cloud agent
```

## Workspace

This repo uses npm workspaces and Nx.

```text
apps/
  desktop/   Electron + React + shadcn UI that starts opencode locally

libs/
  core/      Future product/domain logic
  agents/    Future opencode runner abstraction
  skills/    Future workflow and skill definitions
  mcp/       Future MCP registry/config/types
  shared/    Future shared TypeScript types and utilities
  ui/        Future shared UI components
```

## Commands

```bash
npm install
npm run dev
npm run check:desktop
npm run typecheck:desktop
npm run build:desktop
npm run build
npm run typecheck
```

`apps/desktop` depends on `opencode-ai`, which installs the `opencode` binary
for the current platform. Set `GLASS_OPENCODE_BIN=/path/to/opencode` to override
the binary used by the desktop app.