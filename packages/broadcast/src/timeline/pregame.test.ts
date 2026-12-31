import type { PlayEvent, State } from "@feat/gameplay/context/index";
import { umpiresForSeed } from "@feat/gameplay/umpires/assignUmpires";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";

import { ActorDraft } from "./actorDraft";
import type { PlayScript } from "./playScript";
import { buildPregame, isUntouched, RUNDOWN } from "./pregame";

/* What makes the movements of a finished script look right has tests of its own, and takes most of
 * the time. Together they are in `pregame.integration.test.ts`. */
vi.mock("./openGloves", (): typeof import("./openGloves") => ({
  openGloves: vi.fn(),
  openTo: vi.fn(),
}));
vi.mock("./comesDown", async (importActual) => ({
  ...(await importActual<typeof import("./comesDown")>()),
  comesDown: vi.fn(),
}));
vi.mock("./waiting", async (importActual) => ({
  ...(await importActual<typeof import("./waiting")>()),
  fillWaits: vi.fn<typeof import("./waiting").fillWaits>((track) => track),
}));
vi.mock("./clearMats", async (importActual) => ({
  ...(await importActual<typeof import("./clearMats")>()),
  clearMats: vi.fn(() => 0),
}));
vi.mock("./keepApart", async (importActual) => ({
  ...(await importActual<typeof import("./keepApart")>()),
  keepApart: vi.fn(),
}));

beforeAll(() => {
  vi.spyOn(ActorDraft.prototype, "handsMeet").mockImplementation(
    (from, until) => (from + until) / 2,
  );
});
afterAll(() => {
  vi.restoreAllMocks();
});

/** A game in which nothing has happened. Its name deals the small differences. */
const untouched: State = { ...makeMatchupState(), gameInstanceId: "game-1" };
const sessionFor = (before: State): PlayEvent => ({
  kind: "session",
  seq: 0,
  before,
  after: before,
  inning: before.inning,
  battingTeam: before.atBat,
});
const built = new Map<string, PlayScript>();
/** The pregame of a game, built once for all the tests, so don't change anything in it. */
const pregame = (
  before: State,
  options: Parameters<typeof buildPregame>[1] = { pacing: "realistic" },
): PlayScript => {
  const name = `${before.gameInstanceId} ${JSON.stringify(options)}`;
  const script = built.get(name) ?? buildPregame(sessionFor(before), options);
  built.set(name, script);
  return script;
};

/** The part in which the home side has taken the field, with a clock of its own. */
const onTheField = (script: PlayScript): PlayScript => script.acts!.at(-1)!.script;

