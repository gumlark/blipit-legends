import { SPONSORS } from "@blipit/scene3d/timeline/commercials";
import { repositoryPath } from "@blipit/testing/paths";
import { CITIES, LAST_NAMES, NICKNAMES } from "@feat/customTeams/generation/nameConstants";
import { DEFAULT_MANAGER_DECISION_VALUES } from "@feat/gameplay/context/managerDecisionValues";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { airGame, makeNamedMatchup, RUN_WORDS } from "../testing/transcript";
import type { Announcer } from "../types";
import { BANTER } from "../writer/banter/index";
import { commercialLines } from "../writer/commercials";
import {
  BEHIND_THE_RUN,
  MOVED_OVER,
  OUT_BEHIND_THE_RUN,
  RUNNER_OUT_ON_FLY,
  TAG_UP_REACTION,
  TAGGED_UP,
} from "../writer/phrases/advances";
import {
  BACK_AT_THE_PARK,
  PINCH_RUNNER,
  PINCH_RUNNER_COLOR,
  SIGN_OFF_COLOR,
} from "../writer/phrases/breaks";
import { CLOSE_PITCH_SENTENCES } from "../writer/phrases/closePitches";
import { WELCOME, WELCOME_REPLY } from "../writer/phrases/opening";
import { LAST_OUT, RESULT } from "../writer/phrases/results";
import type { ClipLibrary, RecordedManifest } from "./library";
import { createClipLibrary } from "./library";
import { NAMES_TO_RECORD } from "./namesToRecord";

/** The recordings that ship, over whole games with the timing of the 3D view. */
const FOLDER = `${repositoryPath("public/broadcast/booth")}/`;
const STARTER_BYTES = 5_000_000;
const ORIGINAL_BYTES = 38_000_000;
const EXTRA_BYTES = 36_000_000;
/** Share of the calls that may be lost for want of a recording. */
const SILENT = 0.03;

let library: ClipLibrary;
beforeAll(async () => {
  vi.stubGlobal("fetch", async () => new Response(readFileSync(`${FOLDER}manifest.json`)));
  library = createClipLibrary("/");
  await library.ready();
});
afterAll(() => void vi.unstubAllGlobals());

const walts = <T extends { speaker: string }>(lines: T[]) =>
  lines.filter((line) => line.speaker === "play_by_play");

it("ships every file on the list, and nothing else, within the size agreed for it", () => {
  const listed = library.all().map((url) => url.slice(1));
  expect(listed.length).toBeGreaterThan(400);
  expect(listed.filter((name) => !existsSync(FOLDER + name))).toEqual([]);
  const files = readdirSync(FOLDER);
  expect(files.filter((name) => name.endsWith(".mp3") && !listed.includes(name))).toEqual([]);
  const bytes = (names: string[]) =>
    names.reduce((sum, name) => sum + statSync(FOLDER + name).size, 0);
  const manifest = JSON.parse(readFileSync(FOLDER + "manifest.json", "utf8")) as RecordedManifest;
  const optional = new Set<string>();
  for (const who of ["play_by_play", "color"] as const) {
    for (const [key, stems] of Object.entries(manifest.alternates?.[who] ?? {})) {
      const original = manifest.clips[who][key];
      expect(original, key).toBeTruthy();
      expect(stems.length, key).toBeLessThanOrEqual(2);
      expect(library.alternates?.("/" + original + ".mp3"), key).toEqual(
        stems.map((stem) => "/" + stem + ".mp3"),
      );
      for (const stem of stems) optional.add(stem + ".mp3");
    }
  }
  expect([...optional].every((name) => library.isName("/" + name))).toBe(true);
  // Include the whole, uncompressed manifest even when the optional audio stays online.
  const metadata = statSync(FOLDER + "manifest.json").size;
  const common = bytes(listed.filter((name) => !library.isName("/" + name)));
  expect(common + metadata, "common MP3s and manifest").toBeLessThan(STARTER_BYTES);
  expect(
    bytes(files.filter((name) => !optional.has(name))),
    "original pack and manifest",
  ).toBeLessThan(ORIGINAL_BYTES);
  expect(bytes([...optional]), "alternate MP3s only").toBeLessThan(EXTRA_BYTES);
});

it("keeps the slate out of the booth and each take on just one line", () => {
  const manifest = JSON.parse(readFileSync(FOLDER + "manifest.json", "utf8")) as RecordedManifest;
  const stems = Object.values(manifest.clips).flatMap((calls) => Object.values(calls));
  for (const who of ["play_by_play", "color"] as const) {
    for (const guard of [
      "The pitcher takes a look around.",
      "You can see it from here.",
      "We'll take a moment.",
    ])
      expect(library.find(who, guard)).toBeNull();
    stems.push(...Object.values(manifest.alternates?.[who] ?? {}).flat());
  }
  expect(new Set(stems).size).toBe(stems.length);
  expect(stems.length).toBe(library.all().length);
});

