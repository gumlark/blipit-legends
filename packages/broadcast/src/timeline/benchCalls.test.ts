import { flight } from "@blipit/scene3d/timeline/ballistics";
import type { BenchLine, Cue } from "@blipit/scene3d/timeline/types";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import { withBenchCall } from "./benchCalls";
import type { PlayScript } from "./playScript";
import { samplePitch } from "./samples.testHelper";

type Said = Extract<Cue, { kind: "bench" }>;
const saidIn = ({ cues }: PlayScript): Said[] =>
  cues.filter((cue): cue is Said => cue.kind === "bench");

interface Situation {
  seq?: number;
  /** 0 while the visitors bat, so that the home side is in the field. */
  atBat?: 0 | 1;
  bases?: [number, number, number];
  balls?: number;
  strikes?: number;
  outcome?: PitchEvent["outcome"];
  result?: PitchEvent["result"];
  cues?: Cue[];
  /** Seconds the fly is in the air from one second into the play. */
  hang?: number;
}

const REVEAL = 6;
const call = (t: number, word: "mine" | "yours"): Cue => ({
  t,
  kind: "player",
  call: word,
  by: "CF",
  at: [0, 1.7, -90],
});

const script = ({
  seq = 1,
  atBat = 1,
  bases = [0, 0, 0],
  balls = 0,
  strikes = 1,
  outcome = "ball",
  result = null,
  cues = [],
  hang = 0,
}: Situation = {}): PlayScript => {
  const sample = samplePitch("ball");
  const before = { ...sample.before, atBat, baseLayout: bases, balls, strikes };
  const event = { ...sample, seq, before, battingTeam: atBat, outcome, result };
  return {
    event,
    duration: 8,
    revealAt: REVEAL,
    significance: 0,
    highlight: [0, 8],
    actors: [],
    ball: hang ? [flight(1, 1 + hang, [0, 1, 0], [0, 1.5, -90])] : [],
    spareBalls: [],
    cues,
    shots: [],
    hit: null,
  };
};

/** Enough plays of one situation that whoever might speak up does so in some of them. */
const plays = (situation: Situation = {}): PlayScript[] =>
  Array.from({ length: 100 }, (_, seq) => withBenchCall(script({ ...situation, seq })));
const lines = (situation: Situation = {}): Set<BenchLine> =>
  new Set(plays(situation).flatMap((play) => saidIn(play).map(({ line }) => line)));

const fly: Situation = {
  atBat: 0,
  strikes: 0,
  outcome: "in_play",
  result: "fly_out",
  hang: 5,
  cues: [call(2, "mine")],
};

describe("what the home bench shouts", () => {
  it("is at most one line per play, and nothing in most plays", () => {
    const situations: Situation[] = [
      { atBat: 0 },
      { atBat: 0, bases: [1, 0, 0] },
      { atBat: 0, outcome: "called_strike" },
      fly,
      { atBat: 1 },
      { atBat: 1, bases: [0, 1, 0] },
      { atBat: 1, strikes: 0, outcome: "called_strike" },
      { atBat: 1, strikes: 2, outcome: "foul" },
    ];
    const counts = situations.flatMap((situation) =>
      plays(situation).map((play) => saidIn(play).length),
    );
    expect(Math.max(...counts)).toBe(1);
    expect(counts.filter(Boolean).length).toBeLessThan(counts.length / 2);
  });

  it("praises the eye of a home hitter who let a ball go by, after the call", () => {
    const eyes = plays().flatMap(saidIn);
    expect(eyes.length).toBeGreaterThan(0);
    eyes.forEach((said) => {
      expect(said.line).toBe("eye");
      expect(said.t).toBeGreaterThan(REVEAL);
    });
    expect(lines({ atBat: 0 })).not.toContain("eye");
    expect(lines({ outcome: "called_strike" })).not.toContain("eye");
  });

  it("has no cheerful word for a hitter who was hit by the ball, or is out on a foul bunt", () => {
    const hit = plays()
      .filter((play) => saidIn(play).length)
      .map((play) => {
        const event = { ...play.event, result: "walk", recorded: { call: "hitBatter" } };
        return saidIn(withBenchCall({ ...play, event: event as PlayScript["event"], cues: [] }));
      });
    expect(hit.length).toBeGreaterThan(0);
    expect(hit.flat()).toEqual([]);
    const foul: Situation = { strikes: 2, outcome: "foul" };
    expect(lines(foul)).toContain("stay");
    expect(lines({ ...foul, result: "strikeout" })).not.toContain("stay");
  });

  it("tells a fielder to use two hands only under a high ball he has called for", () => {
    const hands = plays(fly).flatMap(saidIn);
    expect(hands.length).toBeGreaterThan(0);
    hands.forEach((said) => {
      expect(said.line).toBe("hands");
      expect(said.t).toBeGreaterThan(2);
      expect(said.t).toBeLessThan(REVEAL);
    });
    expect(lines({ ...fly, cues: [] })).not.toContain("hands");
    expect(lines({ ...fly, cues: [call(2, "mine"), call(3, "yours")] })).not.toContain("hands");
    expect(lines({ ...fly, hang: 2 })).not.toContain("hands");
    expect(lines({ ...fly, atBat: 1 })).not.toContain("hands");
  });

  it("warns about a runner only with one on first, whatever he does next", () => {
    expect(lines({ atBat: 0, bases: [1, 0, 0] })).toContain("runner");
    expect(lines({ atBat: 0, bases: [0, 1, 1] })).not.toContain("runner");
    expect(lines({ atBat: 1, bases: [1, 0, 0] })).not.toContain("runner");
  });

  it("says the same before the result, whatever the result is", () => {
    const early = (play: PlayScript) => saidIn(play).filter(({ t }) => t < 1);
    const results = [
      { outcome: "ball", result: null },
      { outcome: "foul", result: null },
      { outcome: "called_strike", result: "strikeout" },
      { outcome: "ball", result: "walk" },
      { outcome: "in_play", result: "single" },
      { kind: "steal" },
    ];
    let said = 0;
    const runners: Situation[] = [
      { atBat: 0, bases: [1, 0, 0] },
      { atBat: 1, bases: [0, 1, 0] },
    ];
    runners.forEach((situation) =>
      plays(situation).forEach((play) => {
        const expected = early(play);
        said += expected.length;
        results.forEach((ending) => {
          const event = { ...play.event, ...ending } as PlayScript["event"];
          expect(early(withBenchCall({ ...play, event, cues: [] }))).toEqual(expected);
        });
      }),
    );
    expect(said).toBeGreaterThan(20);
  });

  it("changes nothing else about the play", () => {
    const sound: Cue = { t: 3, kind: "sound", sound: "glove_pop", at: [0, 1, 0], gain: 1 };
    plays({ cues: [sound] }).forEach((play, seq) => {
      const quiet = script({ seq, cues: [sound] });
      expect({ ...play, cues: play.cues.filter(({ kind }) => kind !== "bench") }).toEqual(quiet);
      expect(play.cues.map(({ t }) => t)).toEqual(
        play.cues.map(({ t }) => t).sort((a, b) => a - b),
      );
    });
  });
});
