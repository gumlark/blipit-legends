import { describe, expect, it } from "vitest";

import middleware from "../../../middleware";

const ask = (url: string) => middleware(new Request(url)).headers;

describe("the front page by address", () => {
  it.each(["https://blipit.net/", "https://staging.blipit.net/?utm_source=a"])(
    "is the sports picker on %s",
    (url) => {
      expect(ask(url).get("x-middleware-rewrite")).toBe(
        new URL("/chooser/index.html", url).toString(),
      );
    },
  );

  it.each([
    "https://legends.blipit.net/",
    "https://staging.legends.blipit.net/",
    "http://localhost:5173/",
  ])("stays the game on %s", (url) => {
    expect(ask(url).get("x-middleware-rewrite")).toBeNull();
    expect(ask(url).get("x-middleware-next")).toBe("1");
  });
});
