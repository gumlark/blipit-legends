import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { BodyCheck, loadParts } from "@blipit/scene3d/renderer/characters/bodyCheck.testHelper";
import { sampleBallHold } from "@blipit/scene3d/timeline/ballHold";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleActor, sampleBall, toLocal } from "@blipit/scene3d/timeline/sampling";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { Ray, Triangle, Vector3 } from "three";
import { afterEach, expect, it, vi } from "vitest";

import { buildPlayScript } from "./buildScript";
import { pitchAt } from "./recordedDoubles.testHelper";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("keeps the liner in the pitcher's glove as it comes across his chest", async () => {
  const event = await pitchAt(1018, 278);
  const script = buildPlayScript(event, {
    stage: null,
    pacing: "realistic",
    movement: currentMovement,
  });
  const pitcher = script.actors.find(({ role }) => role === "P")!;
  const hit = contactOf(script)!;
  const held = script.ball.find(
    (s) => s.kind === "held" && s.by === "P" && s.hand === "glove" && s.t0 > hit,
  )!;
  expect(held.t1 - held.t0).toBeGreaterThan(0.5);
  const check = new BodyCheck(await loadParts("near"));
  const { physique, throws } = pitcher;
  const glove = check.shape("glove", physique, throws === "L");
  const shirt = check.shape("jersey", physique);
  const triangle = new Triangle();
  const nearest = new Vector3();
  // The camera sees the ball over the shirt a quarter second after the catch.
  // Measure the leather and cloth in three dimensions through the return motion.
  for (const offset of [0, 0.05, 0.09, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5]) {
    const t = held.t0 + offset;
    const hold = sampleBallHold(script, script.ball, t)!;
    expect(hold.gloved).toBe(1);
    const { pose, root, scale, onBall } = sampleActor(pitcher, t);
    const at = sampleBall(script, t)!;
    const ball = new Vector3(...toLocal(root, scale, at));
    check.body(pose, physique, { throws, onBall, glove: "field" });
    // A nearby ball can be on the wrong side of the glove. Leather must also
    // lie behind it, across from the opening.
    const [x, y, z] = hold.opens;
    const back = new Vector3(...toLocal(root, scale, [at[0] - x, at[1] - y, at[2] - z])).sub(ball);
    const throughPocket = new Ray(ball, back.normalize());
    let blocked = false;
    const gap = (shape: typeof glove) => {
      const points = check.skin(shape);
      const { index } = shape.part;
      let distance = Infinity;
      for (let i = 0; i < index.length; i += 3) {
        triangle.set(points[index[i]], points[index[i + 1]], points[index[i + 2]]);
        if (shape === glove && !blocked)
          blocked = !!throughPocket.intersectTriangle(
            triangle.a,
            triangle.b,
            triangle.c,
            false,
            nearest,
          );
        distance = Math.min(distance, triangle.closestPointToPoint(ball, nearest).distanceTo(ball));
      }
      return distance * scale - BALL_RADIUS;
    };
    const leather = gap(glove);
    // Same allowance for the ball and the leather as the glove regression.
    expect(leather).toBeGreaterThanOrEqual(-0.005);
    expect(leather).toBeLessThanOrEqual(0.02);
    expect(blocked).toBe(true);
    expect(gap(shirt)).toBeGreaterThan(0);
  }
});
