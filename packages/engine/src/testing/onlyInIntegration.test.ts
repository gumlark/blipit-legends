import { describe, expect, it } from "vitest";

import { mayPlayGames, onlyInIntegration } from "./onlyInIntegration";

describe("a whole game", () => {
  it("is refused in a unit test, such as this one", () => {
    expect(onlyInIntegration).toThrow(/plays a whole game/);
  });

  it.each([undefined, "/src/a.integration.test.ts", "/src/a.integration.test.tsx"])(
    "may be played by %s",
    (file) => {
      expect(mayPlayGames(file)).toBe(true);
    },
  );
});
