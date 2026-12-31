import { Box3, Line3, Matrix4, Plane, Ray, Triangle, Vector3 } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { BALL_RADIUS } from "../../field/geometry";
import { REST_SKELETON, sampleMotion, solvePose } from "../../motion";
import { GLOVE_POCKET, type GloveKind, LOOSE_GRIP } from "../../motion/skeleton";
import skeletonRest from "../../motion/skeletonRest.json";
import type { PartGeometry, PartSet } from "./assets";
import { loadParts, mainBone } from "./bodyCheck.testHelper";
import { gloveModel } from "./outfit";
import { CharacterRig, MIRRORED_BONES, RIG_BONES } from "./rig";

/**
 * Gumlark, 2026-12-30: "the glove should close much more and the glove should be much more pliable
 * as it is well used. And right now in the game it looks like they are all using non broken in mitts"
 */

const KINDS = ["field", "mitt", "first"] as const;
const SIDES = ["l", "r"] as const;

const LEVELS = ["near", "mid", "far"] as const;

const models = {} as Record<(typeof LEVELS)[number], PartSet>;
beforeAll(async () => {
  for (const level of LEVELS) models[level] = await loadParts(level);
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const vector = (v: readonly number[]) => new Vector3(...(v as [number, number, number]));

/** The leather of a glove on somebody's hand, seen from that hand: thumb, palm, fingers. */
const worn = (kind: GloveKind, side: "l" | "r", grip: number, parts = models.near) => {
  const part: PartGeometry = parts.get(gloveModel(kind))!;
  const rig = new CharacterRig({ kind, side });
  const stand = sampleMotion("stand", 0, { side: side === "l" ? "R" : "L" });
  rig.apply(solvePose({ ...stand, gripL: grip, gripR: grip }, REST_SKELETON));
  rig.root.updateMatrixWorld(true);
  const right = side === "r";
  const moves = RIG_BONES.map((_, i) => {
    const at = right ? MIRRORED_BONES[i] : i;
    const bone = rig.bone(RIG_BONES[at]);
    return new Matrix4().multiplyMatrices(bone.matrixWorld, rig.skeleton.boneInverses[at]);
  });
  const hand = rig.bone(`hand_${side}`);
  const { direction, palm } = skeletonRest.hands[`hand_${side}`];
  const along = vector(direction).transformDirection(hand.matrixWorld);
  const out = vector(palm).transformDirection(hand.matrixWorld);
  const across = new Vector3().crossVectors(along, out).multiplyScalar(right ? -1 : 1);
  const wrist = new Vector3().setFromMatrixPosition(hand.matrixWorld);
  const points = Array.from({ length: part.count }, (_, i) => {
    const rest = new Vector3().fromArray(part.position, i * 3);
    if (right) rest.x *= -1;
    const point = new Vector3();
    for (let k = 0; k < 4; k++) {
      const weight = part.skinWeight[i * 4 + k];
      if (weight) point.addScaledVector(rest.clone().applyMatrix4(moves[part.skinIndex[i * 4 + k]]), weight); // prettier-ignore
    }
    point.sub(wrist);
    return new Vector3(point.dot(across), point.dot(out), point.dot(along));
  });
  rig.dispose();
  return { part, points };
};

const middle = (points: Vector3[]) =>
  points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length);

/** How far the thumb is from the little finger, across from it. The web ties the other ends together. */
const mouth = ({ part, points }: ReturnType<typeof worn>) => {
  const ends = (name: RegExp) => middle(points.filter((_, i) => name.test(mainBone(part, i))));
  return ends(/^thumb_[23]/).distanceTo(ends(/^pinky_[23]/));
};

/** Of all ways out of the pocket, the share that ends at leather. */
const closed = ({ part, points }: ReturnType<typeof worn>, ball: Vector3) => {
  const ray = new Ray();
  const hit = new Vector3();
  const WAYS = 200;
  let stopped = 0;
  for (let n = 0; n < WAYS; n++) {
    const up = 1 - (2 * n + 1) / WAYS;
    const round = n * Math.PI * (3 - Math.sqrt(5));
    const flat = Math.sqrt(1 - up * up);
    ray.set(ball, new Vector3(flat * Math.cos(round), up, flat * Math.sin(round)));
    for (let i = 0; i < part.index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => points[part.index[i + k]]);
      if (!ray.intersectTriangle(a, b, c, false, hit)) continue;
      stopped++;
      break;
    }
  }
  return stopped / WAYS;
};

