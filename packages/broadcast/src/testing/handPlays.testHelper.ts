import type { State } from "@feat/gameplay/context/index";
import type {
  BaseIndex,
  MoveOrigin,
  PickoffEvent,
  PitchEvent,
  PlayEvent,
  RecordedPitch,
  RunnerMove,
  StealEvent,
} from "@feat/gameplay/context/playEvents";
import { Hit } from "@shared/constants/hitTypes";
import { generateRoster } from "@shared/utils/roster";

import { makeState } from "@test/helpers/gameplay";

type Result = NonNullable<PitchEvent["result"]>;

/** Two clubs before their first pitch, with benches and bullpens. Nobody plays a game for it. */
export const handState = (more: Partial<State> = {}): State => {
  const teams = more.teams ?? ["Harbor Kites", "Mesa Foxes"];
  const clubs = teams.map(generateRoster);
  const pair = <T>(pick: (club: (typeof clubs)[number]) => T): [T, T] => [
    pick(clubs[0]),
    pick(clubs[1]),
  ];
  return makeState({
    gameInstanceId: "hand-1",
    teams,
    lineupOrder: pair(({ batters }) => batters.map(({ id }) => id)),
    lineupPositions: pair(({ batters }) => batters.map(({ position }) => position)),
    rosterPitchers: pair(({ pitcher }) => [
      pitcher.id,
      ...[1, 2, 3].map((n) => `${pitcher.id}_r${n}`),
    ]),
    rosterBench: pair(({ batters }) => [0, 1, 2].map((n) => `${batters[0].id}_bench${n}`)),
    ...more,
  });
};

const batterOf = ({ atBat, lineupOrder, batterIndex }: State): string =>
  lineupOrder[atBat][batterIndex[atBat]];
const pitcherOf = ({ atBat, rosterPitchers, activePitcherIdx }: State): string =>
  rosterPitchers[1 - atBat][activePitcherIdx[1 - atBat]];

/** Puts runners on: the next hitters in the order, unless they are named. */
export const withRunners = (
  state: State,
  on: readonly [first: boolean, second: boolean, third: boolean],
): State => {
  const order = state.lineupOrder[state.atBat];
  const ids = on.map((there, base) =>
    there ? order[(state.batterIndex[state.atBat] + 8 - base) % 9] : null,
  );
  return {
    ...state,
    baseLayout: on.map(Number) as State["baseLayout"],
    baseRunnerIds: ids as State["baseRunnerIds"],
  };
};

const HITS: Partial<Record<Result, [hit: Hit, bases: number]>> = {
  single: [Hit.Single, 1],
  double: [Hit.Double, 2],
  triple: [Hit.Triple, 3],
  homerun: [Hit.Homerun, 4],
  walk: [Hit.Walk, 1],
};
const CONTACT: Partial<Record<Result, PitchEvent["contact"]>> = {
  single: "line_drive",
  double: "line_drive",
  triple: "deep_fly",
  homerun: "deep_fly",
  ground_out: "hard_grounder",
  fielders_choice: "hard_grounder",
  double_play: "hard_grounder",
  reached_on_error: "weak_grounder",
  fly_out: "deep_fly",
  sacrifice_fly: "deep_fly",
  pop_out: "pop_up",
  line_out: "line_drive",
  sacrifice_bunt: "bunt",
  bunt_out: "bunt",
};

const runnerFrom = (state: State, from: MoveOrigin): string | null =>
  from === "batter" ? batterOf(state) : state.baseRunnerIds[from];
/** `move(state, 1, "home")`: the runner on second scores. */
export const move = (
  state: State,
  from: MoveOrigin,
  to: RunnerMove["to"],
  outAt?: RunnerMove["outAt"],
): RunnerMove => ({
  playerId: runnerFrom(state, from),
  from,
  to,
  ...(outAt !== undefined && { outAt }),
});

