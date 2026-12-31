import { V } from "./throw.mjs";

const { add, cross, dot, len, unit } = V;

/** The spin as the flight sees it: about its right, about its up, and along it. */
export const seenFrom = (spin, v) => {
  const ahead = unit(v);
  const right = unit(cross([0, 1, 0], ahead));
  return [dot(spin, right), dot(spin, cross(ahead, right)), dot(spin, ahead)];
};

/** How high the ball crosses the front of the plate, with drag and the usual fit for lift by spin. */
export const heightAtPlate = (r) => {
  let [at, v] = [[...r.at], [...r.v]];
  const dt = 0.004;
  while (at[2] < 18.44 - 0.43) {
    // Thrown backward or at the ground: it never gets there.
    if (v[2] < 5 || at[1] < -20) return -1;
    const speed = len(v);
    const turned = cross(r.spin, unit(v));
    const share = (0.0366 * len(turned)) / speed;
    const much = (0.5 * 1.2 * Math.PI * 0.0366 ** 2 * speed ** 2) / 0.1453;
    v = add(v, unit(turned), much * (share / (0.4 + 2.32 * share)) * dt);
    v = add(v, unit(v), -much * 0.35 * dt);
    v[1] -= 9.81 * dt;
    at = add(at, v, dt);
  }
  return at[1];
};
