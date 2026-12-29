import { buildPlayScript } from "@blipit/broadcast/timeline/buildScript";
import type { SavedPlayerLooks } from "@blipit/broadcast/timeline/physique";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { ActorRole, ActorSegment, ActorTrack, BallSegment } from "@blipit/scene3d/timeline/types"; // prettier-ignore
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";

import { touchedIt } from "./words";

/** The picture of a pitch, with the moments in it that a batter goes by, in seconds. */
export interface LivePitch {
  script: PlayScript;
  release: number;
  /** When the ball gets to where the bat can meet it. */
  plate: number;
}

const NEVER = [Infinity, Infinity] as const;
/** The catcher would stand between the batter's camera and the ball. Practice has no umpires. */
const isAbsent = (role: ActorRole): boolean => role === "C" || role.startsWith("ump_");

/** Seconds that a ball which nobody catches still flies on, into the net behind the cage. */
const TO_THE_NET = 0.35;
const GRAVITY: Vec3 = [0, -9.8, 0];
const ON_THE_GROUND = 0.04;

/** Without a catcher the ball goes on past the plate, as fast as it came. */
const pastThePlate = (script: PlayScript): BallSegment[] => {
  const caught = script.ball.findIndex((segment) => segment.kind === "held" && segment.by === "C");
  const last = script.ball[caught - 1];
  if (last?.kind !== "flight") return script.ball;
  const t0 = script.ball[caught]!.t0;
  const from = last.to;
  const [x, y, z] = sampleBall(script, t0 - 0.01)!;
  const on = TO_THE_NET / 0.01;
  const to: Vec3 = [
    from[0] + (from[0] - x) * on,
    Math.max(ON_THE_GROUND, from[1] + (from[1] - y) * on - 4.9 * TO_THE_NET ** 2),
    from[2] + (from[2] - z) * on,
  ];
  const t1 = t0 + TO_THE_NET;
  return [
    ...script.ball.slice(0, caught),
    { t0, t1, kind: "flight", from, to, accel: GRAVITY, continuation: true },
    { t0: t1, t1: script.duration, kind: "dead", at: to },
  ];
};

const scriptOf = (event: PitchEvent, saved: SavedPlayerLooks): PlayScript => {
  const script = buildPlayScript(event, {
    movement: currentMovement,
    stage: null,
    pacing: "brisk",
    saved,
  });
  return {
    ...script,
    ball: touchedIt(event) ? script.ball : pastThePlate(script),
    actors: script.actors.map((track) =>
      isAbsent(track.role) ? { ...track, visible: NEVER } : track,
    ),
  };
};

/** A pitch as it looks for as long as nobody swings. The hitter loads up for every one. */
export const showPitch = (taken: PitchEvent, saved: SavedPlayerLooks = {}): LivePitch => {
  const script = scriptOf(taken, saved);
  const plate = script.thrownAt!;
  return { script, plate, release: plate - taken.recorded!.flight.arrives };
};

/** From here on a hitter who loads up and one who swings do something different. */
const COMMITS = 0.46;

/**
 * Nobody knew that a swing was coming until `now`. So the hitter loads up as for any pitch, and the
 * bat then has only the time left until it meets the ball. That is quick, as swings are.
 */
const swingFrom = (
  track: ActorTrack,
  { now, watched }: { now: number; watched: ActorTrack },
): ActorTrack => {
  const swing = track.segments.find(({ motion }) => motion === "bat_swing");
  const load = watched.segments.find(({ motion }) => motion === "bat_take");
  if (!swing || !load) return track;
  const contact = getMotionInfo(swing.motion, swing.params).markers.contact!;
  const meets = swing.t0 - swing.offset + contact;
  const starts = Math.max(now, load.t0);
  const loaded = Math.min(COMMITS, load.offset + (starts - load.t0));
  // Loaded up and still waiting: the bat stays where it is.
  const waits = load.t0 + loaded - load.offset;
  const until = Math.max(meets, starts + 0.001);
  const quick: ActorSegment[] = [
    { ...swing, t0: load.t0, t1: waits, offset: load.offset },
    { ...swing, t0: waits, t1: starts, offset: loaded, rate: 0 },
    {
      ...swing,
      t0: starts,
      t1: until,
      offset: loaded,
      rate: (contact - loaded) / (until - starts),
    },
    { ...swing, t0: until, offset: contact },
  ];
  return {
    ...track,
    segments: [
      ...watched.segments.filter(({ t0 }) => t0 < load.t0).map((s) => ({ ...s, t1: Math.min(s.t1, load.t0) })), // prettier-ignore
      ...quick.filter(({ t0, t1 }) => t1 > t0),
      ...track.segments.filter(({ t0 }) => t0 > swing.t0),
    ],
  };
};

/** The same pitch from the moment at which somebody swung at it. */
export const showSwing = (
  pitch: LivePitch,
  swung: PitchEvent,
  { now, saved = {} }: { now: number; saved?: SavedPlayerLooks },
): LivePitch => {
  const script = scriptOf(swung, saved);
  const watched = pitch.script.actors.find(({ role }) => role === "batter")!;
  return {
    ...pitch,
    script: {
      ...script,
      actors: script.actors.map((track) =>
        track.role === "batter" ? swingFrom(track, { now, watched }) : track,
      ),
    },
  };
};
