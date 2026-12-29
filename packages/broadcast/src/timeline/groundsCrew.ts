import { dragsBefore, halfOf } from "@blipit/scene3d/timeline/groundsCrew";
import { isLocomotion } from "@blipit/scene3d/timeline/sampling";
import type { ActorSegment, Fieldwork, Pacing } from "@blipit/scene3d/timeline/types";
import type { State } from "@feat/gameplay/context/index";

import { crewPlan } from "./groundsRoutes";
import { keepApart } from "./keepApart";
import type { ScriptDraft } from "./scriptDraft";

/**
 * The grounds crew in a script. They follow a fixed plan on a clock of its own (see
 * `groundsRoutes.ts`), so one script after another shows the next part of it: the last out, any
 * substitutions, and the wait for the first pitch. They never make anybody wait.
 */

const isCrew = (role: string): boolean => role.startsWith("crew_");

/** Nobody is asked to step aside in the first and last moments of a walk, so the plan goes on where a script ends. */
const cutAt = (segment: ActorSegment, t: number): ActorSegment[] =>
  !isLocomotion(segment.motion) || t <= segment.t0 || t >= segment.t1
    ? [segment]
    : [
        { ...segment, t1: t },
        { ...segment, t0: t, offset: segment.offset + (t - segment.t0) },
      ];

/** Puts whoever is on the field between the start of a script and `until` in it. */
export const addCrew = (
  draft: ScriptDraft,
  work: Fieldwork,
  { until, ends = false }: { until: number; ends?: boolean },
): void => {
  draft.fieldwork = work;
  const { since } = work;
  for (const { role, path, segments, equipment, visible } of crewPlan(work.kind).tracks) {
    const [from, to] = [visible[0] + since, visible[1] + since];
    if (to <= 0 || from >= until) continue;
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
    track.path = path.map((key) => ({ ...key, t: key.t + since }));
    track.segments = segments
      .map((segment) => ({ ...segment, t0: segment.t0 + since, t1: segment.t1 + since }))
      .flatMap((segment) => cutAt(segment, 0))
      .flatMap((segment) => (ends ? cutAt(segment, until) : [segment]));
    track.visible = [Math.max(0, from), to];
  }
  // Players have the way; it is the crew who go round them.
  keepApart(draft.actors.values(), { since: 0, until, movable: isCrew });
};

/** The work of the last script goes on in this one. */
export const carryOn = (draft: ScriptDraft, work: Fieldwork | undefined, seconds: number): void => {
  if (work) addCrew(draft, work, { until: seconds, ends: true });
};

const kindFor = (inning: number, atBat: 0 | 1): Fieldwork["kind"] =>
  inning === 7 && atBat === 1 ? "stretch" : "drag";

/** Seconds before the picture leaves the last play that the crew are on their way. */
const HEAD_START = 1.2;

/** After the last out of a half: they set off with the side that goes in. */
export const comeOut = (
  draft: ScriptDraft,
  state: State,
  { over, until, pacing }: { over: number; until: number; pacing: Exclude<Pacing, "instant"> },
): void => {
  if (pacing !== "realistic") return;
  const half = halfOf(state.inning, state.atBat) + 1;
  const [inning, atBat] = [Math.floor(half / 2) + 1, (half % 2) as 0 | 1];
  if (!dragsBefore(state.teams[1], inning, atBat)) return;
  const since = Math.max(0, over - HEAD_START);
  addCrew(draft, { kind: kindFor(inning, atBat), since, half }, { until, ends: true });
};

/** The last of them is out of sight this long before the pitcher comes set. */
const GONE_BY = 0.4;

/**
 * In the wait before the first pitch of a half. Returns whether they were picked up farther along
 * than the last play left them, which the picture must not show.
 */
export const workInBreak = (
  draft: ScriptDraft,
  state: State,
  { ready, pacing, before }: { ready: number; pacing: Pacing; before?: Fieldwork },
): boolean => {
  const { inning, atBat, teams } = state;
  // At high speed the dirt is simply done.
  if (pacing === "fast" || !dragsBefore(teams[1], inning, atBat)) return false;
  const half = halfOf(inning, atBat);
  const kind = kindFor(inning, atBat);
  const started = before?.half === half && before.kind === kind ? before.since : null;
  const latest = ready - GONE_BY - crewPlan(kind).length;
  if (started === null && pacing === "realistic" && latest < 0) return false;
  const since = Math.min(started ?? 0, latest);
  addCrew(draft, { kind, since, half }, { until: ready });
  return since < (started ?? 0);
};

/** Before the game, so that the last of them is gone as this part of it ends. */
export const setUpField = (draft: ScriptDraft, seconds: number): void =>
  addCrew(
    draft,
    { kind: "setup", since: seconds - GONE_BY - crewPlan("setup").length, half: 0 },
    { until: seconds },
  );
