import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { BASES, distance, yawToward } from "@blipit/scene3d/field/geometry";
import { sampleRoot, turnBy } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack, PathKey } from "@blipit/scene3d/timeline/types";
import type { RecordedPitch } from "@feat/gameplay/context/playEvents";

import { ActorDraft } from "./actorDraft";
import type { PlayScript } from "./playScript";
import { TICKS } from "./recordedBall";
import { travel } from "./route";

type Break = NonNullable<RecordedPitch["runnerBreak"]>;

// A committed runner can read the pitcher before the stretch begins.
// Do not infer a start from a future touch or add a second break clip.
const measured = (jump: Break, flight: number) => {
  const { samples, velocity, from } = jump;
  if (
    (from !== 1 && from !== 2) ||
    samples.length < 3 ||
    samples.length > 120 ||
    !velocity.every(Number.isFinite)
  )
    return;
  const [start, x, z] = samples[0];
  const lead: GroundPoint = [x, z];
  const speed = Math.hypot(...velocity);
  if (
    start >= -flight ||
    start < -flight - 1.51 ||
    speed < 1 ||
    speed > 11 ||
    samples.at(-1)![0] !== 0 ||
    !samples.some(([t]) => Math.abs(t + flight) < 1e-6)
  )
    return;
  const base = BASES[from - 1];
  const target = BASES[from];
  const yaw = yawToward(base, target);
  const ux = Math.sin(yaw),
    uz = Math.cos(yaw);
  const along = (x - base[0]) * ux + (z - base[1]) * uz;
  if (
    along < 3 ||
    along > 9 ||
    Math.abs((x - base[0]) * uz - (z - base[1]) * ux) > 0.03 ||
    velocity[0] * ux + velocity[1] * uz < speed - 0.01
  )
    return;
  let last = 0;
  for (const [i, sample] of samples.entries()) {
    if (!sample.every(Number.isFinite)) return;
    if (!i) continue;
    const [t, a, b] = samples[i - 1];
    const dt = sample[0] - t;
    if (dt <= 0 || dt > 0.040001) return;
    const dx = sample[1] - a,
      dz = sample[2] - b;
    const pace = (dx * ux + dz * uz) / dt;
    if (Math.abs(dx * uz - dz * ux) > 0.001 || pace < last - 0.01 || pace > last + 0.31) return;
    last = pace;
  }
  if (Math.abs(last - speed) > 0.16) return;
  return { start, lead, speed, yaw };
};

