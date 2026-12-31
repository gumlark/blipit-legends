import { ballLands, isLanding } from "@blipit/broadcast/timeline/ballLands";
import { buildPlayScript } from "@blipit/broadcast/timeline/buildScript";
import { followFoul } from "@blipit/broadcast/timeline/foulBall";
import type { SavedPlayerLooks } from "@blipit/broadcast/timeline/physique";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import { battedKeys, legsThrough } from "@blipit/broadcast/timeline/recordedBall";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { ActorRole, ActorTrack, BallSegment, Cue } from "@blipit/scene3d/timeline/types"; // prettier-ignore
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";

import { bouncesOn } from "./bouncesOn";
import { CRAWLS, type Downswing, goesOn, goesThrough, staysReady } from "./downswing";
import { intoTheNet, type Stop } from "./intoTheNet";
import { shakesItOff } from "./knocksAway";
import { netBehind } from "./outOfBigNet";
import { touchedIt } from "./words";

/** The picture of a pitch, with the moments in it that a batter goes by, in seconds. */
export interface LivePitch {
  script: PlayScript;
  release: number;
  /** When the ball gets to where the bat can meet it. */
  plate: number;
  /** Where the ball flew into the screen or the cage, if it did. */
  stop: Stop | null;
}

export const armOf = ({ actors }: PlayScript) =>
  actors.find(({ role }) => role === "P")?.throws ?? "R";

const NEVER = [Infinity, Infinity] as const;
/**
 * Nobody catches what is hit, so nobody may stand where it comes down. The catcher would be between
 * the batter's camera and the ball.
 */
const isAbsent = (role: ActorRole): boolean => role !== "P" && role !== "batter";

/** How long after the ball has passed a swing still counts as a late one. */
export const TOO_LATE = 0.13;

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

/** Nobody throws the ball back to him here, so his glove has nothing to shut around. */
const getsNoneBack = (track: ActorTrack, { ball }: PlayScript): ActorTrack => {
  const plate = ball.findLast(({ kind }) => kind === "flight")?.t0 ?? 0;
  return { ...track, ballInGlove: track.ballInGlove?.filter(([from]) => from < plate) };
};

const scriptOf = (event: PitchEvent, saved: SavedPlayerLooks): PlayScript => {
  const script = buildPlayScript(event, {
    movement: currentMovement,
    stage: null,
    pacing: "brisk",
    saved,
  });
  const isHit = touchedIt(event);
  const ball = isHit ? script.ball : pastThePlate(script);
  return {
    ...script,
    ball,
    actors: script.actors.map((track) => {
      if (track.role === "P" && !isHit) return getsNoneBack(track, { ...script, ball });
      return isAbsent(track.role) ? { ...track, visible: NEVER } : track;
    }),
  };
};

/** Seconds after the crack from which on the net is heard in full. Before that it stays behind it. */
const CLEAR_OF_CRACK = 0.4;
/** `since` the bat met the ball, or endless for a pitch that nobody touched. */
const netSound = ({ t, at, isFrame }: Stop, since = Infinity): Cue => {
  const rustle = { kind: "sound", sound: "net", at } as const;
  const clear = Math.min(1, Math.max(0.4, since / CLEAR_OF_CRACK));
  return { ...rustle, t, gain: (isFrame ? 0.6 : 0.4) * clear };
};

/** Metres in which what is heard at the plate loses half of its loudness. */
const HALF_AS_LOUD = 130;
/** The park is quiet, and the hitter hears the ball come down from where he stands. */
const fromAfar = <C extends Cue & { kind: "sound" }>(cue: C): C => ({
  ...cue,
  gain: cue.gain / (1 + Math.hypot(cue.at[0], cue.at[2]) / HALF_AS_LOUD),
});

/** The bat is heard at the tap itself. The clock may stand still then, waiting for the finger. */
const isSwish = (cue: Cue): boolean => cue.kind === "sound" && cue.sound === "bat_miss";

