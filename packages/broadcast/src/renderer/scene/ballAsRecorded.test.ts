import "fake-indexeddb/auto";

import { battedKeys, legsThrough, TICKS } from "@blipit/broadcast/timeline/recordedBall";
import type { BallPath } from "@blipit/engine";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { BallView } from "@blipit/scene3d/renderer/scene/BallView";
import { sampleBallTurn } from "@blipit/scene3d/timeline/ballTurn";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { BallSegment, PlayScript } from "@blipit/scene3d/timeline/types";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { PerspectiveCamera, Quaternion, Scene, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

let path: BallPath;
let ball: BallSegment[];

/** The first ball hit along the ground, which flies, hops and rolls. */
beforeAll(async () => {
  const game = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
  for (let number = 1; number < 60; number++) {
    const pitch = game.pitch(number, { kind: game.kinds[0]!, target: { x: 0, y: 0 } });
    const { recorded, outcome } = pitch.answer({
      swing: true,
      at: pitch.flight.arrives,
      aim: { ...pitch.flight.spot, y: pitch.flight.spot.y + 0.02 },
    });
    if (outcome !== "in_play" || !recorded?.path?.spins || recorded.launch!.angle > 12) continue;
    path = recorded.path;
    ball = legsThrough(battedKeys(path, { t0: 0, from: [0, 1, 0], launch: recorded.launch }));
    return;
  }
  throw new Error("Nobody hit a ball on the ground");
});

/** The ball in the picture at a moment, seen from so many metres behind. */
const drawn = (time: number, metres: number) => {
  const scene = new Scene();
  const script = { ball, actors: [] } as unknown as PlayScript;
  const at = sampleBall(script, time)!;
  const camera = new PerspectiveCamera(42, 0.5, 0.1, 500);
  camera.position.set(at[0], at[1] + 1, at[2] + metres);
  new BallView(scene).update(
    at,
    { ball, time, turned: () => sampleBallTurn(script, ball, time), dots: 200 },
    camera,
  );
  const [{ position, quaternion, scale }] = scene.children;
  return { position: position.clone(), turn: quaternion.clone(), size: scale.x };
};

describe("the ball in the picture", () => {
  it.each([
    ["at its real size", 6],
    ["drawn larger than life", 45],
  ])("moves and turns as the engine recorded it, %s", (_, metres) => {
    let [flew, rolled, larger] = [0, 0, 0];
    path.spins!.forEach(([tick, ...spin], i) => {
      const next = path.spins![i + 1]?.[0] ?? path.points.at(-1)![0];
      const speed = Math.hypot(...spin);
      if (next - tick < 1 || speed < 1) return;
      const seconds = Math.min(0.5 / speed, (next - tick) / TICKS / 4);
      const from = (tick + (next - tick) / 2) / TICKS;
      const [before, after] = [drawn(from, metres), drawn(from + seconds, metres)];
      const turned = after.turn.multiply(before.turn.invert()) as Quaternion;
      if (turned.w < 0) turned.set(-turned.x, -turned.y, -turned.z, -turned.w);
      const angle = 2 * Math.acos(Math.min(1, turned.w));
      expect(angle / seconds / speed).toBeCloseTo(1, 1);
      const axis = new Vector3(turned.x, turned.y, turned.z).normalize();
      expect(axis.dot(new Vector3(...spin).normalize())).toBeGreaterThan(0.99);
      if (before.size > 1.2) larger++;
      const point = path.points.findLast(([t]) => t <= from * TICKS)!;
      if (point[2] < 0.02) rolled++;
      else flew++;
    });
    expect(flew).toBeGreaterThan(0);
    expect(rolled).toBeGreaterThan(0);
    expect(larger > 0).toBe(metres > 20);
    path.points.slice(1).forEach(([tick, x, height, z]) => {
      const { position, size } = drawn(tick / TICKS, metres);
      expect(position.x).toBeCloseTo(x, 1);
      expect(position.z).toBeCloseTo(z, 1);
      // A larger one lies on the ground too, and not in it.
      expect(position.y).toBeGreaterThanOrEqual(height + BALL_RADIUS - 0.03);
      expect(position.y).toBeLessThan(height + BALL_RADIUS * size + 0.4);
    });
  });
});