it("has both sides of the recorded greetings, catcher stories and farewell", () => {
  const whole = (speaker: Announcer, text: string) => {
    const clips = library.find(speaker, text);
    expect(clips, text).toHaveLength(1);
    expect(library.alternates?.(clips![0]).length, text).toBeGreaterThan(0);
  };
  const greeting = WELCOME.find((line) => line.startsWith("{ifRecorded}Welcome to the ballpark."))!;
  whole("play_by_play", greeting.replace("{ifRecorded}", ""));
  whole("color", WELCOME_REPLY.find((line) => line.includes("still duck"))!);
  for (const id of ["catcher_target", "catcher_knuckleball"]) {
    const exchange = BANTER.find((e) => e.id === id)!;
    for (const { speaker, text } of exchange.lines) whole(speaker, text);
  }
  whole("color", SIGN_OFF_COLOR[0]);
  whole("play_by_play", BACK_AT_THE_PARK);
});

it("knows the teams and cities that the game makes up, and tells who leads and who won", () => {
  const says = (text: string) => library.find("play_by_play", text) !== null;
  const lines = [
    ...NICKNAMES.flatMap((name) =>
      ["lead it", "win it", "are coming to bat"].map((does) => `The ${name} ${does}.`),
    ),
    ...[...CITIES, "St. Louis", "New York"].map((city) => `It's baseball in ${city}.`),
  ];
  expect(lines.filter((text) => !says(text))).toEqual([]);
});

it("has a call for a pinch runner at every base, and an answer to it", () => {
  const says = (by: Announcer, bank: readonly string[], base: string) =>
    bank
      .map((line) => line.replace(/\{if\w+\}/g, "").replace("{atBase}", base))
      .filter((line) => !line.includes("{")) // What names a player or a team is not recorded.
      .filter((line) => library.find(by, line) === null);
  for (const base of ["first", "second", "third"])
    expect(says("play_by_play", PINCH_RUNNER, base)).toEqual([]);
  expect(says("color", PINCH_RUNNER_COLOR, "")).toEqual([]);
});

it("can tell what every runner did with an out, whoever he is", () => {
  const banks = {
    ...Object.fromEntries(Object.entries(TAGGED_UP).map(([to, bank]) => [`tag ${to}`, bank])),
    ...Object.fromEntries(Object.entries(MOVED_OVER).map(([to, bank]) => [`over ${to}`, bank])),
    ...Object.fromEntries(Object.entries(BEHIND_THE_RUN).map(([to, bank]) => [`run ${to}`, bank])),
    ...RUNNER_OUT_ON_FLY,
    behindTheRun: OUT_BEHIND_THE_RUN,
  };
  const isRecorded = (line: string) => library.find("play_by_play", line) !== null;
  const silent = Object.entries(banks).filter(([, bank]) => !bank.some(isRecorded));
  expect(silent.map(([play]) => play)).toEqual([]);
  expect(TAG_UP_REACTION.some((line) => library.find("color", line) !== null)).toBe(true);
});

/** Gumlark, 2026-12-23: "sounds cut off", and "Sounded like a bad robot". */
it("leaves out two bad takes until they are recorded again, and still calls those plays", () => {
  const files = readdirSync(FOLDER);
  for (const take of ["d9fc8efaa4f8.mp3", "12b17b3274ac.mp3"]) {
    expect(files).not.toContain(take);
    expect(library.all()).not.toContain(`/${take}`);
  }
  const isRecorded = (line: string) => library.find("play_by_play", line) !== null;
  expect(LAST_OUT.retired.filter(isRecorded).length).toBeGreaterThan(2);
  const single = RESULT.single
    .map((line) => line.replace(/\{if\w+\}/g, "").replace("{toward}", "to center field"))
    .filter((line) => !line.includes("{"));
  expect(single.filter(isRecorded).length).toBeGreaterThan(2);
});

it("has all that either of them says about a close pitch", () => {
  for (const who of ["play_by_play", "color"] as const) {
    const said = CLOSE_PITCH_SENTENCES[who].map(({ text }) => text);
    expect(said.length).toBeGreaterThan(30);
    expect(said.filter((text) => library.find(who, text) === null)).toEqual([]);
  }
});

it("has every commercial, each line in one piece, fetched only by the games that have it", () => {
  const lines = SPONSORS.flatMap(commercialLines);
  const files = lines.map(({ speaker, text }) => library.find(speaker, text) ?? []);
  expect(lines.filter((_, i) => files[i].length !== 1)).toEqual([]);
  expect(files.flat().filter((url) => !library.isName(url))).toEqual([]);
});

