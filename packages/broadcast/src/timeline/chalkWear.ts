/**
 * How the chalk and home plate have worn by now, worked out from the game's own books, so that a
 * replay, a skipped inning and a reloaded save all show the same lines.
 */
import { BASES, FIRST } from "@blipit/scene3d/field/geometry";
import { BOX_ROUND, boxOutline, fromBox } from "@blipit/scene3d/field/groundCare";
import type { Scuff } from "@blipit/scene3d/renderer/ballpark/wear";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import { resolvePlayerHandedness } from "@feat/gameplay/context/handednessMatchup";
import type { State } from "@feat/gameplay/context/index";
import type { PlayLine } from "@feat/gameplay/context/playLines";
import { Hit } from "@shared/constants/hitTypes";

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
  [0.45, 0.66, 0.025],
  [0.75, 0.67, 0.025],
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

/** A foot drawn along a line: a few marks in a row, so that what it leaves is long, not round. */
const scrape = (seed: string, from: Spot, to: Spot, chalk: number): Scuff[] => {
  const at = dice(seed, "at");
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dz);
  return [-1, 0, 1].map((n) => {
    const share = Math.min(1, Math.max(0, at + (n * 0.09) / length));
    const spot: Spot = [from[0] + dx * share, from[1] + dz * share];
    return { ...scuff(`${seed} ${n}`, spot, 0.09, chalk, 0.006), x: spot[0], z: spot[1] };
  });
};

/** A shoe that crosses the chalk drags it on: a short streak whichever way it was going. */
const drag = (seed: string, at: Spot, chalk: number, dirt: number): Scuff[] => {
  const way = dice(seed, "way") * 2 * Math.PI;
  const first = scuff(seed, at, 0.12, chalk, dirt);
  return [0, 1, 2].map((n) => ({
    ...first,
    x: first.x + Math.sin(way) * n * 0.11,
    z: first.z + Math.cos(way) * n * 0.11,
    radius: first.radius * (1 - n * 0.2),
  }));
};

/** The back line of a box and the one by the plate, on the first-base side. */
const BACK: [Spot, Spot] = [
  [0.37, 0.65],
  [1.59, 0.65],
];
const INNER: [Spot, Spot] = [
  [0.42, 0.65],
  [0.42, -0.8],
];

