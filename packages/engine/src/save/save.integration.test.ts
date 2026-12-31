import { describe, expect, it } from "vitest";

import { advance, createGame } from "../steps";
import { testSetup } from "../testing";
import { keepUp, saveGame, startRunning } from "./index";

const size = (value: unknown): number => JSON.stringify(value).length / 1024;

describe("a saved game", () => {
  it("stays within its size limits, at every pitch of long games too", () => {
    let [most, snapshot] = [0, 0];
    for (const seed of [1, 7, 60]) {
      let running = startRunning(createGame(testSetup(seed, { spread: 20, tracks: true })));
      while (running.game.phase.at !== "final") {
        running = keepUp(running, advance(running.game, { until: "pitch" }));
        const saved = saveGame(running);
        most = Math.max(most, size(saved));
        snapshot = Math.max(snapshot, size(saved.snapshot));
        for (const half of running.closed) expect(size(half.events)).toBeLessThan(100);
      }
      expect(size(running.book)).toBeLessThan(40);
    }
    expect(most).toBeLessThan(100);
    expect(snapshot).toBeLessThan(25);
  });
});
