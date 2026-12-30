import REST from "../../motion/skeletonRest.json";

const SHOULDER = REST.bones.upperarm_l.position;
const ELBOW = REST.bones.lowerarm_l.position;
const UPPER_ARM = ELBOW.map((e, k) => e - SHOULDER[k]);
const LENGTH = UPPER_ARM.reduce((n, d) => n + d * d, 0);
/** The flank hangs below the shoulder too, but further from the bone than any sleeve. */
const SLEEVE_RADIUS = 0.11;
/** 0 at the shoulder and 1 at the elbow; −1 on the trunk. */
export const alongArm = (x: number, y: number, z: number): number => {
  if (Math.abs(x) <= 0.17) return -1;
  const q = [Math.abs(x) - SHOULDER[0], y - SHOULDER[1], z - SHOULDER[2]];
  const t = q.reduce((n, d, k) => n + d * UPPER_ARM[k], 0) / LENGTH;
  const off = Math.hypot(...q.map((d, k) => d - UPPER_ARM[k] * t));
  return off > SLEEVE_RADIUS ? -1 : t;
};
