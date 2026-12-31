import type { State } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import type { ClipLibrary } from "../recorded/library";
import { handPitch } from "../testing/hand.testHelper";
import { makeNamedMatchup } from "../testing/transcript";
import { createCommentaryWriter, fitToTime } from "./index";
import { BACK_AT_THE_PARK, SIGN_OFF_COLOR } from "./phrases/breaks";
import { CONTACT } from "./phrases/contact";
import { GREAT_PLAY } from "./phrases/greatPlays";
import * as RES from "./phrases/results";
import { fill } from "./tokens";
import { estimateSeconds } from "./words";

const initial = makeNamedMatchup(1);

describe("a great play without its own recordings", () => {
  it("still gets called, in the ordinary words", () => {
    const great = Object.values(GREAT_PLAY).flat();
    const writer = createCommentaryWriter(undefined, {
      covers: () => true,
      find: (_, text) => (great.includes(text) ? null : ["clip"]),
    } as ClipLibrary);
    writer.reset(initial);
    const event = handPitch(initial, {
      outcome: "in_play",
      swung: true,
      result: "fly_out",
      outs: 1,
      after: { ...initial, outs: 1 },
    });
    const lines = writer.write({
      beat: "result",
      event,
      presented: event.after,
      available: 4.8,
      style: "television",
      significance: 0.5,
      ball: { toward: "left", fielder: "LF", great: "dive" },
    });
    expect(lines).toHaveLength(1);
    expect(great).not.toContain(lines[0].text);
  });
});

describe("a loaded game", () => {
  const resume = (balls: number) => {
    const event = handPitch({ ...initial, inning: 2 });
    const presented = { ...event.before, balls, strikes: 0 };
    const writer = createCommentaryWriter();
    writer.reset(presented);
    return writer.write({
      beat: "welcome",
      event,
      presented,
      available: 14,
      style: "television",
      significance: 0,
    });
  };

  it("carries on in the middle of an at-bat without a word", () => {
    expect(resume(1)).toEqual([]);
  });

  it("introduces the next batter, and nobody says hello again", () => {
    const said = resume(0).map((l) => l.text);
    expect(said.length).toBeGreaterThan(0);
    expect(said.join(" ")).not.toMatch(/welcome|we're back|everybody|brannigan/i);
  });
});

describe("when time is short", () => {
  it.each(["television", "radio"] as const)(
    "keeps the final score and Walt's farewell ahead of Jim's goodbye on %s",
    (style) => {
      const final: State = { ...initial, inning: 9, score: [2, 5], gameOver: true };
      const last = handPitch(initial, { after: final, endsHalf: true, endsGame: true });
      const [jim] = SIGN_OFF_COLOR;
      const say = (available: number, jimRecorded = true) => {
        const writer = createCommentaryWriter(undefined, {
          covers: () => true,
          find: (by, text) => {
            const recorded =
              by === "color"
                ? jimRecorded && text === jim
                : text.startsWith("Your final score:") || text === BACK_AT_THE_PARK;
            return recorded ? ["clip"] : null;
          },
        } as ClipLibrary);
        writer.reset(initial);
        return writer.write({
          beat: "final",
          event: last,
          presented: final,
          available,
          style,
          significance: 1,
        });
      };
      const [score, partner, close] = say(25);
      expect(score.text).toMatch(/^Your final score:/);
      expect(partner).toMatchObject({ speaker: "color", text: jim });
      expect(close).toMatchObject({ speaker: "play_by_play", text: BACK_AT_THE_PARK });
      expect(say(estimateSeconds(score.text) + estimateSeconds(close.text) + 0.1)).toEqual([
        score,
        close,
      ]);
      expect(say(25, false)).toEqual([score, close]);
      expect(say(0)).toEqual([score]);
    },
  );

  it("always opens with the welcome itself, never with the answer to it", () => {
    const first = handPitch(initial);
    for (let available = 0; available <= 14; available += 0.5) {
      const writer = createCommentaryWriter();
      writer.reset(initial);
      const lines = writer.write({
        beat: "welcome",
        event: first,
        presented: initial,
        available,
        style: "television",
        significance: 0,
      });
      expect(lines[0]?.speaker).toBe("play_by_play");
      expect(lines[0].reply).toBeUndefined();
    }
  });

  it("loses a whole exchange along with its opening remark", () => {
    const say = (text: string, priority: number, reply?: boolean) =>
      ({ speaker: "color", energy: "calm", text, priority, reply }) as const;
    const long = say("This is a remark that goes on for a good deal longer than there is time.", 2);
    const kept = fitToTime([long, say("Ha!", 4, true), say("So.", 4, true), say("Ball.", 6)], 3);
    expect(kept.map((l) => l.text)).toEqual(["Ball."]);
  });
});

describe("calls made once the play is over", () => {
  it("tells what happened, not what is about to", () => {
    const soon =
      /here comes the runner|on the way|is going to|going to be|still rolling|is coming/i;
    const over = [...Object.values(RES.RESULT).flat(), ...RES.WALK_OFF, ...RES.STEAL.safe];
    expect(over.filter((words) => soon.test(words))).toEqual([]);
  });

  it("runs on to the place without a comma, which the recorded voice makes a stop", () => {
    const banks = [...Object.values(CONTACT), ...Object.values(RES.RESULT)].flat();
    expect(banks.filter((words) => /, \{toward/.test(words))).toEqual([]);
  });
});

it("says a or an as the word after it asks for", () => {
  const swings = (pitch: string) => fill("Swings at a {pitch}. A {pitch}!", { pitch });
  expect(swings("slider")).toBe("Swings at a slider. A slider!");
  expect(swings("off-speed pitch")).toBe("Swings at an off-speed pitch. An off-speed pitch!");
});
