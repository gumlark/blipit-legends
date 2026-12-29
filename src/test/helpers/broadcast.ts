import { openSaved } from "@blipit/engine";
import { goOn, type NewGame, throwPitch } from "@feat/gameplay/context/engine";
import type { GameAction, PlayEvent, State } from "@feat/gameplay/context/index";
import { DEFAULT_MANAGER_DECISION_VALUES } from "@feat/gameplay/context/managerDecisionValues";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { carryOver } from "@feat/gameplay/engineAdapter/carryOver";
import type { Session } from "@feat/gameplay/engineAdapter/sessionType";
import { generateRoster } from "@shared/utils/roster";

import { makeState } from "./gameplay";
import { savedGame } from "./savedGames";

const RELIEVERS = 3;

/** A complete two-team starting state with benches and bullpens, so every event kind can occur. */
export const makeMatchupState = (
  away = "Harbor Kites",
  home = "Mesa Foxes",
  { reserves = 3, relievers = RELIEVERS } = {},
): State => {
  const rosters = [generateRoster(away), generateRoster(home)];
  const pitchers = rosters.map((r) => [
    r.pitcher.id,
    ...Array.from({ length: relievers }, (_, i) => `${r.pitcher.id}_r${i + 1}`),
  ]) as [string[], string[]];
  const bench = rosters.map((r) =>
    Array.from({ length: reserves }, (_, i) => `${r.batters[0].id}_bench${i}`),
  ) as [string[], string[]];
  return makeState({
    teams: [away, home],
    lineupOrder: rosters.map((r) => r.batters.map((b) => b.id)) as [string[], string[]],
    lineupPositions: rosters.map((r) => r.batters.map((b) => b.position)) as [string[], string[]],
    rosterPitchers: pitchers,
    rosterBench: bench,
  });
};

export interface PlayedGame {
  events: PlayEvent[];
  final: State;
  log: string[];
}

/** Set to run the broadcast tests on other games than usual: this is added to every seed. */
export const OTHER_GAMES = Number(process.env.BROADCAST_SEED ?? 0);

type SetupArgs = [initial?: State, decisionValues?: typeof DEFAULT_MANAGER_DECISION_VALUES];

/** With the physics that real games have. */
const gameEngine = await loadGameEngine();

/** The game as the engine has it right after an event, to try something out from there. */
const gameAfter = new WeakMap<PlayEvent, { newGame: NewGame; nextSeq: number }>();

/** One action on a game. A manager's answer is played on at once, as if it had been stored. */
const actOn = (newGame: NewGame, action: GameAction, firstSeq: number) => {
  const events: PlayEvent[] = [];
  const log: string[] = [];
  let game = newGame;
  let next: GameAction | null = action;
  while (next) {
    const step = gameEngine.act(game, next);
    step.events.forEach((event) => events.push({ ...event, seq: firstSeq + events.length }));
    log.push(...step.lines);
    next = step.game.answered ? goOn() : null;
    game = step.game;
  }
  const last = events.at(-1);
  if (last) gameAfter.set(last, { newGame: game, nextSeq: last.seq + 1 });
  return { newGame: game, events, log };
};

/**
 * What the engine reports when somebody does this right after an event of a game from `playLive`.
 * Null when nothing comes of it, or when the engine had already gone on by then.
 */
export const actAfter = (event: PlayEvent, action: GameAction): PlayEvent | null => {
  const at = gameAfter.get(event);
  return (at && actOn(at.newGame, action, at.nextSeq).events.at(-1)) ?? null;
};

/** A game from its first pitch, or from wherever `initial` says it has got to. */
const begin = (initial: State, seed: number): NewGame => {
  const { inning, atBat, baseLayout } = initial;
  if (inning === 1 && atBat === 0 && !baseLayout.some(Boolean))
    return gameEngine.start(initial, seed);
  // The engine takes it over as it does a save of a game that somebody left there.
  const carried = carryOver({ ...initial, pitchKey: initial.pitchKey || 1 }, "late", seed);
  const opened = carried && openSaved(JSON.parse(JSON.stringify(carried.game)));
  if (!opened?.ok) throw new Error("No game can go on from there");
  const session: Session = {
    running: opened.running,
    view: carried!.view,
    closed: [],
    notes: [],
  };
  return session;
};

/** Plays a whole game in which the computer manages both teams. */
export const playLive = (
  seed: number,
  initial: State = makeMatchupState(),
  decisionValues = DEFAULT_MANAGER_DECISION_VALUES,
): PlayedGame => {
  let newGame = begin(initial, seed + OTHER_GAMES);
  const pitch = throwPitch({
    managerMode: false,
    managedTeam: 0,
    strategy: "balanced",
    decisionValues,
  });
  const events: PlayEvent[] = [];
  const log: string[] = [];
  for (let i = 0; i < 3000 && !newGame.view.gameOver; i++) {
    const step = actOn(newGame, pitch, events.length + 1);
    newGame = step.newGame;
    events.push(...step.events);
    log.push(...step.log);
  }
  return { events, final: newGame.view, log };
};

const seeds = new WeakMap<PlayEvent, number>();
const numbered = (seed: number, game: PlayedGame): PlayedGame => {
  for (const event of game.events) seeds.set(event, seed);
  return game;
};

/** The seed of the game that `playGame` took an event from, to name a play by. */
export const seedOf = (event: PlayEvent): number | undefined => seeds.get(event);

/**
 * The same, but a game that is saved in src/test/games stays as it was recorded. An engine change
 * plays every seed differently, and then a test of the picture would be about other plays.
 */
export const playGame = (seed: number, ...setup: SetupArgs): PlayedGame =>
  numbered(
    seed,
    (setup.length === 0 && !OTHER_GAMES && savedGame(seed)) || playLive(seed, ...setup),
  );

/** More games than this without a kind of play means that it no longer happens. */
const MOST_GAMES = 30;

/**
 * Games starting at a seed, as many as it takes to see `count` of the plays a test is about. A
 * change to the odds deals every seed another game, which may have none of them.
 */
export const playUntil = (
  seed: number,
  { wanted, count }: { wanted: (event: PlayEvent) => boolean; count: number },
): PlayEvent[][] => {
  const games: PlayEvent[][] = [];
  let found = 0;
  while (found < count && games.length < MOST_GAMES) {
    const { events } = playGame(seed + games.length);
    found += events.filter(wanted).length;
    games.push(events);
  }
  return games;
};

/** A pitch that he let go for a ball, for tests that need no more of it than that. */
export const makeBall = (before: State, balls: number, seq: number): PitchEvent => ({
  kind: "pitch",
  seq,
  before,
  after: { ...before, balls },
  inning: before.inning,
  battingTeam: before.atBat,
  batterId: "batter",
  pitcherId: null,
  pitchType: null,
  location: null,
  outcome: "ball",
  swung: false,
  contact: null,
  result: null,
  moves: [],
  outs: 0,
  runs: 0,
  endsHalf: false,
  endsGame: false,
});
