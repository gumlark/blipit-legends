import { repositoryPath } from "@blipit/testing/paths";
import { LAST_NAMES } from "@feat/customTeams/generation/nameConstants";
import type { PlayEvent, State } from "@feat/gameplay/context/index";
import type { PickoffEvent } from "@feat/gameplay/context/playEvents";
import { derivePlayEvent } from "@feat/gameplay/context/playEvents";
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { startEngineGame } from "@test/helpers/engine";

import type { RecordedVoice } from "../recorded/engine";
import { createRecordedVoice } from "../recorded/engine";
import type { ClipLibrary } from "../recorded/library";
import { createClipLibrary, sentencesOf } from "../recorded/library";
import { NAMES_TO_RECORD } from "../recorded/namesToRecord";
import { forOneGame } from "../recorded/oneVoice";
import { makeNamedMatchup } from "../testing/transcript";
import type { BoothLine } from "../types";
import { createHistory } from "../writer/banter/history";
import { createCommentaryWriter } from "../writer/index";
import { estimateSeconds } from "../writer/words";
import { createClassicBooth } from "./classicBooth";
import { type ClassicPace, classicRequests } from "./requests";

const FOLDER = `${repositoryPath("public/broadcast/booth")}/`;
let library: ClipLibrary;
beforeAll(async () => {
  vi.stubGlobal("fetch", async () => new Response(readFileSync(`${FOLDER}manifest.json`)));
  library = createClipLibrary("/");
  await library.ready();
});
afterAll(() => void vi.unstubAllGlobals());
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const LINE_MS = 1000;
const session = (state: State): PlayEvent => ({
  kind: "session",
  seq: 0,
  inning: 1,
  battingTeam: 0,
  before: state,
  after: state,
});

const setUpBooth = () => {
  const clips = forOneGame(library);
  const heard: BoothLine[] = [];
  const cutOff: string[] = [];
  let talking = false;
  let audible = true;
  const voice: RecordedVoice = {
    has: () => true,
    prepare: async () => undefined,
    speak: (line, signal) =>
      new Promise((resolve) => {
        heard.push(line);
        const timer = setTimeout(() => resolve(true), LINE_MS);
        signal.addEventListener("abort", () => {
          clearTimeout(timer);
          cutOff.push(line.text);
          resolve(false);
        });
      }),
    warm: async () => undefined,
    setPaused: vi.fn(),
    setVolume: vi.fn(),
    dispose: vi.fn(),
  };
  const booth = createClassicBooth({
    writer: createCommentaryWriter(createHistory(), clips),
    voice,
    audible: () => audible,
    onTalking: (now) => (talking = now),
  });
  return {
    booth,
    heard,
    cutOff,
    isTalking: () => talking,
    setTalking: (now: boolean) => (talking = now),
    setAudible: (now: boolean) => (audible = now),
  };
};

const setUp = (seed: number) => {
  const initial = makeNamedMatchup(seed);
  return { ...setUpBooth(), initial, events: playGame(seed, initial).events };
};

