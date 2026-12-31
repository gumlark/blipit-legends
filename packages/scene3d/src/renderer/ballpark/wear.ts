/**
 * What shoes have done to the ground round home since the game began: a small picture of the
 * infield, one channel for chalk rubbed off and one for dirt dug up, that the ground reads once.
 */
import { DataTexture, LinearFilter, RGFormat, Vector4 } from "three";

/** One mark: where, how wide, and how much chalk it takes off and dirt it digs up, 0 to 1. */
export interface Scuff {
  x: number;
  z: number;
  radius: number;
  chalk: number;
  dirt: number;
  /** Which time somebody came by: marks of one visit share it. */
  of?: string;
  /** Still being made, so it may change before it stays. */
  live?: boolean;
}

/** The part of the field that is remembered: metres from home plate. */
export const WEAR_AREA = { x: -16, z: -18, width: 32, depth: 22 } as const;
/** Texels to a metre: one is a little under 4 cm, under the width of a line. */
const FINE = 28;
const WIDE = WEAR_AREA.width * FINE;
const DEEP = WEAR_AREA.depth * FINE;

/** The share of each channel rubbed at each texel, painted from the marks. */
export const paintWear = (
  scuffs: readonly Scuff[],
  into: Uint8Array = new Uint8Array(WIDE * DEEP * 2),
) => {
  into.fill(0);
  return addWear(scuffs, into);
};

/** The same on top of what is painted already. */
const addWear = (scuffs: readonly Scuff[], into: Uint8Array) => {
  for (const { x, z, radius, chalk, dirt } of scuffs) {
    const [u, v] = [(x - WEAR_AREA.x) * FINE, (z - WEAR_AREA.z) * FINE];
    const r = radius * FINE;
    for (let j = Math.max(0, Math.floor(v - r)); j <= Math.min(DEEP - 1, v + r); j++)
      for (let i = Math.max(0, Math.floor(u - r)); i <= Math.min(WIDE - 1, u + r); i++) {
        const near = 1 - Math.hypot(i + 0.5 - u, j + 0.5 - v) / r;
        if (near <= 0) continue;
        // Flat in the middle, as the sole of a shoe is.
        const press = Math.min(1, near * 2) * 255;
        const at = (j * WIDE + i) * 2;
        into[at] = Math.min(255, into[at]! + chalk * press);
        into[at + 1] = Math.min(255, into[at + 1]! + dirt * press);
      }
  }
  return into;
};

/**
 * Keeps the picture up to date, painting only the visits that are new: late in a game there are
 * thousands of marks. It starts again only if one it has painted is gone, as on a replay.
 */
export const wearPainter = (texels: Uint8Array = new Uint8Array(WIDE * DEEP * 2)) => {
  const settled = new Uint8Array(texels.length);
  let painted = new Set<string>();
  return (scuffs: readonly Scuff[]): Uint8Array => {
    const kept = scuffs.filter(({ live }) => !live);
    const visits = new Set(kept.map(({ of = "" }) => of));
    if ([...painted].some((of) => !visits.has(of))) {
      settled.fill(0);
      painted = new Set();
    }
    addWear(
      kept.filter(({ of = "" }) => !painted.has(of)),
      settled,
    );
    painted = visits;
    texels.set(settled);
    return addWear(
      scuffs.filter(({ live }) => live),
      texels,
    );
  };
};

/** How much all the chalk has dulled after so many visits: a quarter, by the last inning. */
export const dullness = (scuffs: readonly Scuff[]): number =>
  Math.min(0.25, new Set(scuffs.map(({ of }) => of)).size / 700);

export const createWear = () => {
  const texels = new Uint8Array(WIDE * DEEP * 2);
  const paint = wearPainter(texels);
  const wearDull = { value: 0 };
  const map = new DataTexture(texels, WIDE, DEEP, RGFormat);
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return {
    uniforms: {
      wearMap: { value: map },
      wearDull,
      wearArea: {
        value: new Vector4(WEAR_AREA.x, WEAR_AREA.z, 1 / WEAR_AREA.width, 1 / WEAR_AREA.depth),
      },
    },
    paint(scuffs: readonly Scuff[]): void {
      paint(scuffs);
      wearDull.value = dullness(scuffs);
      map.needsUpdate = true;
    },
    dispose: () => map.dispose(),
  };
};
