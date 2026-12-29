import { REST_SKELETON, solvePose } from "@blipit/scene3d/motion";
import { jointPositions } from "@blipit/scene3d/motion/solver";
import type { BodyPose } from "@blipit/scene3d/motion/types";
import type { ActorSegment, ActorTrack, Pacing } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/index";
import type { SubstitutionEvent } from "@feat/gameplay/context/playEvents";

import { playGame, playUntil, seedOf } from "@test/helpers/broadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import type { Stage } from "../timeline/stage";
import { stageAfter } from "../timeline/stage";

/** Every play of a complete game, each picked up where the one before left off. */
export const film = (events: PlayEvent[], pacing: Exclude<Pacing, "instant">): PlayScript[] => {
  let stage: Stage | null = null;
  return events.map((event) => {
    const script = buildPlayScript(event, { stage, pacing });
    stage = stageAfter(script);
    return script;
  });
};

export const filmGame = (
  seed: number,
  pacing: Exclude<Pacing, "instant"> = "realistic",
): PlayScript[] => film(playGame(seed).events, pacing);

/** As many complete games as it takes to show `count` of the plays a test is about. */
export const filmUntil = async (
  seed: number,
  sample: Parameters<typeof playUntil>[1],
  pacing: Exclude<Pacing, "instant"> = "realistic",
): Promise<PlayScript[]> => {
  const scripts: PlayScript[] = [];
  for (const events of playUntil(seed, sample)) {
    await takeTurn();
    scripts.push(...film(events, pacing));
  }
  return scripts;
};

/** The next hitter is replaced before the first pitch of every other half inning. */
export const withPinchHitters = (events: PlayEvent[]): PlayEvent[] =>
  events.flatMap((event, i): PlayEvent[] => {
    const { before, battingTeam: team } = event;
    if (events[i - 1]?.battingTeam === team || event.inning % 2 || event.kind !== "pitch")
      return [event];
    const slot = before.batterIndex[team];
    const outId = before.lineupOrder[team][slot];
    const inId = before.rosterBench[team][0];
    if (!inId || !outId) return [event];
    const lineupOrder = before.lineupOrder.map((order, side) =>
      side === team ? order.map((id, n) => (n === slot ? inId : id)) : order,
    ) as typeof before.lineupOrder;
    const change: SubstitutionEvent = {
      kind: "pinch_hitter",
      seq: event.seq - 0.5,
      before,
      after: { ...before, lineupOrder },
      inning: event.inning,
      battingTeam: team,
      team,
      inId,
      outId,
    } as SubstitutionEvent;
    // The game goes on with the first hitter, so only what comes before the next pitch is judged.
    return [change, { ...event, before: { ...before, lineupOrder } }];
  });

/** Plays that ended this way. */
export const ending =
  (result: string) =>
  (event: PlayEvent): boolean =>
    event.kind === "pitch" && event.result === result;

export const isShown = ({ visible }: ActorTrack, t: number): boolean =>
  t >= visible[0] && t <= visible[1];

/** What someone is in the middle of doing. */
export const segmentAt = ({ segments }: ActorTrack, t: number): ActorSegment =>
  segments.filter((s) => s.t0 <= t).pop() ?? segments[0];

/** Joints as they are drawn, not as the motion asked for them. */
export const jointsOf = (pose: BodyPose): ReturnType<typeof jointPositions> =>
  jointPositions(solvePose(pose, REST_SKELETON), REST_SKELETON);

/** Names a moment so that it can be found again: the seed, the play, who and when. */
export const label = ({ event }: PlayScript, who: string, t: number): string =>
  `${seedOf(event) ?? ""}#${event.seq} ${who} at ${t.toFixed(1)}`;

/** Signed difference between two headings, in degrees. */
export const degreesBetween = (a: number, b: number): number =>
  (Math.atan2(Math.sin(a - b), Math.cos(a - b)) * 180) / Math.PI;

export const distance = (a: readonly number[], b: readonly number[]): number =>
  Math.hypot(...a.map((v, axis) => v - b[axis]));
