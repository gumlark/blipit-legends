import { getMotionInfo } from "@blipit/scene3d/motion";
import { gameBallShows, handPoints, hidesGameBall } from "@blipit/scene3d/timeline/sampling";
import type { ActorSegment, ActorTrack, BallSegment } from "@blipit/scene3d/timeline/types";

/** Hands and ball agree: nobody works a ball they don't have, and fingers close only on a real one. */

interface Balls {
  ball: BallSegment[];
  spareBalls: BallSegment[][];
}

/** When the ball is out of the glove while it is rubbed up, or null if there is none to rub. */
const rubbedIn = (
  { motion, t0, t1, offset }: ActorSegment,
  ball: readonly BallSegment[],
): readonly [number, number] | null => {
  const { touch = 0, release = 0 } = getMotionInfo(motion).markers;
  const [from, to] = [t0 - offset + touch, t0 - offset + release];
  const inGlove = ball.some(
    (s) => s.kind === "held" && s.by === "P" && s.hand === "glove" && s.t0 <= t0 && s.t1 >= to,
  );
  return inGlove && from >= t0 && to <= t1 ? [from, to] : null;
};

/** Into the bare hand and back into the glove, within the time it was held in the glove. */
const takeOut = (
  ball: readonly BallSegment[],
  [from, to]: readonly [number, number],
): BallSegment[] =>
  ball.flatMap((s): BallSegment[] =>
    s.kind === "held" && s.t0 <= from && s.t1 >= to
      ? [
          { ...s, t1: from },
          { ...s, t0: from, t1: to, hand: "throwing" },
          { ...s, t0: to },
        ]
      : [s],
  );

/** The bare hand needs the glove open to get at the ball: seconds before it has it. */
const REACHES_IN = 0.1;

type Span = readonly [from: number, to: number];
/** When a ball lies in the glove of `role`, from its touch until the bare hand reaches in for it. */
const inGlove = (ball: readonly BallSegment[], role: ActorTrack["role"]): Span[] =>
  ball.flatMap((s, i): Span[] => {
    if (s.kind !== "held" || s.by !== role || s.hand !== "glove") return [];
    const next = ball[i + 1];
    const taken = next?.kind === "held" && next.by === role && next.hand === "throwing";
    return [[s.t0, taken ? Math.max(s.t0, s.t1 - REACHES_IN) : s.t1]];
  });

const without = (spans: readonly Span[], [from, to]: Span): Span[] =>
  spans.flatMap(([a, b]): Span[] =>
    [[a, Math.min(b, from)] as const, [Math.max(a, to), b] as const].filter(([x, y]) => x < y),
  );

/** One after the other, and as one where the next starts as the last ends. */
const joined = (spans: readonly Span[]): Span[] =>
  [...spans]
    .sort(([a], [b]) => a - b)
    .reduce<Span[]>((all, span) => {
      const last = all.at(-1);
      if (!last || span[0] > last[1] + 1e-6) return [...all, span];
      return [...all.slice(0, -1), [last[0], Math.max(last[1], span[1])]];
    }, []);

/** Nobody's glove is shut around the game ball while another one is played with. */
const glovesOn = ({ ball, spareBalls }: Balls, role: ActorTrack["role"]): Span[] => {
  const hidden = hidesGameBall({ spareBalls });
  return joined([
    ...hidden.reduce(without, inGlove(ball, role)),
    ...spareBalls.flatMap((spare) => inGlove(spare, role)),
  ]);
};

/** Metres between the hands within which the bare one is inside the glove. */
const INSIDE = 0.15;
/** Seconds between two looks at where the hands are. */
const LOOKS = 0.05;
/** So many looks apart, two that find the hand inside leave no time between them open. */
const SPEAKS_FOR = Math.floor((REACHES_IN + LOOKS) / LOOKS + 1e-6);
/** Metres a second that a pitcher's hands come together at most. */
const FASTEST = 5;

/**
 * The looks that find the hand inside. Each one takes long, so there is none where the ones around
 * it speak for all of the time, or where the hand can't have come back yet.
 */
const looksInside = (track: ActorTrack, looks: readonly number[]): number[] => {
  const seen: number[] = [];
  const apart = (i: number): number => {
    const { glove, throwing } = handPoints(track, looks[i]!);
    return Math.hypot(...glove.map((v, axis) => v - throwing[axis]!));
  };
  const gapAt = (i: number): number => (seen[i] ??= apart(i));
  const found: number[] = [];
  for (let i = 0; i < looks.length; ) {
    const room = gapAt(i) - INSIDE;
    if (room >= 0) {
      i += Math.max(1, Math.ceil(room / (FASTEST * LOOKS)));
      continue;
    }
    found.push(looks[i]!);
    const next = i + SPEAKS_FOR;
    i = next < looks.length && gapAt(next) < INSIDE ? next : i + 1;
  }
  return found;
};

/** A pitcher's hand waits at the ball in his glove, which can't shut on it. */
const handInside = (track: ActorTrack, spans: readonly Span[]): Span[] =>
  spans.flatMap(([from, to]) =>
    track.segments
      .filter(({ motion, t0, t1 }) => motion.startsWith("pitch_") && t0 < to && t1 > from)
      .flatMap(({ t0, t1 }) => {
        const [a, b] = [Math.max(from, t0), Math.min(to, t1)];
        const looks = Array.from({ length: Math.ceil((b - a) / LOOKS) }, (_, i) => a + i * LOOKS);
        return looksInside(track, looks).map((t) => [t - REACHES_IN, t + LOOKS] as const);
      }),
  );

/** When his glove is shut around a ball. */
const shutBy = (track: ActorTrack, balls: Balls): Span[] => {
  const spans = joined([...(track.ballInGlove ?? []), ...glovesOn(balls, track.role)]);
  return track.role === "P" ? joined(handInside(track, spans)).reduce(without, spans) : spans;
};

export const handleBall = (
  actors: readonly ActorTrack[],
  { ball, spareBalls }: Balls,
): Balls & { actors: ActorTrack[] } => {
  let played = ball;
  let spares = spareBalls;
  /** Takes out whichever ball is seen: the game ball stays hidden while warming up with another. */
  const rub = (segment: ActorSegment): boolean => {
    for (const [n, spare] of spares.entries()) {
      const span = rubbedIn(segment, spare);
      if (!span) continue;
      spares = spares.with(n, takeOut(spare, span));
      return true;
    }
    const span = rubbedIn(segment, played);
    if (!span || !span.every((t) => gameBallShows({ spareBalls }, t))) return false;
    played = takeOut(played, span);
    return true;
  };
  const settled = actors.map((track) => ({
    ...track,
    segments: track.segments.map((segment): ActorSegment => {
      if (segment.motion !== "pitch_rub") return segment;
      return rub(segment) ? segment : { ...segment, motion: "stand", offset: 0 };
    }),
  }));
  const held = [played, ...spares].flat();
  return {
    ball: played,
    spareBalls: spares,
    actors: settled.map((track) => ({
      ...track,
      ballInHand: held.flatMap((s) =>
        s.kind === "held" && s.by === track.role && s.hand === "throwing"
          ? [[s.t0, s.t1, s.grip] as const]
          : [],
      ),
      ballInGlove: shutBy(track, { ball: played, spareBalls: spares }),
    })),
  };
};
