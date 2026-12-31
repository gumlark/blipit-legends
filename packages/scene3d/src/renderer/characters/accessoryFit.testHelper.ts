import { Box3, Ray, Triangle, Vector3 } from "three";

import type { PartGeometry } from "./assets";
import { type Lining, SKULL } from "./tuck";

/** Match a segment on either surface against the triangles on the other.
 * A test of vertices alone misses the batting helmet's thin ear flap. */
const pierces = (edge: Triangle, surface: Triangle) => {
  const ray = new Ray(),
    hit = new Vector3();
  const points = [edge.a, edge.b, edge.c];
  return points.some((a, i) => {
    const b = points[(i + 1) % 3];
    ray.origin.copy(a);
    ray.direction.subVectors(b, a).normalize();
    return (
      ray.intersectTriangle(surface.a, surface.b, surface.c, false, hit) !== null &&
      a.distanceToSquared(hit) <= a.distanceToSquared(b)
    );
  });
};

const triangles = ({ position, index }: PartGeometry) => {
  const point = (k: number) => new Vector3().fromArray(position, index[k] * 3);
  return Array.from({ length: index.length / 3 }, (_, i) => {
    const t = new Triangle(point(i * 3), point(i * 3 + 1), point(i * 3 + 2));
    return { t, bounds: new Box3().setFromPoints([t.a, t.b, t.c]) };
  });
};

export const crossing = (part: PartGeometry, hat: PartGeometry) => {
  const other = triangles(hat);
  for (const { t, bounds } of triangles(part)) {
    for (const { t: b, bounds: box } of other) {
      if (bounds.intersectsBox(box) && (pierces(t, b) || pierces(b, t)))
        return t.getMidpoint(new Vector3()).multiplyScalar(1000).toArray().map(Math.round);
    }
  }
  return null;
};

// The hat uses its usual long tuck. Only press a contact at its own
// height for eyewear (looking up 22 mm would pull in the nose tip).
export function pressContacts(points: Float32Array, lining: Lining, gap: number) {
  const v = points.slice();
  for (let i = 0; i < v.length; i += 3) {
    if (v[i + 1] < 1.64) continue;
    const x = v[i],
      y = v[i + 1] - SKULL[1],
      z = v[i + 2] - SKULL[2],
      r = Math.hypot(x, y, z);
    if (!r) continue;
    const contact = lining.reach(x, y, z);
    const room = contact - (z > 0.067 && y < -0.022 ? 0.00045 : gap);
    if (r <= room) continue;
    const scale = room / r;
    v[i] = x * scale;
    v[i + 1] = SKULL[1] + y * scale;
    v[i + 2] = SKULL[2] + z * scale;
  }
  return v;
}
/** Ease hair under both rolled edges. The forehead has much denser
 * topology than the back of the scalp, so it needs less overlap. */
export function contactLining(guard: Lining, cloth: boolean): Lining {
  return {
    reach: (x, y, z) => {
      let limit = guard.reach(x, y, z);
      if (cloth) {
        const ear = Math.abs(x) > 0.068 && z > -0.041 && z < 0.018;
        const lifts = ear
          ? [0.006, 0.012]
          : z > 0.055
            ? [0.006, 0.012]
            : [0.008, 0.016, 0.024, 0.032];
        for (const lift of lifts) {
          limit = Math.min(
            limit,
            guard.reach(x, y + lift, z) + Math.max(0, lift - 0.009) * (ear ? 1 : 0.47),
          );
          if (y > -0.04) limit = Math.min(limit, guard.reach(x, y - lift, z) + lift * 0.14);
        }
      } else if (z < 0.064) {
        // A single coarse scalp triangle can span the full height of an arm.
        const overlap = z > -0.009 && y > -0.053 ? 0.03 : 0.006;
        for (let d = -overlap; d <= overlap + 0.0001; d += 0.004) {
          const projection = Math.hypot(x, y, z) / Math.hypot(x, y + d, z);
          limit = Math.min(limit, guard.reach(x, y + d, z) * projection + Math.abs(d) * 0.075);
        }
      }
      return limit - (cloth ? (z < -0.05 ? 0.004 : 0.001) : Math.abs(x) > 0.08 ? 0.002 : 0);
    },
  };
}

/** Leave room for the tie and the folded cloth between the straps.
 * Gradually let long hair fall back below the knot. */
export function clearNape(pts: Float32Array) {
  for (let i = 0; i < pts.length; i += 3) {
    const y = pts[i + 1];
    if (y < 1.724 && y > 1.58 && Math.abs(pts[i]) < 0.059)
      pts[i + 2] = Math.max(pts[i + 2], -0.008 - Math.max(0, 1.65 - y) * 0.63);
  }
}