const isPole = (cue: Cue): boolean => cue.kind === "sound" && cue.sound.startsWith("pole");

/** Nobody catches a pitch that gets by: instead of the mitt, the net behind the plate is heard. */
const goesBy = ({ cues }: PlayScript, { plate, stop }: { plate: number; stop: Stop | null }) => [
  ...cues.filter((cue) => cue.kind !== "sound" || (cue.t < plate && !isSwish(cue))),
  ...(stop ? [netSound(stop)] : []),
];

/** Seconds that the pitcher stays down after his follow-through. */
const STAYS_DOWN = 0.5;
/** Longer than anybody waits for the next pitch. */
const WAITS = 600;
/**
 * Behind his screen the pitcher has nothing to field, and nobody throws him the ball back. He stands
 * up soon, instead of waiting in a crouch like in a game.
 */
const standsUp = (track: ActorTrack, release: number): ActorTrack => {
  const throws = track.segments.findLast(({ t0 }) => t0 < release);
  if (!throws) return track;
  const { t1: done, params } = throws;
  const rises = done + STAYS_DOWN;
  return {
    ...track,
    path: track.path.filter(({ t }) => t <= done),
    segments: [
      ...track.segments
        .filter(({ t0 }) => t0 < rises)
        .map((segment) => ({ ...segment, t1: Math.min(segment.t1, rises) })),
      // Not for ever: he would get up slowly then, and jump when the next pitch cuts it short.
      { t0: rises, t1: rises + WAITS, motion: "stand", offset: 0, params },
    ],
    reaches: track.reaches.filter(({ t }) => t < done),
    ballInHand: track.ballInHand?.filter(([from]) => from < release),
  };
};

/** The end of the barrel against a ball on the ground: wood, and not much of it. */
const TAPS_BALL = 0.3;

/** A pitch as it looks for as long as nobody swings. The hitter loads up for every one. */
export const showPitch = (taken: PitchEvent, saved: SavedPlayerLooks = {}): LivePitch => {
  const script = scriptOf(taken, saved);
  const plate = script.thrownAt!;
  const flown = intoTheNet(script, { after: plate + 0.001, arm: armOf(script) });
  const { stop } = flown;
  const release = plate - taken.recorded!.flight.arrives;
  const batter = script.actors.find(({ role }) => role === "batter")!;
  const { track: hitter, ball, touchedAt } = shakesItOff(batter, flown.ball);
  const tap: Cue[] =
    touchedAt === null
      ? []
      : [{ kind: "sound", sound: "bat_bunt", t: touchedAt, at: sampleBall({ ...script, ball }, touchedAt)!, gain: TAPS_BALL }]; // prettier-ignore
  const cues = [...goesBy(script, { plate, stop }), ...tap];
  const actors = script.actors.map((track) => {
    if (track.role === "P") return standsUp(track, release);
    return track === batter ? staysReady(hitter, plate + TOO_LATE) : track;
  });
  return { script: { ...script, ball, cues, actors }, plate, release, stop };
};

const FOLLOW_THROUGH = 0.53;
/** Seconds that the bat stays out after it met a bunt. */
const BUNT_STAYS = 0.45;
/** Seconds before the ball is there at which somebody who lets it go takes the bat out of its way. */
const PULLS_BACK = 0.12;
/** After a bunt the bat goes back the same way as it came out. */
const getsUpFrom = (motion: string) => (motion === "bat_bunt" ? "bat_bunt_recover" : "bat_recover");
/** Somebody who practices doesn't run. The hitter comes back into the box and gets ready again. */
const staysIn = (track: ActorTrack, meets: number): ActorTrack => {
  const swing = track.segments.findLast(isAtBall);
  const here = track.path.findLast(({ t }) => t <= meets);
  if (!swing || !here) return track;
  const { side, style, shape } = swing.params ?? {};
  const params = { side, style, shape };
  const recovers = getsUpFrom(swing.motion);
  const done = meets + (swing.motion === "bat_bunt" ? BUNT_STAYS : FOLLOW_THROUGH);
  const ready = done + getMotionInfo(recovers, params).duration;
  return {
    ...track,
    path: [...track.path.filter(({ t }) => t <= meets), { ...here, t: meets + 0.001 }],
    segments: [
      ...track.segments.filter(({ t0 }) => t0 < swing.t0),
      { ...swing, t1: done },
      { t0: done, t1: ready, motion: recovers, offset: 0, params },
      { t0: ready, t1: 1e6, motion: "bat_rest", offset: 0, params },
    ],
    // The bat stays in the hands. In a game it is dropped on the way to first.
    equipment: { ...track.equipment, batUntil: Infinity },
  };
};

