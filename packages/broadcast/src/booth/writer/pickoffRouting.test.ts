import { repositoryPath } from "@blipit/testing/paths";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { derivePlayEvent } from "@feat/gameplay/context/playEvents";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeState } from "@test/helpers/gameplay";

import { createBoothConductor } from "../conductor";
import { createClipLibrary } from "../recorded/library";
import { forOneGame } from "../recorded/oneVoice";
import type { BoothRequest } from "../types";
import { createVoiceEngine } from "../voice";
import { createCommentaryWriter } from "./index";
import { createMemory } from "./memory";
import type { PickoffPlay } from "./pickoffs";
import { secondsFor } from "./words";

const before = makeState({ baseLayout: [1, 0, 0] });
const back = { base: 1, attempt: 1, result: "return", dive: false, miss: null } as const;
const moved = { playerId: "runner", from: 0, to: 1 } as const;

// Only the fields the booth uses from the play mapper.
const play = (seq: number, changes: Partial<PickoffPlay> = {}): PlayEvent => {
  const event: PickoffPlay = {
    kind: "pickoff",
    seq,
    before,
    after: before,
    inning: 1,
    battingTeam: 0,
    pickoff: back,
    moves: [],
    runs: 0,
    endsHalf: false,
    endsGame: false,
    ...changes,
  };
  return event as unknown as PlayEvent;
};