/** What those do who have to on an ordinary play of that kind: no heroics, no mistakes. */
const forcedMoves = (state: State, result: Result | null): RunnerMove[] => {
  if (result === null) return [];
  const on = ([2, 1, 0] as const).filter((base) => state.baseLayout[base]);
  const go = (from: BaseIndex, by: number) =>
    move(state, from, from + by > 2 ? "home" : ((from + by) as BaseIndex));
  const [, bases = 0] = HITS[result] ?? [];
  if (result === "walk") {
    const forced = on.filter((base) =>
      ([0, 1, 2] as const).slice(0, base).every((b) => state.baseLayout[b]),
    );
    return [...forced.map((base) => go(base, 1)), move(state, "batter", 0)];
  }
  if (bases > 0)
    return [
      ...on.map((base) => go(base, bases)),
      move(state, "batter", bases > 3 ? "home" : ((bases - 1) as BaseIndex)),
    ];
  if (result === "reached_on_error") return [...on.map((b) => go(b, 1)), move(state, "batter", 0)];
  if (result === "fielders_choice") return [move(state, 0, "out", 1), move(state, "batter", 0)];
  const out = move(state, "batter", "out");
  if (result === "double_play") return [move(state, 0, "out", 1), { ...out, outAt: 0 }];
  if (result === "sacrifice_fly") return [move(state, 2, "home"), out];
  if (result === "sacrifice_bunt") return [...on.map((base) => go(base, 1)), out];
  return [out];
};

/** The game's events name the runners who stay where they are, too. */
const usualMoves = (state: State, result: Result | null): RunnerMove[] => {
  const moves = forcedMoves(state, result);
  if (result === null) return moves;
  const stay = ([2, 1, 0] as const).filter(
    (base) => state.baseLayout[base] && !moves.some(({ from }) => from === base),
  );
  return [...stay.map((base) => move(state, base, base)), ...moves];
};

/** Where everybody is once these moves are done. */
const basesAfter = (state: State, moves: RunnerMove[]): State["baseRunnerIds"] => {
  const ids = [...state.baseRunnerIds] as State["baseRunnerIds"];
  for (const { from } of moves) if (from !== "batter") ids[from] = null;
  for (const { to, playerId } of moves) if (to !== "home" && to !== "out") ids[to] = playerId;
  return ids;
};

const LAST = 9;
type Ending = Pick<PitchEvent, "moves" | "outs" | "runs">;
/** The book-keeping of one play. After a third out the sides have changed, also when it ends the game. */
const settle = (before: State, { moves, outs, runs }: Ending) => {
  const { atBat, inning } = before;
  const score = [...before.score] as State["score"];
  score[atBat] += runs;
  const total = before.outs + outs;
  const ahead = score[1] > score[0];
  const walkOff = atBat === 1 && inning >= LAST && ahead;
  const third = total >= 3;
  const endsGame =
    walkOff || (third && inning >= LAST && (atBat === 1 ? score[0] !== score[1] : ahead));
  const inningRuns = before.inningRuns.map((line) => [...line]) as State["inningRuns"];
  if (runs) inningRuns[atBat][inning - 1] = (inningRuns[atBat][inning - 1] ?? 0) + runs;
  const ids = third ? ([null, null, null] as State["baseRunnerIds"]) : basesAfter(before, moves);
  const after: State = {
    ...before,
    pitchKey: before.pitchKey + 1,
    score,
    inningRuns,
    outs: total,
    baseRunnerIds: ids,
    baseLayout: ids.map((id) => Number(id !== null)) as State["baseLayout"],
    gameOver: endsGame,
  };
  if (third)
    Object.assign(after, {
      outs: 0,
      balls: 0,
      strikes: 0,
      atBat: 1 - atBat,
      inning: inning + atBat,
    });
  return { after, endsHalf: third || walkOff, endsGame };
};

export interface HandPitch extends Partial<Omit<PitchEvent, "recorded">> {
  recorded?: Partial<RecordedPitch>;
}

/**
 * One pitch written by hand. Say what happened (`result`, or `outcome` for a pitch that ends
 * nothing) and, if it matters, from which state; the rest is an ordinary play of that kind, with
 * the score, the outs and the runners worked out. Anything given is taken as it is.
 */
