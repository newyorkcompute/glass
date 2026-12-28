/**
 * Shortens paths inside the chat's folder. In a folder without git, opencode
 * writes them from the top of the disk and without the first slash, such as
 * "Users/sam/Trip/notes.txt". Only a path that starts at that folder changes.
 */
export function shortPaths(text: string, directory: string) {
  const folder = directory.replace(/^\/+|\/+$/g, "");
  if (!folder) return text;

  const name = folder.split("/").at(-1) ?? folder;
  const start = `(^|\\s)/?${folder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`;

  return text
    .replace(new RegExp(`${start}/`, "gm"), "$1")
    .replace(new RegExp(`${start}$`, "gm"), (_match, before: string) => `${before}${name}`);
}
