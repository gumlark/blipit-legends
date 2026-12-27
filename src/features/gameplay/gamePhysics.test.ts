import "fake-indexeddb/auto";

import { describe, expect, it } from "vitest";

import { startNewEngineGame } from "@test/helpers/newEngine";

import * as adapter from "./engineAdapter";
describe("game physics", () => {
  it("uses the released physics package and reproduces a seeded game", async () => {
    const engine = await adapter.loadGameEngine();
    expect(engine.requiresPhysics).toBe(true);
    const play = () => {
      const game = startNewEngineGame(58, {}, engine);
      const contacts = [];
      let seq = 0;
      for (let n = 0; n < 60 && contacts.length < 3; n++) {
        game.pitch();
        for (const event of game.events()) {
          if (event.seq <= seq) continue;
          seq = event.seq;
          if (event.kind !== "pitch" || !event.recorded) continue;
          const { flight, launch, path } = event.recorded;
          expect(flight.spin).toHaveLength(3);
          if (!launch?.bat) continue;
          expect(path?.spins?.[0]).toEqual([0, ...launch.spin!]);
          contacts.push({ flight, launch, path });
        }
      }
      expect(contacts).toHaveLength(3);
      return contacts;
    };
    expect(play()).toEqual(play());
  }, 30000);
});
