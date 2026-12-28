// Services Glass knows how to connect to. The list format and the Notion and
// Linear entries are adapted from OpenWork (https://github.com/different-ai/openwork),
// MIT License, Copyright (c) 2026 Different AI. See THIRD_PARTY_NOTICES.md.

export const OAUTH_CALLBACK_PORT = 19877;
export const OAUTH_REDIRECT_URL = `http://localhost:${OAUTH_CALLBACK_PORT}/oauth/callback`;

const googleScope = (names) =>
  names.map((name) => `https://www.googleapis.com/auth/${name}`).join(" ");

const slackScopes = [
  "search:read.public",
  "search:read.private",
  "search:read.mpim",
  "search:read.im",
  "search:read.files",
  "search:read.users",
  "channels:history",
  "groups:history",
  "mpim:history",
  "im:history",
  "users:read",
  "chat:write",
];

const slackManifest = {
  display_information: { name: "Glass" },
  oauth_config: {
    redirect_urls: [OAUTH_REDIRECT_URL],
    scopes: { user: slackScopes },
    pkce_enabled: true,
  },
};

// Google and Slack do not let apps register themselves, so each needs an app
// that the user (or their company) creates once. Every Google service shares one.
export const oauthApps = {
  google: {
    name: "Google",
    needsSecret: true,
    steps: [
      {
        text: "Create or pick a Google Cloud project, then turn on the Gmail, Calendar and Drive APIs and their MCP services.",
        label: "Open Google's setup guide",
        url: "https://developers.google.com/workspace/guides/configure-mcp-servers",
      },
      {
        text: "Set up the consent screen. If it is External, add your own address as a test user.",
        label: "Open consent screen",
        url: "https://console.cloud.google.com/auth/overview",
      },
      {
        text: "Create an OAuth client with the type Desktop app, then paste its ID and secret here.",
        label: "Open OAuth clients",
        url: "https://console.cloud.google.com/auth/clients",
      },
    ],
  },
  slack: {
    name: "Slack",
    needsSecret: false,
    steps: [
      {
        text: "Create a Slack app in your workspace. The link fills in the settings Glass needs. Some workspaces ask an admin to approve it.",
        label: "Create Slack app",
        url: `https://api.slack.com/apps?new_app=1&manifest_json=${encodeURIComponent(
          JSON.stringify(slackManifest)
        )}`,
      },
      {
        text: "On the app's Basic Information page, copy the Client ID and paste it here.",
        label: "Open your Slack apps",
        url: "https://api.slack.com/apps",
      },
    ],
  },
};

const googleAuthParams = { access_type: "offline", prompt: "consent" };

export const catalog = [
  {
    id: "gmail",
    name: "Gmail",
    category: "email",
    description: "Search and read email, and draft or send replies",
    url: "https://gmailmcp.googleapis.com/mcp/v1",
    oauthApp: "google",
    scope: googleScope(["gmail.readonly", "gmail.compose", "gmail.modify"]),
    authParams: googleAuthParams,
    // These need a Gmail settings permission that Glass does not request.
    hiddenTools: ["create_filter", "list_filters"],
  },
  {
    id: "calendar",
    name: "Google Calendar",
    category: "calendar",
    description: "See your schedule, find free times and manage events",
    url: "https://calendarmcp.googleapis.com/mcp/v1",
    oauthApp: "google",
    scope: googleScope([
      "calendar.calendarlist.readonly",
      "calendar.events.freebusy",
      "calendar.events.readonly",
      "calendar.events",
    ]),
    authParams: googleAuthParams,
  },
  {
    id: "drive",
    name: "Google Drive",
    category: "files",
    description: "Find and read documents, and create new files",
    url: "https://drivemcp.googleapis.com/mcp/v1",
    oauthApp: "google",
    scope: googleScope(["drive.readonly", "drive.file"]),
    authParams: googleAuthParams,
  },
  {
    id: "slack",
    name: "Slack",
    category: "messaging",
    description: "Search conversations, read threads and send messages",
    url: "https://mcp.slack.com/mcp",
    oauthApp: "slack",
    scope: slackScopes.join(" "),
  },
  {
    id: "notion",
    name: "Notion",
    category: "other",
    description: "Search, read and edit pages and databases",
    url: "https://mcp.notion.com/mcp",
  },
  {
    id: "linear",
    name: "Linear",
    category: "other",
    description: "Find, create and update issues and projects",
    url: "https://mcp.linear.app/mcp",
  },
];

export function getCatalogEntry(id) {
  return catalog.find((entry) => entry.id === id) ?? null;
}
