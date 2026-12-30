import { type BufferAttribute, type BufferGeometry, Vector3 } from "three";

import { GEAR_SHAPES } from "../../physics/gearShapes";

/**
 * The cloth of a cap that follows the few points of its crown which physics moves. Each point of
 * the drawn cloth hangs on the three nearest of those, and the light turns with them.
 */

interface Bound {
  /** The points of the crown it hangs on, and how much on each: three for each drawn point. */
  on: Uint16Array;
  share: Float32Array;
  which: number[];
  position: Float32Array;
  normal: Float32Array;
  shown?: readonly number[];
}
const bounds = new WeakMap<BufferGeometry, Bound>();

const { points, triangles } = GEAR_SHAPES.crown;
const REST = Float32Array.from(points, (mm) => mm / 1000);
/** Metres from the crown within which something belongs to it. */
const NEAR = 0.012;

const [A, B, C, P, Q, U, V, W] = Array.from({ length: 8 }, () => new Vector3());

/** Shares of three corners at the spot of a triangle that is nearest to P, roughly. */
const sharesAt = (): [number, number, number] => {
  U.subVectors(B, A);
  V.subVectors(C, A);
  W.subVectors(P, A);
  const [uu, uv, vv, wu, wv] = [U.dot(U), U.dot(V), V.dot(V), W.dot(U), W.dot(V)];
  const whole = uu * vv - uv * uv;
  const b = Math.max(0, (vv * wu - uv * wv) / whole);
  const c = Math.max(0, (uu * wv - uv * wu) / whole);
  const a = Math.max(0, 1 - b - c);
  const sum = a + b + c;
  return [a / sum, b / sum, c / sum];
};

/** Smooth normals of the crown at its points. */
const normalsOf = (at: Float32Array): Float32Array => {
  const out = new Float32Array(at.length);
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [triangles[i], triangles[i + 1], triangles[i + 2]];
    A.fromArray(at, 3 * a);
    U.fromArray(at, 3 * b).sub(A);
    V.fromArray(at, 3 * c).sub(A);
    U.cross(V);
    for (const n of [a, b, c]) {
      out[3 * n] += U.x;
      out[3 * n + 1] += U.y;
      out[3 * n + 2] += U.z;
    }
  }
  for (let i = 0; i < out.length; i += 3) A.fromArray(out, i).normalize().toArray(out, i);
  return out;
};
const REST_NORMALS = normalsOf(REST);

/** Hangs the cloth of a cap, drawn around its middle, on its crown. */
export const bindCrown = (geometry: BufferGeometry): void => {
  const position = Float32Array.from(geometry.attributes.position.array);
  const [on, share]: [number[], number[]] = [[], []];
  const which: number[] = [];
  for (let i = 0; i < position.length / 3; i++) {
    P.fromArray(position, 3 * i);
    let [nearest, best]: [number, number[]] = [NEAR, []];
    let shares: number[] = [];
    for (let j = 0; j < triangles.length; j += 3) {
      const corners = triangles.slice(j, j + 3);
      [A, B, C].forEach((corner, k) => corner.fromArray(REST, 3 * corners[k]));
      const [a, b, c] = sharesAt();
      Q.set(0, 0, 0).addScaledVector(A, a).addScaledVector(B, b).addScaledVector(C, c);
      const away = Q.distanceTo(P);
      if (away < nearest) [nearest, best, shares] = [away, corners, [a, b, c]];
    }
    if (!best.length) continue;
    which.push(i);
    on.push(...best);
    share.push(...shares);
  }
  bounds.set(geometry, {
    on: Uint16Array.from(on),
    share: Float32Array.from(share),
    which,
    position,
    normal: Float32Array.from(geometry.attributes.normal.array),
  });
};

/** Gives the cloth way as its crown has: metres for each of its points, or as on a head. */
export const slump = (geometry: BufferGeometry, gave?: readonly number[]): void => {
  const bound = bounds.get(geometry);
  if (!bound || bound.shown === gave) return;
  bound.shown = gave;
  const attributes = geometry.attributes as Record<"position" | "normal", BufferAttribute>;
  attributes.position.needsUpdate = true;
  attributes.normal.needsUpdate = true;
  if (!gave) {
    attributes.position.array.set(bound.position);
    attributes.normal.array.set(bound.normal);
    return;
  }
  const { on, share, which, position, normal } = bound;
  const normals = normalsOf(REST.map((value, i) => value + gave[i]));
  which.forEach((i, n) => {
    P.fromArray(position, 3 * i);
    U.set(0, 0, 0);
    V.set(0, 0, 0);
    for (let k = 3 * n; k < 3 * n + 3; k++) {
      P.addScaledVector(A.fromArray(gave, 3 * on[k]), share[k]);
      U.addScaledVector(A.fromArray(REST_NORMALS, 3 * on[k]), share[k]);
      V.addScaledVector(A.fromArray(normals, 3 * on[k]), share[k]);
    }
    attributes.position.setXYZ(i, P.x, P.y, P.z);
    // What the cloth adds to the crown's own shape, a seam say, is turned along with it.
    turnFrom(W.fromArray(normal, 3 * i), U.normalize(), V.normalize());
    attributes.normal.setXYZ(i, W.x, W.y, W.z);
  });
};

/** Turns something by the shortest way from one direction to another. */
const turnFrom = (what: Vector3, from: Vector3, to: Vector3): void => {
  const same = 1 + from.dot(to);
  if (same < 0.02) {
    what.negate();
    return;
  }
  // Rodrigues' formula with the axis left at its own length.
  Q.crossVectors(from, to);
  const along = Q.dot(what) / same;
  B.crossVectors(Q, what);
  what
    .multiplyScalar(same - 1)
    .add(B)
    .addScaledVector(Q, along);
};
