import type { Vec3 } from "./geometry";

/** Metres. The cage stands round the plate, open toward the field, and is high enough for a pop-up. */
export const CAGE = { half: 2.75, height: 3.1, mouth: -1.5, back: 6.2 } as const;
/** In front of where the pitcher's stride ends. */
export const SCREEN = { z: -15.6, half: 1.15, height: 2.1, low: 1.15 } as const;
/** Half as thick as the padding of the screen, and as the tubes of the cage, with a ball beside it. */
const FRAME = { screen: 0.13, cage: 0.1 } as const;

/** Where a ball meets the screen in front of the pitcher or the cage round the plate. */
export interface NetHit {
  at: Vec3;
  /** Out of the net, on the side that the ball goes through to. */
  way: Vec3;
  by: "screen" | "cage";
  /** On padding or a pole, which it bounces off. A net gives way. */
  isFrame: boolean;
}

/** Toward the plate, a right-hander's arm comes over on the side of third base. */
export const openSide = (arm: "L" | "R"): 1 | -1 => (arm === "R" ? -1 : 1);

const between = (a: Vec3, b: Vec3, axis: 0 | 1 | 2, plane: number): Vec3 | null => {
  if (a[axis] - plane > 0 === b[axis] - plane > 0) return null;
  const k = (plane - a[axis]) / (b[axis] - a[axis]);
  return [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * k) as unknown as Vec3;
};

const screenHit = (a: Vec3, b: Vec3, arm: "L" | "R"): NetHit | null => {
  const { z, half, height, low } = SCREEN;
  const at = between(a, b, 2, z);
  if (!at) return null;
  const x = at[0] * openSide(arm);
  const y = at[1];
  const isIn = (edge: number) =>
    Math.abs(x) <= half + edge && y <= (x < edge ? height : low) + edge && y >= 0;
  if (!isIn(FRAME.screen)) return null;
  const way: Vec3 = [0, 0, Math.sign(b[2] - a[2])];
  return { at, way, by: "screen", isFrame: !isIn(-FRAME.screen) };
};

const cageHit = (a: Vec3, b: Vec3): NetHit | null => {
  const { half, height, mouth, back } = CAGE;
  const sides = [
    [0, half],
    [0, -half],
    [1, height],
    [2, back],
  ] as const;
  for (const [axis, plane] of sides) {
    const at = between(a, b, axis, plane);
    if (!at) continue;
    const [x, y, z] = at;
    if (Math.abs(x) > half + 0.001 || y > height + 0.001 || y < 0 || z < mouth || z > back + 0.001)
      continue;
    const way: [number, number, number] = [0, 0, 0];
    way[axis] = Math.sign(b[axis] - a[axis]);
    const near = [half - Math.abs(x), height - y, z - mouth, back - z].filter((d) => d > 0.001);
    return { at, way, by: "cage", isFrame: Math.min(...near) < FRAME.cage };
  }
  return null;
};

/** What a ball on its way from `a` to `b` runs into, if anything. `arm` is the pitcher's. */
export const netBetween = (a: Vec3, b: Vec3, arm: "L" | "R"): NetHit | null =>
  screenHit(a, b, arm) ?? cageHit(a, b);

/** Seconds until a net that a ball flew into gives way no further, and until it hangs still. */
export const NET = { gives: 0.07, still: 0.7, depth: 0.42 } as const;

/** Metres that the net is pushed out, `since` seconds after the ball. */
export const pushedBy = (since: number): number => {
  if (since <= 0 || since >= NET.still) return 0;
  if (since < NET.gives) return NET.depth * Math.sin((since / NET.gives) * (Math.PI / 2));
  const rest = (since - NET.gives) / (NET.still - NET.gives);
  return NET.depth * Math.cos(rest * Math.PI * 2.5) * (1 - rest) ** 2;
};