const request = (event: PlayEvent, beat: BoothRequest["beat"], available = 8): BoothRequest => ({
  event,
  beat,
  available,
  style: "radio",
  significance: 0.3,
  presented: beat === "result" ? event.after : event.before,
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("pickoffs on air", () => {
  it("keeps the outcome private until the ruling, including a charged error", () => {
    const writer = createCommentaryWriter();
    const error = { inning: 1, team: 1, position: "P", playerId: "arm", kind: "throw" } as const;
    const event = play(1, {
      pickoff: { ...back, result: "advance", miss: "throw" },
      moves: [moved],
      after: { ...before, errorLog: [...before.errorLog, error] },
    });
    expect(writer.write(request(event, "windup"))).toEqual([]);
    expect(writer.write(request(event, "contact")).map((l) => l.text)).toEqual(["Throw to first!"]);
    expect(writer.write(request(event, "result")).map((l) => l.text)).toEqual([
      "The throw gets away!",
      "And the runner moves up to second.",
      "That's an error.",
    ]);
    const earlier = { ...event, seq: 2, before: event.after };
    expect(writer.write(request(earlier, "result")).map((l) => l.text)).not.toContain(
      "That's an error.",
    );
  });

  it("covers the run and trailing advance on a balk and keeps a walk-off on a short clock", () => {
    const writer = createCommentaryWriter();
    const event = play(1, {
      pickoff: { ...back, attempt: 3, result: "excessDisengagement" },
      runs: 1,
      moves: [{ playerId: "lead", from: 2, to: "home" }, moved],
    });
    const said = writer.write(request(event, "result", 12)).map((l) => l.text);
    expect(said.slice(0, 3)).toEqual([
      "Too many disengagements. That's a balk.",
      "A run scores!",
      "And the other runner moves up to second.",
    ]);
    const last = play(2, {
      pickoff: { ...back, result: "advance", miss: "throw" },
      runs: 1,
      endsGame: true,
      moves: [{ playerId: "lead", from: 2, to: "home" }],
    });
    expect(writer.write(request(last, "result", 0.4)).map((l) => l.text)).toEqual([
      "The winning run is home!",
    ]);
  });

  // At fast and brisk pace the result has only 1.66 or 3.32 seconds in the live script.
  it.each([1.66, 3.32])("keeps the award audible within %s seconds", (available) => {
    const writer = createCommentaryWriter();
    const sameBase = { ...back, attempt: 3, result: "excessDisengagement" } as const;
    const events = [
      play(1, { pickoff: { ...back, result: "advance", miss: "throw" }, moves: [moved] }),
      play(2, { pickoff: sameBase, moves: [moved] }),
      play(3, {
        pickoff: sameBase,
        moves: [{ playerId: "lead", from: 2, to: "home" }, moved],
        runs: 1,
      }),
    ];
    const expected = [/second/i, /balk.*second/i, /balk.*run scores/i];
    for (const [i, event] of events.entries()) {
      const result = writer.write(request(event, "result", available));
      expect(result.map((l) => l.text).join(" ")).toMatch(expected[i]);
      expect(secondsFor(result)).toBeLessThanOrEqual(available);
    }
  });

  it("preserves pitch counts across throws until the inning ends", () => {
    const memory = createMemory();
    const ball = derivePlayEvent(before, { type: "wait" }, { ...before, balls: 1 }, 1);
    expect(ball?.kind).toBe("pitch");
    memory.watched(ball!);
    memory.watched(play(2));
    memory.watched(play(3, { pickoff: { ...back, attempt: 2 } }));
    expect(memory.pitchesThisAtBat()).toBe(1);
    memory.watched(play(4, { pickoff: { ...back, result: "out" }, endsHalf: true }));
    expect(memory.pitchesThisAtBat()).toBe(0);
  });

  it("does not credit a steal or blame the reliever for a later run after a loose pickoff", () => {
    const memory = createMemory();
    memory.watched({
      kind: "pitching_change",
      seq: 1,
      before,
      after: before,
      inning: 1,
      battingTeam: 0,
      team: 1,
      inId: "reliever",
      outId: "starter",
    });
    memory.watched(
      play(2, {
        pickoff: { ...back, result: "advance", miss: "throw" },
        runs: 1,
        moves: [{ playerId: "lead", from: 2, to: "home" }, moved],
      }),
    );
    const ball = derivePlayEvent(before, { type: "wait" }, { ...before, balls: 1 }, 3);
    if (ball?.kind !== "pitch") throw new Error("Missing pitch");
    memory.watched({
      ...ball,
      pitcherId: "reliever",
      result: "single",
      outcome: "in_play",
      runs: 1,
      moves: [{ playerId: "runner", from: 1, to: "home" }],
    });
    expect(memory.story()).toBeNull();
  });

  it("keeps repeated return calls in the starter recordings on the fast clock", async () => {
    const manifest = repositoryPath("public/broadcast/booth/manifest.json");
    vi.stubGlobal("fetch", async () => new Response(readFileSync(manifest)));
    const library = createClipLibrary("/");
    await library.ready();
    for (const style of ["television", "radio"] as const) {
      const writer = createCommentaryWriter(undefined, library);
      for (const base of [1, 2, 3] as const) {
        const event = play(base, { pickoff: { ...back, base } });
        const calls = writer.write({ ...request(event, "result", 1.66), style });
        expect(calls).toHaveLength(1);
        const [call] = calls;
        expect(call.speaker).toBe("play_by_play");
        expect(call.text).toMatch(/^(Safe!|Back in time\.|He's back\.)$/);
        expect(call.unrecorded).toBeUndefined();
        expect(call.clips).toHaveLength(1);
        expect(call.clips).toEqual(library.find(call.speaker, call.text));
        expect(library.isName(call.clips![0])).toBe(false);
      }
    }
  });

  it("uses a recorded tag call where available in the installed pack", async () => {
    const manifest = repositoryPath("public/broadcast/booth/manifest.json");
    vi.stubGlobal("fetch", async () => new Response(readFileSync(manifest)));
    const library = createClipLibrary("/");
    await library.ready();
    const writer = createCommentaryWriter(undefined, library);
    const out = play(1, { pickoff: { ...back, result: "out", attempt: 3 } });
    const [tag] = writer.write({ ...request(out, "result"), style: "television" });
    expect(tag.text).toMatch(/tag|picked him off|out at the bag/i);
    expect(tag.clips?.length).toBeGreaterThan(0);
    expect(tag.unrecorded).toBeUndefined();
  });

  it.each([false, true])(
    "shows captions, and nothing else, on separate cues with an old pack (muted %s)",
    async (muted) => {
      vi.useFakeTimers();
      const said: string[] = [];
      const captions: string[] = [];
      const original = window.speechSynthesis;
      window.speechSynthesis = {
        getVoices: () => [{ name: "Device", lang: "en-US" }],
        speak(u: SpeechSynthesisUtterance) {
          said.push(u.text);
          u.onstart?.({} as SpeechSynthesisEvent);
          u.onend?.({} as SpeechSynthesisEvent);
        },
        cancel: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
      } as unknown as SpeechSynthesis;
      vi.stubGlobal(
        "SpeechSynthesisUtterance",
        class {
          constructor(public text: string) {}
        },
      );
      const recordings = forOneGame({
        ...createClipLibrary("/"),
        covers: () => true,
        ready: async () => undefined,
      });
      const engine = createVoiceEngine({ output: () => null, recordings });
      engine.setVolume(muted ? 0 : 1);
      const booth = createBoothConductor({
        writer: createCommentaryWriter(undefined, recordings),
        engine,
        onLine: (line) => {
          if (line) captions.push(line.text);
        },
      });
      try {
        for (const seq of [1, 2]) {
          const event = play(seq, { pickoff: { ...back, attempt: seq } });
          booth.plan([request(event, "contact"), request(event, "result")]);
          await vi.advanceTimersByTimeAsync(2000);
          expect(captions).toHaveLength((seq - 1) * 2);
          booth.cue(seq, "contact");
          await vi.advanceTimersByTimeAsync(2400);
          expect(captions.at(-1)).toBe("Throw to first!");
          expect(captions).toHaveLength(seq * 2 - 1);
          booth.cue(seq, "result");
          booth.cue(seq, "result");
          await vi.advanceTimersByTimeAsync(2400);
          expect(captions.at(-1)).toBe("Back in time.");
          expect(captions).toHaveLength(seq * 2);
        }
        // The device could say them, but it is not the announcer of this game.
        expect(said).toEqual([]);
        if (!muted) expect(engine.kind).toBe("recorded");
        expect(recordings.settled()).toBe(false);
      } finally {
        booth.dispose();
        engine.dispose();
        window.speechSynthesis = original;
      }
    },
  );
});
