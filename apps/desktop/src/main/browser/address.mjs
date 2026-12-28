// Adapted from OpenWork (MIT). See THIRD_PARTY_NOTICES.md.

/** Turns what someone typed in the address bar into a web address or a search. */
export function addressFromInput(input) {
  const value = String(input ?? "").trim();
  if (!value) throw new Error("Enter a search or website address.");
  if (/^(?:[/\\]|~[/\\]|[a-z]:[/\\])/i.test(value)) {
    throw new Error("Enter a website address instead of a file path.");
  }

  const host = value.split(/[/?#]/, 1)[0];
  const local = /^(?:localhost|127(?:\.\d+){3}|\[::1\])(?::\d+)?$/i.test(host);
  const hasPort = /^[^\s/:]+:\d+$/.test(host);
  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(value) && !hasPort;
  const looksLikeAddress =
    local || hasPort || hasScheme || (host && !/\s/.test(host) && host.includes("."));

  if (looksLikeAddress) {
    return webAddress(hasScheme ? value : `${local ? "http" : "https"}://${value}`);
  }

  const search = new URL("https://duckduckgo.com/");
  search.searchParams.set("q", value);
  return search.href;
}

export function isWebAddress(value) {
  return ["http:", "https:"].includes(URL.parse(value)?.protocol);
}

export function webAddress(value) {
  if (!isWebAddress(value)) throw new Error("Enter an HTTP or HTTPS website address.");
  return new URL(value).href;
}
