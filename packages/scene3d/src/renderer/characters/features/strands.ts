import { cosmeticFor } from "../../../timeline/cosmetic";

/** Pixels across the tile of hairs. */
export const STRANDS = 256;

/** How much of a tile hairs cover, and in which direction they lie. */
type Lay = "straight" | "curly";

const HAIRS: Record<Lay, { count: number; long: number; bend: number; spread: number }> = {
  straight: { count: 2600, long: 70, bend: 0.006, spread: 0.22 },
  curly: { count: 900, long: 38, bend: 0.32, spread: 6.3 },
};

const drawn = new Map<Lay, Float32Array>();

/**
 * A tile of single hairs, 0 for a gap to 1 for the hair on top. Drawn here so that nothing has to
 * be downloaded, and the same every time. It repeats in both directions.
 */
export const strandsOf = (lay: Lay): Float32Array => {
  const known = drawn.get(lay);
  if (known) return known;
  const { count, long, bend, spread } = HAIRS[lay];
  const wide = lay === "curly" ? 2 : 1;
  const random = cosmeticFor(`strands:${lay}`).next;
  const tile = new Float32Array(STRANDS * STRANDS);
  for (let hair = 0; hair < count; hair++) {
    let x = random() * STRANDS;
    let y = random() * STRANDS;
    let heading = (random() - 0.5) * spread;
    const turn = (random() - 0.5) * 2 * bend + (lay === "curly" ? bend * 0.6 : 0);
    // Later hairs lie on top and catch more light.
    const light = 0.25 + 0.75 * (hair / count) * (0.7 + 0.3 * random());
    const steps = long * (0.5 + random());
    for (let step = 0; step < steps; step++) {
      const end = Math.min(1, (steps - step) / 8);
      // Curls are locks of hair, thicker than one hair.
      for (let side = 0; side < wide * wide; side++) {
        const i = (Math.floor(x) + (side % wide)) & (STRANDS - 1);
        const j = (Math.floor(y) + Math.floor(side / wide)) & (STRANDS - 1);
        tile[j * STRANDS + i] = Math.max(tile[j * STRANDS + i], light * (0.6 + 0.4 * end));
      }
      heading += turn;
      x += Math.sin(heading);
      y += Math.cos(heading);
    }
  }
  drawn.set(lay, tile);
  return tile;
};

/** The hair at a place on the tile, from its nearest pixel. */
export const strandAt = (tile: Float32Array, u: number, v: number): number => {
  const i = Math.floor(u * STRANDS) & (STRANDS - 1);
  const j = Math.floor(v * STRANDS) & (STRANDS - 1);
  return tile[j * STRANDS + i];
};
/** The same between two pixels, for what somebody close by would see is made of squares. */
export const softStrandAt = (tile: Float32Array, u: number, v: number): number => {
  let hair = 0;
  for (let k = 0; k < 4; k++)
    hair += strandAt(tile, u + ((k & 1) - 0.5) / STRANDS, v + ((k >> 1) - 0.5) / STRANDS) / 4;
  return hair;
};

const ranked = new Map<Lay, Float32Array>();
/** The same tile with every height equally common, for drawing lots between its hairs. */
export const lotsOf = (lay: Lay): Float32Array => {
  const known = ranked.get(lay);
  if (known) return known;
  const tile = strandsOf(lay);
  const below = new Uint32Array(257);
  for (const height of tile) below[Math.floor(height * 255) + 1]++;
  for (let k = 1; k < below.length; k++) below[k] += below[k - 1];
  const lots = tile.map((height) => {
    const k = Math.floor(height * 255);
    return (below[k] + below[k + 1]) / (2 * tile.length);
  });
  ranked.set(lay, lots);
  return lots;
};
