import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import {
  fellBetween,
  firstToThird,
  isHit,
  outOnHit,
  throwToThird,
  whereOut,
} from "../../timeline/onHits";
import { significanceOf } from "../../timeline/significance";
import { hitReaction } from "./hits";
import { createCommentaryWriter } from "./index";
import { FELL_BETWEEN, FIRST_TO_THIRD, HIT_REACTION, OUT_ON_HIT } from "./phrases/hits";

const quiet = (e: PitchEvent) => !e.runs && !e.endsGame;
const isFirstToThird = (e: PitchEvent) => quiet(e) && firstToThird(e) && !outOnHit(e);

let hits: PitchEvent[];
beforeAll(async () => {
  const games: PitchEvent[] = [];
  // Some plays are rare, so the games with a runner thrown out on a hit come first. Any change to
  // the engine deals other games, and then it plays on until there are enough of each.
  const seeds = new Set([9, 40, 43, ...Array.from({ length: 120 }, (_, i) => i + 1)]);
  const enough = () =>
    games.filter((e) => typeof outOnHit(e)?.from === "number").length > 2 &&
    games.filter(isFirstToThird).length > 5 &&
    games.filter((e) => quiet(e) && fellBetween(e)).length > 2;
  let played = 0;
  for (const seed of seeds) {
    if (played >= 16 && enough()) break;
    for (const event of await playEngineGame(seed))
      if (event.kind === "pitch" && isHit(event)) games.push(event);
    played++;
  }
  hits = games;
}, 60_000);

const words = (event: PitchEvent, beat: "result" | "aftermath" = "result", available = 7) => {
  const writer = createCommentaryWriter();
  writer.reset(event.before);
  return writer
    .write({
      beat,
      event,
      presented: event.after,
      available,
      style: "television",
      significance: significanceOf(event),
      ball: { toward: "center", fielder: "CF", great: null },
    })
    .map(({ text }) => text)
    .join(" ");
};
const anyOf = (text: string, bank: readonly string[]) =>
  bank.some((line) => text.includes(line.replace(/^(.*\{\w+\} |\{\w+\})/, "")));

describe("a base hit with more to it", () => {
  it("tells of a runner who goes from first to third", () => {
    const took = hits.filter(isFirstToThird);
    expect(took.length).toBeGreaterThan(5);
    for (const event of took) {
      const bank = throwToThird(event) ? FIRST_TO_THIRD.throw : FIRST_TO_THIRD.any;
      expect(anyOf(words(event), bank), words(event)).toBe(true);
    }
  });

  it("tells who was out on the bases, also when it ends the inning or a run came in", () => {
    const outs = hits.filter((e) => outOnHit(e) && !e.endsGame);
    expect(outs.length).toBeGreaterThan(1);
    const banks = [
      ...Object.values(OUT_ON_HIT.stretching).flat(),
      ...Object.values(OUT_ON_HIT.runner).flat(),
      ...OUT_ON_HIT.anywhere,
    ];
    for (const event of outs)
      // A run gets the 3D view to wait longer, so there is time for both.
      for (const available of event.runs ? [7] : [3, 7]) {
        const said = words(event, "result", available);
        expect(anyOf(said, banks), `${available} ${said}`).toBe(true);
      }
  });

  it("puts an out at the base where it was, by where the runner was tagged", () => {
    const runners = hits.filter((e) => typeof outOnHit(e)?.from === "number");
    expect(runners.length).toBeGreaterThan(2);
    for (const event of runners) {
      const at = whereOut(event, outOnHit(event)!);
      // To second only for one who went too far and was caught on his way back.
      const bags = event.recorded!.steps.flatMap((s) =>
        s.type === "threw" && typeof s.to === "number" ? [s.to] : [],
      );
      const bag = bags.at(-1)!;
      expect(at).toBe(bag - 1);
      const bank = OUT_ON_HIT.runner[bag === 4 ? "home" : bag === 3 ? "third" : "second"];
      expect(anyOf(words(event), bank)).toBe(true);
    }
    const stretching = hits.filter((e) => outOnHit(e)?.from === "batter");
    for (const event of stretching) expect(whereOut(event, outOnHit(event)!)).toBe(1);
  });

  it("tells of the out also when it ends the game", () => {
    const outs = hits.filter((e) => outOnHit(e) && !e.runs);
    const banks = [...Object.values(OUT_ON_HIT.stretching), ...Object.values(OUT_ON_HIT.runner)];
    for (const event of outs) {
      const after = { ...event.after, score: [0, 3] as [number, number], gameOver: true };
      const last = { ...event, after, battingTeam: 0 as const, endsHalf: true, endsGame: true };
      const said = words(last);
      expect(anyOf(said, banks.flat()), said).toBe(true);
      expect(said).toMatch(/(win|over|game)[^.!]*[.!]$/i);
    }
  });

  it("promises nothing from a fly ball with two outs", () => {
    const base = hits.find((e) => quiet(e) && firstToThird(e))!;
    const bank = (outs: number) =>
      hitReaction({ ...base, endsHalf: false, after: { ...base.after, outs } })?.tokens.ifFlyScores;
    expect(bank(1)).toBeDefined();
    expect(bank(2)).toBeUndefined();
  });

  it("names the base a runner was out at, and no base when nobody knows it", () => {
    const single = hits.find((e) => e.result === "single" && quiet(e) && !e.endsHalf)!;
    const out = (outAt?: 1 | 2 | 3): PitchEvent => ({
      ...single,
      outs: 1,
      recorded: undefined,
      moves: [{ playerId: null, from: 0, to: "out", ...(outAt && { outAt }) }],
    });
    expect(words(out(2))).toMatch(/third/);
    expect(words(out(3))).toMatch(/plate|home/);
    expect(anyOf(words(out()), OUT_ON_HIT.anywhere)).toBe(true);
  });

  it("sees a ball drop between two fielders, and only then", () => {
    const between = hits.filter((e) => quiet(e) && fellBetween(e));
    expect(between.length).toBeGreaterThan(2);
    expect(between.length).toBeLessThan(hits.length / 20);
    const bank = Object.values(FELL_BETWEEN).flat();
    for (const event of between) {
      expect(event.contact).not.toMatch(/grounder|bunt/);
      expect(anyOf(words(event), bank)).toBe(true);
    }
    for (const event of hits.filter((e) => !fellBetween(e)))
      expect(anyOf(words(event), bank)).toBe(false);
  });

  it("keeps still about all of it on an ordinary hit", () => {
    const banks = [...Object.values(FIRST_TO_THIRD).flat(), ...OUT_ON_HIT.anywhere];
    const plain = hits.filter((e) => !firstToThird(e) && !outOnHit(e));
    for (const event of plain) expect(anyOf(words(event), banks)).toBe(false);
  });

  it("gives Jim something to say about it", () => {
    const odd = hits.filter((e) => quiet(e) && (fellBetween(e) || firstToThird(e)));
    const bank = Object.values(HIT_REACTION).flat();
    const said = odd.filter((event) => anyOf(words(event, "aftermath"), bank));
    expect(said.length).toBeGreaterThan(odd.length / 2);
  });
});
