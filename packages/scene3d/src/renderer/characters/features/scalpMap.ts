import { SKULL } from "../tuck";
import type { Vector } from "./hairFall";
import type { Root } from "./hairRoots";

/** Cells round the head and from its foot to its top, about five millimetres wide. */
const [AROUND, UP] = [144, 72];
/** Triangles are measured about this often, in metres. */
const EVERY = 0.004;
/** Metres that a hair keeps from the skin. */
const CLEAR = 0.0018;

/**
 * How far the skin that hair grows on is from the middle of the skull, by direction. A hair is
 * bent as if it lay on a ball, and heads have dents and folds where it would end up inside.
 */
export class ScalpMap {
  private readonly sum = new Float32Array(AROUND * UP);
  private readonly count = new Uint16Array(AROUND * UP);

  constructor(plots: readonly Root[][]) {
    for (const [a, b, c] of plots) {
      const long = Math.max(
        ...[b, c].map(({ at }) => Math.hypot(...at.map((value, k) => value - a.at[k]))),
      );
      const steps = Math.min(16, Math.max(2, Math.ceil(long / EVERY)));
      for (let i = 0; i <= steps; i++)
        for (let j = 0; j <= steps - i; j++) {
          const [s, t] = [i / steps, j / steps];
          this.note(a.at.map((v, k) => v * (1 - s - t) + b.at[k] * s + c.at[k] * t) as Vector);
        }
    }
  }

  private placeOf([x, y, z]: Vector): { r: number; across: number; high: number } {
    const [dx, dy, dz] = [x - SKULL[0], y - SKULL[1], z - SKULL[2]];
    return {
      r: Math.hypot(dx, dy, dz),
      across: (Math.atan2(dx, dz) / Math.PI + 1) * 0.5 * AROUND,
      high: (Math.atan2(dy, Math.hypot(dx, dz)) / Math.PI + 0.5) * UP,
    };
  }

  private note(at: Vector): void {
    const { r, across, high } = this.placeOf(at);
    const cell = Math.min(UP - 1, Math.floor(high)) * AROUND + (Math.floor(across) % AROUND);
    this.sum[cell] += r;
    this.count[cell]++;
  }

  /** Between the middles of cells. Cells without skin don't count. */
  private reach(across: number, high: number): number {
    const [i, j] = [Math.floor(across - 0.5), Math.floor(high - 0.5)];
    const [s, t] = [across - 0.5 - i, high - 0.5 - j];
    let [sum, share] = [0, 0];
    for (const [di, dj, w] of [
      [0, 0, (1 - s) * (1 - t)],
      [1, 0, s * (1 - t)],
      [0, 1, (1 - s) * t],
      [1, 1, s * t],
    ]) {
      // prettier-ignore
      if (j + dj < 0 || j + dj >= UP) continue;
      const cell = (j + dj) * AROUND + ((i + di + AROUND) % AROUND);
      if (this.count[cell] === 0) continue;
      sum += (this.sum[cell] / this.count[cell]) * w;
      share += w;
    }
    return share > 0 ? sum / share : 0;
  }

  /** Moves every point of a hair but its root out of the skin. */
  lift(path: readonly Vector[]): void {
    for (const at of path.slice(1)) {
      const { r, across, high } = this.placeOf(at);
      const least = this.reach(across, high) + CLEAR;
      if (r >= least || r === 0) continue;
      for (let k = 0; k < 3; k++) at[k] = SKULL[k] + ((at[k] - SKULL[k]) * least) / r;
    }
  }
}
