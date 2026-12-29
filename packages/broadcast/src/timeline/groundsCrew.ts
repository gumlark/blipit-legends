import { dragsBefore, halfOf } from "@blipit/scene3d/timeline/groundsCrew";
import type { ActorRole, ActorTrack, Fieldwork, Pacing } from "@blipit/scene3d/timeline/types";
import type { State } from "@feat/gameplay/context/index";

import { clearMats } from "./clearMats";
import { crewPlan } from "./groundsRoutes";
import { keepApart } from "./keepApart";
import type { ScriptDraft } from "./scriptDraft";

/**
 * The grounds crew in a script. They follow a fixed plan on a clock of its own (see
 * `groundsRoutes.ts`), find their way round everybody else, and never make anybody wait.
 */

/** Whoever has a mat finds a way for it as well: see `clearMats`. */
const isCrewWithoutMat =
  ({ actors }: ScriptDraft) =>
  (role: ActorRole): boolean =>
    role.startsWith("crew_") && actors.get(role)?.track.equipment.tool !== "mat";

/** Their plan on the clock of a script. */
const tracksOf = ({ kind, since }: Fieldwork): ActorTrack[] =>
  crewPlan(kind).tracks.map((track) => ({
    ...track,
    path: track.path.map((key) => ({ ...key, t: key.t + since })),
    segments: track.segments.map((segment) => ({
      ...segment,
      t0: segment.t0 + since,
      t1: segment.t1 + since,
    })),
    visible: [Math.max(0, track.visible[0] + since), track.visible[1] + since],
  }));

/** Puts whoever is on the field between the start of a script and `until` in it. */
const addCrew = (
  draft: ScriptDraft,
  { work, tracks, until }: { work: Fieldwork; tracks: readonly ActorTrack[]; until: number },
): void => {
  draft.fieldwork = work;
  for (const { role, path, segments, equipment, visible } of tracks) {
    if (visible[1] <= 0 || visible[0] >= until) continue;
    const { track } = draft.add({
      role,
      team: null,
      playerId: null,
      at: path[0].at,
      yaw: path[0].yaw ?? 0,
      side: "R",
      equipment,
      idle: "stand",
    });
    Object.assign(track, { path, segments, visible });
  }
};

const everybody = ({ actors }: ScriptDraft): ActorTrack[] =>
  [...actors.values()].map(({ track }) => track);

/** Seconds into a break at which they set off: one side is in by then, and the other out. */
const SETS_OFF = 5;
/** Any sooner, and they would come out among those who go in. */
const SOONEST = 1;
/** The last of them is out of sight this long before the pitcher comes set. */
const GONE_BY = 0.4;

/**
 * What they do in the wait before the first pitch of a half, if anything. Faster breaks are over
 * before a mat gets across the infield, so there the dirt is simply done.
 */
export const workBefore = (
  { inning, atBat, teams }: State,
  { ready, pacing }: { ready: number; pacing: Pacing },
): Fieldwork | null => {
  if (pacing !== "realistic" || !dragsBefore(teams[1], inning, atBat)) return null;
  const kind = inning === 7 && atBat === 1 ? "stretch" : "drag";
  const latest = ready - GONE_BY - crewPlan(kind).length;
  return latest < SOONEST
    ? null
    : { kind, since: Math.min(SETS_OFF, latest), half: halfOf(inning, atBat) };
};

/**
 * Seconds sooner or later that may be easier, when a coach is on the same way just then. The last
 * ones are for breaks in which somebody is in the way whenever they set off.
 */
const OR_THEN = [0, 0.8, -0.8, 1.6, -1.6, 2.4, 3.2, 0.4, -0.4, 1.2, -1.2];
/** Trouble at which a way round everybody is good enough. */
const EASY = 330;

/** Once everybody else has a place to be, coaches and benches included. Players have the way. */
export const workInBreak = (
  draft: ScriptDraft,
  { fieldwork, ready }: { fieldwork?: Fieldwork | null; ready: number },
): void => {
  if (!fieldwork) return;
  const latest = ready - GONE_BY - crewPlan(fieldwork.kind).length;
  const others = everybody(draft);
  let best = { work: fieldwork, tracks: tracksOf(fieldwork), trouble: Infinity };
  for (const by of OR_THEN) {
    const work = { ...fieldwork, since: fieldwork.since + by };
    if (work.since < SOONEST || work.since > latest + 1e-6) continue;
    const tracks = tracksOf(work);
    const trouble = clearMats([...others, ...tracks], ready, best.trouble);
    if (trouble < best.trouble) best = { work, tracks, trouble };
    if (trouble < EASY) break;
  }
  addCrew(draft, { ...best, until: ready });
};

/** When the last stencil is off the ground round the plate, in a scene of so many seconds. */
export const boxedBy = (seconds: number): number => {
  const { boxes, length } = crewPlan("setup");
  return seconds - GONE_BY - length + (boxes ? Math.max(...boxes.map(({ until }) => until)) : 0);
};

/** Before the game, so that the last of them is gone as this part of it ends. */
export const setUpField = (draft: ScriptDraft, seconds: number): void => {
  const since = seconds - GONE_BY - crewPlan("setup").length;
  const work: Fieldwork = { kind: "setup", since, half: 0 };
  addCrew(draft, { work, tracks: tracksOf(work), until: seconds });
  keepApart(draft.actors.values(), { since: 0, until: seconds, movable: isCrewWithoutMat(draft) });
  clearMats(everybody(draft), seconds);
};
