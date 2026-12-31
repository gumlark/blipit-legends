import type { State } from "@feat/gameplay/context/index";
import type { PickoffEvent } from "@feat/gameplay/context/playEvents";
import { derivePlayEvent } from "@feat/gameplay/context/playEvents";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  handChange,
  handPickoff,
  handPlays,
  handState,
  move,
  withRunners,
} from "../../testing/handPlays.testHelper";
import { createRecordedVoice } from "../recorded/engine";
import type { ClipLibrary } from "../recorded/library";
import { sentencesOf } from "../recorded/library";
import { LINE_MS, openShippedLibrary, session, setUpBooth } from "../testing/classicStage";
import { makeNamedMatchup } from "../testing/transcript";
import type { BoothLine } from "../types";
import { createCommentaryWriter } from "../writer/index";
import { classicRequests } from "./requests";

let library: ClipLibrary;
beforeAll(async () => void (library = await openShippedLibrary()));
afterAll(() => void vi.unstubAllGlobals());
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const setUp = () => {
  const initial = makeNamedMatchup(4);
  const events = handPlays(initial, {}, { outcome: "ball" }, (now) =>
    handChange(now, "pitching_change"),
  );
  return { ...setUpBooth(library), initial, events };
};
const text = (lines: BoothLine[]) => lines.map((line) => line.text).join(" ");

describe("the recorded announcers in Classic", () => {
  it("holds the next pitch until the last word, and not a moment when sound is blocked", async () => {
    const { booth, events, heard, isTalking, setAudible, initial } = setUp();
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
    const { booth, events, heard, cutOff, isTalking } = setUp();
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
    const { booth, events, heard, isTalking } = setUp();
    booth.setPaused(true);
    booth.call(events.slice(0, 1), "full");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(heard).toEqual([]);
    expect(isTalking()).toBe(true);
    booth.setPaused(false);
    await vi.advanceTimersByTimeAsync(5_000);
    // Then it says what it would have said without the pause.
    const unpaused = setUp();
    unpaused.booth.call(unpaused.events.slice(0, 1), "full");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(heard[0]?.speaker).toBe("play_by_play");
    expect(heard).toEqual(unpaused.heard);
    expect(isTalking()).toBe(false);
    booth.dispose();
    unpaused.booth.dispose();
  });

  it("has nothing more to say, and no say in who waits, once it is gone", async () => {
    const { booth, events, heard, isTalking, setTalking } = setUp();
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

/** Throws to a base, including a last out with the home side ahead and an errant one in a tie. */
const pickoff = (
  situation: "back" | "tag" | "third" | "last" | "wild" | "run" | "balk" | "walkoff",
): PickoffEvent => {
  const at = (on: [boolean, boolean, boolean], more: Partial<State> = {}) =>
    // Clubs whose names nobody has recorded, so the final is told by its score alone.
    withRunners(handState({ teams: ["A", "B"], balls: 2, strikes: 1, ...more }), on);
  const first = (more?: Partial<State>) => at([true, false, false], more);
  const third = (more?: Partial<State>) => at([false, false, true], more);
  const wild = { result: "advance", miss: "throw", tagTick: null } as const;
  switch (situation) {
    case "back":
      return handPickoff(first());
    case "tag":
      return handPickoff(first(), { pickoff: { result: "out" } });
    case "third":
      return handPickoff(first({ outs: 2 }), { pickoff: { result: "out" } });
    case "last":
      return handPickoff(first({ outs: 2, inning: 9, score: [0, 1] }), {
        pickoff: { result: "out" },
      });
    case "wild":
      return handPickoff(first(), { pickoff: wild });
    case "run":
      return handPickoff(third(), { from: 2, pickoff: wild });
    case "balk": {
      const before = at([true, false, true]);
      const moves = [move(before, 2, "home"), move(before, 0, 1)];
      const pickoff = { result: "excessDisengagement", attempt: 3 } as const;
      return handPickoff(before, { from: 2, moves, pickoff });
    }
    case "walkoff":
      // The game counts no third out, so the half has no end of its own.
      return handPickoff(third({ inning: 9, atBat: 1 }), {
        from: 2,
        pickoff: wild,
        endsHalf: false,
      });
  }
};

/** Walt has three ways to call the runner out, and says exactly one of them. */
const PICKED_OFF = /out at the bag|picked him off|the tag! he's out/gi;

describe.each(["quick", "full"] as const)("Classic pickoffs at %s pace", (pace) => {
  const quick = pace === "quick";
  const call = async (event: PickoffEvent) => {
    const muted = setUpBooth(library);
    muted.setAudible(false);
    muted.booth.call([event], pace);
    expect(muted.isTalking()).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(muted.heard).toEqual([]);
    muted.booth.dispose();

    const { booth, heard, isTalking } = setUpBooth(library);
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
