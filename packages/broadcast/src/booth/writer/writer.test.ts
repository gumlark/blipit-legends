import type { PlayEvent, State } from "@feat/gameplay/context/index";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import type { HandPitch } from "../../testing/handPlays.testHelper";
import { handPitch, withRunners } from "../../testing/handPlays.testHelper";
import type { ClipLibrary } from "../recorded/library";
import { handInnings } from "../testing/handInnings";
import { aboutTheGame, asScript, makeNamedMatchup, narrate } from "../testing/transcript";
import type { BoothRequest } from "../types";
import { createCommentaryWriter, fitToTime } from "./index";
import { BACK_AT_THE_PARK, SIGN_OFF_COLOR } from "./phrases/breaks";
import { CONTACT } from "./phrases/contact";
import { GREAT_PLAY } from "./phrases/greatPlays";
import * as RES from "./phrases/results";
import { fill } from "./tokens";
import { estimateSeconds } from "./words";

const initial = makeNamedMatchup(1);
const events = handInnings(initial);

describe("a great play without its own recordings", () => {
  it("still gets called, in the ordinary words", () => {
    const great = Object.values(GREAT_PLAY).flat();
    const writer = createCommentaryWriter(undefined, {
      covers: () => true,
      find: (_, text) => (great.includes(text) ? null : ["clip"]),
    } as ClipLibrary);
    writer.reset(initial);
    const event = handPitch({ before: initial, result: "fly_out" });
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

it("says the same thing for the same game", () => {
  const script = () => asScript(narrate(events, initial));
  expect(script()).toBe(script());
});

describe("a call in words and numbers", () => {
  /** The call of one pitch in twelve different games, with time to spare. */
  const heard = (more: Partial<State>, play: HandPitch) =>
    Array.from({ length: 12 }, (_, game) => {
      const before = { ...initial, ...more, gameInstanceId: `game-${game}` };
      const beats = narrate([handPitch({ before, ...play })], before, { style: "radio", pace: 2 });
      return beats
        .filter(({ beat }) => beat === "result")
        .flatMap(({ lines }) => lines.map(({ text }) => text))
        .join(" ");
    });

  it.each<[now: string, balls: number, strikes: number, play: HandPitch]>([
    ["two and one", 1, 1, { outcome: "ball" }],
    ["one and two", 1, 1, { outcome: "called_strike" }],
    ["one and two", 1, 2, { outcome: "foul" }],
    ["three and two", 2, 2, { outcome: "ball" }],
  ])("calls the count that is on the board: %s", (now, balls, strikes, play) => {
    const counts = heard({ balls, strikes }, play).flatMap(
      (call) => call.toLowerCase().match(/\b(oh|one|two|three) and (oh|one|two)\b/g) ?? [],
    );
    expect([...new Set(counts)]).toEqual([now]);
  });

  it("calls the outs that follow from the play", () => {
    const [one, two, three] = [
      /\bone (out|down)\b/i,
      /\btwo (outs?|down)\b/i,
      /inning|retired|three out/i,
    ];
    [one, two, three].forEach((right, outs) => {
      const calls = heard({ outs }, { result: "ground_out" });
      expect(calls.some((call) => right.test(call))).toBe(true);
      for (const wrong of [one, two, three].filter((words) => words !== right))
        expect(calls.filter((call) => wrong.test(call))).toEqual([]);
    });
  });

  it.each<[now: RegExp, score: [number, number]]>([
    [/\btie[ds]?\b|\beven\b/i, [0, 1]],
    [/two to one/i, [1, 1]],
    [/five to nothing/i, [4, 0]],
    [/six to one/i, [0, 6]],
  ])("calls the score after a run: %s", (now, score) => {
    const { baseLayout, baseRunnerIds } = withRunners(initial, [false, false, true]);
    const calls = heard({ score, baseLayout, baseRunnerIds }, { result: "single" });
    for (const call of calls) expect(call).toMatch(now);
  });
});

describe("spoilers", () => {
  const SECRET = new Set([
    "after",
    "outcome",
    "result",
    "moves",
    "outs",
    "runs",
    "success",
    "swung",
    "endsHalf",
    "endsGame",
    "pitchType",
  ]);
  const BEFORE_REVEAL = new Set(["matchup", "between_pitches", "windup", "contact", "welcome"]);

  it("cannot look at the outcome before it is revealed", () => {
    const writer = createCommentaryWriter();
    writer.reset(initial);
    for (const { beat, request } of narrate(events, initial)) {
      const guarded = BEFORE_REVEAL.has(beat)
        ? ({
            ...request,
            event: new Proxy(request.event, {
              get(target, key, receiver) {
                if (SECRET.has(String(key))) throw new Error(`${beat} read event.${String(key)}`);
                return Reflect.get(target, key, receiver);
              },
            }) as PlayEvent,
            get significance(): number {
              throw new Error(`${beat} read significance`);
            },
          } as BoothRequest)
        : request;
      expect(() => writer.write(guarded)).not.toThrow();
    }
  });
});

describe("direction and location", () => {
  it("does not claim where the ball went unless told", () => {
    const beats = narrate(events, initial, { withBall: false });
    const script = asScript(aboutTheGame(beats));
    expect(script).toMatch(/\[result\]/);
    expect(script).not.toMatch(/to (left|right|center|left-center|right-center)( field)?[.!,]/);
    expect(script).not.toMatch(/\[result\] .*(outside|inside|dirt|knees|corner|down the middle)/i);
  });
});

describe("a loaded game", () => {
  const resume = (balls: number) => {
    const event = handPitch({ before: { ...initial, inning: 2 } });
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
      const last = events.at(-1)!;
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
          presented: last.after,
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
    for (let available = 0; available <= 14; available += 0.5) {
      const writer = createCommentaryWriter();
      writer.reset(initial);
      const lines = writer.write({
        beat: "welcome",
        event: events[0],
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