/** Single-leg projection for review. Do not select this by outcome in live playback. */
export const projectRunnerBreak = (script: PlayScript, release: number): PlayScript => {
  const { event } = script;
  if (event.kind !== "pitch" || event.outcome !== "in_play") return script;
  const record = event.recorded;
  const jump = record?.runnerBreak;
  if (!record?.track || !jump || jump.source !== "tracked" || !Number.isFinite(release))
    return script;
  const { runner, from, samples } = jump;
  if (
    event.before.baseRunnerIds?.[from - 1] !== runner ||
    !event.moves.some((m) => m.playerId === runner && m.from === from - 1 && m.to === from)
  )
    return script;
  const actor = script.actors.find((a) => a.role === "runner_" + from && a.playerId === runner);
  const stance = actor?.segments.find((s) => s.motion === "runner_lead");
  if (!actor || !stance) return script;
  const flight = record.flight.arrives + (record.launch?.after ?? 0);
  const observed = measured(jump, flight);
  if (!observed) return script;
  const { start, lead, speed, yaw } = observed;
  const zero = release + flight;
  const begins = zero + start;
  const set = script.actors
    .find((a) => a.role === "P")
    ?.segments.findLast((s) => s.motion === "pitch_set" && s.t0 < release);
  if (!set) return script;
  const ends = Math.min(stance.t0, set.t0);
  const here = sampleRoot(actor, ends);
  const t0 = ends - distance(here.at, lead) / 1.2;
  if (
    t0 < 0.3 ||
    ends - t0 < 0.45 ||
    begins - ends < 0.25 ||
    actor.path.some((k) => k.t >= t0 && k.t < stance.t1) ||
    Math.abs(here.speed) > 0.01
  )
    return script;

  // Hand back at the existing stop. Sliding and rounding need their own joins.
  const run = actor.segments.find((s) => s.motion === "run" && s.t1 > zero);
  if (!run || !actor.secondBasePlant || run.t1 < actor.secondBasePlant) return script;
  const end = run.t1;
  const at = sampleRoot(actor, end).at;
  const [, x, z] = samples.at(-1)!;
  // The contact position must agree with the initial centimetre sample.
  // Incomplete or mismatched evidence never changes the lead.
  const column = record.track.who.indexOf(runner);
  const row = record.track.rows[0];
  if (
    column < 0 ||
    !row ||
    record.track.from !== 0 ||
    !(Math.hypot(row[2 * column] / 100 - x, row[2 * column + 1] / 100 - z) <= 0.01)
  )
    return script;
  // A runner already moving at contact can spend more than half this
  // short leg braking. Fit a coast from the inherited speed over the
  // original distance, leaving the last step and the clock untouched.
  const ramp = 0.36;
  const down = 54 / TICKS;
  if (end - zero < ramp + down) return script;
  const metres = distance([x, z], at);
  const top = (metres - (speed * ramp) / 2) / (end - zero - (ramp + down) / 2);
  if (top <= 0 || top > 11 || Math.abs(top - speed) > 7 * ramp) return script;
  const slowing = (left: number): GroundPoint => {
    const k = (top * left * left) / (2 * down * metres);
    return [at[0] + (x - at[0]) * k, at[1] + (z - at[1]) * k];
  };
  const finish = travel([[x, z], slowing(down)], {
    t0: zero,
    t1: end - down,
    from: speed,
    ramp,
    carry: true,
  });
  if (
    !finish ||
    Math.abs(finish.topSpeed - top) > 0.01 ||
    Math.abs(turnBy(yaw, finish.keys[0].yaw ?? yaw, 1) - yaw) > 0.15
  )
    return script;

  // Keep the speed of a short braking stride resolved at the engine tick.
  const count = Math.round(down * TICKS);
  for (let i = 1; i <= count; i++) {
    const left = (count - i) / TICKS;
    finish.keys.push({ t: end - left, at: slowing(left), yaw });
  }
  const steps = new ActorDraft(
    { ...actor, ...here, idle: "runner_lead", side: "R" },
    actor.physique,
  );
  steps.shuffle({ t0, t1: ends, to: lead, yaw: here.yaw });
  // The clip quantizes duration and displacement. Join on its real exit
  // and reject a stance that would have to slide to make up the difference.
  if (distance(steps.where(steps.arrival).at, lead) > 0.005) return script;
  const keys: PathKey[] = samples.map(([t, x, z]) => ({
    t: zero + t,
    at: [x, z],
    yaw: turnBy(here.yaw, yaw, Math.min(1, (t - start) / 0.45)),
  }));
  const updated: ActorTrack = {
    ...actor,
    path: [
      ...actor.path.filter((k) => k.t < t0),
      ...steps.track.path.filter((k) => k.t >= t0),
      ...keys,
      ...finish.keys,
      ...actor.path.filter((k) => k.t > end),
    ],
    segments: [
      ...actor.segments.filter((s) => s.t0 < t0).map((s) => ({ ...s, t1: Math.min(s.t1, t0) })),
      ...steps.track.segments.filter((s) => s.motion === "field_shuffle"),
      { ...stance, t0: steps.arrival, t1: begins },
      { ...run, t0: begins },
      ...actor.segments.filter((s) => s.t0 >= end),
    ],
  };
  return { ...script, actors: script.actors.map((a) => (a === actor ? updated : a)) };
};
