// These functions run inside web pages, in a separate JavaScript world that the
// page's own scripts can't see. Each one is sent as text, so it can only use
// what is inside it and `helpers`, which is installed first.

function installHelpers() {
  if (globalThis.glass) return;

  const interactive = [
    "a[href]",
    "button",
    "input:not([type=hidden])",
    "textarea",
    "select",
    "summary",
    "[contenteditable='']",
    "[contenteditable=true]",
    ...[
      "button",
      "link",
      "checkbox",
      "radio",
      "tab",
      "menuitem",
      "option",
      "combobox",
      "switch",
      "textbox",
    ].map((role) => `[role=${role}]`),
  ].join(",");
  const tidy = (text) => (text ?? "").replace(/\s+/g, " ").trim();

  function label(element) {
    const labelledBy = (element.getAttribute("aria-labelledby") ?? "")
      .split(/\s+/)
      .map((id) => id && document.getElementById(id)?.textContent)
      .join(" ");
    const candidates = [
      element.getAttribute("aria-label"),
      labelledBy,
      element.labels?.[0]?.textContent,
      ["submit", "button", "reset"].includes(element.type) ? element.value : "",
      element.matches("select, input, textarea") ? "" : element.innerText,
      element.placeholder,
      element.title,
      element.querySelector?.("img[alt]")?.alt,
      element.name,
    ];
    return tidy(candidates.find((text) => tidy(text))).slice(0, 120);
  }

  function isSecret(element) {
    return (
      element.type === "password" ||
      /password|one-time-code|^cc-/.test(element.getAttribute("autocomplete") ?? "")
    );
  }

  function describe(element) {
    const tag = element.tagName.toLowerCase();
    const kind =
      element.getAttribute("role") ??
      { a: "link", select: "list", textarea: "text box", summary: "button" }[tag] ??
      (tag === "input"
        ? { checkbox: "checkbox", radio: "radio", submit: "button", button: "button" }[
            element.type
          ] ?? "text box"
        : tag === "button"
          ? "button"
          : "text box");
    const notes = [];
    if (isSecret(element)) notes.push("private, only the person can fill this in");
    else if (["checkbox", "radio"].includes(element.type)) notes.push(element.checked ? "on" : "off");
    else if (tag === "select") notes.push(`selected: ${tidy(element.selectedOptions[0]?.text)}`);
    else if (kind === "text box" && element.value) notes.push(`value: ${tidy(element.value).slice(0, 200)}`);
    if (element.disabled) notes.push("disabled");
    return `${kind} "${label(element)}"${notes.length ? ` (${notes.join(", ")})` : ""}`;
  }

  globalThis.glass = { interactive, tidy, label, isSecret, describe, elements: [] };
}

function readPage(maxCharacters) {
  const { interactive, tidy, describe } = globalThis.glass;
  const elements = [];
  const lines = [];
  let line = "";
  const endLine = () => {
    if (tidy(line)) lines.push(tidy(line));
    line = "";
  };
  const skipped = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "svg", "CANVAS"]);

  const walk = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      line += node.data;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || skipped.has(node.tagName)) return;

    const display = getComputedStyle(node).display;
    if (display !== "contents" && !node.checkVisibility({ visibilityProperty: true })) return;

    if (node.matches(interactive)) {
      elements.push(node);
      line += ` [${elements.length}] ${describe(node)} `;
      if (display !== "inline") endLine();
      return;
    }

    const block = !["inline", "contents", "inline-block"].includes(display);
    if (block) endLine();
    if (/^H[1-6]$/.test(node.tagName)) line += `${"#".repeat(Number(node.tagName[1]))} `;
    if (node.tagName === "IMG" && node.alt) line += ` (image: ${node.alt}) `;
    if (node.tagName === "IFRAME") line += " (embedded page, not readable) ";
    const children =
      node.shadowRoot?.childNodes ??
      (node.tagName === "SLOT" && node.assignedNodes().length > 0
        ? node.assignedNodes()
        : node.childNodes);
    for (const child of children) walk(child);
    if (node.tagName === "TD" || node.tagName === "TH") line += " | ";
    else if (block || node.tagName === "BR") endLine();
  };

  if (document.body) walk(document.body);
  endLine();
  globalThis.glass.elements = elements;

  const text = lines.join("\n");
  return {
    title: document.title,
    url: location.href,
    text: text.slice(0, maxCharacters),
    truncated: text.length > maxCharacters,
  };
}

