import { LAST_NAMES } from "@feat/customTeams/generation/nameConstants";
import type { PlayEvent } from "@feat/gameplay/context/index";
import type { PickoffEvent } from "@feat/gameplay/context/playEvents";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { startEngineGame } from "@test/helpers/engine";

import type { ClipLibrary } from "../recorded/library";
import { sentencesOf } from "../recorded/library";
import { NAMES_TO_RECORD } from "../recorded/namesToRecord";
import { openShippedLibrary, session, setUpBooth } from "../testing/classicStage";
import { makeNamedMatchup } from "../testing/transcript";
import type { BoothLine } from "../types";
import { estimateSeconds } from "../writer/words";
import type { ClassicPace } from "./requests";

let library: ClipLibrary;
beforeAll(async () => void (library = await openShippedLibrary()));
afterAll(() => void vi.unstubAllGlobals());
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const setUp = (seed: number) => {
  const initial = makeNamedMatchup(seed);
  return { ...setUpBooth(library), initial, events: playGame(seed, initial).events };
};

interface Called {
  opening: BoothLine[];
  calls: { event: PlayEvent; lines: BoothLine[] }[];
}
const called = new Map<string, Called>();
/** Everything said about each event of a game, when the next one always waits for the last word. */
const callGame = async (seed: number, pace: ClassicPace): Promise<Called> => {
  const known = called.get(`${seed} ${pace}`);
  if (known) return known;
  const it = setUp(seed);
  it.booth.open(session(it.initial), pace);
  await vi.advanceTimersByTimeAsync(30_000);
  const opening = it.heard.splice(0);
  const calls: Called["calls"] = [];
  for (const event of it.events) {
    it.booth.call([event], pace);
    await vi.advanceTimersByTimeAsync(30_000);
    calls.push({ event, lines: it.heard.splice(0) });
  }
  const game = { opening, calls };
  called.set(`${seed} ${pace}`, game);
  return game;
};
const isPlay = (event: PlayEvent) =>
  event.kind === "pickoff" ||
  event.kind === "steal" ||
  (event.kind === "pitch" && event.result !== null);
const text = (lines: BoothLine[]) => lines.map((line) => line.text).join(" ");
const seconds = (lines: BoothLine[]) => lines.reduce((s, l) => s + estimateSeconds(l.text), 0);

describe("the recorded announcers in Classic", () => {
  it.each([4, 9])("call every play of game %i, in recorded words", async (seed) => {
    const { opening, calls } = await callGame(seed, "full");
    const lines = [...opening, ...calls.flatMap((call) => call.lines)];
    expect(opening.length).toBeGreaterThan(0);
    for (const { lines } of calls) {
      const said = lines.flatMap(({ text }) => sentencesOf(text));
      expect(new Set(said).size, said.join(" ")).toBe(said.length);
    }
    expect(lines.filter(({ clips, unrecorded }) => !clips?.length && !unrecorded)).toEqual([]);
    expect(text(opening)).toMatch(/Jim Calder/);
    expect(calls.filter((call) => isPlay(call.event) && call.lines.length === 0)).toEqual([]);
    // A pitch without a play holds up the game for one short sentence, unless they get talking.
    const pitches = calls.filter((call) => call.event.kind === "pitch" && !isPlay(call.event));
    const talks = pitches.filter(({ lines }) => lines.some(({ speaker }) => speaker === "color"));
    const called = pitches.filter((call) => !talks.includes(call));
    expect(Math.max(...called.map((call) => seconds(call.lines)))).toBeLessThan(5);
    expect(called.filter((call) => call.lines.length === 0).length).toBeLessThan(
      called.length * 0.1,
    );
    expect(talks.length).toBeGreaterThan(0);
    // 9% over ten games, and between 6% and 12% in each of them.
    expect(talks.length / pitches.length).toBeLessThan(0.12);
    const jims = lines.filter(({ speaker }) => speaker === "color");
    expect(jims.length).toBeGreaterThan(8);
    expect(seconds(jims) / seconds(lines)).toBeLessThan(0.25);
    expect(Math.max(...calls.map((call) => seconds(call.lines)))).toBeLessThan(25);
  });

  const isPitch = (event: PlayEvent) => event.kind === "pitch";
  const lastNameUp = ({ after }: Pick<PlayEvent, "after">) => {
    const id = after.lineupOrder[after.atBat][after.batterIndex[after.atBat]];
    return after.playerOverrides[after.atBat][id]?.nickname?.split(" ").at(-1) ?? "?";
  };

  const isRecorded = (name: string) =>
    LAST_NAMES.some((one) => one === name) && !NAMES_TO_RECORD.includes(name);

  it("ends a break with who comes to bat, and names him once", async () => {
    const calls = [...(await callGame(4, "full")).calls, ...(await callGame(9, "full")).calls];
    const breaks = calls.filter(
      ({ event }) =>
        isPitch(event) && "endsHalf" in event && event.endsHalf && !event.after.gameOver,
    );
    expect(breaks.length).toBeGreaterThan(25);
    const times = breaks.map(({ event, lines }) => text(lines).split(lastNameUp(event)).length - 1);
    // Two teams may each have a Butler.
    const outgoing = ({ before }: PlayEvent) => lastNameUp({ after: before });
    const twice = breaks.filter(
      ({ event }, i) => times[i] > 1 && outgoing(event) !== lastNameUp(event),
    );
    expect(twice.map(({ lines }) => text(lines))).toEqual([]);
    const known = times.filter((_, i) => isRecorded(lastNameUp(breaks[i].event)));
    expect(known.length).toBeGreaterThan(10);
    expect(known.filter(Boolean).length / known.length).toBeGreaterThan(0.7);
    expect(breaks.filter(({ lines }) => /seventh-inning stretch/.test(text(lines)))).toHaveLength(
      2,
    );
  });

  it("names a pinch-hitter it knows, and announces any other", async () => {
    const games = [await callGame(3, "full"), await callGame(4, "full"), await callGame(6, "full")];
    const calls = games.flatMap((game) => game.calls);
    const all = calls.filter(({ event }) => event.kind === "pinch_hitter");
    expect(all.filter(({ lines }) => lines.length === 0)).toEqual([]);
    const moves = all.filter(({ event }) => isRecorded(lastNameUp(event)));
    expect(moves.length).toBeGreaterThan(2);
    const named = moves.filter(({ event, lines }) => text(lines).includes(lastNameUp(event)));
    expect(named.length / moves.length).toBeGreaterThan(0.7);
  });

  it("tells the outs once, and a grounder never as a liner", async () => {
    const { calls } = await callGame(4, "full");
    const told = calls.map(({ lines }) => text(lines).match(/\b(one out|two outs|two down)\b/gi));
    expect(told.filter((outs) => (outs?.length ?? 0) > 1)).toEqual([]);
    const grounders = calls.filter(
      ({ event }) => event.kind === "pitch" && event.result === "ground_out",
    );
    expect(grounders.filter(({ lines }) => /liner|line drive|lined/i.test(text(lines)))).toEqual(
      [],
    );
  });

  it("makes only short calls of plays on Fast, and tells how the game ended", async () => {
    const { opening, calls } = await callGame(4, "quick");
    expect(opening).toEqual([]);
    const spoken = calls.filter(({ lines }) => lines.length > 0);
    expect(spoken.filter(({ event }) => !isPlay(event))).toEqual([]);
    const plays = calls.filter(({ event }) => isPlay(event));
    expect(plays.filter(({ lines }) => lines.length === 0)).toEqual([]);
    const length = plays.reduce((sum, { lines }) => sum + seconds(lines), 0) / plays.length;
    expect(length).toBeLessThan(3);
    expect(text(calls.at(-1)!.lines)).toMatch(/final|win it/i);
  });

  it("says where the ball went as the simulator has it", async () => {
    const calls = [...(await callGame(4, "full")).calls, ...(await callGame(9, "full")).calls];
    const told = calls.flatMap(({ event, lines }) => {
      const side = lines
        .map(({ text }) => /to (?:the )?(left|right)(?: field| side|-center)/.exec(text)?.[1])
        .find(Boolean);
      const angle = event.kind === "pitch" && event.contact && event.after.lastBattedBall?.angle;
      return typeof angle === "number" && side ? [{ side, angle }] : [];
    });
    expect(told.length).toBeGreaterThan(5);
    expect(told.filter(({ side, angle }) => (side === "left") !== angle < 0)).toEqual([]);
  });
});

