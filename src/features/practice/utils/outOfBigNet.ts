import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { turnFromNet } from "@blipit/scene3d/timeline/ballTurn";
import type { BallSegment, BigNetTouch } from "@blipit/scene3d/timeline/types";

/** Pictures a second in which a ball is written down that the net let fall. */
const RATE = 60;
/** Seconds after which it surely lies still. */
const LONGEST = 10;
/** Metres between two pictures of a ball that lies still. */
const STILL = 1e-4;

/** The big net behind home, for a ball that got there. The cage and the screen stop most of them. */
export const netBehind = (script: PlayScript, isStopped: boolean): BigNetTouch | null => {
  if (!script.inNet || isStopped) return null;
  // In a game the catcher soon holds another ball. Here nobody does.
  const { until: _, ...touch } = script.inNet;
  return touch;
};

/**
 * The same play with the way down from the net written into the ball, so that the ball can go on by
 * the clock of the next pitch, when the net has forgotten it.
 */
export const outOfBigNet = (script: PlayScript): PlayScript => {
  const { inNet } = script;
  if (!inNet?.falls) return script;
  const { t: met, falls, turns } = inNet;
  const steps = LONGEST * RATE;
  const places = Array.from({ length: steps + 1 }, (_, i): Vec3 => falls(i / RATE));
  const moves = (i: number) =>
    Math.hypot(...places[i]!.map((v, k) => v - places[i - 1]![k]!)) > STILL;
  let last = steps;
  while (last > 1 && !moves(last)) last--;
  /** As the net has turned it by then. */
  const turnedAt = (t: number) => {
    const turned = turnFromNet(script, t + 1e-6)?.turn;
    return turned && { turned };
  };
  const down = places.slice(0, last).map((from, i): BallSegment => {
    const [t0, t1] = [met + i / RATE, met + (i + 1) / RATE];
    const spin = turns?.((i + 0.5) / RATE).spin;
    return { t0, t1, kind: "flight", from, to: places[i + 1]!, accel: [0, 0, 0], continuation: i > 0, ...(spin && { spin }), ...turnedAt(t0) }; // prettier-ignore
  });
  const lies = met + last / RATE;
  const before = script.ball
    .filter(({ t0 }) => t0 < met)
    .map((segment): BallSegment => {
      if (segment.t1 <= met) return segment;
      return segment.kind === "flight"
        ? { ...segment, t1: met, to: places[0]! }
        : { ...segment, t1: met };
    });
  const ball: BallSegment[] = [
    ...before,
    ...down,
    { t0: lies, t1: lies + 60, kind: "dead", at: places[last]!, ...turnedAt(lies) },
  ];
  return { ...script, ball, inNet: null };
};
