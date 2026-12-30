import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { sampleBall, sampleRoot, toLocal } from "@blipit/scene3d/timeline/sampling";
import type { ActorSegment, ActorTrack } from "@blipit/scene3d/timeline/types";

/**
 * The bat comes down from the touch on, before anybody knows where to. The ball waits just before
 * the bat meanwhile: the play's clock hardly moves, by `CRAWLS` in all, and the hitter goes on.
 */
export interface Downswing {
  /** When somebody touched, and from when on the ball waits, in the play's seconds. */
  now: number;
  hold: number;
  /** The share of the way down that is done by then, for a hitter who moves evenly. */
  before: number;
}

/** Seconds of the play while the ball waits. */
export const CRAWLS = 0.001;
/** From here on a hitter who loads up and one who swings do something different. */
const COMMITS = 0.46;
/** Seconds before contact at which the hands are down beside the hip, in every swing. */
const SLOT = 0.066;
/** Metres that the middle of the bat is behind that of the ball. */
const APART = 0.07;

/**
 * He loads up slowly enough to be ready for as long as a swing still counts. Whoever is done
 * sooner has relaxed already, and would have to jump back for a late one.
 */
export const staysReady = (track: ActorTrack, until: number): ActorTrack => {
  const load = track.segments.findLast(({ motion }) => motion === "bat_take");
  const rate = load ? (COMMITS - load.offset) / (until - load.t0) : 1;
  if (!load || rate <= 0 || rate >= 1) return track;
  const relaxes = { ...load, t0: until, offset: COMMITS };
  const late = until - load.t0 - (until - load.t0) * rate;
  return {
    ...track,
    segments: track.segments.flatMap((segment) => {
      if (segment === load) return [{ ...load, t1: until, rate }, { ...relaxes, t1: load.t1 + late }]; // prettier-ignore
      const { t0, t1 } = segment;
      return t0 > load.t0 ? { ...segment, t0: t0 + late, t1: t1 + late } : segment;
    }),
  };
};

/** Whoever has nothing to do with the bat goes on from where he is when the clock goes back. */
export const goesOn = (track: ActorTrack, back: number): ActorTrack => {
  if (back === 0) return track;
  const sooner = <T extends { t: number }>(keys: T[]) => keys.map((key) => ({ ...key, t: key.t - back })); // prettier-ignore
  return {
    ...track,
    path: sooner(track.path),
    reaches: sooner(track.reaches),
    segments: track.segments.map((s) => ({ ...s, t0: s.t0 - back, t1: s.t1 - back })),
    ...(track.forced && { forced: { ...track.forced, t: track.forced.t - back } }),
    ballInHand: track.ballInHand?.map(([from, to, grip]) => [from - back, to - back, grip]),
    ballInGlove: track.ballInGlove?.map(([from, to]) => [from - back, to - back]),
  };
};

const contactOf = ({ params }: Pick<ActorSegment, "params">) =>
  getMotionInfo("bat_swing", params).markers.contact!;

const loadOf = (watched: ActorTrack, now: number) => {
  const load = watched.segments.findLast(
    ({ motion, offset }) => motion === "bat_take" && offset < COMMITS - 0.001,
  );
  // Before he loads up at all he does it at once.
  return load && { ...load, t0: Math.min(load.t0, now) };
};

const cut = (segments: ActorSegment[], until: number) =>
  segments.filter(({ t0 }) => t0 < until).map((s) => ({ ...s, t1: Math.min(s.t1, until) }));

const comesDown = (
  swing: Pick<ActorSegment, "params">,
  { load, down: { now, hold, before } }: { load: ActorSegment; down: Downswing },
): ActorSegment[] => {
  const { params } = swing;
  const { rate = 1 } = load;
  const loaded = Math.min(COMMITS, load.offset + (now - load.t0) * rate);
  const way = contactOf(swing) - SLOT - loaded;
  const there = loaded + way * before;
  const part = { motion: "bat_swing", params } as const;
  return [
    { ...part, t0: load.t0, t1: now, offset: load.offset, rate },
    { ...part, t0: now, t1: hold, offset: loaded, rate: (way * before) / Math.max(1e-6, hold - now) }, // prettier-ignore
    { ...part, t0: hold, t1: hold + CRAWLS, offset: there, rate: (way * (1 - before)) / CRAWLS },
  ].filter(({ t0, t1 }) => t1 > t0);
};

/** What is known already: he goes for the ball where it comes over the plate. */
const towards = (script: PlayScript, watched: ActorTrack, plate: number) => {
  const [x, y, z] = sampleBall(script, plate)!;
  const root = sampleRoot(watched, plate);
  return toLocal(root, watched.physique.height, [x, y, z + APART]);
};

/** The hitter on his way down, for as long as nothing else is known. */
export const startsDown = (script: PlayScript, down: Downswing, plate: number): PlayScript => ({
  ...script,
  actors: script.actors.map((track) => {
    const load = track.role === "batter" && loadOf(track, down.now);
    if (!load) return track;
    const { side, style } = load.params;
    const params = { side, style, target: towards(script, track, plate) };
    const segments = comesDown({ params }, { load, down });
    const { offset } = segments.at(-1)!;
    const last = contactOf({ params }) - SLOT;
    const stays: ActorSegment = { motion: "bat_swing", params, t0: down.hold + CRAWLS, t1: 1e6, offset: Math.max(offset, last), rate: 0 }; // prettier-ignore
    return { ...track, segments: [...cut(track.segments, load.t0), ...segments, stays] };
  }),
});

/**
 * From where the bat is at `from`, on to the ball or past it, to be there when it `cracks`. The clock
 * goes back by `back` first, to where a ball that was hit late still was.
 */
export const goesThrough = (
  track: ActorTrack,
  { watched, down, from, back, cracks }: { watched: ActorTrack; down: Downswing; from: number; back: number; cracks: number }, // prettier-ignore
): ActorTrack => {
  const swing = track.segments.find(({ motion }) => motion === "bat_swing");
  const load = loadOf(watched, down.now);
  if (!swing || !load) return track;
  const came = cut(comesDown(swing, { load, down }), from);
  const last = came.at(-1);
  const reached = last ? last.offset + (last.rate ?? 1) * (last.t1 - last.t0) : load.offset;
  const contact = contactOf(swing);
  const starts = from - back;
  const rate = (contact - reached) / (cracks - starts);
  const before = [...cut(watched.segments, load.t0), ...came];
  return {
    ...track,
    segments: [
      ...before.map((segment) => ({ ...segment, t0: segment.t0 - back, t1: segment.t1 - back })),
      { ...swing, t0: starts, t1: cracks, offset: reached, rate },
      { ...swing, t0: cracks, offset: contact, rate: 1 },
      ...track.segments.filter(({ t0 }) => t0 > swing.t0),
    ],
  };
};
