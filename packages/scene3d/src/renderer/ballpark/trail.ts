/** The grass that a ball has rolled or hopped over lies down behind it, and rises again slowly. */
import { type IUniform, Vector4 } from "three";

import { sampleBall } from "../../timeline/sampling";
import type { BallSegment, PlayScript } from "../../timeline/types";

/** Seconds that pressed blades take to stand up again. */
export const RISE = 3;
/** Seconds between two looks back along the ball's way. */
const STEP = 0.125;
export const POINTS = Math.ceil(RISE / STEP) + 8;
/** Metres up to which the ball's middle is down in the grass. */
const DOWN = 0.09;

/** A spot of the way: where, and how flat the blades there still lie, 0 to 1. Newest first. */
export type Trod = readonly [x: number, z: number, press: number];

const smooth = (k: number) => k * k * (3 - 2 * k);

export const trailOf = (ball: readonly BallSegment[], time: number): Trod[] => {
  // Fixed moments of the play, so that the trail stays where it is from picture to picture.
  const moments = [time];
  for (let n = Math.floor(time / STEP); n * STEP > time - RISE; n--) moments.push(n * STEP);
  // And each moment at which a hop begins, which a look every eighth of a second could miss, and the
  // last one before it: where a roll ends in a glove, the way there stays.
  for (const { t0 } of ball)
    for (const t of [t0, t0 - 0.001]) if (t <= time && t > time - RISE) moments.push(t);
  moments.sort((a, b) => b - a);
  const trail = moments.slice(0, POINTS).map((t): Trod => {
    const segment = [...ball].reverse().find(({ t0 }) => t0 <= t);
    if (!segment || segment.kind === "held") return [0, 0, 0];
    const [x, y, z] = sampleBall({ ball } as unknown as PlayScript, t)!;
    const age = Math.max(0, time - t - 0.2) / (RISE - 0.2);
    return [x, z, y < DOWN ? 1 - smooth(Math.min(1, age)) : 0];
  });
  return trail.some(([, , press]) => press > 0) ? trail : [];
};

const points: IUniform<Vector4[]> = {
  value: Array.from({ length: POINTS }, () => new Vector4()),
};
const count: IUniform<number> = { value: 0 };
/** Lowest and highest x and z of all of it, so that the rest of the lawn needs no second look. */
const box: IUniform<Vector4> = { value: new Vector4() };
export const grassTrail = { grassTrail: points, grassTrailCount: count, grassTrailBox: box };

/** Metres to either side of the way that blades are pressed down, and where that ends. */
const FLAT = 0.045;
const EDGE = 0.1;

export const layTrail = (ball: readonly BallSegment[], time: number): void => {
  const trail = trailOf(ball, time);
  count.value = trail.length;
  box.value.set(Infinity, Infinity, -Infinity, -Infinity);
  trail.forEach(([x, z, press], i) => {
    points.value[i]!.set(x, z, press, 0);
    if (!press) return;
    const { x: x0, y: z0, z: x1, w: z1 } = box.value;
    box.value.set(
      Math.min(x0, x - EDGE),
      Math.min(z0, z - EDGE),
      Math.max(x1, x + EDGE),
      Math.max(z1, z + EDGE),
    );
  });
};

export const TRAIL_PRESS = /* glsl */ `
uniform vec4 grassTrail[${POINTS}];
uniform int grassTrailCount;
uniform vec4 grassTrailBox;
/** How flat the ball has left the grass here, and which way it went. */
float trailPress(vec2 p, out vec2 went) {
  float pressed = 0.0;
  went = vec2(0.0);
  if (grassTrailCount == 0 || any(lessThan(p, grassTrailBox.xy)) || any(greaterThan(p, grassTrailBox.zw))) return 0.0;
  for (int i = 0; i < grassTrailCount; i++) {
    vec4 a = grassTrail[i];
    if (a.z <= 0.0) continue;
    vec4 b = i + 1 < grassTrailCount && grassTrail[i + 1].z > 0.0 ? grassTrail[i + 1] : a;
    vec2 back = b.xy - a.xy;
    float h = clamp(dot(p - a.xy, back) / max(dot(back, back), 1e-6), 0.0, 1.0);
    float press = mix(a.z, b.z, h) * (1.0 - smoothstep(${FLAT}, ${EDGE}, length(p - a.xy - back * h)));
    if (press > pressed) {
      pressed = press;
      // A spot on its own, as where it hopped, splays them out from its middle.
      went = dot(back, back) > 1e-6 ? -normalize(back) : normalize(p - a.xy + 1e-4);
    }
  }
  return pressed;
}
`;
