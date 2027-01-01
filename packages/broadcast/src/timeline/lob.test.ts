import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { expect, it } from "vitest";

import { lobsWith } from "./lob";

const CATCHERS = Array.from({ length: 200 }, (_, i) => `catcher-${i}`);
const PITCHES = Array.from({ length: 100 }, (_, seq) => seq);
const after = (seq: number, runner: boolean): PlayEvent =>
  ({ seq, before: { baseLayout: [runner ? 1 : 0, 0, 0] } }) as unknown as PlayEvent;
/** Share of the lobs for which each catcher stands up. */
const upright = (runner: boolean): number[] =>
  CATCHERS.map(
    (id) =>
      PITCHES.filter((seq) => lobsWith(id, after(seq, runner)) === "field_toss").length /
      PITCHES.length,
  );
const share = (all: number[], which: (one: number) => boolean): number =>
  all.filter(which).length / all.length;

it("has most catchers stay down for the lob, and some get up", () => {
  expect(share(upright(false), (up) => up < 0.15)).toBeGreaterThan(0.5);
  expect(share(upright(false), (up) => up > 0.15)).toBeGreaterThan(0.2);
});

it("has a catcher who likes to stand do so mostly with a runner on", () => {
  const [alone, watched] = [upright(false), upright(true)];
  expect(share(watched, (up) => up > 0.6)).toBeGreaterThan(0.2);
  const more = CATCHERS.filter((_, i) => watched[i] >= alone[i]);
  expect(more.length / CATCHERS.length).toBeGreaterThan(0.9);
});

it("lets each stay down in one way only", () => {
  for (const id of CATCHERS) {
    const ways = new Set(PITCHES.map((seq) => lobsWith(id, after(seq, false))));
    ways.delete("field_toss");
    expect(ways.size).toBe(1);
  }
});
