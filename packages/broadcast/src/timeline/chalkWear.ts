/**
 * How the chalk and home plate have worn by now, worked out from the game's own books, so that a
 * replay, a skipped inning and a reloaded save all show the same lines.
 */
import { BOX_ROUND, boxOutline, fromBox } from "@blipit/scene3d/field/groundCare";
import type { Scuff } from "@blipit/scene3d/renderer/ballpark/wear";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { resolvePlayerHandedness } from "@feat/gameplay/context/handednessMatchup";
import type { State } from "@feat/gameplay/context/index";

import type { PlayScript } from "./playScript";

type Team = 0 | 1;
type Spot = readonly [x: number, z: number];

/** A number from 0 to 1 that is always the same for the same words. */
const dice = (...of: (string | number)[]): number => {
  let hash = 2166136261;
  for (const c of of.join(" ")) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  return ((hash ^ (hash >>> 13)) >>> 0) / 4294967296;
};

/** A switch hitter is taken to bat against the other side's starter, so that old marks never move. */
const sideOf = (state: State, team: Team, playerId: string): 1 | -1 => {
  const hand = resolvePlayerHandedness(state.handednessByTeam?.[team]?.[playerId], playerId);
  const other = (1 - team) as Team;
  const starter = state.rosterPitchers?.[other]?.[0];
  const bats =
    hand !== "S"
      ? hand
      : starter &&
          resolvePlayerHandedness(state.handednessByTeam?.[other]?.[starter], starter) === "L"
        ? "R"
        : "L";
  return bats === "R" ? -1 : 1;
};

/**
 * Where a batter's feet come down, on the first-base side; the other box mirrors it. Measured from
 * the game's own movements: the two holes he stands in, and where he crosses the chalk.
 */
const HOLES: Spot[] = [
  [1.01, 0.12],
  [1.0, -0.56],
];
const CROSSINGS: [...Spot, chalk: number][] = [
  [1.6, -0.4, 0.05],
  [1.62, -0.1, 0.03],
  [0.45, 0.7, 0.025],
  [0.75, 0.72, 0.025],
  [0.7, -1.12, 0.015],
];
const CATCHER: Spot[] = [
  [-0.42, 1.76],
  [0.42, 1.76],
];

const scuff = (seed: string, [x, z]: Spot, radius: number, chalk: number, dirt: number): Scuff => ({
  x: x + (dice(seed, x, "x") - 0.5) * radius * 1.6,
  z: z + (dice(seed, z, "z") - 0.5) * radius * 1.6,
  radius: radius * (0.7 + 0.6 * dice(seed, "r")),
  chalk: chalk * (0.5 + dice(seed, "c")),
  dirt,
});

/** A few digs round one place, so that the hole there has no tidy edge. */
const digs = (seed: string, [x, z]: Spot, spread: number, radius: number, dirt: number) =>
  [0, 1, 2].map((n) => {
    const [a, r] = [dice(seed, n, "a") * 2 * Math.PI, dice(seed, n, "d") * spread];
    return scuff(`${seed} ${n}`, [x + Math.sin(a) * r, z + Math.cos(a) * r], radius, 0, dirt);
  });

/** The feet of one batter and his catcher, for this much of a time at bat. */
const atPlate = (seed: string, side: 1 | -1, share: number): Scuff[] => [
  ...HOLES.flatMap((at, i) =>
    digs(`${seed} ${i}`, [side * at[0], at[1]], 0.18, 0.09, 0.028 * share),
  ),
  ...CROSSINGS.map(([x, z, chalk], i) =>
    scuff(`${seed} ${i + 2}`, [side * x, z], 0.2, chalk * 2 * share, 0.02 * share),
  ),
  // And wherever else he puts a foot on the chalk, going in, stepping out and knocking his cleats.
  ...[0, 1].map((n) => {
    const at = fromBox(side, boxOutline(dice(seed, n, "round") * BOX_ROUND));
    return scuff(`${seed} edge ${n}`, at, 0.16, 0.13 * share, 0.01 * share);
  }),
  ...CATCHER.flatMap((at, i) => [
    scuff(`${seed} ${i + 7}`, at, 0.22, 0.03 * share, 0),
    ...digs(`${seed} ${i + 9}`, at, 0.2, 0.1, 0.018 * share),
  ]),
];

/** A place so far along the line to first (`side` 1) or third, and so far into foul ground. */
const byLine = (side: 1 | -1, along: number, foul: number): Spot => [
  (side * (along + foul)) / Math.SQRT2,
  (foul - along) / Math.SQRT2,
];

