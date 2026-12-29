/** A hit from a simulated game, as the trial's world wants it. */
import type { Launch } from "@blipit/engine";

import type { Hit } from "./flight";
import { type Ball, BASEBALL } from "./things";

const radians = Math.PI / 180;

export const hitOf = (
  { speed, angle, spray, spin, origin }: Launch,
  ball: Ball = BASEBALL,
): Hit => {
  const across = speed * Math.cos(angle * radians);
  return {
    ball,
    height: origin?.[1] ?? 0.9 + ball.radius,
    velocity: {
      x: across * Math.sin(spray * radians),
      y: speed * Math.sin(angle * radians),
      z: -across * Math.cos(spray * radians),
    },
    spin: { x: spin![0], y: spin![1], z: spin![2] },
  };
};

export const loadRapier = async () => {
  const { default: R } = await import("@dimforge/rapier3d-compat");
  await R.init();
  return R;
};
