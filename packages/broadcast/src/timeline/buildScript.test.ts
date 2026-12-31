import type { PlayEvent } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import samples from "../../../../src/test/plays/classic-samples.json";
import { buildPlayScript } from "./buildScript";
import { type SampleName, samplePlay } from "./samples.testHelper";

const build = (event: PlayEvent, pacing: "realistic" | "brisk" | "fast" = "realistic") =>
  buildPlayScript(event, { stage: null, pacing });

describe("showing the outcome", () => {
  it.each(Object.keys(samples) as SampleName[])(
    "happens exactly once, inside the script: %s",
    (name) => {
      const script = build(samplePlay(name));
      const reveals = script.cues.filter((c) => c.kind === "reveal");
      expect(reveals).toHaveLength(1);
      expect(reveals[0].t).toBe(script.revealAt);
      expect(script.revealAt).toBeGreaterThan(0);
      expect(script.revealAt).toBeLessThanOrEqual(script.duration);
      expect(script.duration).toBeLessThan(85);
    },
  );
});

describe("pacing", () => {
  it("shortens the wait between pitches, not the baseball", () => {
    const plays = (["ball", "calledStrike", "single", "walk", "groundOut"] as const).map(
      samplePlay,
    );
    const total = (pacing: "realistic" | "brisk" | "fast") =>
      plays.reduce((sum, event) => sum + build(event, pacing).duration, 0);
    const [realistic, brisk, fast] = [total("realistic"), total("brisk"), total("fast")];
    expect(realistic).toBeGreaterThan(brisk);
    expect(brisk).toBeGreaterThan(fast);
  });
});

describe("seat continuity", () => {
  it("does not mark the first shown play as a skip when there is no prior stage", () => {
    const script = buildPlayScript(samplePlay("opening"), {
      stage: null,
      pacing: "realistic",
      fromStands: true,
    });
    expect(script.skips).toBeFalsy();
  });
});
