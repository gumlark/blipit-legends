import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import { handPitch } from "../booth/testing/hand.testHelper";
import { makeNamedMatchup } from "../booth/testing/transcript";
import { closeLookOf, edgeOf } from "./closeLook";

vi.setConfig({ hookTimeout: 300_000 });

/** A called strike just written by hand, with only what a close look reads. */
const called = handPitch(makeNamedMatchup(3), {
  outcome: "called_strike",
  recorded: { call: "calledStrike", flight: { spot: { x: 1, y: 0 } } } as NonNullable<
    PitchEvent["recorded"]
  >,
});

/** The same pitch somewhere else, `n` times over so that chance evens out. */
const thrownAt = (
  x: number,
  y: number,
  change: Partial<PitchEvent> = {},
  call: NonNullable<PitchEvent["recorded"]>["call"] = "calledStrike",
  n = 200,
) =>
  Array.from({ length: n }, (_, i) => {
    const recorded = called.recorded!;
    const flight = { ...recorded.flight, spot: { x, y } };
    return closeLookOf({
      ...called,
      ...change,
      seq: 1000 + i,
      recorded: { ...recorded, call, flight },
    } as PitchEvent);
  });

describe("what the announcers find close", () => {
  it("is nothing down the middle and nothing far outside", () => {
    expect(thrownAt(0, 0).every((look) => look === null)).toBe(true);
    expect(thrownAt(1.7, 0, {}, "ball").every((look) => look === null)).toBe(true);
  });

  it("is a pitch at the edge, about which they may each be wrong", () => {
    const looks = thrownAt(1.03, 0).filter((look) => look !== null);
    expect(looks.length).toBeGreaterThan(150);
    for (const look of looks) expect(look).toMatchObject({ about: "call", truth: "ball" });
    for (const who of ["walt", "jim"] as const)
      expect(new Set(looks.map((look) => look[who]))).toEqual(
        new Set(["strike", "ball", "unsure"]),
      );
    expect(looks.some(({ walt, jim }) => walt === "strike" && jim === "ball")).toBe(true);
  });

  it("always gets a replay when it ended the at-bat", () => {
    for (const look of thrownAt(1.02, 0.4, { result: "strikeout" }))
      if (look) expect(look.level).toBe("breakdown");
    const usual = thrownAt(1.02, 0.4).filter((look) => look?.level === "breakdown");
    expect(usual.length).toBeLessThan(100);
  });

  it("is a swing at strike three only when it was well off the plate", () => {
    const swung = { swing: true } as never;
    const recorded = { ...called.recorded!, swing: swung };
    const strikeThree = { recorded, result: "strikeout" } as Partial<PitchEvent>;
    const at = (x: number) => {
      const flight = { ...recorded.flight, spot: { x, y: 0 } };
      const event = { ...called, ...strikeThree, seq: 5000 + x * 100 } as PitchEvent;
      return closeLookOf({ ...event, recorded: { ...recorded, call: "swingingStrike", flight } });
    };
    expect(at(1.8)).toMatchObject({ about: "chase", level: "breakdown", truth: "ball" });
    expect(at(1.2)).toBeNull();
    expect(at(0.5)).toBeNull();
  });

  it("leaves alone what cannot be judged: missing pitch data, the last out, intentional walks", () => {
    const close = { ...called, seq: 1, recorded: undefined };
    expect(closeLookOf(close)).toBeNull();
    expect(thrownAt(1.01, 0, { endsGame: true }).every((look) => look === null)).toBe(true);
    const free = { outcome: "intentional_walk" } as Partial<PitchEvent>;
    expect(thrownAt(1.01, 0, free, "ball").every((look) => look === null)).toBe(true);
  });
});

it("names the side for the hitter who is up", () => {
  expect(edgeOf({ x: 1, y: 0 }, "L")).toBe("inside");
  expect(edgeOf({ x: 1, y: 0 }, "R")).toBe("outside");
  expect(edgeOf({ x: -1, y: 0 }, "R")).toBe("inside");
  expect(edgeOf({ x: 0.2, y: 1 }, "R")).toBe("high");
  expect(edgeOf({ x: 0.2, y: -1 }, "R")).toBe("low");
});