const RECORDED_NAMES = LAST_NAMES.filter((name) => !NAMES_TO_RECORD.includes(name));

it("knows the last names that the game gives its players, but for those on the list", () => {
  const says = (text: string) => library.find("play_by_play", text) !== null;
  const unknown = LAST_NAMES.filter(
    (name) => ![`Here's ${name}.`, `${name} is next.`, `Here comes ${name}.`].some(says),
  );
  // Fails both ways: for a name nobody has recorded, and for one that has its recordings by now.
  expect(unknown).toEqual(NAMES_TO_RECORD);
});

it("can call hits, homers, outs and a man on base by name, for every recorded name", () => {
  const says = (text: string) => library.find("play_by_play", text) !== null;
  const calls: ((name: string) => string[])[] = [
    (name) => [
      `That's a base hit for ${name}.`,
      `A single for ${name}.`,
      `${name} is on with a base hit.`,
    ],
    (name) =>
      ["goes down on strikes", "strikes out", "is out on strikes"].map((how) => `${name} ${how}.`),
    (name) => [`${name} is aboard.`],
    (name) => [`Home run, ${name}!`],
    (name) => [`Double for ${name}!`, `A two-base hit for ${name}!`],
    (name) => [`The throw gets ${name} at first.`],
    (name) => [`${name} is retired.`],
  ];
  const unknown = calls.flatMap((ways) =>
    RECORDED_NAMES.filter((name) => !ways(name).some(says)).map((name) => ways(name)[0]),
  );
  // No good take yet. Those plays are called without the name.
  const missing = (by: RegExp) => unknown.filter((text) => by.test(text));
  expect(missing(/base hit|strikes|aboard/)).toEqual([
    "Xiong goes down on strikes.",
    "Xiong is aboard.",
  ]);
  expect(unknown.length / (calls.length * RECORDED_NAMES.length)).toBeLessThan(0.08);
  // A game fetches the names of its own players only, so the others must be known as names.
  const files = RECORDED_NAMES.flatMap((name) =>
    calls.flatMap((ways) => ways(name).flatMap((t) => library.find("play_by_play", t) ?? [])),
  );
  expect(files.filter((url) => !library.isName(url))).toEqual([]);
});

it(
  "names a hitter it knows in a good part of the hits, walks and outs",
  { timeout: 300_000 },
  () => {
    const beats = [4, 5, 6, 7, 8, 9].flatMap((seed) => {
      const initial = makeNamedMatchup(seed);
      const known = (id: string) =>
        initial.playerOverrides.some((team) =>
          RECORDED_NAMES.some((name) => team?.[id]?.nickname?.endsWith(` ${name}`)),
        );
      return airGame(playGame(seed, initial).events, initial, { library }).filter(
        ({ event }) => event.kind === "pitch" && known(event.batterId),
      );
    });
    const share = (results: RegExp) => {
      const calls = beats.filter(
        ({ beat, event, lines }) =>
          beat === "result" &&
          event.kind === "pitch" &&
          results.test(event.result ?? "") &&
          walts(lines).length > 0,
      );
      const named = calls.filter(({ lines }) =>
        walts(lines).some(({ text }) => RECORDED_NAMES.some((name) => text.includes(name))),
      );
      return named.length / calls.length;
    };
    // Without the calls by name these are about 0.2 and 0.05.
    expect(share(/^(single|walk)$/)).toBeGreaterThan(0.22);
    expect(share(/^strikeout$/)).toBeGreaterThan(0.15);
    expect(share(/^(homerun|double)$/)).toBeGreaterThan(0.25);
    expect(share(/^(ground|fly|pop)_out$/)).toBeGreaterThan(0.1);
  },
);

