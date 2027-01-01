import { ENGINE_VERSION } from "@blipit/engine";
import { majorsSchedule } from "@feat/gameplay/engineAdapter/majorsSchedule";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { playPair, sampleRange, summarize } from "../../../scripts/physics/pickoffPairs";

const requested = process.env.PICKOFF_PAIRS;

it.runIf(requested !== undefined)(
  "compares matched generated games with and without pickoffs",
  async () => {
    const { first, pairs } = sampleRange(requested!, process.env.PICKOFF_START);
    const physics = await loadGamePhysics();
    const fixture = majorsSchedule();
    const rows = [];
    for (let i = first; i < first + pairs; i++) {
      const setup = fixture(i);
      expect(setup.seed).toBe(i + 1);
      expect(setup.rules.pickoffs).toBe(true);
      rows.push(playPair(setup, physics));
    }
    const without = summarize(rows.map((row) => row.without));
    const withPickoffs = summarize(rows.map((row) => row.withPickoffs));
    for (const arm of [without, withPickoffs]) {
      expect(arm.games).toBe(pairs);
      expect(arm.teamGames).toBe(2 * pairs);
    }
    expect(without.totals.throwsWithoutPitch).toBe(0);
    process.stdout.write(
      JSON.stringify({
        engine: ENGINE_VERSION,
        revision: process.env.PICKOFF_REV,
        first,
        pairs,
        without,
        withPickoffs,
        rows,
      }) + "\n",
    );
  },
  120_000 + 40 * 32000,
);