export const handPitch = ({
  before = handState(),
  recorded,
  ...more
}: HandPitch = {}): PitchEvent => {
  const result = more.result ?? null;
  const contact = result ? (CONTACT[result] ?? null) : null;
  const outcome =
    more.outcome ??
    (result === "walk"
      ? "ball"
      : result === "strikeout"
        ? "swinging_strike"
        : contact
          ? "in_play"
          : "called_strike");
  const moves = more.moves ?? usualMoves(before, result);
  const struckOut = result === "strikeout" && !moves.some(({ from }) => from === "batter");
  const play = {
    moves,
    outs: more.outs ?? moves.filter(({ to }) => to === "out").length + Number(struckOut),
    runs: more.runs ?? moves.filter(({ to }) => to === "home").length,
  };
  const { after, ...ends } = settle(before, play);
  const { atBat, inning } = before;
  const batterId = batterOf(before);
  if (!ends.endsHalf) {
    if (result) Object.assign(after, { balls: 0, strikes: 0 });
    else if (outcome === "ball") after.balls++;
    else if (outcome !== "foul" || before.strikes < 2) after.strikes++;
  }
  if (result) {
    after.batterIndex = [...before.batterIndex] as State["batterIndex"];
    after.batterIndex[atBat] = (before.batterIndex[atBat] + 1) % 9;
    const entry = { team: atBat, batterNum: before.batterIndex[atBat] + 1, playerId: batterId };
    const [hit] = HITS[result] ?? [];
    if (hit === undefined) after.outLog = [...before.outLog, entry];
    else
      after.playLog = [
        ...before.playLog,
        { ...entry, inning, half: atBat, event: hit, runs: play.runs, rbi: play.runs },
      ];
    if (result === "strikeout") after.strikeoutLog = [...before.strikeoutLog, entry];
  }
  return {
    seq: before.pitchKey + 1,
    kind: "pitch",
    before,
    after,
    inning,
    battingTeam: atBat,
    batterId,
    pitcherId: pitcherOf(before),
    pitchType: "fastball",
    location: { x: 0.2, y: -0.1 },
    outcome,
    swung: outcome === "in_play" || outcome === "swinging_strike" || outcome === "foul",
    contact,
    ...ends,
    ...more,
    ...play,
    result,
    ...(recorded && { recorded: { ...plainRecord(outcome), ...recorded } }),
  };
};

const CALLS: Record<PitchEvent["outcome"], RecordedPitch["call"]> = {
  ball: "ball",
  called_strike: "calledStrike",
  swinging_strike: "swingingStrike",
  foul: "foul",
  in_play: "inPlay",
  intentional_walk: "ball",
};
/** What the engine writes down about a fastball that nothing special happened to. */
const plainRecord = (outcome: PitchEvent["outcome"]): RecordedPitch => ({
  flight: {
    kind: "fastball",
    speed: 42,
    arrives: 0.41,
    spot: { x: 0.2, y: -0.1 },
    seen: { x: 0.2, y: -0.1 },
  },
  call: CALLS[outcome],
  swing: { swing: false },
  launch: null,
  path: null,
  track: null,
  steps: [],
});

/** Plays that follow each other: each starts where the last one ended. */
export const handPlays = (
  first: State,
  ...plays: (HandPitch | ((now: State) => PlayEvent))[]
): PlayEvent[] => {
  let now = first;
  return plays.map((play) => {
    const event = typeof play === "function" ? play(now) : handPitch({ before: now, ...play });
    now = event.after;
    return event;
  });
};

/** A runner goes: the one on `from` steals the next base, or is thrown out there. */
export const handSteal = (
  before: State,
  { from = 0, success = true, ...more }: Partial<StealEvent> & { from?: 0 | 1 } = {},
): StealEvent => {
  const to = (from + 1) as BaseIndex;
  const moves = [success ? move(before, from, to) : move(before, from, "out", to)];
  const outs = Number(!success);
  const { after, ...ends } = settle(before, { moves, outs, runs: 0 });
  return {
    seq: before.pitchKey + 1,
    kind: "steal",
    before,
    after,
    inning: before.inning,
    battingTeam: before.atBat,
    batterId: batterOf(before),
    pitcherId: pitcherOf(before),
    success,
    moves,
    outs,
    runs: 0,
    ...ends,
    ...more,
  };
};

