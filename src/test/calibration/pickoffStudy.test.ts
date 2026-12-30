import { type BatPhysics, ENGINE_VERSION, type Setup } from "@blipit/engine";
import { BalanceReport, SeasonTally } from "@blipit/engine/testing";
import { majorsSchedule } from "@feat/gameplay/engineAdapter/majorsSchedule";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { freemem } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { expect, it } from "vitest";

import { measureResult } from "../../../scripts/physics/pickoffPairs";
import type { Block, StudyLine } from "../../../scripts/physics/pickoffStudy";
import {
  captureMargins,
  type MarginEvidence,
  marginReport,
} from "../../../scripts/physics/regulationMargins";

const smoke = process.env.REGULATION_SMOKE === "1";
const collectMargins = smoke || process.env.REGULATION_MARGINS === "1";

// Capture the same games the ordinary balance report scores, with no second simulation.
class PairTally extends SeasonTally {
  lineForGame?: StudyLine;
  evidence?: MarginEvidence;
  override play(...args: Parameters<SeasonTally["play"]>) {
    const result = super.play(...args);
    const { game, book, closed } = result;
    if (collectMargins) this.evidence = captureMargins(result);
    const batters = book.teams.flatMap((t) => Object.values(t.batters));
    this.lineForGame = {
      ...measureResult(args[0], result),
      inning: game.now.inning,
      doublePlays: closed.reduce(
        (n, h) =>
          n + h.events.filter((e) => e.type === "playOver" && e.ruling.outs.length === 2).length,
        0,
      ),
      triples: batters.reduce((n, b) => n + b.triples, 0),
      left: book.teams[0].leftOnBase + book.teams[1].leftOnBase,
      pa: batters.reduce((n, b) => n + b.pa, 0),
      singles: batters.reduce((n, b) => n + b.h - b.doubles - b.triples - b.hr, 0),
    };
    return result;
  }
}
class PairReport extends BalanceReport {
  override readonly tally = new PairTally();
  run(setup: Setup, physics: BatPhysics) {
    this.play(setup, physics);
    return this.tally.lineForGame!;
  }
  data() {
    const { games, turns, advances, pitching, touched } = this;
    return { games, turns, advances, pitching, touched, totals: this.tally.totals() };
  }
}
const directory = process.env.PICKOFF_STUDY_DIR;
// Exercise the full scoring path with a single fixture and no block files.
it.runIf(smoke)(
  "reconciles the two sides of one margin comparison",
  async () => {
    const physics = await loadGamePhysics();
    const fixture = majorsSchedule()(0);
    for (const pickoffs of [false, true]) {
      const setup = structuredClone(fixture);
      setup.rules.pickoffs = pickoffs;
      const report = new PairReport();
      const line = report.run(setup, physics);
      const result = marginReport([{ ...line, evidence: report.tally.evidence }]);
      const group = line.inning > 9 ? result.extras : result.regulation;
      const cell = line.oneRunGames
        ? group.oneRun
        : line.winsByFive
          ? group.fivePlus
          : group.twoToFour;
      expect(cell).toMatchObject({ games: 1, unknown: 0 });
      expect(cell.observed?.innings[8]?.halves).toBe(2);
    }
  },
  120_000,
);

const revision = process.env.PICKOFF_REV;
const size = 40;
it.runIf(!!directory && !smoke)(
  "records paired full-league diagnostics in resumable blocks",
  async () => {
    if (!directory || !revision || !/^[0-9a-f]{40}$/.test(revision))
      throw Error("Study directory and game revision required");
    const ids = (process.env.PICKOFF_BLOCKS ?? "").split(",");
    if (ids.length > 10 || ids.some((id) => !/^([0-9]|[1-4][0-9])$/.test(id)))
      throw Error("Request 1 to 10 blocks of 40 pairs");
    const blocks = ids.map(Number);
    if (new Set(blocks).size !== blocks.length) throw Error("Repeated block");
    const fixture = majorsSchedule();
    const physics = await loadGamePhysics();
    for (const index of blocks) {
      const first = Math.floor(index / 2) * size;
      const offset = index % 2 ? 28000 : 0;
      const path = join(directory, "block-" + index + ".json");
      if (existsSync(path)) throw Error("Block already completed");
      const started = Date.now();
      const without = new PairReport(),
        withPickoffs = new PairReport();
      const rows: Block["rows"] = [];
      for (let i = 0; i < size; i++) {
        const g = first + offset + i;
        const setup = fixture(g);
        if (setup.seed !== g + 1 || !setup.rules.pickoffs) throw Error("Unexpected fixture");
        const off = structuredClone(setup),
          on = structuredClone(setup);
        off.rules.pickoffs = false;
        const a = without.run(off, physics);
        const b = withPickoffs.run(on, physics);
        off.rules.pickoffs = true;
        if (!isDeepStrictEqual(off, on) || JSON.stringify(on) !== JSON.stringify(setup))
          throw Error("Changed fixture");
        const row: Block["rows"][number] = { seed: g + 1, without: a, withPickoffs: b };
        if (collectMargins) {
          row.margins = {
            without: without.tally.evidence,
            withPickoffs: withPickoffs.tally.evidence,
          };
        }
        rows.push(row);
        if (i % 5 === 4)
          process.stdout.write(
            "block " + index + " pairs " + (i + 1) + " elapsed " + (Date.now() - started) + "ms\n",
          );
        while (freemem() < 4 * 2 ** 30 || existsSync(join(directory, "pause")))
          await new Promise((done) => setTimeout(done, 5000));
        await new Promise((done) => setTimeout(done, 0));
      }
      const data: Block = {
        first,
        offset,
        revision,
        engine: ENGINE_VERSION,
        count: size,
        rows,
        without: without.data(),
        withPickoffs: withPickoffs.data(),
      };
      const text = JSON.stringify({ ...data, elapsed: Date.now() - started });
      const tmp = path + ".tmp";
      writeFileSync(tmp, text, { flag: "wx" });
      if (readFileSync(tmp, "utf8") !== text) throw Error("Incomplete write");
      renameSync(tmp, path);
    }
  },
  3 * 60 * 60 * 1000,
);
