# Glass

Glass is an open-source AI workspace. Chat with any model, connect tools via
MCP, run pre-built skills, and turn useful work into automations — all from a
single desktop app.

> **Open source, local-first.** Premium features like team sharing, hosted
> runtimes, and managed integrations are planned for the future.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/chat-dark.png">
  <img alt="A chat in Glass that rewrote a pricing page, with the files it changed and an Undo button" src="docs/screenshots/chat-light.png">
</picture>

## What it does today

- **Multi-provider chat** — Bring your own API key for Anthropic, OpenAI or
  OpenRouter, or use any OpenAI-compatible endpoint, including local ones.
- **Local agent runtime** — Ships an embedded
  [opencode](https://opencode.ai) process that runs
  entirely on your machine.
- **Workspace-aware** — Switch between project directories; sessions are grouped
  by workspace with git branch context.
- **Tool permissions** — Three modes (Default, Auto-review, Full access) with an
  interactive approval dialog for non-readonly actions.
- **Connected tools** — Connect Gmail, Google Calendar, Google Drive, Slack,
  Notion, Linear or any MCP server from **Plugins**. Listed services can read
  without asking; anything that sends, changes or deletes asks first. Sign-ins
  stay in the main process and never reach the model or the agent.
- **Automations** — Run a prompt or a skill on a schedule, on your own computer,
  while Glass is open. Each one has its own limits on what it may do unattended, plus a run
  history and notifications.
- **Spending** — See what each chat and the month cost, by folder and model, and
  set a monthly limit that stops chats and automations.
- **Finished work** — Preview the files a chat made or changed, including Word,
  Excel and PowerPoint, review each
  change, and undo a message together with its file changes.
- **Shared browser** — Open websites beside the chat and let Glass read them, or
  click and type with your approval. It keeps its own sign-ins, apart from your
  usual browser, and never fills in passwords or card details.
- **Session management** — Create, rename, delete, and search sessions via a
  command palette (Cmd+K).
- **Keyboard-first** — Global shortcuts for new chat, focus prompt, stop
  generating, navigate history, settings, and more.
- **Secure secrets** — Each provider's API key is encrypted at rest via the OS
  keychain (macOS Keychain / Windows DPAPI / Linux libsecret). The agent never
  sees it: Glass adds the key to each request on its way to the provider.
- **Skills** — Save ways of doing a task and reuse them by typing `/`. Create,
  edit and import skills, turn a finished chat into one, or start from the five
  that come with Glass. They are plain `SKILL.md` files, shared with opencode
  and compatible tools.
- **Memory you control** — Glass remembers lasting facts about you and each
  project between chats. They are plain Markdown files on your computer that you
  can view, edit, delete or switch off from the Memory window. Each automation
  has its own switch for using memory, and can read it but not save to it.
- **Plan mode** — Toggle between a build agent and a planning agent.
- **Streaming UI** — Token-by-token rendering with markdown, reasoning blocks,
  tool call inspection, auto-scroll, and a stop button.

## Screenshots

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/automations-dark.png">
        <img alt="The Automations window, listing three scheduled automations and the result of the last run" src="docs/screenshots/automations-light.png">
      </picture>
      <br><strong>Automations</strong><br>Run a prompt or a skill on a schedule.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/plugins-dark.png">
        <img alt="The Plugins window, with Gmail, Google Calendar and Notion connected" src="docs/screenshots/plugins-light.png">
      </picture>
      <br><strong>Plugins</strong><br>Connect email, calendar, files and other tools.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/skills-dark.png">
        <img alt="The Skills window, listing personal, workspace and included skills" src="docs/screenshots/skills-light.png">
      </picture>
      <br><strong>Skills</strong><br>Save ways of doing a task and reuse them.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/memory-dark.png">
        <img alt="The Memory window, listing facts about the user and the current project" src="docs/screenshots/memory-light.png">
      </picture>
      <br><strong>Memory</strong><br>See, edit or delete what Glass remembers.
    </td>
  </tr>
</table>

The screenshots use sample data.

## Architecture

Local-first by default:

```text
Electron renderer  →  Electron main process  →  opencode (local)  →  MCP servers
```

The renderer never runs agents directly. The main process owns the opencode
lifecycle, local ports, logs, permission approvals, and encrypted credentials.

Longer term, the same runner contract can support a cloud runtime:

```text
Glass UI  →  Glass API  →  agent runner interface  →  local opencode or cloud agent
```

## Workspace layout

```text
apps/
  desktop/        Electron + React + Tailwind + shadcn/ui
```

`.claude/skills` holds design skills for agents working on this repository, from
[jakubkrehel/skills](https://github.com/jakubkrehel/skills).

Future shared libraries (`libs/core`, `libs/agents`, `libs/skills`, etc.) will
be added as the product grows.

## Getting started

```bash
npm install
npm run dev          # launch the Electron app in dev mode
```

On first launch, open **Settings** (Cmd+,) and add your model provider and API
key.

### Other commands

```bash
npm run build        # production build
npm test             # unit tests
npm run test:app     # build, then check that the desktop app opens
npm run typecheck    # TypeScript check
npm run check:desktop
```

## Connecting Google and Slack

Google and Slack only accept registered apps, and Glass does not ship with one
yet. The first time you connect either, Glass walks you through creating your
own: a Google OAuth client of type **Desktop app**, or a Slack app from a
prefilled link. Notion and Linear need no setup.

## Installers

```bash
npm run package --workspace=desktop   # installers for this computer, in apps/desktop/dist/release
```

Each system builds its own installer, because the bundled opencode program
differs: a `.dmg` on macOS, a setup `.exe` on Windows, and an AppImage and a
`.deb` on Linux. They include opencode, so nothing else needs installing.

To prepare a release, push a tag such as `v0.1.0`. The **Installers** workflow
builds every system's files, opens each packaged app to check it, and puts them
in a **draft** release for you to publish.

Without an Apple Developer certificate, macOS blocks the first launch of a
downloaded copy: open it once, then choose **Open Anyway** in **System Settings →
Privacy & Security**. Windows shows a similar warning, where you choose **More
info → Run anyway**. To sign the Mac app, add the repository secrets
`CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and
`APPLE_TEAM_ID`.

## Overriding the opencode binary

`apps/desktop` depends on `opencode-ai`, which installs the `opencode` binary
for the current platform. Set `GLASS_OPENCODE_BIN=/path/to/opencode` to use a
custom build.

## Contributing

Contributions are welcome! Please open an issue or pull request.

## License

[MIT](LICENSE)
