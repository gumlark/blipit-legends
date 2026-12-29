/** @typedef {{x:number, z:number, u:number, v:number}} Corner */

/**
 * Split a contact patch in coordinates relative to the bag centre. The top of
 * the bag occupies |x| + |z| <= half * sqrt(2). Interpolate UVs at each cut
 * so the soft edge cannot stretch or project past a raised edge.
 * @param {Corner[]} quad
 * @param {number} half
 */
export function onBag(quad, half) {
  let polygon = quad;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      if (!polygon.length) break;
      const clipped = [];
      let a = polygon[polygon.length - 1];
      let da = half * Math.SQRT2 - sx * a.x - sz * a.z;
      for (const b of polygon) {
        const db = half * Math.SQRT2 - sx * b.x - sz * b.z;
        if (da < 0 !== db < 0) {
          const t = da / (da - db);
          clipped.push({
            x: a.x + t * (b.x - a.x),
            z: a.z + t * (b.z - a.z),
            u: a.u + t * (b.u - a.u),
            v: a.v + t * (b.v - a.v),
          });
        }
        if (db >= 0) clipped.push(b);
        a = b;
        da = db;
      }
      polygon = clipped;
    }
  return polygon;
}