describe("the pregame", () => {
  it.each(["realistic", "brisk", "fast"] as const)("keeps to its rundown at %s", (pacing) => {
    const script = pregame(untouched, { pacing });
    expect(script.duration).toBeCloseTo(RUNDOWN[pacing].ready, 1);
    expect(script.cues.some(({ kind }) => kind === "reveal")).toBe(false);
    expect(script.boards!.at(-1)!.board).toBeNull();
    for (const list of [script.boards!, script.shots]) {
      const times = list.map(({ t }) => t);
      expect(times).toEqual([...times].sort((a, b) => a - b));
      expect(times.at(-1)).toBeLessThan(script.duration);
    }
    // Nobody can follow a picture that is gone at once.
    const cuts = script.shots.map(({ t }, i) => (script.shots[i + 1]?.t ?? Infinity) - t);
    expect(Math.min(...cuts)).toBeGreaterThan(2);
  });

  it("wastes nobody's time on a reading that cannot be heard, or on graphics a seat does not have", () => {
    const length = (options: object) =>
      pregame(untouched, { pacing: "realistic", ...options }).duration;
    expect(length({ read: false })).toBeCloseTo(RUNDOWN.unread.ready, 1);
    expect(length({ fromStands: true })).toBeCloseTo(RUNDOWN.seat.ready, 1);
    expect(length({ fromStands: true, pacing: "brisk" })).toBeCloseTo(RUNDOWN.seat.ready, 1);
    expect(length({ fromStands: true, pacing: "fast" })).toBeCloseTo(RUNDOWN.fast.ready, 1);
  });

  it("gives every three hitters their turn on the screen, whoever reads them", () => {
    for (const pacing of ["realistic", "brisk"] as const)
      for (const read of [true, false]) {
        const { boards } = pregame(untouched, { pacing, read });
        const turns = boards!.flatMap(({ t, board }, i) =>
          board?.kind === "lineup" ? [boards![i + 1].t - t] : [],
        );
        expect(turns).toHaveLength(6);
        expect(Math.min(...turns)).toBeGreaterThan(2.5);
      }
  });

  it("names the plate umpire once, after the lineups, for as long as it takes to read", () => {
    const { before, ...rest } = sessionFor(untouched);
    const state = { ...before, umpires: umpiresForSeed("abc") };
    const lengths = (options: object, umpires: object = state) => {
      const event = { ...rest, before: { ...before, ...umpires } } as PlayEvent;
      const { boards } = buildPregame(event, { pacing: "realistic", ...options });
      return boards!.flatMap(({ t, board }, i) =>
        board?.kind === "umpire" ? [boards![i + 1].t - t] : [],
      );
    };
    for (const options of [{}, { pacing: "brisk" }, { read: false }]) {
      const [seconds, ...more] = lengths(options);
      expect(seconds).toBeGreaterThan(2.5);
      expect(more).toEqual([]);
    }
    expect(lengths({ pacing: "fast" })).toEqual([]);
    expect(lengths({ fromStands: true })).toEqual([]);
    expect(lengths({}, { umpires: undefined })).toEqual([]);
  });

  it("knows who works where, and gives the same umpire the same body at every base", () => {
    const { before, ...rest } = sessionFor(untouched);
    const crew = umpiresForSeed("abc");
    const bodies = (umpires: State["umpires"]) => {
      const event = { ...rest, before: { ...before, umpires } } as PlayEvent;
      const { actors } = onTheField(buildPregame(event, { pacing: "brisk" }));
      const working = actors.filter(({ role }) => role.startsWith("ump_"));
      return Object.fromEntries(working.map((one) => [one.playerId, one.physique]));
    };
    const tonight = bodies(crew);
    const { plate, first, second, third } = crew;
    expect(Object.keys(tonight).sort()).toEqual(
      [plate, first, second, third].map(({ id }) => id).sort(),
    );
    expect(bodies({ plate: first, first: second, second: third, third: plate })).toEqual(tonight);
  });

  it("shows the pitcher getting loose the whole time", () => {
    const script = pregame(untouched);
    const { spareBalls, duration } = onTheField(script);
    const thrown = spareBalls.flat().filter(({ kind }) => kind === "flight");
    expect(thrown.length).toBeGreaterThan(12);
    expect(Math.max(...thrown.map(({ t1 }) => t1))).toBeGreaterThan(duration - 20);
  });

  it("opens on both teams loosening up, except at Fast, and takes no longer for it on the air", () => {
    for (const pacing of ["realistic", "brisk"] as const) {
      const script = pregame(untouched, { pacing });
      const [loosening, field] = script.acts!;
      expect(loosening.from).toBe(0);
      expect(field.from).toBe(RUNDOWN[pacing].starters);
      const did = loosening.script.actors.flatMap(({ segments }) => segments);
      const motions = new Set(did.map(({ motion }) => motion));
      for (const motion of ["warmup_throw", "idle_stretch", "run"])
        expect(motions).toContain(motion);
      expect(script.duration).toBeCloseTo(RUNDOWN[pacing].ready, 1);
      // The infield is left to others until the home side takes it.
      expect(loosening.script.actors.some(({ role }) => role === "P")).toBe(false);
    }
    expect(pregame(untouched, { pacing: "fast" }).acts).toBeUndefined();
  });

  it("shows each camera and plays each sound once, on the clock of the whole", () => {
    const script = pregame(untouched);
    const [loosening, field] = script.acts!;
    expect(script.shots).toHaveLength(loosening.script.shots.length + field.script.shots.length);
    const catches = ({ cues }: PlayScript) =>
      cues.flatMap((cue) => (cue.kind === "sound" ? [cue.t] : []));
    const early = catches(loosening.script);
    const late = catches(field.script).map((t) => t + field.from);
    expect(early.length).toBeGreaterThan(2);
    expect(catches(script)).toEqual([...early, ...late].sort((a, b) => a - b));
    expect(script.shots.find(({ t }) => t >= field.from)).toMatchObject({ subject: "P" });
  });

  it("is only for a game in which nothing has happened", () => {
    const before = untouched;
    const changed: Partial<State>[] = [
      { balls: 1 },
      { inning: 2 },
      { atBat: 1 },
      { pitcherPitchCount: [0, 1] },
      { gameOver: true },
    ];
    expect(isUntouched(before)).toBe(true);
    for (const patch of changed) expect(isUntouched({ ...before, ...patch })).toBe(false);
  });
});
