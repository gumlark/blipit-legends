import { Box3, Ray, Triangle, Vector3 } from "three";

import type { PartGeometry } from "./assets";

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