/** How far the leather of one finger sticks through that of another, the thumb included, in metres. */
const through = ({ part, points }: ReturnType<typeof worn>): number => {
  const fingers = [/^thumb/, /^index/, /^middle/, /^ring/, /^pinky/].map((name) => {
    const faces: { face: Triangle; box: Box3 }[] = [];
    for (let i = 0; i < part.index.length; i += 3) {
      const at = [0, 1, 2].map((k) => part.index[i + k]);
      if (!at.every((k) => name.test(mainBone(part, k)))) continue;
      const [a, b, c] = at.map((k) => points[k]);
      faces.push({ face: new Triangle(a, b, c), box: new Box3().setFromPoints([a, b, c]) });
    }
    return faces;
  });
  const [ray, hit, plane] = [new Ray(), new Vector3(), new Plane()];
  let deep = 0;
  fingers.forEach((mine) => {
    const others = fingers.filter((finger) => finger !== mine).flat();
    const edges = mine.flatMap(({ face: { a, b, c } }) => [new Line3(a, b), new Line3(b, c), new Line3(c, a)]); // prettier-ignore
    for (const { start, end } of edges) {
      const long = start.distanceTo(end);
      const box = new Box3().setFromPoints([start, end]);
      ray.set(start, end.clone().sub(start).normalize());
      for (const { face, box: around } of others) {
        if (!box.intersectsBox(around)) continue;
        if (!ray.intersectTriangle(face.a, face.b, face.c, false, hit)) continue;
        if (hit.distanceTo(start) > long) continue;
        face.getPlane(plane);
        const past = [start, end].map((point) => Math.abs(plane.distanceToPoint(point)));
        deep = Math.max(deep, Math.min(...past));
      }
    }
  });
  return deep;
};

const pocket = () => new Vector3(GLOVE_POCKET.across, GLOVE_POCKET.out, GLOVE_POCKET.along);

describe.each(KINDS)("glove of the kind %s", (kind) => {
  it.each(SIDES)("opens wide and shuts around the ball, on hand %s", (side) => {
    const [open, loose, shut] = [0, LOOSE_GRIP, 1].map((grip) => worn(kind, side, grip));
    // A stiff glove would be the same at every grip.
    expect(mouth(open)).toBeGreaterThan(3 * BALL_RADIUS);
    // Thick padding is in the way of a catcher's thumb.
    expect(mouth(shut)).toBeLessThan((kind === "mitt" ? 0.78 : 0.68) * mouth(open));

    // Open, there is a way in for the ball. Shut, little of the ball shows.
    const [wide, half, tight] = [open, loose, shut].map((glove) => closed(glove, pocket()));
    expect(wide).toBeLessThan(0.65);
    expect(half - wide).toBeGreaterThan(0.05);
    expect(tight - half).toBeGreaterThan(0.1);
    expect(tight).toBeGreaterThan(0.78);

    // The ball lies against the leather, which gives a little.
    const off = ({ part, points }: typeof shut) => {
      const [triangle, nearest] = [new Triangle(), new Vector3()];
      let least = Infinity;
      for (let i = 0; i < part.index.length; i += 3) {
        triangle.set(points[part.index[i]], points[part.index[i + 1]], points[part.index[i + 2]]);
        least = Math.min(
          least,
          triangle.closestPointToPoint(pocket(), nearest).distanceTo(pocket()),
        );
      }
      return least - BALL_RADIUS;
    };
    for (const glove of [open, loose, shut]) expect(off(glove)).toBeGreaterThan(-0.005);
    expect(off(shut)).toBeLessThan(0.005);
  });

  /**
   * Gumlark, 2026-12-30: "does the top of the glove glitch into the bottom part? Shouldn't it fold
   * and go on top!"
   */
  it.each(LEVELS)(
    "folds no finger through another, nor through the thumb, in the %s model",
    (level) => {
      for (let grip = 0; grip <= 1.0001; grip += 0.05) {
        const deep = through(worn(kind, "l", grip, models[level]));
        expect(deep, `at grip ${grip.toFixed(2)}`).toBeLessThan(0.001);
      }
    },
  );

  it("is on a right hand the reflection of what it is on a left one", () => {
    for (const grip of [0, 0.7, 1]) {
      const [left, right] = SIDES.map((side) => worn(kind, side, grip).points);
      expect(Math.max(...left.map((p, i) => p.distanceTo(right[i])))).toBeLessThan(0.001);
    }
  });
});
