import { CAGE, type NetHit, openSide, pushedBy, SCREEN } from "../../field/practiceNets";

export type PracticeTouch = Pick<NetHit, "at" | "way"> & Partial<Pick<NetHit, "isFrame">>;

/** Positions have been rounded to floats in the mesh buffer. */
const near = (a: number, b: number) => Math.abs(a - b) < 1e-5;
const pinned = (x: number, y: number, z: number, arm: "L" | "R") => {
  if (near(z, SCREEN.z)) {
    const open = x * openSide(arm);
    // The lower and upper panels meet freely under the tall half of the L.
    return (
      near(y, 0) ||
      near(y, SCREEN.height) ||
      near(Math.abs(x), SCREEN.half) ||
      (near(y, SCREEN.low) && open >= 0) ||
      (near(x, 0) && y >= Math.fround(SCREEN.low))
    );
  }
  const { half, height, mouth, back } = CAGE;
  const side = near(Math.abs(x), half);
  const end = near(z, mouth) || near(z, back);
  return (
    near(y, 0) ||
    (near(y, height) && (side || end)) ||
    (side && (end || near(z, (mouth + back) / 2)))
  );
};

/** Metres around a ball in which the net goes with it. */
const BULGE = 0.45;

/** Only the free mesh moves. Return whether the renderer needs to upload the positions. */
export const practiceBulge = (points: Float32Array, arm: "L" | "R") => {
  const still = points.slice();
  const free: number[] = [];
  for (let i = 0; i < still.length; i += 3) {
    if (!pinned(still[i]!, still[i + 1]!, still[i + 2]!, arm)) free.push(i);
  }
  let isStill = true;
  return (hit: PracticeTouch | null, since: number) => {
    const depth = hit && !hit.isFrame ? pushedBy(since) : 0;
    if (isStill && depth === 0) return false;
    if (!isStill) points.set(still);
    isStill = depth === 0;
    if (!hit || isStill) return true;
    const { at, way } = hit;
    const axis = way.findIndex((v) => v !== 0) as 0 | 1 | 2;
    for (const i of free) {
      if (Math.abs(still[i + axis]! - at[axis]) > 0.02) continue;
      const dx = still[i]! - at[0],
        dy = still[i + 1]! - at[1],
        dz = still[i + 2]! - at[2];
      const squared = (dx * dx + dy * dy + dz * dz) / (BULGE * BULGE);
      if (squared > 9) continue;
      points[i + axis] = still[i + axis]! + way[axis] * depth * Math.exp(-squared);
    }
    return true;
  };
};
