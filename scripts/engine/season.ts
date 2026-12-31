/**
 * One JSON line per game. Bundle with esbuild as described in docs/closer-to-the-majors.md.
 * Usage: node season.cjs <first seed> <count> [original|unique|mixed] [--audit] > games.jsonl
 */
import { ENGINE_VERSION, type PitchKind } from "@blipit/engine";
import { SeasonTally } from "@blipit/engine/testing";
import { majorsSchedule } from "@feat/gameplay/engineAdapter/majorsSchedule";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import assert from "node:assert/strict";

import { audit, fingerprint } from "./auditSchedule";

declare const SEASON_REVISION: string;

type Swings = { swings: number; misses: number; tips: number; fouls: number; checks: number };

interface Detail {
  outside: number;
  chases: number;
  hardHit: number;
  starterOuts: number;
  starterPitches: number;
  tenStrikeouts: number;
  tiedAfterEight: boolean;
  walkOff: boolean;
}

export interface GameRow {
  detail: Detail;
  matchup: string;
  schedule: "unique" | "original" | "mixed";
  revision: string;
  engine: string;
  seed: number;
  byPitch: Partial<Record<PitchKind, Swings>>;
  totals: ReturnType<SeasonTally["totals"]>;
}

const main = async () => {
  const [first, size, design = "original", extra] = process.argv.slice(2);
  assert(
    design === "unique" || design === "original" || design === "mixed",
    "Choose a comparison schedule",
  );
  assert(
    (!extra || extra === "--audit") && /^[0-9a-f]{40}$/.test(SEASON_REVISION),
    "Build with buildSeason.mjs",
  );
  const start = Number(first);
  const count = Number(size);
  assert(Number.isSafeInteger(start) && start > 0, "Expected first seed and count");
  assert(Number.isSafeInteger(count) && count > 0 && start + count <= 2 ** 32);
  if (extra === "--audit") {
    const report = audit(design, start, count);
    process.stdout.write(JSON.stringify({ revision: SEASON_REVISION, ...report }, null, 2) + "\n");
    return;
  }
  const fixture = majorsSchedule(design);
  const physics = await loadGamePhysics();

  for (let seed = start; seed < start + count; seed++) {
    const tally = new SeasonTally();
    const setup = fixture(seed - 1);
    assert.equal(setup.seed, seed);
    const matchup = fingerprint(setup);
    const byPitch: Partial<Record<PitchKind, Swings>> = {};
    let kind: PitchKind | undefined;
    let bunt = false;
    let outside = false;
    const detail: Detail = {
      outside: 0,
      chases: 0,
      hardHit: 0,
      starterOuts: 0,
      starterPitches: 0,
      tenStrikeouts: 0,
      tiedAfterEight: false,
      walkOff: false,
    };
    const { book } = tally.play({ ...setup, tracks: false }, physics, (events) => {
      for (const event of events) {
        if (event.type === "pitch") {
          kind = event.flight.kind;
          const { x, y } = event.flight.spot;
          outside = Math.abs(x) > 1 || Math.abs(y) > 1;
        }
        if (
          event.type === "playOver" &&
          event.launch &&
          event.ruling.batter &&
          !bunt &&
          event.launch.speed * 2.23694 >= 95
        )
          detail.hardHit++;
        if (event.type === "swing") bunt = event.answer.swing === "bunt";
        if (event.type !== "call" || bunt) continue;
        if (outside) detail.outside++;
        const { call, tip, check } = event;
        if (call !== "inPlay" && call !== "foul" && call !== "swingingStrike") continue;
        assert(kind);
        const seen = (byPitch[kind] ??= { swings: 0, misses: 0, tips: 0, fouls: 0, checks: 0 });
        seen.swings++;
        if (outside) detail.chases++;
        if (check) seen.checks++;
        if (call === "foul") seen.fouls++;
        if (tip) seen.tips++;
        else if (call === "swingingStrike") seen.misses++;
      }
    });
    const afterEight = book.teams.map(({ line, pitchers, mound }) => {
      const starter = pitchers[mound[0]!]!;
      detail.starterOuts += starter.outs;
      detail.starterPitches += starter.pitches;
      if (starter.so >= 10) detail.tenStrikeouts++;
      return line.slice(0, 8).reduce((runs, n) => runs + n, 0);
    });
    detail.tiedAfterEight = afterEight[0] === afterEight[1];
    detail.walkOff = book.walkOff;
    const row: GameRow = {
      detail,
      matchup,
      revision: SEASON_REVISION,
      schedule: design,
      engine: ENGINE_VERSION,
      seed,
      byPitch,
      totals: tally.totals(),
    };
    process.stdout.write(JSON.stringify(row) + "\n");
    await new Promise((done) => setImmediate(done));
  }
};

void main().catch((error: unknown) => {
  process.stderr.write(String(error) + "\n");
  process.exitCode = 1;
});
