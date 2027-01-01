import { distance } from "@blipit/scene3d/field/geometry";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { Cue, Pacing } from "@blipit/scene3d/timeline/types";
import type { PlayEvent, State } from "@feat/gameplay/context/index";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { Director } from "./Director";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

let events: PlayEvent[];
beforeAll(() => {
  events = playGame(42).events;
});

describe("Director with real plays", () => {
  it("lets a ball that the net let fall be heard once, when it lands", () => {
    const cues: Cue[] = [];
    const director = new Director("realistic", {
      onScript: (script) => {
        script.inNet = { t: 1, at: [0, 5, 18], way: [0, 0, 1], speed: 30, falls: (since) => [0, 0.04 + Math.max(0, 1 - since), 18] }; // prettier-ignore
        script.cues = [{ t: 1.4, kind: "sound", sound: "dirt", at: [0, 0, 18], gain: 0.3 }];
      },
      onCue: (cue) => cues.push(cue),
    });
    director.enqueue([events.find(({ kind }) => kind === "pitch")!]);
    for (let n = 0; n < 60; n++) director.advance(0.05);
    expect(cues.filter((cue) => cue.kind === "sound")).toHaveLength(1);
    expect(cues[0].t).toBeCloseTo(2, 1);
  });

  it("puts the new game's players in their places when another game is loaded", () => {
    const director = new Director("realistic");
    const { before, after, inning, battingTeam } = events[9];
    director.enqueue([{ kind: "session", seq: 99, before, after, inning, battingTeam }]);
    expect(director.frame()!.script.actors.length).toBeGreaterThan(9);
  });

  describe("the introductions before the first pitch", () => {
    const opening = (patch: Partial<State> = {}): PlayEvent => {
      const { before, inning, battingTeam } = events[0];
      const state = { ...before, ...patch };
      return { kind: "session", seq: 0, before: state, after: state, inning, battingTeam };
    };
    const introduced = (pacing: Pacing = "realistic", patch: Partial<State> = {}) => {
      const listener = { onScript: vi.fn(), onCue: vi.fn(), onFlush: vi.fn(), onRevised: vi.fn() };
      const director = new Director(pacing, listener);
      director.standBy(opening(patch));
      director.introduce(opening(patch));
      const beats = () =>
        listener.onCue.mock.calls.flatMap(([cue]) => (cue.kind === "booth" ? [cue.beat] : []));
      return { director, listener, beats };
    };
    const run = (director: Director, seconds: number) => {
      for (let t = 0; t < seconds; t += 0.25) director.advance(0.25);
    };

    it("holds the game until they are over, then goes straight to the first hitter", () => {
      const { director, beats } = introduced();
      expect(director.snapshot()).toMatchObject({ settled: false, unfolding: false });
      const boards = new Set<string>();
      director.subscribe(() => boards.add(JSON.stringify(director.snapshot().pregame?.board)));
      run(director, 99);
      expect(director.snapshot()).toMatchObject({ settled: true, pregame: null, revealedSeq: 0 });
      expect(beats()).toEqual(["welcome", "starters", "lineup_away", "lineup_home"]);
      expect(boards).toContain('{"kind":"title"}');
      for (const team of [0, 1])
        for (const page of [0, 1, 2])
          expect(boards).toContain(JSON.stringify({ kind: "lineup", team, page }));
      director.enqueue([events[0]]);
      run(director, 3);
      expect(beats().at(-1)).toBe("matchup");
      expect(director.snapshot().revealed).toBeNull();
    });

    it("shows both teams loosening up, then the home side on the field, and goes on from there", () => {
      const { director, listener } = introduced();
      const roles = () => director.frame()!.script.actors.map(({ role }) => role);
      run(director, 22);
      expect(director.frame()!.time).toBeCloseTo(22);
      expect(roles()).toContain("exit_0");
      expect(roles()).not.toContain("P");
      run(director, 2);
      // The second part has a clock of its own, and nobody writes the announcers' words again.
      expect(director.frame()).toMatchObject({ time: 1, elapsed: 1 });
      expect(roles()).toContain("P");
      expect(listener.onScript).toHaveBeenCalledOnce();
      run(director, 99);
      const pitcher = () =>
        sampleRoot(
          director.frame()!.script.actors.find(({ role }) => role === "P")!,
          director.frame()!.time,
        ).at;
      const was = pitcher();
      director.enqueue([events[0]]);
      expect(distance(pitcher(), was)).toBeLessThan(0.3);
    });

    it("go on with a player who comes in while the teams loosen up", () => {
      const { director, listener } = introduced();
      run(director, 10);
      director.enqueue([substitution("pinch_hitter")]);
      expect(director.snapshot()).toMatchObject({ revealedSeq: 1, settled: false });
      expect(director.frame()!.time).toBeCloseTo(10);
      run(director, 99);
      expect(listener.onScript).toHaveBeenCalledOnce();
    });

    it("skips all of it at once, and nothing of the first pitch", () => {
      const { director, listener } = introduced();
      run(director, 10);
      expect(director.snapshot().canSkip).toBe(true);
      director.skip();
      expect(listener.onFlush).toHaveBeenCalledOnce();
      expect(director.snapshot()).toMatchObject({ settled: true, pregame: null, canSkip: false });
      director.enqueue([events[0]]);
      expect(director.frame()).toMatchObject({ time: 0, script: { event: events[0] } });
      expect(director.snapshot().revealed).toBeNull();
    });

    it.each<[string, Partial<State>]>([
      ["a pitch has been thrown", { strikes: 1 }],
      ["the game is further along", { inning: 3 }],
      ["the manager has something to decide", { pendingDecision: { kind: "bunt" } }],
    ])("stay out of it when %s", (_, patch) => {
      const { director } = introduced("realistic", patch);
      expect(director.snapshot()).toMatchObject({ settled: true, pregame: null });
    });

    it("are left out at Instant, and given up when the viewer is in a hurry", () => {
      expect(introduced("instant").director.snapshot().settled).toBe(true);
      const { director } = introduced();
      director.setPacing("fast");
      expect(director.snapshot()).toMatchObject({ settled: true, pregame: null });
    });

    it("come again for a new game", () => {
      const { director } = introduced();
      run(director, 99);
      director.enqueue([{ ...opening(), seq: 50 }]);
      expect(director.snapshot().pregame).not.toBeNull();
    });

    const substitution = (kind: string, seq = 1): PlayEvent =>
      ({
        ...events[0],
        seq,
        kind,
        team: 0,
        inId: "in",
        outId: "out",
        after: { ...events[0].before, substitutedOut: [["out"], []] },
      }) as unknown as PlayEvent;

    it("come for the game that was loaded, not for the one before it", () => {
      const late = { ...events[0].before, inning: 4 };
      const { director } = introduced();
      director.enqueue([{ ...opening(), seq: 50, after: late }]);
      expect(director.snapshot().pregame).toBeNull();
      director.enqueue([{ ...opening({ inning: 4 }), seq: 51, after: events[0].before }]);
      expect(director.snapshot().pregame).not.toBeNull();
    });

    it("take one press of Skip for one, and a later one for the pitch", () => {
      const { director } = introduced();
      run(director, 10);
      director.skip();
      director.enqueue([events[0]]);
      run(director, 0.25);
      director.skip();
      expect(director.snapshot().revealed).toBeNull();
      run(director, 1);
      director.skip();
      expect(director.snapshot().revealed).toBe(events[0]);
    });

    it("go on with a player who came in before his turn, and act nothing out later", () => {
      const { director, listener } = introduced();
      run(director, 25);
      const move = substitution("pinch_hitter");
      director.enqueue([move]);
      expect(director.snapshot()).toMatchObject({ revealedSeq: 1, settled: false });
      expect(director.snapshot().pregame).not.toBeNull();
      const [script, time] = listener.onRevised.mock.calls[0];
      expect(script.event.before).toBe(move.after);
      expect(time).toBeCloseTo(25);
      run(director, 99);
      expect(director.snapshot().settled).toBe(true);
      expect(listener.onScript).toHaveBeenCalledOnce();
    });

    it("still show and announce a change made after the player was introduced", () => {
      const { director, listener } = introduced();
      run(director, 45);
      const move = substitution("pinch_hitter");
      director.enqueue([move]);
      expect(director.snapshot()).toMatchObject({ revealedSeq: 1 });
      run(director, 50);
      expect(listener.onScript.mock.calls.at(-1)![0].event).toBe(move);
    });

    it("start with the changes made while the announcers were getting ready", () => {
      const director = new Director("realistic");
      director.standBy(opening());
      director.enqueue([substitution("pinch_hitter")]);
      director.introduce(opening());
      expect(director.snapshot()).toMatchObject({ revealedSeq: 1 });
      expect(director.snapshot().pregame).not.toBeNull();
    });

    it("get shorter at once at a quicker pace or from a seat", () => {
      const { director, listener } = introduced();
      run(director, 5);
      director.setPacing("brisk");
      expect(listener.onRevised).toHaveBeenCalledOnce();
      expect(listener.onRevised.mock.calls[0][0].duration).toBeCloseTo(38, 0);
      run(director, 30);
      director.setPacing("realistic");
      director.setFromStands(true);
      expect(director.snapshot()).toMatchObject({ settled: true, pregame: null });
    });

    it("are left out where the stage has its reasons", () => {
      const director = new Director("realistic", { mayIntroduce: () => false });
      director.introduce(opening());
      expect(director.snapshot().pregame).toBeNull();
    });
  });
});
