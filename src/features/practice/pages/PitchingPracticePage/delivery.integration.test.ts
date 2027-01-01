import "fake-indexeddb/auto";

import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { delivery, framing } from "./delivery";

it("brings a real pitch to the bullpen plate with or without a watching batter", async () => {
  const game = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
  const pitch = game.pitch(1, { kind: game.kinds[0]!, target: { x: 0.1, y: 0.2 } });
  for (const hitter of [true, false]) {
    const { script, release, end } = delivery(pitch, { saved: {}, hitter });
    const roles = script.actors.map((actor) => actor.role);
    expect(roles).toEqual(expect.arrayContaining(["P", "C"]));
    expect(roles.includes("batter")).toBe(hitter);
    expect(script.thrownAt! - release).toBeCloseTo(pitch.flight.arrives);
    expect(end).toBeGreaterThan(script.thrownAt!);
    const [x, y, z] = sampleBall(script, script.thrownAt!)!;
    expect(Math.abs(x)).toBeLessThan(1);
    expect(Math.abs(z)).toBeLessThan(1);
    expect(y).toBeGreaterThan(0);
  }
});

it("matches SVG scale on tall and wide pictures with the same lens throughout", () => {
  const camera = framing(183);
  const screen = document.createElement("canvas");
  for (const [clientWidth, clientHeight] of [
    [360, 500],
    [900, 600],
  ] as const) {
    Object.defineProperties(screen, {
      clientWidth: { value: clientWidth, configurable: true },
      clientHeight: { value: clientHeight, configurable: true },
    });
    const plate = camera.view(screen);
    expect(plate.shift).toBeCloseTo(-Math.min(clientWidth / 8, clientHeight / 12) / clientHeight);
    expect(camera.view(screen)).toEqual(plate);
  }
  expect(framing(160).ratio).toBeGreaterThan(camera.ratio);
});

it("does not bounce off an invisible hitter or alter the recorded call", async () => {
  const game = practiceGame(startEngineGame().view(), 42, await loadGamePhysics());
  const pitch = game.pitch(1, { kind: game.kinds[0]!, target: { x: 0, y: 0 } });
  const taken = pitch.answer({ swing: false });
  const recorded = { ...taken.recorded!, call: "hitBatter" as const };
  const contact = { ...pitch, answer: () => ({ ...taken, recorded }) };
  const { script } = delivery(contact, { saved: {}, hitter: false });
  expect(script.cues.some((c) => c.kind === "sound" && c.sound === "glove_pop")).toBe(true);
  expect(recorded.call).toBe("hitBatter");
});
