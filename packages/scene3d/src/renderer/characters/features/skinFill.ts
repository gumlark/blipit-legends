/** A small picture, three numbers to a pixel, with a weight that says how much is known. */
interface Known {
  size: number;
  color: Float32Array;
  weight: Float32Array;
}

const half = ({ size, color, weight }: Known): Known => {
  const small = size / 2;
  const out = { size: small, color: new Float32Array(small * small * 3), weight: new Float32Array(small * small) }; // prettier-ignore
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const from = y * size + x;
      const to = (y >> 1) * small + (x >> 1);
      out.weight[to] += weight[from];
      for (let k = 0; k < 3; k++) out.color[to * 3 + k] += color[from * 3 + k] * weight[from];
    }
  for (let i = 0; i < small * small; i++) {
    for (let k = 0; k < 3; k++) out.color[i * 3 + k] /= out.weight[i] || 1;
    out.weight[i] = Math.min(1, out.weight[i]);
  }
  return out;
};

const clampTo = (value: number, size: number) => Math.min(size - 1, Math.max(0, value));

/** Reads a color between the pixels. `u` and `v` go from 0 to 1, from the upper left corner. */
export const colorAt = (
  color: Float32Array,
  size: number,
  u: number,
  v: number,
  out: [number, number, number],
): [number, number, number] => {
  const [x, y] = [u * size - 0.5, v * size - 0.5];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [s, t] = [x - i, y - j];
  const [left, right] = [clampTo(i, size), clampTo(i + 1, size)];
  const [top, bottom] = [clampTo(j, size) * size, clampTo(j + 1, size) * size];
  for (let k = 0; k < 3; k++) {
    const a = color[(top + left) * 3 + k] * (1 - s) + color[(top + right) * 3 + k] * s;
    const b = color[(bottom + left) * 3 + k] * (1 - s) + color[(bottom + right) * 3 + k] * s;
    out[k] = a * (1 - t) + b * t;
  }
  return out;
};

/** Spreads what is known smoothly over the gaps, however wide they are. */
export const fillGaps = (known: Known): Float32Array => {
  if (known.size === 1) return known.color;
  const small = half(known);
  const around = fillGaps(small);
  const { size, color, weight } = known;
  const out = new Float32Array(color.length);
  const guess: [number, number, number] = [0, 0, 0];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      colorAt(around, small.size, (x + 0.5) / size, (y + 0.5) / size, guess);
      for (let k = 0; k < 3; k++)
        out[i * 3 + k] = color[i * 3 + k] * weight[i] + guess[k] * (1 - weight[i]);
    }
  return out;
};
