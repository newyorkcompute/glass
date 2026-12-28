import { expect, it } from "vitest";

import { shortPaths } from "./short-paths";

const folder = "/Users/sam/Trip";

it("shows files in the chat's folder by their own name", () => {
  expect(shortPaths("Users/sam/Trip/notes.txt", folder)).toBe("notes.txt");
  expect(shortPaths("/Users/sam/Trip/a/b.md", folder)).toBe("a/b.md");
  expect(shortPaths("Updated:\nM Users/sam/Trip/notes.txt", folder)).toBe("Updated:\nM notes.txt");
});

it("shows the folder itself by its name", () => {
  expect(shortPaths("Users/sam/Trip", folder)).toBe("Trip");
});

it("leaves other text alone", () => {
  expect(shortPaths("Users/sam/Trips/notes.txt", folder)).toBe("Users/sam/Trips/notes.txt");
  expect(shortPaths("/backup/Users/sam/Trip/notes.txt", folder)).toBe(
    "/backup/Users/sam/Trip/notes.txt"
  );
  expect(shortPaths("notes.txt", folder)).toBe("notes.txt");
  expect(shortPaths("ls /", "/")).toBe("ls /");
});
