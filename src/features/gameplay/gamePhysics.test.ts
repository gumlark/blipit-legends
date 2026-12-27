import "fake-indexeddb/auto";

import { describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import * as adapter from "./engineAdapter";
import { loadGamePhysics } from "./engineAdapter/physics";
describe("game physics", () => {
  it("shares the initialized tag arm for concurrent and reopened games", async () => {
    const [live, skipped] = await Promise.all([loadGamePhysics(), loadGamePhysics()]);
    expect(live).toBe(skipped);
    expect(await loadGamePhysics()).toBe(live);
    expect(live.tagArm?.stepSeconds).toBe(0.02);
    expect(live.tagArm?.standing.at(-1)).toBeGreaterThan(1);
    expect(live.tagArm?.skid.at(-1)).toBeLessThan(0.8);
  });
  it("uses the released physics package and reproduces a seeded game", async () => {
    const engine = await adapter.loadGameEngine();
    expect(engine.requiresPhysics).toBe(true);
    const play = () => {
      const game = startEngineGame(58, {}, engine);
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
