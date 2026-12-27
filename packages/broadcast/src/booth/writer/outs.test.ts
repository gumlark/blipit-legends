import { BASES, HOME } from "@blipit/scene3d/field/geometry";
import type { ActorTrack, BoothBeat } from "@blipit/scene3d/timeline/types";
import { repositoryPath } from "@blipit/testing/paths";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { boothRequests } from "../../hooks/boothRequests";
import type { PlayScript } from "../../timeline/playScript";
import type { ClipLibrary } from "../recorded/library";
import { createClipLibrary } from "../recorded/library";
import { makeNamedMatchup } from "../testing/transcript";
import type { CommentaryStyle } from "../types";
import { createCommentaryWriter } from "./index";
import { FIRST_OUT, SECOND_OUT } from "./phrases/outs";
import { estimateSeconds } from "./words";

const initial = makeNamedMatchup(4);
const sample = playGame(4, initial).events.find(
  (event): event is PitchEvent => event.kind === "pitch" && event.result === "ground_out",
)!;

let library: ClipLibrary;
beforeAll(async () => {
  const list = readFileSync(`${repositoryPath("public/broadcast/booth")}/manifest.json`);
  vi.stubGlobal("fetch", async () => new Response(list));
  library = createClipLibrary("/");
  await library.ready();
});
afterAll(() => void vi.unstubAllGlobals());

const before: PitchEvent["before"] = { ...sample.before, outs: 0, baseLayout: [1, 0, 0] };
const base: PitchEvent = {
  ...sample,
  contact: "hard_grounder",
  before,
  runs: 0,
  endsHalf: false,
  endsGame: false,
};
const ended = (event: Partial<PitchEvent> & Pick<PitchEvent, "outs">): PitchEvent => ({
  ...base,
  ...event,
  after: { ...before, outs: event.outs },
});
const runner = { playerId: null, from: 0, to: "out", outAt: 1 } as const;
const twoOuts = ended({
  result: "double_play",
  outs: 2,
  moves: [runner, { playerId: sample.batterId, from: "batter", to: "out", outAt: 0 }],
});
const oneOut = ended({
  result: "fielders_choice",
  outs: 1,
  moves: [runner, { playerId: sample.batterId, from: "batter", to: 0 }],
});

const SECONDS: Partial<Record<BoothBeat, number>> = { first_out: 1.4, second_out: 0.8, result: 5 };
const booth = (game: string, style: CommentaryStyle, recordings?: ClipLibrary) => {
  const writer = createCommentaryWriter(undefined, recordings);
  writer.reset({ ...initial, gameInstanceId: game });
  return (beat: BoothBeat, event: PitchEvent) =>
    writer
      .write({
        beat,
        event,
        presented: beat === "result" ? event.after : event.before,
        available: SECONDS[beat] ?? 3,
        style,
        significance: 0.5,
        ball: {
          toward: "left",
          fielder: "SS",
          great:
            beat === "result" && event.outs === 2 && event.contact === "hard_grounder"
              ? "turn"
              : null,
        },
      })
      .map(({ text }) => text)
      .join(" ");
};

const GAMES = Array.from({ length: 12 }, (_, i) => `game-${i}`);
const VOICES = ["television", "radio"].flatMap((style) =>
  ["recorded", "studio"].map((voice) => ({ style: style as CommentaryStyle, voice })),
);

