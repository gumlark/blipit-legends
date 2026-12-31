/**
 * How long each beat of a play lasts in the 3D picture, for tests of what the announcers say: a
 * game needs no film then, which takes 20 seconds to make. `onAir.integration.test.ts` compares
 * these times with real films, and fails when the picture's pace has moved away from them.
 */
import type { BoothBeat, Cue, Pacing } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/index";

import { RATE } from "../../director/Director";
import type { PlayScript } from "../../timeline/playScript";
import { significanceOf } from "../../timeline/significance";

type Pace = Exclude<Pacing, "instant">;
type Seconds = readonly [realistic: number, brisk: number, fast: number];
const COLUMN: Record<Pace, number> = { realistic: 0, brisk: 1, fast: 2 };

/** Before the first word of a play. */
const LEAD: Partial<Record<BoothBeat, Seconds>> = {
  welcome: [8, 0.4, 0.2],
  half_break: [5, 0.4, 0.2],
  stretch: [6, 0.4, 0.2],
  result: [7.5, 1.4, 0.3],
};
const SOON: Seconds = [0.4, 0.4, 0.1];

/** From the first word until the pitcher winds up. */
const WAIT: Partial<Record<BoothBeat, Seconds>> = {
  welcome: [16.6, 7.6, 1.8],
  half_break: [22.4, 7.9, 2],
  stretch: [42.5, 14.1, 2.5],
  matchup: [18.3, 5.2, 1.2],
  between_pitches: [8.9, 2.8, 0.8],
};
const WINDUP: Seconds = [2.2, 2, 1.2];
const WINDUP_TO_CONTACT: Seconds = [1.6, 1.5, 0.9];

/** From the bat, or the runner's start, until it is decided. */
const DECIDED: Record<string, Seconds> = {
  ground_out: [4.2, 3.8, 2.2],
  bunt_out: [3.2, 2.9, 1.7],
  fly_out: [5, 4.5, 2.6],
  line_out: [3.3, 3.1, 1.8],
  pop_out: [5.6, 5.1, 3],
  single: [5.4, 5.1, 3],
  double: [8.6, 7.8, 4.5],
  triple: [9.8, 8.8, 5.2],
  homerun: [4.4, 4.2, 2.5],
  steal: [4.6, 4.2, 2.4],
  reached_on_error: [7.8, 7.1, 4.1],
};
const DECIDED_ELSE: Seconds = [5.8, 5.3, 3.1];

/** From the result until the play is over, if nothing more is said of it. */
const OVER: Record<string, Seconds> = {
  foul: [6.2, 4.8, 1],
  ground_out: [3.2, 1.7, 0.7],
  fly_out: [4.4, 3.2, 1.6],
  line_out: [4.5, 3.2, 1.6],
  pop_out: [2.9, 1.6, 0.6],
  single: [5.1, 4, 0.9],
  double: [6.2, 4.3, 1.5],
  reached_on_error: [4.9, 3.6, 0.8],
  walk: [10.9, 9.1, 2.9],
  pinch_hitter: [13.7, 3.6, 0.8],
  pitching_change: [17.7, 6.8, 1.2],
};
const OVER_ELSE: Seconds = [3.2, 2.9, 0.5];
const OVER_WITH_HALF: Seconds = [7.2, 3, 0.9];

/** From the result until they come back to it, and from there until the play is over. */
const BACK_TO_IT: Seconds = [2.9, 2.7, 1.5];
const BACK_TO_HOMER: Seconds = [6.9, 6.3, 1.5];
const LEFT: Record<string, Seconds> = {
  strikeout: [5.5, 4.2, -0.4],
  walk: [7.5, 6, 1.2],
  double: [2.2, 0.5, -0.6],
  triple: [2.2, 0.5, -0.6],
  single: [0.7, -0.3, -0.5],
  homerun: [29.4, 13.6, 2.4],
  steal: [2.2, 0.2, -0.6],
};
const LEFT_ELSE: Seconds = [0.2, -1, -0.8];
const LEFT_WITH_HALF: Seconds = [2.9, 1.4, -0.5];
const LEFT_WITH_THIRD_STRIKE: Seconds = [11.1, 6.5, -0.2];
const TO_LAST_WORD: Seconds = [3, 2.7, 1.6];
const LAST_WORD: Seconds = [20.8, 11.4, 1.8];

