import "fake-indexeddb/auto";

import { PEN, penSpotAt } from "@blipit/scene3d/field/bullpen";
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
    const at = penSpotAt(1, [x, z]);
    expect(Math.abs(at.along - PEN.plate)).toBeLessThan(1);
    expect(Math.abs(at.out - PEN.lanes[0])).toBeLessThan(1);
    expect(y).toBeGreaterThan(0);
  }
});

it("matches SVG scale on tall and wide pictures and keeps the mound in a separate shot", () => {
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
    const plate = camera.view(screen, false);
    expect(plate.shift).toBeCloseTo(
      -Math.min(clientWidth / 6, clientHeight / 9) / 2 / clientHeight,
    );
    expect(camera.view(screen, true).fov).toBeGreaterThan(plate.fov);
  }
  expect(framing(160).ratio).toBeGreaterThan(camera.ratio);
});