type Pickoff = PickoffEvent["pickoff"];
/** A throw to `from`, where the runner gets back in time unless the result says otherwise. */
export const handPickoff = (
  before: State,
  {
    from = 0,
    pickoff,
    ...more
  }: Partial<Omit<PickoffEvent, "pickoff">> & { from?: BaseIndex; pickoff?: Partial<Pickoff> } = {},
): PickoffEvent => {
  const { atBat, lineupOrder, lineupPositions } = before;
  const result = pickoff?.result ?? "return";
  const base = (from + 1) as Pickoff["base"];
  const pitcherId = pitcherOf(before);
  const next = from === 2 ? "home" : ((from + 1) as BaseIndex);
  const usual =
    result === "return"
      ? []
      : [result === "out" ? move(before, from, "out", from) : move(before, from, next)];
  const moves = more.moves ?? usual;
  const outs = moves.filter(({ to }) => to === "out").length;
  const runs = moves.filter(({ to }) => to === "home").length;
  const { after, ...ends } = settle(before, { moves, outs, runs });
  const cover = lineupPositions[1 - atBat].indexOf(`${base}B`);
  return {
    seq: before.pitchKey + 1,
    kind: "pickoff",
    before,
    after,
    inning: before.inning,
    battingTeam: atBat,
    batterId: batterOf(before),
    pitcherId,
    pickoff: {
      releaseTick: 34,
      catchTick: 58,
      returnTick: result === "out" ? 72 : 56,
      tagTick: 66,
      dive: true,
      miss: null,
      path: {
        startTick: 34,
        points: [
          [0, -18, 1.7, 0],
          [24, from === 0 ? 19 : from === 1 ? 0 : -19, 1, from === 1 ? -38 : -19],
        ],
        lands: 24,
        leaves: null,
      },
      tagPoint: null,
      pitcher: pitcherId,
      receiver: lineupOrder[1 - atBat][cover],
      runner: before.baseRunnerIds[from]!,
      base,
      lead: 3.4,
      attempt: 1,
      ...pickoff,
      result,
    },
    ...ends,
    ...more,
    moves,
    outs,
    runs,
  };
};

const REPLACED = {
  pitching_change: (state: State) => pitcherOf(state),
  pinch_hitter: (state: State) => batterOf(state),
} as const;
type Change = Extract<PlayEvent, { kind: "pitching_change" | "pinch_hitter" }>;
/** Somebody comes in: a reliever, or a hitter off the bench. */
export const handChange = (before: State, kind: keyof typeof REPLACED): Change => {
  const pitching = kind === "pitching_change";
  const team = (pitching ? 1 - before.atBat : before.atBat) as 0 | 1;
  const pen = before.rosterPitchers[team];
  const next = before.activePitcherIdx[team] + 1;
  const outId = REPLACED[kind](before);
  const inId = pitching ? pen[next] : before.rosterBench[team][0];
  const swap = <T>(pair: [T, T], value: T): [T, T] => (team ? [pair[0], value] : [value, pair[1]]);
  const after: State = {
    ...before,
    ...(pitching
      ? { activePitcherIdx: swap(before.activePitcherIdx, next) }
      : {
          lineupOrder: swap(
            before.lineupOrder,
            before.lineupOrder[team].map((id) => (id === outId ? inId : id)),
          ),
          rosterBench: swap(before.rosterBench, before.rosterBench[team].slice(1)),
        }),
    substitutedOut: swap(before.substitutedOut, [...before.substitutedOut[team], outId]),
  };
  const base = { seq: before.pitchKey + 1, before, after, inning: before.inning };
  return { ...base, kind, battingTeam: before.atBat, team, inId, outId } as Change;
};