/**
 * The same pitch with the hitter squared to bunt it. He holds the bat out to where the ball comes,
 * and takes it back if nothing is asked of him. `bunted` is what comes of it if something is.
 */
export const squares = (
  pitch: LivePitch,
  bunted: PitchEvent,
  saved: SavedPlayerLooks = {},
): LivePitch => {
  const batterOf = ({ actors }: PlayScript) => actors.find(({ role }) => role === "batter")!;
  const watched = batterOf(pitch.script);
  const out = batterOf(scriptOf(bunted, saved));
  const bunt = out.segments.find(({ motion }) => motion === "bat_bunt");
  if (!bunt) return pitch;
  const { side, style } = bunt.params ?? {};
  const params = { side, style };
  const back = pitch.plate - PULLS_BACK;
  const ready = back + getMotionInfo("bat_bunt_recover", params).duration;
  const track: ActorTrack = {
    ...watched,
    segments: [
      ...watched.segments
        .filter(({ t0 }) => t0 < bunt.t0)
        .map((segment) => ({ ...segment, t1: Math.min(segment.t1, bunt.t0) })),
      { ...bunt, t1: back },
      { t0: back, t1: ready, motion: "bat_bunt_recover", offset: 0, params },
      { t0: ready, t1: 1e6, motion: "bat_rest", offset: 0, params },
    ],
    reaches: [
      ...watched.reaches.filter(({ t }) => t < bunt.t0),
      ...out.reaches.filter(({ t }) => t <= pitch.plate),
    ],
  };
  const actors = pitch.script.actors.map((actor) => (actor === watched ? track : actor));
  return { ...pitch, script: { ...pitch.script, actors } };
};

/** Seconds after the bat met the ball in which a sound is still that of the bat. */
const CRACK = 0.15;

/** A foul lies where it stops. In a game somebody throws the catcher a ball then. */
const untilPickedUp = (script: PlayScript): BallSegment[] => {
  const { ball, thrownAt } = script;
  const next = ball.findIndex(({ kind, t0 }) => kind === "held" && t0 > thrownAt!);
  const last = ball[next - 1];
  if (!last || last.kind === "held") return ball;
  const at = last.kind === "dead" ? last.at : last.to;
  const lies: BallSegment = { t0: last.t1, t1: script.duration + 60, kind: "dead", at };
  return [...ball.slice(0, next), lies];
};

/** A foul goes into the seats, or bounces and rolls on until it lies still. */
const foulGoesOn = (...way: Parameters<typeof followFoul>): BallSegment[] => {
  const { kind, flies = [] } = followFoul(...way);
  const last = flies.at(-1);
  if (last?.kind !== "flight") return flies;
  if (kind === "chopper") return [...flies, ...bouncesOn(last)];
  return [...flies, { t0: last.t1, t1: last.t1 + 60, kind: "dead", at: last.to }];
};

