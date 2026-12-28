import { expect, it } from "vitest";

import { addressFromInput } from "./address.mjs";

it.each([
  ["example.com/a?b=1", "https://example.com/a?b=1"],
  ["localhost:3000", "http://localhost:3000/"],
  ["myhost:8080/x", "https://myhost:8080/x"],
  ["http://example.com", "http://example.com/"],
  ["best tea shops", "https://duckduckgo.com/?q=best+tea+shops"],
  ["what is 3.5", "https://duckduckgo.com/?q=what+is+3.5"],
])("opens %s", (input, address) => {
  expect(addressFromInput(input)).toBe(address);
});

it.each(["", "/etc/passwd", "C:\\secrets.txt", "~/notes", "file:///etc/passwd", "javascript:alert(1)", "data:text/html,x"])(
  "refuses %j",
  (input) => {
    expect(() => addressFromInput(input)).toThrow();
  }
);
