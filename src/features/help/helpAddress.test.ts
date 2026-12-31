import { expect, it } from "vitest";

import { decisionHelp } from "./helpAddress";

it("links the 0-2 decision to the two-strike choices in Manager Mode", () => {
  expect(decisionHelp("count02")).toBe("/help/manager-mode/#two-strikes-0-2");
});
