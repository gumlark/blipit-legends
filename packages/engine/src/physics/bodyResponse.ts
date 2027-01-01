import type { BodyFrame, BodyRig } from "./bodyRig";
import type { Trunk } from "./bump";

/** Specific forces (m/s²) and change in vertical speed (m/s). Apply once per
 * plant, never add a complete plant impulse to each live-ball tick. */
export interface BodyResponse {
  rig: BodyRig;
  drive: number;
  stop: number;
  brace: number;
  landing: number;
  windup: number;
  kneeRatio?: number;
  kneeWindup: number;
  /** For when he runs into somebody. Left out by older callers: an average man. */
  trunk?: Trunk;
}

/** Height in metres at peak forward hand speed on this support. Old profiles
 * have only the standing throw, or no recorded motion at all. */
export function releaseHeight(body: BodyResponse | undefined, kneeling: boolean): number {
  const fallback = kneeling ? 0.84 : 1.2;
  const rig = body?.rig;
  if (!rig || !body || !(rig.stepSeconds > 0)) return fallback;
  const frames = kneeling ? rig.knees : rig.throw;
  const time = kneeling ? body.kneeWindup : body.windup;
  const frame = frames?.[Math.round(time / rig.stepSeconds)];
  const height = frame?.handR[1];
  return height && height > 0 && Number.isFinite(height) ? height : fallback;
}

/** Average the strongest sustained interval, not a single solver spike. */
function support(frames: BodyFrame[], axis: 0 | 1, rig: BodyRig) {
  const width = Math.max(1, Math.round(0.1 / rig.stepSeconds));
  let peak = 0;
  for (let end = width; end < frames.length; end++) {
    let impulse = 0;
    for (let i = end - width + 1; i <= end; i++) impulse += frames[i]?.groundImpulse[axis] ?? 0;
    peak = Math.max(peak, impulse / (rig.massKg * rig.stepSeconds * width));
  }
  return peak;
}

function release(frames: BodyFrame[]) {
  let forward = 0;
  let time = 0;
  for (const [i, frame] of frames.entries()) {
    if (frame.handVelocity[0] > forward) {
      time = i;
      forward = frame.handVelocity[0];
    }
  }
  return { time, forward };
}

/** Reduce the five recorded actions once, outside the live loop. The
 * horizontal traction budget is normal force times the cleat coefficient.
 * The skid already loses energy to cloth friction, so only count support
 * *above* body weight toward the extra braking at a bag. */
export function bodyResponse(rig: BodyRig): BodyResponse {
  const { grip } = rig;
  const standing = release(rig.throw);
  const loaded = support(rig.slide, 1, rig);
  return {
    rig,
    drive: support(rig.run, 0, rig),
    stop: grip * support(rig.field, 1, rig),
    brace: grip * Math.max(0, loaded - 9.81),
    landing: Math.max(0, (rig.slide.at(-1)?.velocity[1] ?? 0) - (rig.slide[0]?.velocity[1] ?? 0)),
    windup: standing.time * rig.stepSeconds,
    kneeWindup: (rig.knees ? release(rig.knees).time : standing.time) * rig.stepSeconds,
    kneeRatio:
      rig.knees && standing.forward > 0
        ? Math.min(1, Math.max(0, release(rig.knees).forward / standing.forward))
        : undefined,
  };
}
