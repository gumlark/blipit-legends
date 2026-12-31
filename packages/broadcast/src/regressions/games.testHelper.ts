import { REST_SKELETON, solvePose } from "@blipit/scene3d/motion";
import { jointPositions } from "@blipit/scene3d/motion/solver";
import type { BodyPose } from "@blipit/scene3d/motion/types";
import type { ActorSegment, ActorTrack, Pacing } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/index";

import { playGame, playUntil } from "@test/helpers/broadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import type { Stage } from "../timeline/stage";
import { stageAfter } from "../timeline/stage";

/** Plays that follow each other, such as a complete game's, each picked up where the last left off. */
export const film = (
  events: PlayEvent[],
  pacing: Exclude<Pacing, "instant"> = "realistic",
): PlayScript[] => {
  let stage: Stage | null = null;
  return events.map((event) => {
    const script = buildPlayScript(event, { stage, pacing });
    stage = stageAfter(script);
    return script;
  });
};

/** Only the plays a test is about, each still picked up where the one before it left off. */
export const filmWhere = (events: PlayEvent[], wanted: (event: PlayEvent) => boolean) => {
  let last: { index: number; script: PlayScript } | null = null;
  return events.flatMap((event, index) => {
    if (!wanted(event)) return [];
    const prior = index - 1;
    const before =
      prior < 0 ? null : last?.index === prior ? last.script : film([events[prior]])[0];
    const stage = before && stageAfter(before);
    last = { index, script: buildPlayScript(event, { stage, pacing: "realistic" }) };
    return [last.script];
  });
};

/** What to look at in a game: so many plays of each kind. */
export type Kinds = readonly (readonly [
  count: number,
  is: (event: PlayEvent, earlier: PlayEvent) => boolean,
])[];

/**
 * The first plays of each kind in a game, each with the one before it, which says where everybody
 * comes from and is as good to look at. Most pitches show nothing that others don't.
 */
export const pairsOf = (
  events: readonly PlayEvent[],
  wanted: Kinds,
): [earlier: PlayEvent, event: PlayEvent][] => {
  const left = wanted.map(([count]) => count);
  return events.flatMap((event, i): [PlayEvent, PlayEvent][] => {
    if (i === 0) return [];
    const kinds = wanted.flatMap(([, is], kind) => (is(event, events[i - 1]) ? [kind] : []));
    if (!kinds.some((kind) => left[kind] > 0)) return [];
    for (const kind of kinds) left[kind]--;
    return [[events[i - 1], event]];
  });
};

const films = new Map<string, PlayScript[]>();
/** A film of a complete game takes some 25 MB, so a file that plays many games lets go of old ones. */
const KEPT = 5;

/** The tests of one file get the same film of a game, so don't change anything in it. */
export const filmGame = (
  seed: number,
  pacing: Exclude<Pacing, "instant"> = "realistic",
  /** The game's plays, if it has been played already. */
  played?: PlayEvent[],
): PlayScript[] => {
  const name = `${seed} ${pacing}`;
  const scripts = films.get(name) ?? film(played ?? playGame(seed).events, pacing);
  films.delete(name);
  films.set(name, scripts);
  if (films.size > KEPT) films.delete(films.keys().next().value!);
  return scripts;
};

/** As many complete games as it takes to show `count` of the plays a test is about. */
export const filmUntil = async (
  seed: number,
  sample: Parameters<typeof playUntil>[1],
  pacing: Exclude<Pacing, "instant"> = "realistic",
): Promise<PlayScript[]> => {
  const scripts: PlayScript[] = [];
  for (const [nth, events] of playUntil(seed, sample).entries()) {
    await takeTurn();
    scripts.push(...filmGame(seed + nth, pacing, events));
  }
  return scripts;
};

/** Plays that ended this way. */
export const ending =
  (result: string) =>
  (event: PlayEvent): boolean =>
    event.kind === "pitch" && event.result === result;

/** Pitches that ended in one of these ways. */
export const ended =
  (how: RegExp) =>
  (event: PlayEvent): boolean =>
    event.kind === "pitch" && how.test(event.result ?? "");

export const isShown = ({ visible }: ActorTrack, t: number): boolean =>
  t >= visible[0] && t <= visible[1];

/** What someone is in the middle of doing. */
export const segmentAt = ({ segments }: ActorTrack, t: number): ActorSegment =>
  segments.filter((s) => s.t0 <= t).pop() ?? segments[0];

/** Joints as they are drawn, not as the motion asked for them. */
export const jointsOf = (pose: BodyPose): ReturnType<typeof jointPositions> =>
  jointPositions(solvePose(pose, REST_SKELETON), REST_SKELETON);

/** Names a moment so that it can be found again. */
export const label = ({ event }: PlayScript, who: string, t: number): string =>
  `#${event.seq} ${who} at ${t.toFixed(1)}`;

/** Signed difference between two headings, in degrees. */
export const degreesBetween = (a: number, b: number): number =>
  (Math.atan2(Math.sin(a - b), Math.cos(a - b)) * 180) / Math.PI;

export const distance = (a: readonly number[], b: readonly number[]): number =>
  Math.hypot(...a.map((v, axis) => v - b[axis]));
