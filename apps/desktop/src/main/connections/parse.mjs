const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function slugify(name) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 20)
      .replace(/^-+|-+$/g, "") || "custom"
  );
}

export function parseServerUrl(value) {
  let url;
  try {
    url = new URL(String(value ?? "").trim());
  } catch {
    throw new Error("Enter the server's full address, starting with https://.");
  }
  const local = url.protocol === "http:" && loopbackHosts.has(url.hostname);
  if (url.protocol !== "https:" && !local) {
    throw new Error("The address must start with https://, unless it is on this computer.");
  }
  if (url.username || url.password) {
    throw new Error("Leave the password out of the address and use the token field.");
  }
  return url.toString();
}

/** Splits a command line into words. Quotes group words; nothing is expanded. */
export function parseCommand(value) {
  const words = [];
  let word = null;
  let quote = null;

  for (const character of String(value ?? "").trim()) {
    if (quote) {
      if (character === quote) quote = null;
      else word += character;
    } else if (character === '"' || character === "'") {
      quote = character;
      word ??= "";
    } else if (/\s/.test(character)) {
      if (word !== null) words.push(word);
      word = null;
    } else {
      word = (word ?? "") + character;
    }
  }

  if (quote) throw new Error("The command has a quote that is never closed.");
  if (word !== null) words.push(word);
  if (!words[0]) throw new Error("Enter the command that starts the server.");
  return words;
}

export function parseEnvironment(value) {
  const environment = {};
  for (const rawLine of String(value ?? "").split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (!match) throw new Error("Write each environment variable as NAME=value, one per line.");
    environment[match[1]] = match[2];
  }
  return environment;
}
