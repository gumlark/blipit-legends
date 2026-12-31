import type { PlayEvent } from "@feat/gameplay/context/index";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import { breakdownClip } from "../../closePitch/breakdown";
import { boothRequests } from "../../hooks/boothRequests";
import { buildPlayScript } from "../../timeline/buildScript";
import type { Stage } from "../../timeline/stage";
import { stageAfter } from "../../timeline/stage";
import type { ClipLibrary } from "../recorded/library";
import type { Announcer, BoothLine, BoothRequest } from "../types";
import type { Said } from "./closeWords.testHelper";
import {
  agreesWithLook,
  agreesWithPicture,
  fits,
  isListed,
  LISTED,
  TELLS,
} from "./closeWords.testHelper";
import { createCommentaryWriter } from "./index";

const SEEDS = [1, 2, 3];
/** Each game twice: as television, with the replays, and as radio, which has none. */
let shown: Said[][];
let heard: Said[][];
let requests: { tv: BoothRequest[]; radio: BoothRequest[] }[];

const requestsOf = (events: PlayEvent[]) => {
  const tv: BoothRequest[] = [];
  const radio: BoothRequest[] = [];
  let stage: Stage | null = null;
  for (const event of events) {
    const script = buildPlayScript(event, { stage, pacing: "realistic" });
    stage = stageAfter(script);
    const breakdown = breakdownClip(script, "realistic");
    tv.push(...boothRequests(script, { style: "television", rate: 1, breakdown }));
    radio.push(...boothRequests(script, { style: "radio", rate: 1 }));
  }
  return { tv, radio };
};

/** The words follow from the game's id, which is made up anew each time. These stay the same. */
const broadcast = (run: BoothRequest[], game: number, recordings?: ClipLibrary): Said[] => {
  const writer = createCommentaryWriter(undefined, recordings);
  writer.reset({ ...run[0].event.before, gameInstanceId: `game-${game}` });
  return run.map((request) => ({ request, lines: writer.write(request) }));
};

beforeAll(async () => {
  requests = [];
  for (const seed of SEEDS) requests.push(requestsOf(await playEngineGame(seed)));
  shown = requests.map(({ tv }, i) => broadcast(tv, SEEDS[i]));
  heard = requests.map(({ radio }, i) => broadcast(radio, SEEDS[i]));
}, 300_000);

const onClosePitches = (game: Said[]) =>
  game.filter(({ request }) => request.beat === "breakdown" || request.beat === "verdict");
const listed = (game: Said[]) => game.flatMap(({ lines }) => lines.filter(isListed));