/** What a play is called in the tables. */
const nameOf = (event: PlayEvent): string =>
  event.kind === "pitch" ? (event.result ?? event.outcome) : event.kind;

const DIRECTIONS = ["left", "left_center", "center", "right_center", "right"] as const;
const GROUND = ["3B", "SS", "P", "2B", "1B"] as const;
const AIR = ["LF", "CF", "CF", "CF", "RF"] as const;

export const ballFor = (event: PlayEvent) => {
  if (event.kind !== "pitch" || !event.contact) return undefined;
  const i = (event.seq * 7) % 5;
  const infield = /ground|pop|bunt/.test(event.contact);
  const fielder = event.result === "homerun" ? null : infield ? GROUND[i] : AIR[i];
  return { toward: DIRECTIONS[i], fielder };
};

/** What the booth is asked at the start of a play, if anything. */
const openingOf = (event: PlayEvent, last: PlayEvent | undefined): BoothBeat | null => {
  if (event.kind !== "pitch" && event.kind !== "steal") return null;
  if (!last) return "welcome";
  const { inning, atBat } = event.before;
  if (last.battingTeam !== event.battingTeam)
    return inning === 7 && atBat === 1 ? "stretch" : "half_break";
  const goesOn =
    last.kind === "steal" ||
    (last.kind === "pitch" && !last.result) ||
    last.kind === "pitching_change";
  const same = goesOn && "batterId" in last ? last.batterId === event.batterId : goesOn;
  return same ? "between_pitches" : "matchup";
};

/** As much of a play's script as the booth reads, without any picture. */
export const timedScript = (
  event: PlayEvent,
  last: PlayEvent | undefined,
  pacing: Pace,
): PlayScript => {
  const of = (seconds: Seconds): number => seconds[COLUMN[pacing]];
  const cues: Cue[] = [];
  let t = 0;
  const say = (beat: BoothBeat, then: Seconds) => {
    cues.push({ t: t * RATE[pacing], kind: "booth", beat });
    t += of(then);
  };
  const name = nameOf(event);
  const significance = significanceOf(event);
  const opening = openingOf(event, last);
  const played = event.kind === "pitch" || event.kind === "steal";
  const batted = event.kind === "steal" || (event.kind === "pitch" && Boolean(event.contact));
  t = of(LEAD[opening ?? "result"] ?? SOON);
  if (opening) say(opening, WAIT[opening]!);
  if (played) say("windup", batted ? WINDUP_TO_CONTACT : WINDUP);
  if (batted) say("contact", DECIDED[name] ?? DECIDED_ELSE);
  const revealAt = t * RATE[pacing];

  const homer = name === "homerun";
  const ends = played && (event.endsHalf || event.endsGame);
  const comesBack = played && significance >= 0.25 && (event.runs === 0 || homer);
  const over = ends && name !== "homerun" ? OVER_WITH_HALF : (OVER[name] ?? OVER_ELSE);
  say("result", comesBack ? (homer ? BACK_TO_HOMER : BACK_TO_IT) : over);
  if (comesBack) {
    const third = name === "strikeout" ? LEFT_WITH_THIRD_STRIKE : LEFT_WITH_HALF;
    const left = ends && !homer ? third : (LEFT[name] ?? LEFT_ELSE);
    say("aftermath", played && event.endsGame ? TO_LAST_WORD : left);
  }
  if (played && event.endsGame) say("final", LAST_WORD);
  return {
    event,
    duration: t * RATE[pacing],
    revealAt,
    thrownAt: revealAt,
    highlight: [0, 0],
    significance,
    actors: [],
    ball: [],
    spareBalls: [],
    cues,
    shots: [],
    hit: ballFor(event) ?? null,
  };
};
