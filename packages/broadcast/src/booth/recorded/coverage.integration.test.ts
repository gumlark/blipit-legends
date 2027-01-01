import { SPONSORS } from "@blipit/scene3d/timeline/commercials";
import { repositoryPath } from "@blipit/testing/paths";
import { CITIES, LAST_NAMES, NICKNAMES } from "@feat/customTeams/generation/nameConstants";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { makeNamedMatchup } from "../testing/transcript";
import type { Announcer, BoothRequest } from "../types";
import { BANTER } from "../writer/banter/index";
import { commercialLines } from "../writer/commercials";
import { createCommentaryWriter } from "../writer/index";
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

/** The recordings that ship. Whole games are in the two files beside this one. */
const FOLDER = `${repositoryPath("public/broadcast/booth")}/`;
const STARTER_BYTES = 5_000_000;
// The owner approved the larger originals pack in #974. See BMAD backlog-decisions.md.
const ORIGINAL_BYTES = 45_000_000;
const EXTRA_BYTES = 36_000_000;

let library: ClipLibrary;
beforeAll(async () => {
  vi.stubGlobal("fetch", async () => new Response(readFileSync(`${FOLDER}manifest.json`)));
  library = createClipLibrary("/");
  await library.ready();
});
afterAll(() => void vi.unstubAllGlobals());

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
  // A game can begin offline with these files and their own list. The full one comes after them.
  const metadata = statSync(FOLDER + "starter.json").size;
  const common = bytes(listed.filter((name) => !library.isName("/" + name)));
  expect(common + metadata, "common MP3s and their list").toBeLessThan(STARTER_BYTES);
  expect(
    bytes(files.filter((name) => !optional.has(name))),
    "original pack and manifest",
  ).toBeLessThan(ORIGINAL_BYTES);
  expect(bytes([...optional]), "alternate MP3s only").toBeLessThan(EXTRA_BYTES);
});

it("lists exactly the common lines for the starter", () => {
  const read = (name: string) =>
    JSON.parse(readFileSync(FOLDER + name, "utf8")) as RecordedManifest;
  const { styles, clips, names = [] } = read("manifest.json");
  const rare = new Set(names);
  const common = (calls: Record<string, string>) =>
    Object.fromEntries(Object.entries(calls).filter(([, stem]) => !rare.has(stem)));
  // The installed packs supply both lists, including additions from new recordings.
  expect(read("starter.json")).toEqual({
    styles,
    clips: { play_by_play: common(clips.play_by_play), color: common(clips.color) },
  });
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

it("has every reply about the thermos in extra innings and the cracked home run call", () => {
  for (const id of ["thermos_enough", "re_homerun_voice_crack"]) {
    const exchange = BANTER.find((e) => e.id === id)!;
    for (const { speaker, text } of exchange.lines) {
      expect(library.find(speaker, text), text).toHaveLength(1);
    }
  }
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

it("has a call for every catch, before anybody knows what the runner does", () => {
  const initial = makeNamedMatchup(1);
  const pitch = playGame(1, initial).events.find((event) => event.kind === "pitch")!;
  const say = (
    contact: PitchEvent["contact"],
    ball: BoothRequest["ball"],
    tagging: BoothRequest["tagging"],
    outs: number,
  ) => {
    const writer = createCommentaryWriter(undefined, library);
    const before = { ...pitch.before, outs };
    writer.reset(before);
    const event = { ...(pitch as PitchEvent), before, contact, outcome: "in_play" as const };
    const style = "television" as const;
    const request = { beat: "caught" as const, event, presented: before, available: 3, style };
    return writer.write({ ...request, significance: 0.3, ball, tagging });
  };
  const silent: string[] = [];
  for (const contact of ["pop_up", "line_drive", "deep_fly", "medium_fly"] as const)
    for (const fielder of ["P", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"] as const)
      for (const tagging of [undefined, "home", "next"] as const)
        for (const outs of [0, 1]) {
          const lines = say(contact, { toward: "center", fielder }, tagging, outs);
          if (!lines.length || !lines.every(({ clips }) => clips))
            silent.push(`${contact} to ${fielder}, ${tagging ?? "nobody"} going, ${outs} out`);
        }
  expect(silent).toEqual([]);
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
