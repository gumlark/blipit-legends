import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";

it("lets a foul into the net behind home plate be heard once, and softly", () => {
  const pitches = [11, 12, 13].flatMap((seed) => {
    const game = startEngineGame(seed);
    for (let i = 0; i < 120; i++) game.pitch();
    return game.events();
  });
  const fouls = pitches.flatMap((event) => {
    if (event.kind !== "pitch" || event.outcome !== "foul") return [];
    const { cues } = buildPlayScript(event, { stage: null, pacing: "realistic" });
    const heard = cues.flatMap((cue) => (cue.kind === "sound" ? [cue] : []));
    const net = heard.find(({ sound }) => sound === "screen");
    return net ? [{ heard, net }] : [];
  });
  expect(fouls.length).toBeGreaterThan(2);
  for (const { heard, net } of fouls) {
    const then = heard.filter(({ t }) => Math.abs(t - net.t) < 0.1).map(({ sound }) => sound);
    expect(then.filter((sound) => !sound.startsWith("glove_"))).toEqual(["screen"]);
    expect(net.gain).toBeLessThan(heard.find(({ sound }) => sound === "bat_foul")!.gain);
  }
});