/** Actual throws, including a last out with the home side ahead and an errant throw in a tie. */
const seeds = {
  back: 13,
  tag: 3502,
  third: 3502,
  last: 3502,
  wild: 178,
  run: 77168,
  balk: 3716,
  walkoff: 4765,
};
const pickoff = (situation: keyof typeof seeds) => {
  const game = startEngineGame(seeds[situation]);
  game.pitch();
  game.arrange((now) => {
    const walkoff = situation === "walkoff";
    const runner = (id: string) => ({ id, pitcher: walkoff ? "A-arm1" : "H-arm1", earned: true });
    Object.assign(now, { balls: 2, strikes: 1, outs: 0, asked: ["met"] });
    now.bases = [runner("A9"), null, null];
    if (situation === "third" || situation === "last") now.outs = 2;
    if (situation === "last" || walkoff) now.inning = 9;
    if (situation === "last") now.score = [0, 1];
    if (walkoff) now.batting = 1;
    if (situation === "run" || walkoff) now.bases = [null, null, runner(walkoff ? "H9" : "A9")];
    if (situation === "balk") {
      now.disengagements = 2;
      now.bases = [runner("A8"), null, runner("A9")];
    }
  });
  game.pitch();
  const event = game.events().at(-1)!;
  if (event.kind !== "pickoff") throw Error(`Expected pickoff for ${situation}, got ${event.kind}`);
  expect(event.after.pitchKey).toBe(event.before.pitchKey);
  return event;
};

describe("actual throws to a base", () => {
  it.each<[keyof typeof seeds, Partial<PickoffEvent>, RegExp]>([
    ["back", { runs: 0, outs: 0, endsHalf: false }, /safe|back/i],
    ["tag", { outs: 1, endsHalf: false }, /out|picked him off/i],
    ["third", { outs: 1, endsHalf: true, endsGame: false }, /middle of the first/i],
    ["last", { outs: 1, endsHalf: true, endsGame: true }, /one to nothing/i],
    ["wild", { runs: 0, outs: 0 }, /moves up to second/i],
    ["run", { runs: 1 }, /a run scores/i],
    ["balk", { runs: 1 }, /a run scores/i],
    ["walkoff", { runs: 1, endsGame: true }, /winning run is home/i],
  ])("are called for what they were: %s", async (situation, result, says) => {
    const event = pickoff(situation);
    expect(event).toMatchObject(result);
    const { booth, heard } = setUpBooth(library);
    booth.call([event], "full");
    await vi.advanceTimersByTimeAsync(30_000);
    booth.dispose();
    expect(text(heard)).toMatch(says);
  });
});
