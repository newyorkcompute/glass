import { stat } from "node:fs/promises";

const limit = 8;

export function addRecent(paths, workspacePath) {
  return [workspacePath, ...paths.filter((path) => path !== workspacePath)].slice(0, limit);
}

/** Reads saved folders, leaving out any that are gone. */
export async function parseWorkspaces(text) {
  let saved;

  try {
    saved = JSON.parse(text);
  } catch {
    return null;
  }

  const paths = Array.isArray(saved?.recent)
    ? saved.recent.filter((path) => typeof path === "string")
    : [];
  const exists = await Promise.all(
    paths.map((path) =>
      stat(path).then(
        (info) => info.isDirectory(),
        () => false
      )
    )
  );
  const recent = paths.filter((_path, index) => exists[index]).slice(0, limit);

  return { recent, active: recent.includes(saved?.active) ? saved.active : null };
}