function findElement(number, expectedLabel) {
  const { elements, label, tidy } = globalThis.glass;
  const element = elements[number - 1];
  if (!element?.isConnected) {
    throw new Error(`There is no item ${number} on the page now. Read the page again.`);
  }
  // The person approves an action by this name, so it has to be the real one.
  const actual = label(element);
  if (tidy(expectedLabel).toLowerCase() !== actual.toLowerCase()) {
    throw new Error(`Item ${number} is named "${actual}". Use that exact name.`);
  }
  if (element.disabled) throw new Error(`"${actual}" is disabled.`);
  element.scrollIntoView({ block: "center", behavior: "instant" });
  return element;
}

function clickElement(number, expectedLabel) {
  const element = globalThis.glass.findElement(number, expectedLabel);
  const box = element.getBoundingClientRect();
  const options = {
    bubbles: true,
    cancelable: true,
    composed: true,
    button: 0,
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height / 2,
  };
  element.dispatchEvent(new PointerEvent("pointerdown", { ...options, isPrimary: true }));
  element.dispatchEvent(new MouseEvent("mousedown", options));
  element.focus?.();
  element.dispatchEvent(new PointerEvent("pointerup", { ...options, isPrimary: true }));
  element.dispatchEvent(new MouseEvent("mouseup", options));
  element.click();
}

function fillElement(number, expectedLabel, text, submit) {
  const { findElement: find, isSecret, tidy } = globalThis.glass;
  const element = find(number, expectedLabel);
  if (isSecret(element)) {
    throw new Error("Passwords, codes and card details must be filled in by the person.");
  }

  element.focus();
  if (element.tagName === "SELECT") {
    const option = [...element.options].find(
      (candidate) => tidy(candidate.text).toLowerCase() === tidy(text).toLowerCase()
    );
    if (!option) {
      const choices = [...element.options].slice(0, 50).map((candidate) => tidy(candidate.text));
      throw new Error(`Choose one of: ${choices.join(", ")}`);
    }
    element.value = option.value;
  } else if (element.isContentEditable) {
    getSelection().selectAllChildren(element);
    document.execCommand("insertText", false, text);
  } else if (element.matches("input, textarea")) {
    // The setter from the prototype, because frameworks watch the element's own.
    const prototype =
      element.tagName === "INPUT" ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, text);
  } else {
    throw new Error("Text can't be entered there. Click it first, then read the page again.");
  }
  element.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, data: text }));
  element.dispatchEvent(new Event("change", { bubbles: true }));

  if (submit) {
    const key = { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true };
    const carryOn = element.dispatchEvent(new KeyboardEvent("keydown", key));
    element.dispatchEvent(new KeyboardEvent("keyup", key));
    if (carryOn && element.form) element.form.requestSubmit();
  }
}

function scriptFor(action, args) {
  return `(() => {
    (${installHelpers})();
    globalThis.glass.findElement ??= ${findElement};
    try {
      return { value: (${action})(...${JSON.stringify(args)}) };
    } catch (error) {
      return { error: error.message };
    }
  })()`;
}

export const pageScripts = {
  read: (maxCharacters) => scriptFor(readPage, [maxCharacters]),
  click: (number, label) => scriptFor(clickElement, [number, label]),
  fill: (number, label, text, submit) => scriptFor(fillElement, [number, label, text, submit]),
};
