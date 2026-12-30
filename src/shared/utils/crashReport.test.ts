import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { describeCrash, errorInWords, keepCrash, lastCrash, watchForCrash } from "./crashReport";
import { appLog } from "./logger";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("the words of an error", () => {
  const removal =
    "Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node.";

  it.each([
    [new DOMException(removal, "NotFoundError"), `NotFoundError: ${removal}`],
    [
      new TypeError("Cannot read properties of undefined (reading 'roster')"),
      "TypeError: Cannot read properties of undefined (reading 'roster')",
    ],
    [Object.assign(new Error("long text"), { code: "DB6" }), "Error: DB6"],
    [new Error("The Secrets lost"), "Error: (message left out)"],
    [new SyntaxError(`Unexpected token 'S', "Secrets" is not valid JSON`), "SyntaxError: (message left out)"], // prettier-ignore
    [new DOMException("Failed to execute 'add' on 'DOMTokenList': The token provided ('The Secrets') contains HTML space characters", "InvalidCharacterError"), "Error: Error"], // prettier-ignore
    ["Secrets", "Something else"],
  ])("%s", (error, words) => expect(errorInWords(error)).toBe(words));
});

describe("the report", () => {
  it("tells what happened before, and only places from the stack", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    watchForCrash();
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    appLog.error("no picture for the Secrets", new Error("WebGL context lost"));
    const error = Object.assign(new Error("The Secrets lost"), {
      stack: [
        "Error: The Secrets lost",
        "at home:",
        "    at play (https://blipit.net/assets/index-a1.js?v=2:10:20)",
        "stop@https://blipit.net/assets/index-a1.js:3:4",
      ].join("\n"),
    });
    const { report } = describeCrash(error, "\n    at Stage (https://blipit.net/assets/b.js:1:2)");

    expect(report).toMatch(/0 s before: page loaded\n.*went to the background\n.*context lost\n/);
    expect(report).toContain(
      "In the code:\nat play (https://blipit.net/assets/index-a1.js:10:20)\nstop@",
    );
    expect(report).toContain("On the page:\nat Stage (");
    expect(report).toContain("Translated by the browser: no");
    expect(report).not.toMatch(/Secrets|at home/);
  });

  it("notices a translated page", () => {
    document.documentElement.classList.add("translated-ltr");
    expect(describeCrash(new Error()).report).toContain("Translated by the browser: yes");
    document.documentElement.className = "";
  });

  it("is kept for a month, and nonsense is ignored", () => {
    const crash = { at: Date.now(), report: "text" };
    keepCrash(crash);
    expect(lastCrash()).toEqual(crash);
    keepCrash({ ...crash, at: crash.at - 31 * 24 * 60 * 60 * 1000 });
    expect(lastCrash()).toBeNull();
    localStorage.setItem("lastCrash", "{");
    expect(lastCrash()).toBeNull();
  });
});
