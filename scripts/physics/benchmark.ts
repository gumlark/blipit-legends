/**
 * From the Legends root: yarn tsx scripts/physics/benchmark.ts 250 3001
 * Arguments are games per roster, first seed, and optional --historical for comparison.
 * One worker, no saved baselines. Sweep counts are for bat sections, tags and slides; gloves are counted apart.
 * Angle groups cover non-bunts with initial spray within 45 degrees and a completed
 * batting result. Live base counts exclude automatic awards over the wall.
 */
import { type BatPhysics, ENGINE_VERSION, type GameEvent } from "@blipit/engine";
import {
  DoublePlayEvidence,
  problemsIn,
  seasonTable,
  SeasonTally,
  TEAM_KINDS,
  testSetup,
} from "@blipit/engine/testing";
import { log } from "node:console";

import { loadGamePhysics } from "../../src/features/gameplay/engineAdapter/physics";

const groups = () => ({
  balls: 0,
  meanMph: 0,
  doublePlays: 0,
  singles: 0,
  doubles: 0,
  triples: 0,
  homers: 0,
  caught: 0,
  dives: 0,
});
const detail = () => ({
  throws: 0,
  receivedDrops: 0,
  missedGlove: 0,
  ground: groups(),
  line: groups(),
  fly: groups(),
  pop: groups(),
  live: { reachedSecond: 0, reachedThird: 0, outAtThird: 0, creditedTriples: 0 },
  pitches: 0,
  swings: 0,
  misses: 0,
  calledStrikes: 0,
  foul: 0,
});

const angleEvidence = () => ({
  ground: new DoublePlayEvidence(),
  line: new DoublePlayEvidence(),
  fly: new DoublePlayEvidence(),
  pop: new DoublePlayEvidence(),
});

// Inspect only the first pickup, so a relay catch never counts as a caught fly.
const inspect = (
  events: GameEvent[],
  totals: ReturnType<typeof detail>,
  angles?: ReturnType<typeof angleEvidence>,
) => {
  const plays = angles && new DoublePlayEvidence();
  let first: Extract<GameEvent, { type: "fielded" }> | undefined;
  let receiving = false;
  let second = false,
    third = false,
    over = false;
  let batter: string | undefined;
  let bunt = false;
  for (const event of events) {
    // Always close the preceding play, even if omitted by the filters below.
    const evidence = plays?.observe(event);
    if (event.type === "stopped") throw new Error(`Play stopped at pitch ${event.pitchNo}`);
    if (event.type === "threw") {
      totals.throws++;
      receiving = true;
    }
    if (event.type === "misplayed" && receiving && event.how === "drop") {
      if (event.untouched) totals.missedGlove++;
      else totals.receivedDrops++;
    }
    if (event.type === "fielded" || event.type === "misplayed") receiving = false;
    if (event.type === "pitch") {
      receiving = false;
      totals.pitches++;
      batter = event.batter;
      first = undefined;
      second = third = over = false;
    }
    if (event.type === "swing") {
      bunt = event.answer.swing === "bunt";
      if (event.answer.swing === true) totals.swings++;
    }
    if (event.type === "touched" && event.runner === batter) {
      if (event.bag === 2) second = true;
      if (event.bag === 3) third = true;
    }
    if (event.type === "call") {
      if (event.call === "swingingStrike" && !bunt) totals.misses++;
      if (event.call === "calledStrike") totals.calledStrikes++;
      if (event.call === "foul" && !bunt) totals.foul++;
    }
    if (event.type === "fielded") first ??= event;
    if (event.type === "ballOver") over = true;
    if (
      event.type === "playOver" &&
      !bunt &&
      event.launch &&
      event.ruling.batter &&
      Math.abs(event.launch.spray) <= 45
    ) {
      const { angle } = event.launch;
      const group = angle < 10 ? "ground" : angle < 25 ? "line" : angle <= 50 ? "fly" : "pop";
      const row = totals[group];
      if (evidence) angles?.[group].add(evidence);
      row.balls++;
      row.meanMph += (event.launch.speed / 0.44704 - row.meanMph) / row.balls;
      if (event.ruling.outs.length === 2) row.doublePlays++;
      if (first?.inAir) row.caught++;
      if (first?.effort === "dive") row.dives++;
      const result = event.ruling.batter;
      if (result === "single") row.singles++;
      if (result === "double") row.doubles++;
      if (result === "triple") row.triples++;
      if (result === "homeRun") row.homers++;
      if (!over) {
        if (second) totals.live.reachedSecond++;
        if (third) totals.live.reachedThird++;
        if (event.ruling.outs.some((out) => out.id === event.batter && out.at === 3))
          totals.live.outAtThird++;
        if (result === "triple") totals.live.creditedTriples++;
      }
    }
  }
};

const main = async () => {
  const [count = "250", seed = "3001", mode, ...more] = process.argv.slice(2);
  const games = Number(count),
    first = Number(seed);
  if (
    !Number.isSafeInteger(games) ||
    games < 1 ||
    !Number.isSafeInteger(first) ||
    first < 0 ||
    first + games > 2 ** 32 ||
    more.length ||
    (mode !== undefined && mode !== "--historical")
  )
    throw new Error(
      "Usage: yarn tsx scripts/physics/benchmark.ts [games] [firstSeed] [--historical]",
    );
  const solver = mode ? undefined : await loadGamePhysics();
  const columns: Record<string, ReturnType<SeasonTally["sum"]>> = {};
  log(
    `Engine ${ENGINE_VERSION}, ${solver ? "Rapier" : "historical"}, ${games} games per roster, seeds ${first}–${first + games - 1}`,
  );
  for (const [label, spread] of [
    ["average", 8],
    ["generated", TEAM_KINDS.generated],
  ] as const) {
    const sweeps = { hit: 0, miss: 0, uncertain: 0 };
    const gloves = { touched: 0, missed: 0 };
    const physics: BatPhysics | undefined = solver
      ? {
          ...solver,
          sweepSphereCapsule(query) {
            const response = solver.sweepSphereCapsule(query);
            sweeps[response.status]++;
            return response;
          },
          flyInto(...asked) {
            const response = solver.flyInto!(...asked);
            gloves[response ? "touched" : "missed"]++;
            return response;
          },
        }
      : undefined;
    const tally = new SeasonTally(),
      totals = detail();
    const angles = process.env.RULE_911 === "1" ? angleEvidence() : undefined;
    for (let i = first; i < first + games; i++) {
      const { game, book, closed } = tally.play(testSetup(i, { spread }), physics);
      const issues = problemsIn(game, book);
      if (issues.length) throw new Error(`${label}, seed ${i}: ${issues.join(", ")}`);
      for (const half of closed) inspect(half.events, totals, angles);
    }
    columns[label] = tally.sum();
    for (const row of [totals.ground, totals.line, totals.fly, totals.pop])
      row.meanMph = Number(row.meanMph.toFixed(2));
    const rule911 = angles && {
      all: tally.rule911(),
      ...Object.fromEntries(
        (Object.keys(angles) as (keyof typeof angles)[]).map((key) => [
          key,
          angles[key].summary(totals[key].doublePlays, 2 * games),
        ]),
      ),
    };
    log(JSON.stringify({ label, sweeps, gloves, ...totals, rule911 }));
  }
  log(seasonTable(columns));
};
void main();
