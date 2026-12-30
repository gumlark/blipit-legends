import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";

it("knows how every ball of a game met the bat, the gloves and the ground", async () => {
  const game = startEngineGame(1, {}, await loadGameEngine());
  for (let i = 0; i < 260; i++) game.pitch();
  let hits = 0;
  for (const event of game.events()) {
    if (event.kind !== "pitch") continue;
    const { cues } = buildPlayScript(event, { stage: null, pacing: "realistic" });
    const touches = (name: RegExp) =>
      cues.flatMap((cue) => (cue.kind === "sound" && name.test(cue.sound) ? [cue] : []));
    for (const { touch } of touches(/^bat_(solid|weak|foul)$/)) {
      if (!event.recorded?.launch?.bat) continue;
      expect(touch).toMatchObject({ out: event.recorded.launch.speed });
      expect(touch!.speed).toBeLessThan(90);
      expect(Math.abs(touch!.off!)).toBeLessThan(0.75);
      hits++;
    }
    for (const { touch } of touches(/^glove_pop$/)) {
      expect(touch!.speed).toBeGreaterThan(25);
      expect(touch!.speed).toBeLessThan(50);
    }
    for (const { touch } of touches(/^(grass|dirt|wall)$/)) expect(touch).toBeDefined();
  }
  expect(hits).toBeGreaterThan(15);
}, 60000);