it(
  "says who comes to bat when nobody has recorded his name, at every position",
  { timeout: 300_000 },
  () => {
    const [name] = NAMES_TO_RECORD;
    for (const style of ["television", "radio"] as const) {
      const visits = [1, 2, 3, 4].flatMap((seed) => {
        const matchup = makeNamedMatchup(seed);
        const renamed = matchup.playerOverrides.map((team) =>
          Object.fromEntries(
            Object.entries(team).map(([id, player]) => [
              id,
              { ...player, nickname: player.nickname?.replace(/\S+$/, name) },
            ]),
          ),
        );
        const initial = { ...matchup, playerOverrides: renamed as typeof matchup.playerOverrides };
        const announced = new Set<string>();
        return airGame(playGame(seed, initial).events, initial, { style, library }).flatMap(
          ({ beat, event, lines }) => {
            const { before, after } = event;
            // A pinch-hitter has been announced by then, without a position.
            if (event.kind === "pinch_hitter")
              announced.add(after.lineupOrder[after.atBat][after.batterIndex[after.atBat]]);
            if (beat !== "matchup") return [];
            const id = before.lineupOrder[before.atBat][before.batterIndex[before.atBat]];
            if (announced.has(id)) return [];
            const text = walts(lines).map((line) => line.text);
            const position = before.playerOverrides[before.atBat][id]?.position ?? "";
            return [{ position, text: text.join(" ") }];
          },
        );
      });
      expect(visits.filter(({ text }) => text.includes(name))).toEqual([]);
      const POSITION = /fielder|baseman|shortstop|catcher|designated hitter/;
      for (const position of ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"]) {
        const his = visits.filter((visit) => visit.position === position);
        expect(his.length, position).toBeGreaterThan(5);
        const told = his.filter(({ text }) => POSITION.test(text)).length / his.length;
        expect(told, `${style}, ${position}`).toBeGreaterThan(0.65);
      }
      const silent = visits.filter(({ text }) => !text).length;
      expect(silent / visits.length, style).toBeLessThan(0.05);
    }
  },
);

it(
  "tells who leads at the breaks, also when the score is not recorded",
  { timeout: 300_000 },
  () => {
    const breaks = [3, 4, 5, 6].flatMap((seed) => {
      const initial = makeNamedMatchup(seed);
      const { events } = playGame(seed, initial);
      return airGame(events, initial, { style: "television", pacing: "realistic", library }).filter(
        ({ beat, lines }) => beat === "half_break" && walts(lines).length > 0,
      );
    });
    expect(breaks.length).toBeGreaterThan(30);
    const texts = breaks.map(({ lines }) => lines.map(({ text }) => text).join(" "));
    expect(texts.filter((text) => /coming to bat|is next|Here/.test(text)).length).toBeGreaterThan(
      10,
    );

    const nameless = breaks.filter(({ event, lines }) => {
      const [away, home] = event.before.score;
      return (
        away !== home &&
        lines.some(({ text }) => /And that's the (middle|end) of the \w+\.$/.test(text))
      );
    });
    expect(nameless.map(({ event }) => event.before.score)).toEqual([]);
  },
);

describe.each([
  ["television", "realistic"],
  ["television", "fast"],
  ["radio", "brisk"],
] as const)("the recorded booth on %s, at the %s pace", (style, pacing) => {
  const play = async (recorded: boolean) => {
    const beats: ReturnType<typeof airGame> = [];
    for (const seed of [1, 2, 3]) {
      await takeTurn();
      const initial = makeNamedMatchup(seed);
      const { events } = playGame(seed, initial, DEFAULT_MANAGER_DECISION_VALUES);
      beats.push(...airGame(events, initial, { style, pacing, ...(recorded ? { library } : {}) }));
    }
    return beats;
  };

  it(
    "has something to say whenever it matters, all of it recorded",
    { timeout: 300_000 },
    async () => {
      const wanted = await play(false);
      const spoken = await play(true);
      expect(spoken.flatMap(({ lines }) => lines).filter(({ clips }) => !clips)).toEqual([]);

      const calls = (beats: typeof spoken) =>
        beats.filter(({ beat, lines }) => beat === "result" && walts(lines).length > 0).length;
      // On television some pitches pass without a word, and not the same ones in both games.
      expect(calls(spoken) / calls(wanted)).toBeGreaterThan(1 - SILENT);

      const matters = spoken.filter(
        ({ beat }, i) => (beat === "result" || beat === "final") && walts(wanted[i].lines).length,
      );
      const silent = matters.filter(({ lines }) => !walts(lines).length);
      const kindOf = ({ event }: (typeof silent)[number]) =>
        event.kind === "pitch" ? `${event.result ?? event.outcome}, ${event.runs} in` : event.kind;
      // A play that ends an at-bat, a run, a move by a manager: never without a word.
      const big = silent.filter(({ event }) => event.kind !== "pitch" || event.result);
      expect(big.map(kindOf)).toEqual([]);

      const runs = matters.filter(
        ({ beat, event }) => beat === "result" && event.kind === "pitch" && event.runs > 0,
      );
      expect(runs.length).toBeGreaterThan(10);
      const words = runs.map(({ lines }) => lines.map(({ text }) => text).join(" "));
      const tellsOfRuns = /ball game|sacrifice fly|good for (two|three)/i;
      expect(words.filter((t) => !RUN_WORDS.test(t) && !tellsOfRuns.test(t))).toEqual([]);
    },
  );
});