/** The feet of one batter and his catcher, for this much of a time at bat. */
const atPlate = (seed: string, side: 1 | -1, share: number): Scuff[] => [
  ...HOLES.flatMap((at, i) =>
    digs(`${seed} ${i}`, [side * at[0], at[1]], 0.18, 0.09, 0.028 * share),
  ),
  ...CROSSINGS.flatMap(([x, z, chalk], i) =>
    drag(`${seed} ${i + 2}`, [side * x, z], chalk * share, 0.01 * share),
  ),
  // And wherever else he puts a foot on the chalk, going in, stepping out and knocking his cleats.
  ...[0, 1].map((n) => {
    const at = fromBox(side, boxOutline(dice(seed, n, "round") * BOX_ROUND));
    return scuff(`${seed} edge ${n}`, at, 0.16, 0.13 * share, 0.01 * share);
  }),
  // Batters dig in against the back line and scrape it away on purpose, and drag their feet along
  // the one by the plate. The catcher and the umpire walk over the back one.
  ...[BACK, BACK, INNER, INNER].flatMap(([from, to], n) =>
    scrape(`${seed} scrape ${n}`, [side * from[0], from[1]], [side * to[0], to[1]], 0.11 * share),
  ),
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

const BASE_PATH = Math.hypot(...FIRST);

/** Most steps fall clear of the chalk. A shoe on it leaves a short drag along the run. */
const alongLine = (
  seed: string,
  side: 1 | -1,
  from: number,
  to: number,
  share: number,
): Scuff[] => {
  const scuffs: Scuff[] = [];
  for (
    let along = from + dice(seed, "s") * 1.7;
    along < to;
    along += 1.45 + dice(seed, along, "stride") * 0.6
  ) {
    const step = `${seed} ${along}`;
    const lane = side === 1 && along > BASE_PATH / 2;
    const where = dice(step, "where");
    const crossing = where < (side === -1 ? 0.56 : 0.24);
    const outside = lane && where > 0.8;
    const foul = crossing ? -0.051 : outside ? 0.9144 : 0.15 + dice(step, "width") * 0.55;
    const at = byLine(side, along, foul);
    if (crossing || outside) {
      const end = byLine(side, along + 0.32 * side, foul + (dice(step, "turn") - 0.5) * 0.15);
      scuffs.push(...scrape(step, at, end, 0.55 * share));
    }
    scuffs.push(scuff(step, at, 0.13, 0.16 * share, 0.15 * share));
  }
  // The runner turns or runs through the bag, while the fielder plants just inside it.
  scuffs.push(...drag(seed, byLine(side, BASE_PATH - 0.65, -0.04), 0.12 * share, 0.04 * share));
  scuffs.push(...digs(seed, byLine(side, BASE_PATH - 0.3, -0.55), 0.55, 0.17, 0.13 * share));
  return scuffs;
};

/** Every mark that shoes have left near the chalk before this moment, visit by visit. */
export const chalkWear = (state: State): Scuff[] => {
  const marks: Scuff[] = [];
  const visit = (of: string, scuffs: Scuff[], live = false) =>
    marks.push(...scuffs.map((s) => ({ ...s, of, live })));
  /**
   * How often each player has been up from each place in each order. The feet at the plate go by
   * that alone, so what one does there stays put whatever he or anybody else does later.
   */
  const ups = new Map<string, number>();
  const atBat = (team: Team, place: number, playerId: string, share = 1) => {
    const who = `${team} ${place} ${playerId}`;
    const turn = (ups.get(who) ?? 0) + 1;
    ups.set(who, turn);
    const seed = `${state.gameInstanceId} up ${who} ${turn}`;
    visit(seed, atPlate(seed, sideOf(state, team, playerId), share), share < 1);
  };
  const books = [
    { name: "hit", entries: state.playLog ?? [], ran: 1 },
    // Not everybody who is out has run for it: some struck out.
    { name: "out", entries: state.outLog ?? [], ran: 0.7 },
  ];
  for (const { name, entries, ran } of books) {
    /** The way to first is counted in each book by itself, which only ever grows at its end. */
    const turns = new Map<string, number>();
    for (const entry of entries) {
      const { team, batterNum, playerId } = entry;
      const slot = `${team} ${batterNum}`;
      const turn = (turns.get(slot) ?? 0) + 1;
      turns.set(slot, turn);
      const seed = `${state.gameInstanceId} ${name} ${slot} ${turn}`;
      const steps = alongLine(seed, 1, 1.5, BASE_PATH, ran);
      if ("event" in entry && [Hit.Double, Hit.Triple, Hit.Homerun].includes(entry.event))
        steps.push(...digs(seed, BASES[1], 0.75, 0.24, 0.22));
      visit(seed, steps);
      atBat(team, batterNum, playerId);
    }
  }
  const runs = (state.score?.[0] ?? 0) + (state.score?.[1] ?? 0);
  for (let run = 0; run < runs; run++) {
    const seed = `${state.gameInstanceId} run ${run}`;
    visit(seed, [...alongLine(seed, -1, 1, BASE_PATH, 1), scuff(seed, [0, 0.25], 0.3, 0, 0.2)]);
  }
  // The one who is up now has been digging in since his first pitch.
  const team = (state.atBat ?? 0) as Team;
  const place = state.batterIndex?.[team] ?? 0;
  const up = state.lineupOrder?.[team]?.[place];
  const pitches = state.balls + state.strikes;
  if (up && pitches > 0) atBat(team, place + 1, up, pitches / 8);
  return marks;
};

export interface PlateDirt {
  /** How dirty home plate is, 0 to 1. */
  amount: number;
  /** The umpire brushes it before this batter's first pitch. */
  due: boolean;
}

/** What a time at bat and a run leave on the plate, and what is too much of it. */
const BATTER = 0.1;
const RUNNER = 0.3;
const TOO_DIRTY = 0.4;

/** Lines of the play-by-play that are not the end of a time at bat. */
const BETWEEN = new Set(["Sub", "SB", "CS", "PO", "Safe", "BK", "Adv", "Run"]);
const endsTurn = ({ tag, text }: PlayLine): boolean =>
  !BETWEEN.has(tag) &&
  !(tag === "E" && !text.endsWith("reaches on an error")) &&
  !(tag === "Out" && /^[^,]* is out on the bases$/.test(text));

/**
 * The dirt since the umpire last brushed, by the lines of one half inning, and whether he does it
 * now: once a time at bat has ended with the plate too dirty, before anything else happens.
 */
const sinceBrushed = (lines: PlayLine[]): PlateDirt => {
  let amount = 0;
  let due = false;
  for (const line of lines) {
    // A new player comes in while he is at it, or before.
    if (line.tag === "Sub") continue;
    if (due) amount = 0;
    amount += RUNNER * line.runs + (endsTurn(line) ? BATTER : 0);
    due = endsTurn(line) && amount > TOO_DIRTY - 1e-6;
  }
  return { amount, due };
};

/**
 * The umpire brushes before each half inning, and during one when there is too much dirt on the
 * plate. Every batter brings some, and every run across it far more. All of it is in the score book,
 * so it is the same after a reload.
 */
export const plateDirt = (state: State): PlateDirt => {
  const { atBat = 0, inning = 1, outs = 0, inningRuns, plays } = state;
  const runsIn = (team: Team, of: number) => inningRuns?.[team]?.[of - 1] ?? 0;
  const linesIn = (half: number, of: number) =>
    plays?.filter((line) => line.half === half && line.inning === of) ?? [];
  const runs = runsIn(atBat as Team, inning);
  const pitches = state.balls + state.strikes;
  const digging = Math.min(0.06, 0.015 * pitches);
  const lines = linesIn(atBat, inning);
  // Play has resumed even if a throw to the automatic runner left the count and bases unchanged.
  if (inning > 9 && lines.some((line) => line.tag !== "Sub") && !lines.some(endsTurn))
    return { amount: Math.min(1, RUNNER * runs + digging), due: false };
  // Whoever has been up this half is out, has scored or is on base.
  const on = state.baseLayout?.filter(Boolean).length ?? 0;
  // An extra inning starts with a runner on second who has not been up.
  const placed = inning > 9 && outs === 0 && runs === 0 && on === 1 && !!state.baseLayout?.[1];
  const batters = outs + runs + on - Number(placed);
  if (batters === 0 && pitches === 0) {
    const first = inning === 1 && atBat === 0;
    const [half, of] = atBat === 1 ? ([0, inning] as const) : ([1, inning - 1] as const);
    const before = linesIn(half, of);
    const amount = before.length
      ? sinceBrushed(before).amount
      : BATTER * (3 + runsIn(half, of)) + RUNNER * runsIn(half, of);
    return { amount: first ? 0 : Math.min(1, amount), due: !first };
  }
  // A save from before there were lines: nobody knows when what happened, so he waits for the break.
  if (!lines.some(endsTurn))
    return { amount: Math.min(1, BATTER * batters + RUNNER * runs + digging), due: false };
  const { amount, due } = sinceBrushed(lines);
  if (due && pitches > 0) return { amount: digging, due: false };
  return { amount: Math.min(1, amount + digging), due };
};

/** Seconds after a slide into home starts that its dirt is on the plate. */
const LANDS = 0.5;

/** What `dirtyPlate` is to show at one moment of a play: the dirt, and how far the brush has come. */
export const plateAt = (script: PlayScript, time: number, plate: PlateDirt): [number, number] => {
  const { brushed, actors, event } = script;
  // Faster playback cuts the sweep when play resumes. Substitutions can still precede it.
  const resumes = event.kind === "pitch" || event.kind === "steal" || event.kind === "pickoff";
  const swept = brushed
    ? Math.min(1, Math.max(0, (time - brushed.from) / (brushed.until - brushed.from)))
    : Number(plate.due && resumes);
  const scored =
    (event.after?.score?.[event.before.atBat] ?? 0) >
    (event.before.score?.[event.before.atBat] ?? 0);
  const slid =
    scored &&
    actors.some((track) =>
      track.segments.some(
        ({ motion, t0 }) =>
          motion.startsWith("slide_") &&
          time > t0 + LANDS &&
          isAtHome(sampleRoot(track, t0 + LANDS).at),
      ),
    );
  if (slid) return [Math.min(1, (swept >= 1 ? 0 : plate.amount) + RUNNER), 0];
  return [plate.amount, swept];
};
const isAtHome = ([x, z]: readonly number[]) => Math.hypot(x!, z!) < 2.5;

/** Seconds of a slide between two looks at how far it has come. */
const LOOK = 0.15;
/** Metres round home within which a slide is over chalk. */
const NEAR_HOME = 6;

/** What a slide has wiped around home or a bag by this moment of a play: one long path, from where the body went down. */
export const slideWear = (script: PlayScript, time: number): Scuff[] =>
  script.actors.flatMap((track) =>
    track.segments.flatMap(({ motion, t0, t1 }) => {
      if (!motion.startsWith("slide_") || time < t0 + LOOK) return [];
      const until = t0 + Math.floor((Math.min(time, t1) - t0) / LOOK) * LOOK;
      const of = `slide ${script.event.before.gameInstanceId} ${script.event.seq} ${track.role}`;
      const path: Scuff[] = [];
      let from = sampleRoot(track, t0).at;
      for (let t = t0 + LOOK / 3; t <= until + 1e-6; t += LOOK / 3) {
        const to = sampleRoot(track, t).at;
        const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.1);
        for (let n = 1; n <= steps; n++) {
          const x = from[0] + ((to[0] - from[0]) * n) / steps;
          const z = from[1] + ((to[1] - from[1]) * n) / steps;
          if (
            Math.hypot(x, z) < NEAR_HOME ||
            BASES.some(([bx, bz]) => Math.hypot(x - bx, z - bz) < 3)
          )
            path.push({ x, z, radius: 0.2, chalk: 0.3, dirt: 0.12, of, live: time < t1 });
        }
        from = to;
      }
      return path;
    }),
  );

/**
 * The paths of the slides that have been shown, so that they stay. The books don't say who slid,
 * so a reopened game starts without them.
 */
export const slideMemory = () => {
  const paths = new Map<number, Scuff[]>();
  let previous: PlayScript | undefined;
  return (script: PlayScript, time: number): Scuff[] => {
    const { gameInstanceId } = script.event.before;
    // Not by the pitch: a steal has the same one as the pitch after it.
    const { seq } = script.event;
    if (previous !== script) {
      if (gameInstanceId !== previous?.event.before.gameInstanceId) paths.clear();
      previous = script;
      // A cut can skip the whole slide. Only later plays get the completed path.
      if (!paths.has(seq)) {
        const full = slideWear(script, script.duration);
        if (full.length) paths.set(seq, full);
      }
    }
    const now = paths.has(seq) ? slideWear(script, time) : [];
    // A replay of an earlier play shows the ground as it was then.
    return [...paths].flatMap(([key, path]) => (key < seq ? path : key > seq ? [] : now));
  };
};
