import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

import { decisionHelp } from "./helpAddress";

it("links the 0-2 decision to the two-strike choices in Manager Mode", () => {
  expect(decisionHelp("count02")).toBe("/help/manager-mode/#two-strikes-0-2");
  const page = readFileSync(
    resolve(import.meta.dirname, "../../../help-site/src/content/docs/manager-mode.mdx"),
    "utf8",
  );
  const section = page.split(/^### /m).find((text) => text.startsWith("Two strikes (0-2)"));
  expect(section).toMatch(/^Two strikes \(0-2\)\r?\n/);
  expect(section).toContain("**Short swing**");
  expect(section).toContain("**Normal swing**");
});
