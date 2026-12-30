import type { Level, PartGeometry } from "../assets";
import { SKULL } from "../tuck";
import { smooth } from "./faceZones";
import { skullRadius } from "./skull";

const DEGREES = 180 / Math.PI;
/** Above this a map of a head holds its hair. */
const HAIR = 0.7;
const TOP_OF_MAP = 0.99;
/** A map is empty in its upper corners: up there it goes no further than this from the middle. */
const CORNER = 0.265;
const RINGS: Record<Level, number> = { near: 7, mid: 4, far: 2 };

const spotOf = ({ position }: PartGeometry, i: number): string =>
  [0, 1, 2].map((k) => Math.round(position[i * 3 + k] * 5000)).join();

/** The edges of the hole that a head has on top, in the direction of the triangle at each. */
const rimOf = (head: PartGeometry): [number, number][] => {
  const { index, uv } = head;
  const open = new Map<string, [number, number]>();
  for (let t = 0; t < index.length; t++) {
    const [a, b] = [index[t], index[t % 3 === 2 ? t - 2 : t + 1]];
    if (uv[a * 2 + 1] < HAIR || uv[b * 2 + 1] < HAIR) continue;
    const [from, to] = [spotOf(head, a), spotOf(head, b)];
    if (from === to || open.delete(`${to} ${from}`)) continue;
    open.set(`${from} ${to}`, [a, b]);
  }
  return [...open.values()];
};

/**
 * A head with a whole skull. A man who was photographed in a hat ends below it; the rest of his
 * head is put on in the shape of the others'.
 */
export const withCrown = (head: PartGeometry, level: Level): PartGeometry => {
  const rim = rimOf(head);
  if (rim.length === 0) return head;
  const rings = RINGS[level];
  const own = [...new Set(rim.flat())];
  const added = own.length * rings;
  const grow = <T extends Float32Array | Uint8Array>(from: T): T => {
    const each = from.length / head.count;
    const to = new (from.constructor as new (length: number) => T)((head.count + added) * each);
    to.set(from);
    // Whatever isn't worked out below is as it is at the rim.
    own.forEach((i, column) => {
      for (let ring = 0; ring < rings; ring++)
        for (let k = 0; k < each; k++)
          to[(head.count + column * rings + ring) * each + k] = from[i * each + k];
    });
    return to;
  };
  const [position, normal, uv] = [grow(head.position), grow(head.normal), grow(head.uv)];
  own.forEach((i, column) => {
    const [x, y, z] = SKULL.map((middle, k) => head.position[i * 3 + k] - middle);
    const [r, flat] = [Math.hypot(x, y, z), Math.hypot(x, z)];
    const around = Math.atan2(x, z);
    const up = Math.atan2(y, flat) * DEGREES;
    const over = r - skullRadius(around * DEGREES, up);
    for (let ring = 0; ring < rings; ring++) {
      const at = head.count + column * rings + ring;
      const t = (ring + 1) / rings;
      const [angle, degrees] = [(up + (90 - up) * t) / DEGREES, up + (90 - up) * t];
      // Hair that stands off at the rim lies closer on top.
      const far =
        skullRadius(around * DEGREES, degrees) + over + (0.004 - over) * smooth(0, 0.6, t);
      const out = [Math.sin(around) * Math.cos(angle), Math.sin(angle), Math.cos(around) * Math.cos(angle)]; // prettier-ignore
      out.forEach((k, axis) => {
        position[at * 3 + axis] = SKULL[axis] + k * far;
        normal[at * 3 + axis] = k;
      });
      const beside = uv[at * 2] - 0.5;
      uv[at * 2] -= Math.sign(beside) * Math.max(0, Math.abs(beside) - CORNER) * t;
      uv[at * 2 + 1] += (TOP_OF_MAP - uv[at * 2 + 1]) * t;
    }
  });
  const index: number[] = [...head.index];
  const columnOf = new Map(own.map((i, column) => [i, column]));
  const cornerAt = (i: number, ring: number) =>
    ring < 0 ? i : head.count + columnOf.get(i)! * rings + ring;
  for (const [a, b] of rim)
    for (let ring = 0; ring < rings; ring++) {
      const [low, high] = [cornerAt(b, ring - 1), cornerAt(b, ring)];
      index.push(low, cornerAt(a, ring - 1), cornerAt(a, ring));
      if (ring < rings - 1) index.push(low, cornerAt(a, ring), high);
    }
  return {
    ...{ count: head.count + added, position, normal, uv, index: new Uint16Array(index) },
    skinIndex: grow(head.skinIndex),
    skinWeight: grow(head.skinWeight),
    zone: grow(head.zone),
    shapes: new Map([...head.shapes].map(([name, moved]) => [name, grow(moved)])),
  };
};
