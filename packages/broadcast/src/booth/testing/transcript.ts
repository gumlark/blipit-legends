import type { BoothBeat, Pacing } from "@blipit/scene3d/timeline/types";
import { customTeamToPlayerOverrides } from "@feat/customTeams/adapters/customTeamAdapter";
import { generateDefaultCustomTeamDraft } from "@feat/customTeams/generation/generateDefaultTeam";
import type { PlayEvent, State } from "@feat/gameplay/context/index";
import { isSubstitution } from "@feat/gameplay/context/playEvents";
import type { SeriesPlace } from "@feat/gameplay/context/seriesPlace";

import type { TeamWithRoster } from "@storage/types";
import { makeState } from "@test/helpers/gameplay";

import { RATE } from "../../director/Director";
import { boothRequests } from "../../hooks/boothRequests";
import { buildPlayScript } from "../../timeline/buildScript";
import type { PlayScript } from "../../timeline/playScript";
import { significanceOf } from "../../timeline/significance";
import type { Stage } from "../../timeline/stage";
import { stageAfter } from "../../timeline/stage";
import { finishMs } from "../conductor";
import type { ClipLibrary } from "../recorded/library";
import type { BoothLine, BoothRequest, CommentaryStyle } from "../types";
import type { BanterHistory } from "../writer/banter/history";
import { BANTER } from "../writer/banter/index";
import { createCommentaryWriter } from "../writer/index";
import { RADIO_SHOWS, TV_SHOWS } from "../writer/phrases/promos";
import { estimateSeconds } from "../writer/words";
import { ballFor, timedScript } from "./pictureTimes";

/** Test-only: a matchup between two generated clubs with real names, and a stand-in director. */
export const makeNamedMatchup = (seed: number): State => {
  const drafts = [seed * 2 + 1, seed * 2 + 2].map((n) => generateDefaultCustomTeamDraft(n));
  const [away, home] = drafts;
  const pair = <T>(pick: (d: (typeof drafts)[number]) => T): [T, T] => [pick(away), pick(home)];
  return makeState({
    gameInstanceId: `game-${seed}`,
    teams: ["away", "home"],
    teamLabels: pair((d) => `${d.city} ${d.nickname}`),
    playerOverrides: pair((d) => customTeamToPlayerOverrides(d as unknown as TeamWithRoster)),
    lineupOrder: pair((d) => d.roster.lineup.map((p) => p.id)),
    lineupPositions: pair((d) => d.roster.lineup.map((p) => p.position ?? "DH")),
    rosterBench: pair((d) => d.roster.bench.map((p) => p.id)),
    rosterPitchers: pair((d) => d.roster.pitchers.map((p) => p.id)),
    handednessByTeam: pair((d) =>
      Object.fromEntries(
        [...d.roster.lineup, ...d.roster.bench, ...d.roster.pitchers].flatMap((p) =>
          p.handedness ? [[p.id, p.handedness]] : [],
        ),
      ),
    ),
  });
};

export interface SpokenBeat {
  beat: BoothBeat;
  event: PlayEvent;
  request: BoothRequest;
  lines: BoothLine[];
}

const TIME: Record<BoothBeat, number> = {
  welcome: 14,
  starters: 10,
  lineup_away: 28,
  lineup_home: 28,
  matchup: 9,
  between_pitches: 7,
  windup: 2.2,
  contact: 2.2,
  caught: 3,
  first_out: 1.4,
  second_out: 0.8,
  result: 6,
  aftermath: 7,
  breakdown: 3,
  verdict: 4,
  substitution: 12,
  decision: 8,
  half_break: 16,
  stretch: 8,
  final: 25,
};

/** Beats the director raises for one play, in the order they air. */
export const beatsFor = (event: PlayEvent, newBatter: boolean): BoothBeat[] => {
  if (event.kind === "session") return ["welcome"];
  if (event.kind !== "pitch" && event.kind !== "steal") return ["result"];
  const beats: BoothBeat[] = [newBatter ? "matchup" : "between_pitches", "windup"];
  if (event.kind === "steal" || event.contact) beats.push("contact");
  beats.push("result");
  const reacts = event.runs === 0 || (event.kind === "pitch" && event.result === "homerun");
  if (reacts && significanceOf(event) >= 0.25) beats.push("aftermath");
  if (event.endsGame) beats.push("final");
  else if (event.endsHalf) {
    beats.push("half_break");
    if (event.inning === 7 && event.battingTeam === 0) beats.push("stretch");
  }
  return beats;
};