describe("what a catch reveals", () => {
  const game = (goes: boolean): PlayScript => ({
    event: ended({
      result: "sacrifice_fly",
      contact: "deep_fly",
      outs: 1,
      runs: 1,
      moves: [{ from: 2, to: "home", playerId: null }],
    }),
    duration: 12,
    revealAt: 8,
    significance: 1,
    highlight: [2, 10],
    ball: [],
    spareBalls: [],
    shots: [],
    hit: { toward: "left", fielder: "LF", great: "turn" },
    cues: [
      { t: 2, kind: "booth", beat: "contact" },
      { t: 5, kind: "booth", beat: "caught" },
      { t: 8.05, kind: "booth", beat: "result" },
    ],
    actors: [
      {
        role: "runner_3",
        path: [
          { t: 4.8, at: BASES[2] },
          { t: 5, at: goes ? [BASES[2][0] * 0.96, BASES[2][1] * 0.96] : BASES[2] },
          { t: 8, at: HOME },
        ],
      } as ActorTrack,
    ],
  });
  const live = (script: PlayScript) => boothRequests(script, { style: "television", rate: 1 });

  it("calls only a visible break from the bag, even when that runner scores later", () => {
    const [contact, still, result] = live(game(false));
    expect(contact.ball?.fielder).toBeNull();
    expect(contact.significance).toBe(0);
    expect(still.tagging).toBeUndefined();
    expect(live(game(true))[1].tagging).toBe("home");
    expect(result.presented).toBe(result.event.after);
    expect(result.significance).toBe(1);
  });

  it("cannot read the final score, throw or runner outcome when the glove closes", () => {
    const guarded = new Set([
      "after",
      "moves",
      "outs",
      "runs",
      "result",
      "outcome",
      "endsGame",
      "endsHalf",
    ]);
    for (const moving of [true, false]) {
      const request = live(game(moving))[1];
      const event = new Proxy(request.event, {
        get(target, key, receiver) {
          if (guarded.has(String(key))) throw new Error("catch read " + String(key));
          return Reflect.get(target, key, receiver);
        },
      });
      for (const seed of GAMES) {
        const writer = createCommentaryWriter();
        writer.reset({ ...before, gameInstanceId: seed });
        const said = writer
          .write({ ...request, event })
          .map((l) => l.text)
          .join(" ");
        expect(said).not.toBe("");
        expect(said).not.toMatch(/double play|turn two|scores|safe at|two down|two out/i);
        if (!moving) expect(said).not.toMatch(/runner|tagging/i);
      }
    }
  });

  it("calls a short hop on a slightly rising grounder without reading the out", () => {
    const delivered = {
      ...oneOut,
      contact: "weak_grounder" as const,
      recorded: { launch: { angle: 1 }, path: { lands: 17.25 } } as PitchEvent["recorded"],
    };
    for (const seed of GAMES) {
      const words = booth(seed, "radio", library)("contact", delivered);
      expect(words).not.toBe("");
      expect(words).not.toMatch(/in the air|caught|safe|out!/i);
      expect(booth(seed, "radio", library)("contact", { ...delivered, result: "single" })).toBe(
        words,
      );
    }
  });

  it("doesn't predict the bounce of a rising low liner", () => {
    for (const contact of ["hard_grounder", "weak_grounder"] as const) {
      const delivered = {
        ...oneOut,
        contact,
        recorded: { launch: { angle: 4 } } as PitchEvent["recorded"],
      };
      for (const seed of GAMES) {
        const words = booth(seed, "radio", library)("contact", delivered);
        expect(words).not.toBe("");
        expect(words).not.toMatch(/ground|bounc|roller|caught|safe|out!/i);
        expect(booth(seed, "radio", library)("contact", { ...delivered, result: "line_out" })).toBe(
          words,
        );
      }
    }
  });

  it("never plans an early result for a pitch, catch, hit or play at a base", () => {
    const script = game(false);
    script.cues = [
      { t: 1, kind: "booth", beat: "windup" },
      { t: 7.99, kind: "booth", beat: "result" },
      { t: 7.995, kind: "booth", beat: "aftermath" },
      { t: 8, kind: "booth", beat: "result" },
    ];
    for (const result of [
      null,
      "strikeout",
      "walk",
      "homerun",
      "fly_out",
      "reached_on_error",
      "double_play",
    ] as const) {
      const requests = live({ ...script, event: { ...oneOut, result } });
      expect(requests.map(({ beat }) => beat)).toEqual(["windup", "result"]);
      expect(requests[0].close).toBeUndefined();
      expect(requests[1].presented).toBe(oneOut.after);
    }
  });
});

