import type { Cue, Pacing } from "@blipit/scene3d/timeline/types";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import { boothRequests } from "../hooks/boothRequests";
import { cueOuts } from "./outCalls";
import type { PlayScript } from "./playScript";
import { samplePitch } from "./samples.testHelper";
import type { ScriptDraft } from "./scriptDraft";

const REVEAL = 6;

/** A ground ball with a runner on first, on which this many were out. */
const grounder = (outs: number, change: Partial<PitchEvent> = {}): PitchEvent =>
  samplePitch("doublePlay", {
    outs,
    result: outs === 2 ? "double_play" : "fielders_choice",
    ...change,
  });

const beats = (
  event: PitchEvent,
  outsAt: number[],
  pacing: Pacing = "realistic",
): [string, number][] => {
  const cues: Cue[] = [];
  const draft = { revealAt: REVEAL, cue: (cue: Cue) => void cues.push(cue) } satisfies Pick<
    ScriptDraft,
    "revealAt" | "cue"
  >;
  cueOuts(draft as unknown as ScriptDraft, event, { outsAt, pacing });
  return cues.map((cue) => [cue.kind === "booth" ? cue.beat : cue.kind, cue.t]);
};

describe("the cues for the outs of a ground ball", () => {
  it("come one for each out of a double play, as it is made", () => {
    expect(beats(grounder(2), [4, 2])).toEqual([
      ["first_out", 2.05],
      ["second_out", 4.05],
    ]);
  });

  it("start the same way when there is no second out, or silence would tell", () => {
    expect(beats(grounder(1), [2])).toEqual([["first_out", 2.05]]);
  });

  it("are one call for both when the second out follows at once", () => {
    expect(beats(grounder(2), [2, 3.1])).toEqual([["second_out", 3.15]]);
  });

  it("are left out when the play is over as soon as the runner is out", () => {
    expect(beats(grounder(1), [REVEAL - 0.9])).toEqual([]);
  });

  it("are only for a force on the ground, with fewer than two down", () => {
    const two = grounder(2);
    expect(beats({ ...two, contact: "deep_fly" }, [2, 4])).toEqual([]);
    expect(beats({ ...two, result: "ground_out" }, [2, 4])).toEqual([]);
    expect(beats({ ...two, before: { ...two.before, outs: 2 } }, [2, 4])).toEqual([]);
    expect(beats(grounder(3), [2, 3, 4])).toEqual([]);
    expect(beats(two, [2])).toEqual([]);
  });

  it("are not given at the fastest speed", () => {
    expect(beats(grounder(2), [2, 4], "fast")).toEqual([]);
  });

  it("do not show in how long he may talk as the ball is hit", () => {
    const script: PlayScript = {
      event: grounder(2),
      duration: 10,
      revealAt: REVEAL,
      significance: 0.5,
      highlight: [0, 10],
      actors: [],
      ball: [],
      spareBalls: [],
      shots: [],
      hit: { toward: "left", fielder: "SS", great: "turn" },
      cues: [
        { t: 1, kind: "booth", beat: "contact" },
        { t: 2.05, kind: "booth", beat: "first_out" },
        { t: 4.05, kind: "booth", beat: "second_out" },
        { t: REVEAL, kind: "booth", beat: "result" },
      ],
    };
    const [contact, ...rest] = boothRequests(script, { style: "television", rate: 1 });
    expect(contact.available).toBeCloseTo(REVEAL - 1, 5);
    const early = rest.filter(({ beat }) => beat === "first_out" || beat === "second_out");
    expect(early).toHaveLength(2);
    expect(early.filter(({ ball }) => ball?.great)).toEqual([]);
    expect(early.every(({ presented }) => presented === script.event.before)).toBe(true);
  });
});