/** The ball as if there were nobody in the field: it lands, hops and rolls until it lies still. */
const untouched = (script: PlayScript, event: PitchEvent): BallSegment[] => {
  const { path, launch } = event.recorded!;
  // One that leaves the park comes down where the script has it, in the seats.
  if (event.result === "homerun") return script.ball;
  if (!path) return untilPickedUp(script);
  const first = script.ball.findIndex(
    ({ kind, t0 }) => kind === "flight" && t0 >= script.thrownAt! - 0.001,
  );
  const hit = script.ball[first];
  if (hit?.kind !== "flight") return script.ball;
  const start = { t0: hit.t0, from: hit.from, launch };
  if (event.outcome !== "in_play" || path.leaves?.how === "foul")
    return [...script.ball.slice(0, first), ...foulGoesOn(path, start)];
  const legs = legsThrough(battedKeys(path, start));
  const { t1, to } = legs.at(-1)!;
  return [
    ...script.ball.slice(0, first),
    ...legs,
    { t0: t1, t1: script.duration + 60, kind: "dead", at: to },
  ];
};

/** A swing, or the bat held out to bunt. */
const isAtBall = ({ motion }: { motion: string }) =>
  motion === "bat_swing" || motion === "bat_bunt";

/** When the bat meets the ball in the picture. The engine decides that, and it helps a beginner. */
const meetsIn = ({ actors }: PlayScript): number | null => {
  const batter = actors.find(({ role }) => role === "batter");
  const swing = batter?.segments.find(isAtBall);
  if (!swing) return null;
  return swing.t0 - swing.offset + getMotionInfo(swing.motion, swing.params).markers.contact!;
};

/**
 * The same pitch from the moment at which somebody swung at it. A bat that misses is over the plate
 * when it `swings`, and one that hits is there with the ball.
 */
export const showSwing = (
  pitch: LivePitch,
  swung: PitchEvent,
  {
    now,
    down = { now, hold: now, before: 0 },
    from = now,
    swings,
    saved = {},
  }: { now: number; down?: Downswing; from?: number; swings: number; saved?: SavedPlayerLooks },
): LivePitch & { meets: number; cracks: number; back: number } => {
  const script = scriptOf(swung, saved);
  const watched = pitch.script.actors.find(({ role }) => role === "batter")!;
  const isHit = touchedIt(swung);
  const meets = (isHit ? meetsIn(script) : null) ?? swings;
  // Somebody who is late still hits it where it was, and not where it would be by now.
  const back = isHit ? Math.max(0, from + CRAWLS - meets) : 0;
  const cracks = Math.max(meets, from + CRAWLS - back);
  const after = isHit ? meets + 0.001 : pitch.plate + 0.001;
  const flown = { ...script, ball: untouched(script, swung) };
  const { ball, stop } = intoTheNet(flown, { after, arm: armOf(script) });
  const batter = script.actors.find(({ role }) => role === "batter")!;
  const hitter = staysIn(goesThrough(batter, { watched, down, from, back, cracks }), cracks);
  const soundsNow = (cue: Cue): Cue =>
    cue.kind === "sound" && cue.sound.startsWith("bat_")
      ? { ...cue, t: Math.max(cue.t, cracks) }
      : cue;
  // Of what the play sounds like only the bat, a foul pole and the seats are left: nobody throws or catches.
  const isHeard = (cue: Cue) =>
    cue.kind === "crowd" ||
    isPole(cue) ||
    (cue.t <= meets + CRACK && !isSwish(cue) && !isLanding(cue));
  // A foul pole has a sound of its own.
  const landings = ballLands(ball, meets).filter(
    ({ t }) => !script.onPole || Math.abs(t - script.onPole.t) > 0.1,
  );
  const cues = isHit
    ? [...script.cues.filter(isHeard).map(soundsNow), ...landings.map(fromAfar)]
    : goesBy(script, { plate: pitch.plate, stop });
  return {
    ...pitch,
    meets,
    cracks,
    back,
    stop,
    script: {
      ...script,
      ball,
      inNet: netBehind(script, stop !== null),
      spareBalls: pitch.script.spareBalls,
      cues:
        isHit && stop
          ? [...cues.filter(({ t }) => t < stop.t), netSound(stop, stop.t - meets)]
          : cues,
      actors: pitch.script.actors.map((track) =>
        track.role === "batter" ? hitter : goesOn(track, back),
      ),
    },
  };
};
