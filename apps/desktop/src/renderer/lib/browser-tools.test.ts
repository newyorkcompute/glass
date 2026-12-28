import { expect, it } from "vitest";

import { describeBrowserTool } from "./browser-tools";

it("says what a browser action does and where", () => {
  expect(
    describeBrowserTool(
      "glass-browser_fill",
      '{"item":3,"name":"Search","text":"tea","submit":true}',
      "https://shop.example/"
    )
  ).toEqual({
    service: "Browser",
    title: "Fill in a field on the open page",
    details: "Page: https://shop.example/\nItem: Search\nText: tea\nThen presses Enter",
  });
  expect(describeBrowserTool("glass-browser_open", '{"url":"https://a.example"}', "https://b.example")?.details).toBe(
    "https://a.example"
  );
  expect(describeBrowserTool("glass-browser_read", undefined, "")?.details).toBe("");
  expect(describeBrowserTool("bash", "{}", "")).toBeNull();
});
