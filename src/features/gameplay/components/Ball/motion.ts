import type { BallPath, Track } from "@blipit/engine";
import type { PickoffEvent, RecordedPitch } from "@feat/gameplay/context/playEventTypes";

import { TICKS_PER_SECOND } from "./constants";

type Point = [x: number, height: number, z: number];
type Recording = Pick<RecordedPitch, "path" | "track" | "steps"> & {
  flight: Pick<
    RecordedPitch["flight"],
    "arrives" | "release" | "position" | "crossing" | "crosses"
  >;
  launch: Pick<NonNullable<RecordedPitch["launch"]>, "origin" | "after"> | null;
};

type ThrowOver = Pick<
  PickoffEvent["pickoff"],
  "loose" | "catchTick" | "returnTick" | "tagTick" | "recoveryTick" | "advanceTick"
> &
  Partial<Pick<PickoffEvent["pickoff"], "path" | "miss">>;

interface Source {
  kind: string;
  outcome?: string;
  recorded?: Recording;
  pickoff?: ThrowOver;
}

interface Segment {
  path: BallPath;
  until: number;
}

interface Clip {
  from: number;
  end: number;
  pitch?: { start: Point; finish: Point };
  track?: Track | null;
  segments: Segment[];
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Points are relative to each release. Never extrapolate into an unrecorded gap. */
function onPath(path: BallPath, tick: number): Point | undefined {
  const at = tick - path.startTick;
  const points = path.points;
  const first = points[0],
    last = points.at(-1);
  if (!first || !last || at < first[0] || at > last[0]) return;
  let lo = 0,
    hi = points.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid]![0] <= at) lo = mid;
    else hi = mid;
  }
  const a = points[lo]!,
    b = points[hi]!;
  const t = b[0] === a[0] ? 0 : (at - a[0]) / (b[0] - a[0]);
  return [mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)];
}

/** The last three columns record possession, including the carry between catch and throw. */
function tracked(track: Track, tick: number): Point | undefined {
  const row = (tick - track.from) / track.every;
  const i = Math.floor(row);
  const a = track.rows[i],
    b = track.rows[i + 1] ?? a;
  if (!a || !b || a.length < 3 || b.length !== a.length) return;
  const coordinate = (n: number) => mix(a.at(n)!, b.at(n)!, row - i) / 100;
  return [coordinate(-3), coordinate(-2), coordinate(-1)];
}

/** Keep the detailed bounce and wall samples, but stop forecasts at the actual glove. */
export function classicClip({ kind, outcome, recorded, pickoff }: Source): Clip | undefined {
  if (kind === "pickoff" && pickoff) {
    const { path, loose, catchTick, returnTick, tagTick, recoveryTick, advanceTick } = pickoff;
    const end = Math.max(catchTick, returnTick, tagTick ?? 0, recoveryTick ?? 0, advanceTick ?? 0);
    if (!path?.points.length || end <= 0) return;
    // An overthrow keeps its original path past the bag. Only a dropped catch
    // starts a second flight there. Neither can roll on past recovery.
    const until = pickoff.miss === "throw" ? (recoveryTick ?? end) : catchTick;
    const segments = [{ path, until }];
    if (loose) segments.push({ path: loose, until: recoveryTick ?? end });
    return { from: 0, end, segments };
  }
  if (!recorded || outcome === "intentional_walk" || (kind !== "pitch" && kind !== "steal")) return;
  const { flight, track, path, launch, steps } = recorded;
  const finish =
    launch?.origin ?? (launch ? flight.position : (flight.crossing ?? flight.position));
  const seconds = launch
    ? flight.arrives + (launch.after ?? 0)
    : (flight.crosses ?? flight.arrives);
  // Only the release and plate/contact measurements survive a pitch, so draw their chord.
  const pitch =
    flight.release && finish && seconds > 0 && !track?.from
      ? { start: flight.release, finish }
      : undefined;
  const from = pitch ? -seconds * TICKS_PER_SECOND : (track?.from ?? 0);
  let end = track?.rows.length ? track.from + (track.rows.length - 1) * track.every : 0;
  const segments: Segment[] = [];
  let active = path;
  for (const step of steps) {
    if (step.type === "out") {
      end = Math.max(end, step.out.tick);
      continue;
    }
    end = Math.max(end, step.tick);
    if (step.type === "misplayed" && step.untouched) continue;
    if (
      step.type !== "fielded" &&
      step.type !== "misplayed" &&
      step.type !== "threw" &&
      step.type !== "struck" &&
      step.type !== "ballOver"
    )
      continue;
    const until =
      step.type === "fielded" || step.type === "misplayed"
        ? (step.touchTick ?? step.tick)
        : step.type === "struck"
          ? (step.path?.startTick ?? step.tick)
          : step.tick;
    if (active) segments.push({ path: active, until });
    active =
      step.type === "threw"
        ? (step.path ?? null)
        : step.type === "struck"
          ? (step.path ?? null)
          : step.type === "misplayed"
            ? (step.deflection ?? null)
            : null;
  }
  if (active && track?.rows.length) segments.push({ path: active, until: end });
  if (end <= from) return;
  return { from, end, segments, track, pitch };
}

export function sampleClassic(clip: Clip, progress: number): { tick: number | null; ball?: Point } {
  const tick = mix(clip.from, clip.end, progress);
  if (tick < 0 && clip.pitch) {
    const { start, finish } = clip.pitch;
    const t = 1 - tick / clip.from;
    return {
      tick: null,
      ball: [mix(start[0], finish[0], t), mix(start[1], finish[1], t), mix(start[2], finish[2], t)],
    };
  }
  for (const { path, until } of clip.segments) {
    if (tick > until) continue;
    const ball = onPath(path, tick);
    if (ball) return { tick, ball };
  }
  const ball = clip.track ? tracked(clip.track, tick) : undefined;
  return { tick, ball: ball ?? (tick === 0 ? clip.pitch?.finish : undefined) };
}