describe.each(VOICES)("outs called as they are made, $voice on $style", ({ style, voice }) => {
  const open = (game: string) => booth(game, style, voice === "recorded" ? library : undefined);

  it("says the same at the first out whether or not a second follows", () => {
    for (const game of GAMES) {
      const said = open(game)("first_out", twoOuts);
      expect(said).not.toBe("");
      expect(open(game)("first_out", oneOut)).toBe(said);
      expect(said).not.toMatch(/double play|\btwo\b|both|turn/i);
    }
  });

  it("calls the second out when it is made, and tells the double play once", () => {
    for (const game of GAMES) {
      const say = open(game);
      const words = [say("first_out", twoOuts), say("second_out", twoOuts), say("result", twoOuts)];
      expect(words[1]).not.toBe("");
      expect(words.join(" ")).toMatch(/double play|two|both|other one/i);
      expect(words.join(" ").match(/double play/gi)?.length ?? 0).toBeLessThan(2);
      expect(words[2]).not.toMatch(/there's one|that's one|to second for one/i);
    }
  });

  it("never speaks of two when the hitter beats the throw", () => {
    for (const game of GAMES) {
      const say = open(game);
      say("first_out", oneOut);
      const rest = say("result", oneOut);
      expect(rest).not.toBe("");
      expect(rest).not.toMatch(/double play|two outs|both/i);
      // Who was out at second has been told.
      expect(rest).not.toMatch(/they got the runner|lead runner|force/i);
    }
  });

  it("tells of both in one call when the first came too soon before the second", () => {
    for (const game of GAMES) {
      const say = open(game);
      expect(say("second_out", twoOuts)).toMatch(/^(double play|they turn two)!$/i);
      expect(say("result", twoOuts)).not.toMatch(/there's one|that's one|to second for one/i);
    }
  });

  it("tells all of it at the end when the outs came too fast to call, or the picture is at full speed", () => {
    const say = open("game-1");
    expect(say("result", twoOuts)).toMatch(/double play|turn two|two!|doubled up/i);
    expect(say("result", oneOut)).toMatch(/runner|force|out on the bases/i);
  });
});

it("is done with the ball off the bat before the first out can be made", () => {
  const contact = (outs: number) =>
    Array.from({ length: 60 }, (_, i) => {
      const event = { ...twoOuts, before: { ...before, outs } };
      return estimateSeconds(booth(`game-${i}`, "television")("contact", event));
    });
  expect(Math.max(...contact(0))).toBeLessThan(2.5);
  // With two down there is no hurry.
  expect(Math.max(...contact(2))).toBeGreaterThan(2.5);
});

it("does not count the runner when it calls the catch of a double play", () => {
  const fly = ended({
    result: "fly_out",
    contact: "deep_fly",
    outs: 2,
    moves: [
      { playerId: sample.batterId, from: "batter", to: "out" },
      { playerId: null, from: 1, to: "out", outAt: 1 },
    ],
  });
  const heard = GAMES.map((game) => {
    const say = booth(game, "television");
    const [caught, result] = [say("caught", fly), say("result", fly)];
    expect(caught).not.toMatch(/two|double/i);
    expect(result).toMatch(/they got the runner! double play/i);
    expect(result).not.toMatch(/caught|catch/i);
    return caught;
  });
  expect(heard.join(" ")).toMatch(/one out/i);
});

it("tells of the runner doubled off a low liner, which is filed as a ground ball", () => {
  const liner = ended({
    result: "line_out",
    contact: "hard_grounder",
    outs: 2,
    moves: [
      { playerId: sample.batterId, from: "batter", to: "out" },
      { playerId: null, from: 0, to: "out", outAt: 0 },
    ],
  });
  for (const game of GAMES) {
    expect(booth(game, "radio")("result", liner)).toMatch(/can't get back|double off/);
    const say = booth(game, "television", library);
    expect(say("caught", liner)).not.toMatch(/two|double/i);
    expect(say("result", liner)).toMatch(/they got the runner! double play/i);
  }
});

it("has a recording for every kind of first and second out", () => {
  const sayable = (bank: string[]) =>
    bank.filter((line) => library.find("play_by_play", line.replace(/\{\w+\}/g, "")) !== null);
  expect(sayable(FIRST_OUT).length).toBeGreaterThan(1);
  expect(sayable(SECOND_OUT).length).toBeGreaterThan(1);
});
