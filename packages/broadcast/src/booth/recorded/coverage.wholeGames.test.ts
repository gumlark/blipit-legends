/** Whole games with the recordings that ship: nothing that matters passes without a word. */
import { repositoryPath } from "@blipit/testing/paths";
import { DEFAULT_MANAGER_DECISION_VALUES } from "@feat/gameplay/context/managerDecisionValues";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { airGame, makeNamedMatchup, RUN_WORDS } from "../testing/transcript";
import type { ClipLibrary } from "./library";
import { createClipLibrary } from "./library";

const FOLDER = `${repositoryPath("public/broadcast/booth")}/`;
/** Share of the calls that may be lost for want of a recording. */
const SILENT = 0.03;

let library: ClipLibrary;
beforeAll(async () => {
  vi.stubGlobal("fetch", async () => new Response(readFileSync(`${FOLDER}manifest.json`)));
  library = createClipLibrary("/");
  await library.ready();
});
afterAll(() => void vi.unstubAllGlobals());

const walts = <T extends { speaker: string }>(lines: T[]) =>
  lines.filter((line) => line.speaker === "play_by_play");

describe.each([
  ["television", "realistic"],
  ["television", "fast"],
  ["radio", "brisk"],
] as const)("the recorded booth on %s, at the %s pace", (style, pacing) => {
  const play = async (recorded: boolean) => {
    const beats: ReturnType<typeof airGame> = [];
    for (const seed of [1, 2, 3]) {
      await takeTurn();
      const initial = makeNamedMatchup(seed);
      const { events } = playGame(seed, initial, DEFAULT_MANAGER_DECISION_VALUES);
      beats.push(...airGame(events, initial, { style, pacing, ...(recorded ? { library } : {}) }));
    }
    return beats;
  };

  it(
    "has something to say whenever it matters, all of it recorded",
    { timeout: 300_000 },
    async () => {
      const wanted = await play(false);
      const spoken = await play(true);
      expect(spoken.flatMap(({ lines }) => lines).filter(({ clips }) => !clips)).toEqual([]);

      const calls = (beats: typeof spoken) =>
        beats.filter(({ beat, lines }) => beat === "result" && walts(lines).length > 0).length;
      // On television some pitches pass without a word, and not the same ones in both games.
      expect(calls(spoken) / calls(wanted)).toBeGreaterThan(1 - SILENT);

      const matters = spoken.filter(
        ({ beat }, i) => (beat === "result" || beat === "final") && walts(wanted[i].lines).length,
      );
      const silent = matters.filter(({ lines }) => !walts(lines).length);
      const kindOf = ({ event }: (typeof silent)[number]) =>
        event.kind === "pitch" ? `${event.result ?? event.outcome}, ${event.runs} in` : event.kind;
      // A play that ends an at-bat, a run, a move by a manager: never without a word.
      const big = silent.filter(({ event }) => event.kind !== "pitch" || event.result);
      expect(big.map(kindOf)).toEqual([]);

      const runs = matters.filter(
        ({ beat, event }) => beat === "result" && event.kind === "pitch" && event.runs > 0,
      );
      expect(runs.length).toBeGreaterThan(10);
      const words = runs.map(({ lines }) => lines.map(({ text }) => text).join(" "));
      const tellsOfRuns = /ball game|sacrifice fly|good for (two|three)/i;
      expect(words.filter((t) => !RUN_WORDS.test(t) && !tellsOfRuns.test(t))).toEqual([]);
    },
  );
});