export const narrate = (
  events: PlayEvent[],
  initial: State,
  options: {
    style?: CommentaryStyle;
    pace?: number;
    withBall?: boolean;
    history?: BanterHistory;
    library?: ClipLibrary;
    series?: SeriesPlace;
  } = {},
): SpokenBeat[] => {
  const { style = "television", pace = 1, withBall = true, history, library, series } = options;
  const writer = createCommentaryWriter(history, library, () => series);
  writer.reset(initial);
  const out: SpokenBeat[] = [];
  let lastBatter = "";
  events.forEach((event, index) => {
    const at = event.kind === "pitch" || event.kind === "steal" ? event.batterId : lastBatter;
    const beats = beatsFor(event, at !== lastBatter);
    if (index === 0) beats.unshift("welcome");
    lastBatter = event.kind === "pitch" && event.result ? "" : at;
    let revealed = false;
    for (const beat of beats) {
      if (beat === "result") revealed = true;
      const request: BoothRequest = {
        beat,
        event,
        presented: revealed ? event.after : event.before,
        available: (isSubstitution(event) ? TIME.substitution : TIME[beat]) * pace,
        style,
        significance: significanceOf(event),
        ...(withBall ? { ball: ballFor(event) } : {}),
      };
      out.push({ beat, event, request, lines: writer.write(request) });
    }
  });
  return out;
};

export interface AiredBeat extends SpokenBeat {
  /** What the audience hears of it before the next beat cuts in. */
  heard: BoothLine[];
}

/** Seconds between two plays on the air. */
const BETWEEN_PLAYS = 0.1;
/** Seconds between two lines. */
const PAUSE = 0.2;

interface OnAir {
  style?: CommentaryStyle;
  pacing?: Exclude<Pacing, "instant">;
  library?: ClipLibrary;
  series?: SeriesPlace;
}

/** What the booth says over these plays, in the time that their scripts give it. */
export const airScripts = (
  scripts: PlayScript[],
  initial: State,
  { style = "television", pacing = "realistic", library, series }: OnAir = {},
): AiredBeat[] => {
  const writer = createCommentaryWriter(undefined, library, () => series);
  writer.reset(initial);
  let clock = 0;
  const cued = scripts.flatMap((script) => {
    const { event } = script;
    const starts = script.cues.filter((c) => c.kind === "booth").map((c) => c.t / RATE[pacing]);
    const began = clock;
    clock += script.duration / RATE[pacing] + BETWEEN_PLAYS;
    return boothRequests(script, { style, rate: RATE[pacing] }).map((request, i) => ({
      at: began + starts[i],
      beat: request.beat,
      event,
      request,
      lines: writer.write(request),
    }));
  });
  let floor = 0;
  return cued.map(({ at, ...beat }, i) => {
    const next = cued.slice(i + 1).find(({ lines }) => lines.length > 0)?.at ?? Infinity;
    let now = Math.max(at, floor);
    const heard = beat.lines.filter((line) => {
      now = Math.max(now, at + (line.startMs ?? 0) / 1000);
      const ends = now + estimateSeconds(line.text);
      const latest = next + finishMs(line.priority) / 1000;
      if (now > at + (line.within ?? Infinity) / 1000) return false;
      const whole = now < next && ends <= latest;
      if (now < next) now = Math.min(ends, latest) + PAUSE;
      return whole;
    });
    if (beat.lines.length) floor = now;
    return { ...beat, heard };
  });
};

/** The plays as the 3D picture shows them, each after the one before it. */
export const filmPlays = (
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

/** Whole plays through the real scripts: the beats, the time and the interruptions of 3D. */
export const airGame = (events: PlayEvent[], initial: State, options: OnAir = {}): AiredBeat[] =>
  airScripts(filmPlays(events, options.pacing), initial, options);

/** The same with the usual times of the picture, which needs no film: a game takes no time. */
export const airTimedGame = (
  events: PlayEvent[],
  initial: State,
  options: OnAir = {},
): AiredBeat[] =>
  airScripts(
    events.map((event, i) => timedScript(event, events[i - 1], options.pacing ?? "realistic")),
    initial,
    options,
  );

export const asScript = (beats: SpokenBeat[]): string =>
  beats
    .flatMap(({ beat, lines }) =>
      lines.map((l) => `${l.speaker === "color" ? "JIM" : "WALT "} [${beat}] ${l.text}`),
    )
    .join("\n");

const TALK = new Set([
  ...BANTER.flatMap((e) => e.lines.map((l) => l.text)),
  ...[...TV_SHOWS, ...RADIO_SHOWS].flatMap(({ lines }) => lines),
]);
/** What is said about tonight's game. Their stories, arguments and promos are checked separately. */
export const aboutTheGame = (beats: SpokenBeat[]): SpokenBeat[] =>
  beats.map((b) => ({ ...b, lines: b.lines.filter((l) => !TALK.has(l.text)) }));

/** What a call sounds like when somebody has scored. */
export const RUN_WORDS =
  /\b(scores?|runs?|homer|slam|gone|over the (wall|fence)|coming back|left the yard|in comes?|brings? (in|home)|coming home)\b/i;
