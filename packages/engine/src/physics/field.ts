import type { Bag, FieldSpot, GroundSpot } from "../contract";
import { clamp, hypot } from "../math";
import { LEG } from "./park";

export * from "./park";
const HALF = LEG / Math.sqrt(2);
export const HOME: GroundSpot = [0, 0];
export const BAG_AT: Record<Bag, GroundSpot> = {
  1: [HALF, -HALF],
  2: [0, -2 * HALF],
  3: [-HALF, -HALF],
  4: HOME,
};
/** Distance projected along the nearer foul line. First and third lie at LEG. */
export const alongLine = (x: number, z: number) => (Math.abs(x) - z) * Math.SQRT1_2;

export const READY: Record<FieldSpot, GroundSpot> = {
  P: [0, -17.1],
  C: [0, 1.75],
  "1B": [19, -27.5],
  "2B": [11, -43.4],
  "3B": [-20.6, -28.2],
  SS: [-11.3, -43.4],
  // 298, 319 and 298 feet from the plate: the majors average 305 over the three.
  LF: [-41.4, -81],
  CF: [0, -97.2],
  RF: [41.4, -81],
};

export const distance = (a: GroundSpot, b: GroundSpot): number => hypot(a[0] - b[0], a[1] - b[1]);

/** Where a runner stands after running `along` metres from home around the bases. */
export const onPath = (along: number): GroundSpot => {
  const leg = clamp(Math.floor(along / LEG), 0, 3);
  const part = clamp(along / LEG - leg, 0, 1);
  const from = leg === 0 ? HOME : BAG_AT[leg as Bag];
  const to = BAG_AT[(leg + 1) as Bag];
  return [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part];
};
/** True within a centimetre of a bag. */
export const isOnBag = (along: number): boolean => {
  const nearest = Math.round(along / LEG);
  return nearest > 0 && Math.abs(along - nearest * LEG) < 0.01;
};
