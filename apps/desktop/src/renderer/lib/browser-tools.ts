const titles: Record<string, string> = {
  open: "Open a web page",
  read: "Read the open page",
  click: "Click on the open page",
  fill: "Fill in a field on the open page",
  back: "Go back to the previous page",
};

const prefix = "glass-browser_";

/** A plain name for a browser tool, or undefined for any other tool. */
export function browserToolTitle(tool: string) {
  return tool.startsWith(prefix) ? titles[tool.slice(prefix.length)] : undefined;
}

/** Describes a browser action for its approval, or null for any other tool. */
export function describeBrowserTool(
  permission: string,
  toolInput: string | undefined,
  pageUrl: string
) {
  const title = browserToolTitle(permission);
  if (!title) return null;

  let input: { url?: unknown; name?: unknown; text?: unknown; submit?: unknown } = {};
  try {
    input = JSON.parse(toolInput ?? "{}") ?? {};
  } catch {
    // Show the title alone.
  }

  const details = [
    input.url !== undefined ? String(input.url) : pageUrl && `Page: ${pageUrl}`,
    input.name !== undefined && `Item: ${input.name}`,
    input.text !== undefined && `Text: ${input.text}`,
    input.submit === true && "Then presses Enter",
  ];

  return { service: "Browser", title, details: details.filter(Boolean).join("\n") };
}