describe("close pitches over whole games", () => {
  it("shows some again, and talks over nearly all of them", () => {
    for (const game of shown) {
      const beats = onClosePitches(game);
      expect(beats.length).toBeGreaterThan(8);
      expect(beats.filter(({ lines }) => lines.length).length / beats.length).toBeGreaterThan(0.9);
    }
  });

  it("does not tell what the pitch was before the picture does", () => {
    for (const { request, lines } of [...shown, ...heard].flat()) {
      if (request.beat === "verdict") continue;
      for (const line of lines.filter(isListed)) {
        expect(line.text).not.toMatch(TELLS);
        agreesWithLook(line, request.close!);
      }
    }
  });

  it("agrees with the picture, the umpire and what they thought themselves", () => {
    for (const { request, lines } of shown.flat())
      if (request.beat === "verdict")
        agreesWithPicture(lines, request.close!, request.event as PitchEvent);
  });

  it("fits the time there is, and answers only what was said", () => {
    for (const said of shown.flatMap(onClosePitches)) {
      fits(said);
      said.lines.forEach((line, i) => expect(!!line.reply).toBe(i > 0));
    }
  });

  it("leaves the pitch to the replay when it is shown again", () => {
    const again = shown.flat().filter(({ request }) => request.close && request.shownAgain);
    expect(again.length).toBeGreaterThan(30);
    for (const { request, lines } of again) {
      if (request.beat === "aftermath") expect(lines).toEqual([]);
      if (request.beat === "result")
        expect(lines.map(({ text }) => text).join(" ")).not.toMatch(
          /miss(es|ed)\b(?! it)|corner|knees|outside|inside|\blow\b|high|in there|good|the call|dirt/i,
        );
    }
  });

  it("talks about the play as usual when the words for the replay are not on the device", () => {
    const lacking = {
      covers: () => true,
      find: (who: Announcer, text: string) => (LISTED[who].has(text) ? null : ["clip"]),
    } as unknown as ClipLibrary;
    const said = requests
      .flatMap(({ tv }, i) => broadcast(tv, SEEDS[i], lacking))
      .filter(({ request: r }) => r.beat === "aftermath" && r.close && r.shownAgain);
    expect(said.some(({ lines }) => lines.length > 0)).toBe(true);
  });

  it("never speaks of a replay or a picture where there is none", () => {
    for (const { request, lines } of heard.flat()) {
      expect(["breakdown", "verdict"]).not.toContain(request.beat);
      for (const { text } of lines.filter(isListed))
        expect(text).not.toMatch(/again|look at|another look|here it is|watch|slow/i);
    }
  });

  it("has a word on a good part of the others, not on most of them", () => {
    const close = [...shown, ...heard]
      .flat()
      .filter(({ request: r }) => r.beat === "result" && r.close && !r.shownAgain);
    const share = close.filter(({ lines }) => lines.some(isListed)).length / close.length;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.45);
  });

  it("seldom says the same thing twice in a game", () => {
    for (const game of [...shown, ...heard]) {
      const texts = listed(game).map(({ speaker, text }) => `${speaker}: ${text}`);
      // The longest of these games has 75 of these sentences, and about a quarter come twice.
      expect(new Set(texts).size / texts.length).toBeGreaterThan(0.7);
      texts.forEach((text, i) => expect(texts.slice(i + 1, i + 5)).not.toContain(text));
    }
  });

  it("names a place only when the pitch was there", () => {
    const places: [RegExp, (x: number, y: number) => boolean][] = [
      [/down the middle/i, (x, y) => Math.max(Math.abs(x), Math.abs(y)) < 0.5],
      [/just misses/i, (x, y) => Math.max(Math.abs(x), Math.abs(y)) > 1],
      [/got the corner|paints the corner|outside corner/i, (x) => Math.abs(x) > 0.7],
      [/\blow, |at the knees|swings over/i, (_, y) => y < -0.7],
      [/in the dirt/i, (_, y) => y < -2],
      [/too high|up high/i, (_, y) => y > 1],
      [/misses outside|just outside/i, (x) => Math.abs(x) > 1],
    ];
    const met = new Set<RegExp>();
    for (const { request, lines } of [...shown, ...heard].flat()) {
      const { event, beat } = request;
      if (beat !== "result" || event.kind !== "pitch" || !event.recorded) continue;
      const { x, y } = event.recorded.flight.spot;
      for (const { text } of lines)
        for (const [words, isSo] of places)
          if (words.test(text)) {
            met.add(words);
            expect([text, x, y, isSo(x, y)]).toEqual([text, x, y, true]);
          }
    }
    expect(met.size).toBeGreaterThanOrEqual(6);
  });

  it("says the same for the same game", () => {
    expect(broadcast(requests[0].tv, SEEDS[0])).toEqual(shown[0]);
  });

  /** Everything is recorded but the sentences about close pitches, except by `these`. */
  const recordedBy = (...these: Announcer[]): ClipLibrary => ({
    covers: () => true,
    find: (who, text) => (LISTED[who].has(text) && !these.includes(who) ? null : ["x.mp3"]),
    all: () => [],
    isName: () => false,
    list: "",
    ready: async () => {},
    lost: async () => {},
  });

  it("makes sense with only Walt recorded", () => {
    const who = "play_by_play";
    for (const { tv } of requests) {
      const replays = onClosePitches(broadcast(tv, SEEDS[0], recordedBy(who)));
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
        if (request.beat === "verdict")
          agreesWithPicture(lines, request.close!, request.event as PitchEvent);
      }
    }
  });

  it("keeps quiet, and the calls going, in a recorded game without these sentences", () => {
    const game = broadcast(requests[0].tv, SEEDS[0], recordedBy());
    expect(onClosePitches(game).flatMap(({ lines }) => lines)).toEqual([]);
    const calls = game.filter(({ request: r, lines }) => r.beat === "result" && lines.length);
    expect(calls.length).toBeGreaterThan(100);
  });
});

describe("the sentences to record, against real games", () => {
  it("hold everything that is said about a close pitch", () => {
    for (const { lines } of shown.flatMap(onClosePitches))
      for (const line of lines) expect([line.text, isListed(line)]).toEqual([line.text, true]);
  });
});
