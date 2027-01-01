import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import type { CloseLook } from "../../closePitch/closeLook";
import { handPitch } from "../../testing/handPlays.testHelper";
import type { ClipLibrary } from "../recorded/library";
import {
  agreesWithLook,
  agreesWithPicture,
  fits,
  isListed,
  LISTED,
  TELLS,
} from "../testing/closePitchTalk";
import { makeNamedMatchup } from "../testing/transcript";
import type { Announcer, BoothRequest } from "../types";
import { createCommentaryWriter } from "./index";
import { CLOSE_PITCH_SENTENCES } from "./phrases/closePitches";
import { estimateSeconds } from "./words";

const initial = makeNamedMatchup(1);
const taken = handPitch({ before: { ...initial, balls: 2, strikes: 1 } });

const shownAgain = (
  event: PitchEvent,
  close: CloseLook,
): Omit<BoothRequest, "beat" | "available"> => ({
  event,
  close,
  presented: event.after,
  style: "television",
  significance: 0.3,
  shownAgain: true,
});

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

describe("every way a close pitch can go", () => {
  it.each([
    ["realistic", 3, 4.2],
    ["brisk", 2, 3],
  ])("says what is so at the %s pace, in time", (_, before, hold) => {
    const used = new Set<string>();
    const all = [...combinations(taken), ...chases(taken)];
    all.forEach(({ event, close }, i) => {
      const writer = createCommentaryWriter();
      writer.reset({ ...event.before, gameInstanceId: `game-${i}` });
      // More than one take, since the first is not the only thing they might say.
      for (let take = 0; take < 3; take++) {
        const base = shownAgain(event, close);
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

describe("a strikeout on a close pitch", () => {
  const strikeout = handPitch({
    before: { ...initial, balls: 1, strikes: 2 },
    result: "strikeout",
    outcome: "called_strike",
    swung: false,
    recorded: {},
  });
  const looks = combinations(strikeout).filter(
    ({ event, close }) => event.result && close.called === "strike",
  );
  /** Everything is recorded but the sentences about close pitches, except by `these`. */
  const recordedBy = (...these: Announcer[]): ClipLibrary => ({
    covers: () => true,
    find: (who, text) => (LISTED[who].has(text) && !these.includes(who) ? null : ["x.mp3"]),
    all: () => [],
    isName: () => false,
    list: "",
    starterList: "",
    starterText: () => "",
    listText: () => null,
    alternates: () => [],
    isComplete: () => true,
    ready: async () => {},
    lost: async () => {},
  });
  /** The same moments of each of those pitches, in a game of its own. */
  const hear = (
    beats: [BoothRequest["beat"], number][],
    { recordings, ...more }: { recordings?: ClipLibrary } & Partial<BoothRequest> = {},
  ) =>
    looks.map(({ event, close }, i) => {
      const writer = createCommentaryWriter(undefined, recordings);
      writer.reset({ ...event.before, gameInstanceId: `game-${i}` });
      return beats.map(([beat, available]) => {
        const request = { ...shownAgain(event, close), ...more, beat, available };
        return { request, lines: writer.write(request) };
      });
    });
  const REPLAY: [BoothRequest["beat"], number][] = [
    ["breakdown", 3],
    ["verdict", 4.2],
  ];

  it("is left to the replay by the call and the talk after it, when it is shown again", () => {
    for (const [result, aftermath] of hear([
      ["result", 5],
      ["aftermath", 6],
    ])) {
      expect(result.lines.length).toBeGreaterThan(0);
      expect(result.lines.map(({ text }) => text).join(" ")).not.toMatch(
        /miss(es|ed)\b(?! it)|corner|knees|outside|inside|\blow\b|high|in there|good|the call|dirt/i,
      );
      expect(aftermath.lines).toEqual([]);
    }
  });

  it("gets a word after the call when there is no replay, and nobody speaks of one", () => {
    const moments: Parameters<typeof hear>[0] = [
      ["result", 5],
      ["aftermath", 6],
    ];
    const said = hear(moments, { shownAgain: false }).flat();
    const lines = said.flatMap(({ lines }) => lines.filter(isListed));
    expect(lines.length).toBeGreaterThan(0);
    for (const { text } of lines) {
      expect(text).not.toMatch(TELLS);
      expect(text).not.toMatch(/again|look at|another look|here it is|watch|slow/i);
    }
  });

  it("is talked about as usual when the words for the replay are not on the device", () => {
    const said = hear([["aftermath", 6]], { recordings: recordedBy() }).flat();
    expect(said.some(({ lines }) => lines.length > 0)).toBe(true);
  });

  it("makes sense with only Walt recorded", () => {
    const who = "play_by_play";
    const replays = hear(REPLAY, { recordings: recordedBy(who) }).flat();
    const talked = replays.filter(({ lines }) => lines.length > 0);
    expect(talked.length).toBeGreaterThan(replays.length * 0.8);
    for (const said of talked) {
      const { request, lines } = said;
      fits(said);
      expect(lines[0].reply).toBeFalsy();
      for (const { speaker, text } of lines) {
        expect(speaker).toBe(who);
        // Nobody else has said anything to refer to.
        expect(text).not.toMatch(/^You |us both/);
      }
      if (request.beat === "verdict") agreesWithPicture(lines, request.close!, strikeout);
    }
  });

  it("keeps quiet, and the calls going, in a recorded game without these sentences", () => {
    for (const [result, ...replay] of hear([["result", 5], ...REPLAY], {
      recordings: recordedBy(),
    })) {
      expect(result.lines.length).toBeGreaterThan(0);
      expect(replay.flatMap(({ lines }) => lines)).toEqual([]);
    }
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
