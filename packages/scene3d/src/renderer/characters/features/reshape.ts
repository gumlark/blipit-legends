import type { PlayerFeatures } from "@blipit/league";

import type { Level, PartGeometry } from "../assets";
import { faceted, weldOf } from "../shape";
import { lipsZone, smooth } from "./faceZones";

type Point = readonly [x: number, y: number, z: number];

/** Where this face has what can be resized, in metres in the bind pose. */
interface Landmarks {
  nose: Point;
  eye: Point;
  mouth: Point;
}

const known = new WeakMap<PartGeometry, Landmarks>();
/** Read off the finest model. The texture layout is the same for everybody, the faces aren't. */
const landmarksOf = (head: PartGeometry): Landmarks => {
  const found = known.get(head);
  if (found) return found;
  const near = (u: number, v: number): Point => {
    let [best, least] = [0, Infinity];
    for (let i = 0; i < head.count; i++) {
      const off = Math.hypot(head.uv[i * 2] - u, head.uv[i * 2 + 1] - v);
      if (off < least) [best, least] = [i, off];
    }
    return [head.position[best * 3], head.position[best * 3 + 1], head.position[best * 3 + 2]];
  };
  const eye = near(0.572, 0.722);
  const marks: Landmarks = {
    nose: near(0.5, 0.65),
    // The middle of the eyeball, a little behind the lids.
    eye: [Math.abs(eye[0]), eye[1], eye[2] - 0.012],
    mouth: near(0.5, 0.596),
  };
  known.set(head, marks);
  return marks;
};

/** 1 at the middle and 0 from `reach` metres on. */
const around = (distance: number, reach: number): number => 1 - smooth(0.25 * reach, reach, distance); // prettier-ignore

/** Whether any part of the face changes size. */
const resizes = (f: PlayerFeatures): boolean =>
  Boolean(f.eyeSize || f.eyeSpacing || f.noseWidth || f.noseLength || f.mouthWidth || f.lips || f.jaw); // prettier-ignore

/** How far each size goes at 1, as a share or in metres. All stay within what real faces have. */
const MOST = {
  eyeSize: 0.13,
  eyeSpacing: 0.0035,
  noseWidth: 0.24,
  noseOut: 0.007,
  noseDown: 0.004,
  mouthWidth: 0.17,
  lips: 0.0026,
  jaw: 0.1,
  chin: 0.005,
};

/** A head with the sizes somebody chose. The skin only moves, so its picture still fits. */
export const reshapeHead = (
  heads: ReadonlyMap<Level, PartGeometry>,
  level: Level,
  features: PlayerFeatures | undefined,
): PartGeometry => {
  const head = heads.get(level)!;
  if (!features || !resizes(features)) return head;
  const { nose, eye, mouth } = landmarksOf(heads.get("near") ?? head);
  const { eyeSize = 0, eyeSpacing = 0, noseWidth = 0, noseLength = 0 } = features;
  const { mouthWidth = 0, lips = 0, jaw = 0 } = features;
  const position = head.position.slice();
  const eyeScale = new Float32Array(head.count).fill(1);
  for (let i = 0; i < head.count; i++) {
    const at = i * 3;
    let [x, y, z] = head.position.subarray(at, at + 3);
    const side = x < 0 ? -1 : 1;
    const wide = Math.abs(x);

    // Lids, lashes and eyeball grow together about the eye, so they keep fitting.
    const [ex, ey, ez] = eye;
    const fromEye = Math.hypot(wide - ex, y - ey, 0.6 * (z - ez));
    const nearEye = around(fromEye, 0.03);
    const larger = MOST.eyeSize * eyeSize * nearEye;
    eyeScale[i] = 1 + larger;
    x += side * (wide - ex) * larger;
    y += (y - ey) * larger;
    z += (z - ez) * larger;
    // The bridge between the eyes gives way without a crease.
    x += side * MOST.eyeSpacing * eyeSpacing * around(fromEye, 0.036) * smooth(0, 0.014, wide);

    const nostrils = around(Math.hypot(0.7 * wide, y - nose[1] + 0.002, 0.6 * (z - nose[2] + 0.018)), 0.034); // prettier-ignore
    const bridge = 0.4 * around(Math.hypot(1.2 * wide, 0.8 * (y - nose[1] - 0.025)), 0.03);
    x += x * MOST.noseWidth * noseWidth * Math.max(nostrils, bridge) * smooth(0.12, 0.14, z);
    const tip = around(Math.hypot(wide, 0.62 * (y - nose[1] - 0.006), 0.7 * (z - nose[2])), 0.026);
    z += MOST.noseOut * noseLength * tip;
    y -= MOST.noseDown * noseLength * tip;

    // Teeth and tongue go along with the lips.
    const fromMouth = Math.hypot(0.62 * wide, y - mouth[1]);
    x += x * MOST.mouthWidth * mouthWidth * around(fromMouth, 0.034) * smooth(0.07, 0.1, z);
    const [u, v] = [head.uv[i * 2], head.uv[i * 2 + 1]];
    const lip = lipsZone(Math.abs(u - 0.5), v);
    if (lip > 0) {
      const above = smooth(-0.004, 0.004, y - mouth[1]) * 2 - 1;
      z += MOST.lips * lips * lip;
      y += 0.7 * MOST.lips * lips * lip * above * Math.min(1, Math.abs(y - mouth[1]) / 0.004);
    }

    const low = smooth(1.575, 1.612, y) * (1 - smooth(1.64, 1.69, y)) * smooth(0.02, 0.075, z);
    x += x * MOST.jaw * jaw * low;
    y -= MOST.chin * jaw * low * around(wide, 0.05) * (1 - smooth(1.625, 1.645, y));

    position[at] = x;
    position[at + 1] = y;
    position[at + 2] = z;
  }
  const weld = weldOf(head);
  const before = faceted(head.position, head.index, weld);
  const after = faceted(position, head.index, weld);
  const normal = head.normal.slice();
  for (let i = 0; i < normal.length; i += 3) {
    const n = [0, 1, 2].map((k) => normal[i + k] + after[i + k] - before[i + k]);
    const length = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) normal[i + k] = n[k] / length;
  }
  // A larger lid has further to go to close.
  const shapes = new Map(
    [...head.shapes].map(([name, moves]) => [
      name,
      moves.map((d, i) => d * eyeScale[Math.floor(i / 3)]),
    ]),
  );
  return { ...head, position, normal, shapes };
};
