import { Box3, Line3, Matrix4, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";

import { getMotionInfo, REST_SKELETON, sampleMotion, solvePose } from "../../motion";
import type { MotionName, MotionParams, PitchingForm } from "../../motion/types";
import type { PartGeometry, PartSet } from "./assets";
import { loadParts } from "./bodyCheck.testHelper";
import { gloveModel } from "./outfit";
import { CharacterRig, MIRRORED_BONES, RIG_BONES } from "./rig";

/** A pitcher's bare hand gets into his glove, and out of it, where the leather is open. */

const PLAIN: PitchingForm = {
  slot: 0,
  kick: 0.35,
  coil: 0,
  hands: 0,
  follow: 0.5,
  carries: 0,
  leg: 0,
};
/** Hands at the belt, at the chest, under the chin and over the head; every arm slot. */
const FORMS: Partial<PitchingForm>[] = [
  {},
  { carries: -1, slot: -1, kick: 1 },
  { carries: 1, slot: 1, hands: 0.5 },
  { hands: 1, coil: 1 },
];
const STYLES = [0.1, 0.4, 0.6, 0.9];
const STEP = 0.04;

let parts: PartSet;
beforeAll(async () => {
  parts = await loadParts("mid");
});

/** Where the corners of a part are on this body. */
const worn = (part: PartGeometry, rig: CharacterRig, side: "l" | "r"): Vector3[] => {
  const moves = RIG_BONES.map((_, i) => {
    const bone = side === "r" ? MIRRORED_BONES[i] : i;
    return rig.bone(RIG_BONES[bone]).matrixWorld.clone().multiply(rig.skeleton.boneInverses[bone]);
  });
  const moved = new Vector3();
  return Array.from({ length: part.count }, (_, i) => {
    const rest = new Vector3().fromArray(part.position, i * 3);
    if (side === "r") rest.x *= -1;
    const at = new Vector3();
    for (let k = 0; k < 4; k += 1) {
      const move: Matrix4 = moves[part.skinIndex[i * 4 + k]];
      at.addScaledVector(moved.copy(rest).applyMatrix4(move), part.skinWeight[i * 4 + k]);
    }
    return at;
  });
};

interface Surface {
  at: Vector3[];
  index: ArrayLike<number>;
}

/** Where along `edge`, from 0 to 1, it goes through a triangle; null if it misses. */
const pierced = (edge: Line3, [a, b, c]: Vector3[]): number | null => {
  const way = edge.delta(new Vector3());
  const [ab, ac] = [b.clone().sub(a), c.clone().sub(a)];
  const across = way.clone().cross(ac);
  const facing = ab.dot(across);
  if (Math.abs(facing) < 1e-14) return null;
  const from = edge.start.clone().sub(a);
  const u = from.dot(across) / facing;
  const turned = from.cross(ab);
  const v = way.dot(turned) / facing;
  const t = ac.dot(turned) / facing;
  return u >= 0 && v >= 0 && u + v <= 1 && t >= 0 && t <= 1 ? t : null;
};

/** How many edges of the hand go through leather. */
const crossings = (hand: Surface, glove: Surface): number => {
  const around = new Box3().setFromPoints(hand.at);
  const corners = ({ at, index }: Surface, i: number): Vector3[] =>
    [0, 1, 2].map((k) => at[index[i + k]]);
  const leather: { triangle: Vector3[]; box: Box3 }[] = [];
  for (let i = 0; i < glove.index.length; i += 3) {
    const triangle = corners(glove, i);
    const box = new Box3().setFromPoints(triangle);
    if (box.intersectsBox(around)) leather.push({ triangle, box });
  }
  if (leather.length === 0) return 0;
  let found = 0;
  for (let i = 0; i < hand.index.length; i += 3) {
    const triangle = corners(hand, i);
    const box = new Box3().setFromPoints(triangle);
    for (const other of leather) {
      if (!other.box.intersectsBox(box)) continue;
      for (const k of [0, 1, 2])
        if (pierced(new Line3(triangle[k], triangle[(k + 1) % 3]), other.triangle) !== null)
          found += 1;
    }
  }
  return found;
};

/** The moments of a movement at which the bare hand cuts through the glove. */
const cuts = (name: MotionName, params: MotionParams, until = Infinity): string[] => {
  const throws = params.side === "L" ? "l" : "r";
  const gloved = throws === "l" ? "r" : "l";
  const rig = new CharacterRig({ kind: "field", side: gloved });
  const [hand, glove] = [parts.get("hand")!, parts.get(gloveModel("field"))!];
  const end = Math.min(until, getMotionInfo(name, params).duration);
  return Array.from({ length: Math.ceil(end / STEP) }, (_, i) => i * STEP).flatMap((t) => {
    rig.apply(solvePose(sampleMotion(name, t, params), REST_SKELETON));
    rig.root.updateMatrixWorld(true);
    const count = crossings(
      { at: worn(hand, rig, throws), index: hand.index },
      { at: worn(glove, rig, gloved), index: glove.index },
    );
    return count > 0 ? [`${name} ${t.toFixed(2)}: ${count}`] : [];
  });
};

describe.each(["R", "L"] as const)("a pitcher who throws %s", (side) => {
  it.each(["pitch_windup", "pitch_stretch"] as const)(
    "keeps his fingers out of the leather in a %s until the arm is up",
    (name) => {
      const found = STYLES.flatMap((style) =>
        FORMS.flatMap((form) => {
          const params = { side, style, form: { ...PLAIN, ...form } };
          return cuts(name, params, getMotionInfo(name, params).markers.plant);
        }),
      );
      expect(found).toEqual([]);
    },
    60_000,
  );

  it.each(["pitch_set", "pitch_sign_nod", "pitch_sign_shake", "pitch_rub"] as const)(
    "keeps them out in a %s",
    (name) => {
      const found = FORMS.flatMap((form) =>
        cuts(
          name,
          { side, style: 0.4, form: { ...PLAIN, ...form } },
          name === "pitch_set" ? STEP : 8,
        ),
      );
      expect(found).toEqual([]);
    },
    60_000,
  );
});

it("tells a hand that cuts through the leather from one that does not", () => {
  const pose = sampleMotion("pitch_set", 0, { side: "R", style: 0.4, form: PLAIN });
  const [hand, glove] = [parts.get("hand")!, parts.get(gloveModel("field"))!];
  const rig = new CharacterRig({ kind: "field", side: "l" });
  rig.apply(
    solvePose(
      { ...pose, handR: [pose.handR[0], pose.handR[1] - 0.08, pose.handR[2]] },
      REST_SKELETON,
    ),
  );
  rig.root.updateMatrixWorld(true);
  const count = crossings(
    { at: worn(hand, rig, "r"), index: hand.index },
    { at: worn(glove, rig, "l"), index: glove.index },
  );
  expect(count).toBeGreaterThan(20);
});