/** Everything said about each event of a game, when the next one always waits for the last word. */
const callGame = async (seed: number, pace: ClassicPace) => {
  const it = setUp(seed);
  it.booth.open(session(it.initial), pace);
  await vi.advanceTimersByTimeAsync(30_000);
  const opening = it.heard.splice(0);
  const calls: { event: PlayEvent; lines: BoothLine[] }[] = [];
  for (const event of it.events) {
    it.booth.call([event], pace);
    await vi.advanceTimersByTimeAsync(30_000);
    calls.push({ event, lines: it.heard.splice(0) });
  }
  return { opening, calls };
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

  it("holds the next pitch until the last word, and not a moment when sound is blocked", async () => {
    const { booth, events, heard, isTalking, setAudible, initial } = setUp(4);
    booth.open(session(initial), "full");
    expect(isTalking()).toBe(true);
    await vi.advanceTimersByTimeAsync(heard.length * LINE_MS + 10_000);
    expect(isTalking()).toBe(false);
    setAudible(false);
    heard.length = 0;
    booth.call(events.slice(0, 1), "full");
    expect(isTalking()).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(heard).toEqual([]);
  });

  it("cuts in with the next pitch, and lets news from the dugout wait its turn", async () => {
    const { booth, events, heard, cutOff, isTalking } = setUp(4);
    const pitches = events.filter(({ kind }) => kind === "pitch");
    const change = events.find(({ kind }) => kind === "pitching_change")!;
    booth.call([pitches[0]], "full");
    await vi.advanceTimersByTimeAsync(100);
    booth.call([change], "full");
    await vi.advanceTimersByTimeAsync(100);
    expect(heard).toHaveLength(1);
    expect(cutOff).toEqual([]);
    booth.call([pitches[1]], "full");
    expect(cutOff).toEqual([heard[0].text]);
    await vi.advanceTimersByTimeAsync(20_000);
    // The pitch took the floor from everything that was waiting.
    expect(heard.some(({ text }) => /pitcher|bullpen|mound/i.test(text))).toBe(false);
    expect(isTalking()).toBe(false);
    booth.call([change], "full");
    booth.hush();
    expect(isTalking()).toBe(false);
  });

  it("says nothing new while the game is paused", async () => {
    const { booth, events, heard, isTalking } = setUp(4);
    booth.setPaused(true);
    booth.call(events.slice(0, 1), "full");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(heard).toEqual([]);
    expect(isTalking()).toBe(true);
    booth.setPaused(false);
    await vi.advanceTimersByTimeAsync(5_000);
    // Then it says what it would have said without the pause.
    const unpaused = setUp(4);
    unpaused.booth.call(unpaused.events.slice(0, 1), "full");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(heard[0]?.speaker).toBe("play_by_play");
    expect(heard).toEqual(unpaused.heard);
    expect(isTalking()).toBe(false);
    booth.dispose();
    unpaused.booth.dispose();
  });

  it("has nothing more to say, and no say in who waits, once it is gone", async () => {
    const { booth, events, heard, isTalking, setTalking } = setUp(4);
    booth.call(events.slice(0, 1), "full");
    booth.dispose();
    // The next booth begins.
    setTalking(true);
    booth.call(events.slice(1, 2), "full");
    booth.hush();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(heard).toEqual([]);
    expect(isTalking()).toBe(true);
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

/** Walt has three ways to call the runner out, and says exactly one of them. */
const PICKED_OFF = /out at the bag|picked him off|the tag! he's out/gi;

describe.each(["quick", "full"] as const)("Classic pickoffs at %s pace", (pace) => {
  const quick = pace === "quick";
  const call = async (event: PickoffEvent) => {
    const muted = setUpBooth();
    muted.setAudible(false);
    muted.booth.call([event], pace);
    expect(muted.isTalking()).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(muted.heard).toEqual([]);
    muted.booth.dispose();

    const { booth, heard, isTalking } = setUpBooth();
    booth.call([event], pace);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(isTalking()).toBe(false);
    booth.dispose();
    // The fake voice accepts every line. Count only actual clips from the installed pack.
    const pack = createRecordedVoice(library, () => null);
    const recorded = heard.filter(pack.has);
    pack.dispose();
    for (const line of recorded) expect(line.clips).toEqual(library.find(line.speaker, line.text));
    const words = recorded.flatMap(({ text }) => sentencesOf(text));
    expect(new Set(words).size).toBe(words.length);
    return { recorded: text(recorded), written: text(heard) };
  };

  it("keeps the pitch and steal calls distinct from throws back to the bag", () => {
    const { before, after } = pickoff("wild");
    const ball = derivePlayEvent(before, { type: "wait" }, { ...before, balls: 3 }, 1)!;
    const steal = derivePlayEvent(
      before,
      { type: "steal_attempt", payload: { base: 0, successPct: 100 } },
      after,
      2,
    )!;
    expect(classicRequests(ball, pace).map((r) => r.beat)).toEqual(
      quick ? [] : ["result", "between_pitches"],
    );
    expect(classicRequests(steal, pace).map((r) => r.beat)).toEqual(
      quick ? ["result"] : ["contact", "result", "aftermath"],
    );
  });

  it("names only the target before a safe return and never introduces a new batter", async () => {
    const event = pickoff("back");
    const calls = classicRequests(event, pace);
    expect(calls.map((r) => r.beat)).toEqual(quick ? ["result"] : ["contact", "result"]);
    if (!quick) {
      expect(calls[0].presented).toBe(event.before);
      const writer = createCommentaryWriter();
      expect(writer.write(calls[0]).map((l) => l.text)).toEqual(["Throw to first!"]);
    }
    expect(calls.at(-1)?.presented).toBe(event.after);
    const { written, recorded } = await call(event);
    // Walt has the ruling. Jim may add how the runner got back, and nothing else.
    const result = /(?:^| )(Safe!|Back in time\.|He's back\.)(?: He got back with a dive\.)?$/;
    expect(recorded).toMatch(result);
    // The throw itself is in Walt's own voice, too.
    if (!quick) expect(recorded).toMatch(/^Throw to first!/);
    expect(written.match(result)?.[1]).toBe(recorded.match(result)?.[1]);
    expect(written).not.toMatch(/strike|pitch|stolen|steal/i);
  });

  it("plays one tag call and gives the third out a normal inning break", async () => {
    for (const situation of ["tag", "third"] as const) {
      const event = pickoff(situation);
      const { recorded } = await call(event);
      expect(recorded.match(PICKED_OFF) ?? []).toHaveLength(1);
      const beats = classicRequests(event, pace).map((r) => r.beat);
      expect(beats).toEqual(
        quick
          ? ["result"]
          : situation === "third"
            ? ["contact", "result", "half_break"]
            : ["contact", "result"],
      );
      if (!quick && situation === "third") expect(recorded).toMatch(/middle of the first/i);
    }
  });

  it("keeps the awarded base and runs audible even when the explanation has no recording", async () => {
    expect((await call(pickoff("wild"))).recorded).toMatch(/moves up to second/i);
    for (const situation of ["run", "balk"] as const) {
      const event = pickoff(situation);
      expect(event.runs).toBe(1);
      const { recorded } = await call(event);
      expect(recorded.match(/a run scores/gi)).toHaveLength(1);
      if (!quick && situation === "balk")
        expect(recorded).toMatch(/other runner moves up to second/i);
      expect(recorded).not.toMatch(/stolen|steal|final/i);
    }
  });

  it.each(["walkoff", "last"] as const)(
    "gives the %s its outcome and one final score",
    async (situation) => {
      const walkoff = situation === "walkoff";
      const event = pickoff(situation);
      expect(event.endsGame).toBe(true);
      const { recorded } = await call(event);
      if (walkoff) expect(recorded).toMatch(/winning run is home/i);
      else expect(recorded.match(PICKED_OFF)).toHaveLength(1);
      expect(recorded.match(/final/gi) ?? []).toHaveLength(1);
      expect(recorded.match(/one to nothing/gi) ?? []).toHaveLength(1);
      expect(classicRequests(event, pace).map((r) => r.beat)).toEqual(
        quick ? ["result", "final"] : ["contact", "result", "final"],
      );
    },
  );
});
