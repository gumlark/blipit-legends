import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { makeNamedMatchup } from "../testing/transcript";
import type { BoothRequest, CommentaryStyle } from "../types";
import { createCommentaryWriter } from "./index";

const initial = makeNamedMatchup(4);
const sample = playGame(4, initial).events.find((event) => event.kind === "pitch") as PitchEvent;

type Check = NonNullable<NonNullable<PitchEvent["recorded"]>["check"]>;

const checked = (check: Check, more: Partial<PitchEvent> = {}): PitchEvent => ({
  ...sample,
  result: null,
  outcome: check.went ? "swinging_strike" : "ball",
  swung: check.went,
  contact: null,
  runs: 0,
  outs: 0,
  endsHalf: false,
  endsGame: false,
  moves: [],
  after: { ...sample.before, balls: 1, strikes: 1 },
  recorded: { check, flight: { spot: { x: 0.2, y: 0 } } } as PitchEvent["recorded"],
  ...more,
});

/** What is said about it in twenty different games. */
const said = (
  event: PitchEvent,
  beat: BoothRequest["beat"] = "result",
  available = 8,
  style: CommentaryStyle = "television",
) =>
  Array.from({ length: 20 }, (_, game) => {
    const writer = createCommentaryWriter();
    writer.reset({ ...initial, gameInstanceId: `game-${game}` });
    return writer.write({
      beat,
      event,
      presented: event.after,
      available,
      style,
      significance: 1,
    });
  });
const words = (event: PitchEvent, ...rest: [BoothRequest["beat"]?, number?, CommentaryStyle?]) =>
  said(event, ...rest).map((lines) => lines.map(({ text }) => text).join(" "));

describe("a checked swing that first or third base ruled on", () => {
  it.each([
    { by: "first" as const, other: /third/i },
    { by: "third" as const, other: /first/i },
  ])("says what $by base answered, and never names the other one", ({ by, other }) => {
    for (const text of words(checked({ by, went: true }))) {
      expect(text).toMatch(/yes, that's a swing|fist up/i);
      expect(text).not.toMatch(other);
    }
    for (const text of words(checked({ by, went: false }))) {
      expect(text).toMatch(/no swing|held up/i);
      expect(text).not.toMatch(other);
      expect(text).not.toMatch(/that's a swing|fist/i);
    }
  });

  it("says strike three and ball four with the answer", () => {
    const strikeout = checked({ by: "first", went: true }, { result: "strikeout", outs: 1 });
    for (const text of words(strikeout)) expect(text).toMatch(/strike three/i);
    const walk = checked(
      { by: "third", went: false },
      { result: "walk", moves: [{ playerId: sample.batterId, from: "batter", to: 0 }] },
    );
    for (const text of words(walk)) expect(text).toMatch(/ball four|a walk/i);
  });

  it("tells who asked only when there is time for it", () => {
    const event = checked({ by: "first", went: true });
    const asks = /checked swing|did the bat go|asks first|check with first/i;
    // The usual time before the next pitch.
    const usual = words(event, "result", 5.4);
    expect(usual.filter((text) => asks.test(text)).length).toBeGreaterThan(8);
    expect(usual.some((text) => /one and one/i.test(text))).toBe(true);
    expect(words(event, "result", 2.6).some((text) => asks.test(text))).toBe(false);
  });

  it("lets Jim explain it, and wonder at a strikeout from ninety feet away", () => {
    const jims = (event: PitchEvent, beat: BoothRequest["beat"], available = 8) =>
      said(event, beat, available)
        .flat()
        .filter(({ speaker }) => speaker === "color")
        .map(({ text }) => text)
        .join(" ");
    expect(jims(checked({ by: "third", went: false }), "result")).toMatch(
      /whole bat|watches the ball|bad angle|better seat/i,
    );
    const strikeout = checked({ by: "first", went: true }, { result: "strikeout", outs: 1 });
    expect(jims(strikeout, "aftermath")).toMatch(/ninety feet|all the way over there|walk back/i);
  });

  it("always gives a full count, and any count on the radio", () => {
    const event = checked({ by: "third", went: false });
    const full = { ...event, after: { ...event.after, balls: 3, strikes: 2 } };
    for (const text of words(full, "result", 5.2)) expect(text).toMatch(/three and two/i);
    // At Fast.
    for (const text of words(full, "result", 1.6))
      expect(text).toMatch(/full|three and two|fills/i);
    for (const text of words(event, "result", 5.2, "radio")) expect(text).toMatch(/one and one/i);
  });

  it("has more than one way to say strike three in the time a strikeout gets", () => {
    const event = checked({ by: "first", went: true }, { result: "strikeout", outs: 1 });
    expect(new Set(words(event, "result", 2.9)).size).toBeGreaterThan(1);
  });

  it("leaves time for a runner out at home", () => {
    const event = checked(
      { by: "third", went: false },
      {
        result: "walk",
        outs: 1,
        before: { ...sample.before, outs: 0 },
        moves: [
          { playerId: "r3", from: 2, to: "out", outAt: 3 },
          { playerId: sample.batterId, from: "batter", to: 0 },
        ],
      },
    );
    for (const text of words(event, "result", 5)) expect(text).toMatch(/at home|at the plate/i);
  });

  it("goes straight to the answer when the game is over", () => {
    const event = checked(
      { by: "first", went: true },
      { result: "strikeout", outs: 1, endsGame: true },
    );
    for (const text of words(event)) expect(text).toMatch(/^(first base says yes|fist up)/i);
  });

  it("sends nobody back to the dugout who reached on strike three", () => {
    const strikeout = checked(
      { by: "first", went: true },
      { result: "strikeout", moves: [{ playerId: sample.batterId, from: "batter", to: 0 }] },
    );
    expect(words(strikeout, "aftermath").join(" ")).not.toMatch(/walk back/i);
  });

  it("leaves a swing that the plate umpire ruled on as it was", () => {
    for (const text of words(checked({ by: "plate", went: true })))
      expect(text).not.toMatch(/first base|third base|asks|check with|fist/i);
  });
});
