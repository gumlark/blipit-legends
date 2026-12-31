import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import type { CloseLook } from "../../closePitch/closeLook";
import { handPitch } from "../testing/hand.testHelper";
import { makeNamedMatchup } from "../testing/transcript";
import type { BoothRequest } from "../types";
import {
  agreesWithLook,
  agreesWithPicture,
  fits,
  isListed,
  LISTED,
  TELLS,
} from "./closeWords.testHelper";
import { createCommentaryWriter } from "./index";
import { CLOSE_PITCH_SENTENCES } from "./phrases/closePitches";
import { estimateSeconds } from "./words";

const initial = makeNamedMatchup(4);
const taken = handPitch(initial, {
  outcome: "called_strike",
  recorded: { call: "calledStrike", flight: { spot: { x: 1, y: 0 } } } as PitchEvent["recorded"],
});
/** A pitch the booth is asked about, as the 3D view asks. */
const pitch = {
  beat: "result",
  event: taken,
  presented: taken.after,
  available: 4,
  style: "television",
  significance: 0,
} as BoothRequest;

describe("every way a close pitch can go", () => {
  const VIEWS = ["strike", "ball", "unsure"] as const;
  const CALLS = ["strike", "ball"] as const;
  const EDGES = ["low", "high", "inside", "outside"] as const;

  const combinations = (event: PitchEvent): { event: PitchEvent; close: CloseLook }[] =>
    CALLS.flatMap((called) =>
      CALLS.flatMap((truth) =>
        EDGES.flatMap((edge) =>
          VIEWS.flatMap((walt) =>
            VIEWS.flatMap((jim) =>
              [null, called === "strike" ? "strikeout" : "walk"].flatMap((result) =>
                [0.02, 0.2, 0.45].map((off) => ({
                  event: { ...event, result } as PitchEvent,
                  close: {
                    level: "breakdown",
                    about: "call",
                    called,
                    truth,
                    edge,
                    off: truth === "ball" ? off : -off,
                    walt,
                    jim,
                  } as CloseLook,
                })),
              ),
            ),
          ),
        ),
      ),
    );
  const chases = (event: PitchEvent): { event: PitchEvent; close: CloseLook }[] =>
    EDGES.flatMap((edge) =>
      VIEWS.flatMap((walt) =>
        VIEWS.map((jim) => ({
          event: { ...event, result: "strikeout" } as PitchEvent,
          close: {
            level: "breakdown",
            about: "chase",
            called: "strike",
            truth: "ball",
            edge,
            off: 0.8,
            walt,
            jim,
          } as CloseLook,
        })),
      ),
    );

  it.each([
    ["realistic", 3, 4.2],
    ["brisk", 2, 3],
  ])("says what is so at the %s pace, in time", (_, before, hold) => {
    const used = new Set<string>();
    const all = [...combinations(pitch.event as PitchEvent), ...chases(pitch.event as PitchEvent)];
    all.forEach(({ event, close }, i) => {
      const writer = createCommentaryWriter();
      writer.reset({ ...event.before, gameInstanceId: `game-${i}` });
      // More than one take, since the first is not the only thing they might say.
      for (let take = 0; take < 6; take++) {
        const base = { ...pitch, event, close, shownAgain: true };
        const first = { ...base, beat: "breakdown" as const, available: before };
        const second = { ...base, beat: "verdict" as const, available: hold };
        const guess = writer.write(first);
        const answer = writer.write(second);
        fits({ request: first, lines: guess });
        fits({ request: second, lines: answer });
        guess.forEach((line) => {
          expect(line.text).not.toMatch(TELLS);
          agreesWithLook(line, close);
        });
        agreesWithPicture(answer, close, event);
        expect(guess.length && answer.length).toBeGreaterThan(0);
        // Whoever was wrong says so, when there is time.
        const wrong = [close.walt, close.jim].filter((v) => v !== "unsure" && v !== close.truth);
        if (hold > 4 && wrong.length) expect(answer.length).toBe(2);
        [...guess, ...answer].forEach((line) => {
          expect(isListed(line)).toBe(true);
          used.add(`${line.speaker}: ${line.text}`);
        });
      }
    });
    // Nothing is recorded in vain.
    const everything = Object.entries(LISTED).flatMap(([who, texts]) =>
      [...texts].map((text) => `${who}: ${text}`),
    );
    if (hold > 4) expect(everything.filter((line) => !used.has(line))).toEqual([]);
  });
});

describe("the sentences to record", () => {
  const all = Object.values(CLOSE_PITCH_SENTENCES).flat();

  it("are few enough, one sentence each, and never twice on the list", () => {
    expect(all.length).toBeLessThanOrEqual(80);
    for (const list of Object.values(CLOSE_PITCH_SENTENCES))
      expect(new Set(list.map(({ text }) => text)).size).toBe(list.length);
    for (const { text } of all) {
      expect(text).toMatch(/^[A-Z][^.!?{}]*\.$/);
      expect(text).not.toMatch(/robot|challenge|review|\b(he|him|his|she|her)\b|spot\b/i);
      expect(estimateSeconds(text)).toBeLessThan(2.8);
    }
  });
});
