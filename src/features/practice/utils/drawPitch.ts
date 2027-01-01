import type { PitchFlight, PitchKind, PlateSpot } from "@blipit/engine";
import { pitchPoint } from "@blipit/scene3d/field/strikeZone";

/** Invert the shared zone projection at home plate, then face it from the rubber. */
export function actualSpot(
  { crossing, spot }: Pick<PitchFlight, "crossing" | "spot">,
  heightCm: number,
): PlateSpot {
  if (!crossing) return { x: -spot.x, y: spot.y };
  const scale = heightCm / 183;
  const [, middle] = pitchPoint({ x: 0, y: 0 }, scale, 0);
  const [right, top] = pitchPoint({ x: 1, y: 1 }, scale, 0);
  return { x: -crossing[0] / right, y: (crossing[1] - middle) / (top - middle) };
}

export const start = { x: 0, y: -2.7 };
export const duration = 900;
const bend: Record<PitchKind, number> = {
  fastball: 0,
  sinker: -0.45,
  cutter: 0.35,
  slider: 0.85,
  curveball: 1.1,
  changeup: -0.3,
  splitter: -0.15,
};
const drop: Partial<Record<PitchKind, number>> = {
  curveball: 0.65,
  splitter: 0.55,
  changeup: 0.38,
  sinker: 0.25,
};
type Guide = (progress: number) => PlateSpot;
interface Shape {
  kind: PitchKind;
  left: boolean;
  at: PlateSpot;
}

/** Seen from the mound. A glove-side finish starts out toward the throwing arm. */
export const curve =
  ({ kind, left, at }: Shape): Guide =>
  (t) => {
    const arc = 4 * t * (1 - t);
    return {
      x: at.x * t + (left ? -1 : 1) * bend[kind] * arc,
      y: start.y * (1 - t) + at.y * t + (drop[kind] ?? 0) * arc,
    };
  };
const distance = (a: PlateSpot, b: PlateSpot) => Math.hypot(a.x - b.x, a.y - b.y);
export const samples = (guide: Guide) => Array.from({ length: 21 }, (_, i) => guide(i / 20));

/** Compare at equal distances along both paths, independent of event rate and drawing speed. */
function spaced(line: PlateSpot[]) {
  const lengths = [0];
  for (let i = 1; i < line.length; i++)
    lengths.push(lengths[i - 1]! + distance(line[i - 1]!, line[i]!));
  let j = 1;
  return samples((t) => {
    const d = t * lengths.at(-1)!;
    while (j < line.length - 1 && lengths[j]! < d) j++;
    const a = line[j - 1]!,
      b = line[j]!;
    const f = (d - lengths[j - 1]!) / (lengths[j]! - lengths[j - 1]! || 1);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  });
}
/** Keep the full gesture even when a pen sends hundreds of points per second. */
export function extendTrace(line: PlateSpot[], next: PlateSpot): PlateSpot[] {
  const kept = line.length >= 512 ? spaced(line) : line;
  return [...kept, next];
}

const score = (error: number) => Math.max(0, Math.round(100 * (1 - error)));
export const grade = (line: PlateSpot[], guide: Guide) => {
  if (line.length < 2) return 0;
  const expected = spaced(samples(guide));
  return score(
    spaced(line).reduce((sum, p, i) => sum + distance(p, expected[i]!), 0) / expected.length,
  );
};
export const release = (ms: number) => score(Math.abs(ms - duration) / duration);
export function goal(hits: number) {
  const centers = [
    [0, 0],
    [0.48, 0.5],
    [-0.5, -0.48],
    [-0.45, 0.45],
    [0.5, -0.5],
  ];
  const [x, y] = centers[hits % centers.length]!;
  return { x: x!, y: y!, radius: Math.max(0.22, 0.6 - 0.1 * hits) };
}

/** Signed deviation along the gesture, independent of sampling speed. */
export function deviation(line: PlateSpot[], guide: Guide) {
  const expected = spaced(samples(guide));
  return spaced(line).reduce(
    (off, p, i) => ({
      x: off.x + (p.x - expected[i]!.x) / expected.length,
      y: off.y + (p.y - expected[i]!.y) / expected.length,
    }),
    { x: 0, y: 0 },
  );
}

/** A repeated mistake has a repeatable effect on intent. Only the engine adds pitcher variance. */
export function request({
  aim,
  quality,
  off,
}: {
  aim: PlateSpot;
  quality: number;
  off: PlateSpot;
}) {
  const length = Math.hypot(off.x, off.y);
  if (!length || quality === 100) return aim;
  const amount = ((100 - quality) * 0.011) / length;
  return { x: aim.x + off.x * amount, y: aim.y + off.y * amount };
}

/** Free drawing chooses among pitches available to the person on the mound. */
export function matchGesture(line: PlateSpot[], kinds: readonly PitchKind[], left: boolean) {
  const at = line.at(-1)!;
  let best = kinds[0]!;
  let highest = -1;
  for (const kind of kinds) {
    const score = grade(line, curve({ kind, left, at }));
    if (score > highest) {
      best = kind;
      highest = score;
    }
  }
  return best;
}