/** Footfalls along a line, from one distance to another, on it or just outside it. */
const alongLine = (
  seed: string,
  side: 1 | -1,
  from: number,
  to: number,
  share: number,
): Scuff[] => {
  const scuffs: Scuff[] = [];
  for (let along = from + dice(seed, "s") * 2; along < to; along += 2.1) {
    const foul = dice(seed, along) * 1.1 - 0.15;
    scuffs.push(
      scuff(`${seed} ${along}`, byLine(side, along, foul), 0.12, 0.3 * share, 0.2 * share),
    );
  }
  return scuffs;
};

/** Every mark that shoes have left near the chalk before this moment. */
export const chalkWear = (state: State): Scuff[] => {
  const marks: Scuff[] = [];
  const turns = new Map<string, number>();
  const books = [
    { name: "hit", entries: state.playLog ?? [], runsOut: 1 },
    // Not everybody who is out has run for it: some struck out.
    { name: "out", entries: state.outLog ?? [], runsOut: 0.7 },
  ];
  for (const { name, entries, runsOut } of books)
    for (const entry of entries) {
      const { team, batterNum, playerId } = entry;
      const slot = `${name} ${team} ${batterNum}`;
      const turn = turns.get(slot) ?? 0;
      turns.set(slot, turn + 1);
      const seed = `${state.gameInstanceId} ${slot} ${turn}`;
      const side = sideOf(state, team, playerId);
      marks.push(...atPlate(seed, side, 1), ...alongLine(seed, 1, 1.5, 21, runsOut));
    }
  const runs = (state.score?.[0] ?? 0) + (state.score?.[1] ?? 0);
  for (let run = 0; run < runs; run++) {
    const seed = `${state.gameInstanceId} run ${run}`;
    marks.push(...alongLine(seed, -1, 1, 21, 1), scuff(seed, [0, 0.25], 0.3, 0, 0.2));
  }
  // The one who is up now has been digging in since his first pitch.
  const up = state.lineupOrder?.[state.atBat]?.[state.batterIndex?.[state.atBat] ?? 0];
  const pitches = state.balls + state.strikes;
  if (up && pitches > 0)
    marks.push(
      ...atPlate(
        `${state.gameInstanceId} now`,
        sideOf(state, state.atBat as Team, up),
        pitches / 8,
      ),
    );
  return marks;
};

/** Times at bat from one brushing of the plate to the next: between these. */
const FEWEST = 4;
const MOST = 7;

export interface PlateDirt {
  /** How dirty home plate is, 0 to 1. */
  amount: number;
  /** Too dirty: the umpire brushes it before this batter's first pitch. */
  due: boolean;
}

export const plateDirt = (state: State): PlateDirt => {
  const up = (state.playLog?.length ?? 0) + (state.outLog?.length ?? 0);
  const pitches = state.balls + state.strikes;
  let brushed = 0;
  let wait = FEWEST;
  for (let n = 0; ; n++) {
    wait = FEWEST + Math.floor(dice(state.gameInstanceId ?? "", "brush", n) * (MOST - FEWEST + 1));
    if (brushed + wait > up) break;
    brushed += wait;
  }
  const due = up > 0 && up === brushed && pitches === 0;
  const since = due ? 1 : (up - brushed) / MOST;
  return { amount: Math.min(1, since * 0.85 + pitches * 0.03), due };
};

/** Seconds after a slide into home starts that its dirt is on the plate. */
const LANDS = 0.5;

/** What `dirtyPlate` is to show at one moment of a play: the dirt, and how far the brush has come. */
export const plateAt = (script: PlayScript, time: number, plate: PlateDirt): [number, number] => {
  const { brushed, actors } = script;
  // Until somebody sweeps it, a plate that is due has been cleaned between two batters.
  const swept = brushed
    ? Math.min(1, Math.max(0, (time - brushed.from) / (brushed.until - brushed.from)))
    : Number(plate.due);
  const slid = actors.some(({ segments }) =>
    segments.some(
      ({ motion, t0 }) =>
        motion.startsWith("slide_") &&
        time > t0 + LANDS &&
        isAtHome(sampleRoot({ segments } as ActorTrack, t0 + LANDS).at),
    ),
  );
  return slid ? [Math.min(1, (swept >= 1 ? 0 : plate.amount) + 0.45), 0] : [plate.amount, swept];
};
const isAtHome = ([x, z]: readonly number[]) => Math.hypot(x!, z!) < 2.5;
