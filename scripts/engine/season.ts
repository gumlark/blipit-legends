/**
 * One JSON line per game. Bundle with esbuild as described in docs/closer-to-the-majors.md.
 * Usage: node season.cjs <first seed> <count> <revision> > games.jsonl
 */
import { ENGINE_VERSION, type PitchKind } from "@blipit/engine";
import { SeasonTally } from "@blipit/engine/testing";
import { majorsSchedule } from "@feat/gameplay/engineAdapter/majorsSchedule";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import assert from "node:assert/strict";

type Swings = { swings: number; misses: number; tips: number; fouls: number; checks: number };

export interface GameRow {
  revision: string;
  engine: string;
  seed: number;
  byPitch: Partial<Record<PitchKind, Swings>>;
  totals: ReturnType<SeasonTally["totals"]>;
}

const main = async () => {
  const [first, size, revision] = process.argv.slice(2);
  const start = Number(first);
  const count = Number(size);
  assert(
    Number.isSafeInteger(start) && start > 0 && revision,
    "Expected first seed, count and revision",
  );
  assert(Number.isSafeInteger(count) && count > 0 && start + count <= 2 ** 32);
  const physics = await loadGamePhysics();
  const fixture = majorsSchedule();

  for (let seed = start; seed < start + count; seed++) {
    const tally = new SeasonTally();
    const setup = fixture(seed - 1);
    assert.equal(setup.seed, seed);
    const byPitch: Partial<Record<PitchKind, Swings>> = {};
    let kind: PitchKind | undefined;
    let bunt = false;
    tally.play({ ...setup, tracks: false }, physics, (events) => {
      for (const event of events) {
        if (event.type === "pitch") kind = event.flight.kind;
        if (event.type === "swing") bunt = event.answer.swing === "bunt";
        if (event.type !== "call" || bunt) continue;
        const { call, tip, check } = event;
        if (call !== "inPlay" && call !== "foul" && call !== "swingingStrike") continue;
        assert(kind);
        const seen = (byPitch[kind] ??= { swings: 0, misses: 0, tips: 0, fouls: 0, checks: 0 });
        seen.swings++;
        if (check) seen.checks++;
        if (call === "foul") seen.fouls++;
        if (tip) seen.tips++;
        else if (call === "swingingStrike") seen.misses++;
      }
    });
    const row: GameRow = {
      revision,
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
