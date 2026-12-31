import { distance } from "@blipit/scene3d/field/geometry";
import { sampleActor, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent, State } from "@feat/gameplay/context/index";
import { umpiresForSeed } from "@feat/gameplay/umpires/assignUmpires";
import { describe, expect, it } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";
import { buildPregame, isUntouched, RUNDOWN } from "./pregame";
import { samplePitch } from "./samples.testHelper";
import { stageAfter } from "./stage";

/** A game in which nothing has happened. Its name deals the small differences. */
const untouched = (game: number): State => ({
  ...makeMatchupState(),
  gameInstanceId: `game-${game}`,
});
const games = [1, 2].map(untouched);
const sessionFor = (before: State): PlayEvent => ({
  kind: "session",
  seq: 0,
  before,
  after: before,
  inning: before.inning,
  battingTeam: before.atBat,
});
/** A ball, as the first pitch of that game. */
const firstPitch = (before: State): PlayEvent =>
  samplePitch("ball", { seq: 1, before, after: { ...before, balls: 1 } });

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
    for (const first of games) {
      const script = pregame(first, { pacing });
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
    }
  });

  it("wastes nobody's time on a reading that cannot be heard, or on graphics a seat does not have", () => {
    const first = games[0];
    const length = (options: object) =>
      pregame(first, { pacing: "realistic", ...options }).duration;
    expect(length({ read: false })).toBeCloseTo(RUNDOWN.unread.ready, 1);
    expect(length({ fromStands: true })).toBeCloseTo(RUNDOWN.seat.ready, 1);
    expect(length({ fromStands: true, pacing: "brisk" })).toBeCloseTo(RUNDOWN.seat.ready, 1);
    expect(length({ fromStands: true, pacing: "fast" })).toBeCloseTo(RUNDOWN.fast.ready, 1);
  });

  it("gives every three hitters their turn on the screen, whoever reads them", () => {
    for (const pacing of ["realistic", "brisk"] as const)
      for (const read of [true, false]) {
        const { boards } = pregame(games[0], { pacing, read });
        const turns = boards!.flatMap(({ t, board }, i) =>
          board?.kind === "lineup" ? [boards![i + 1].t - t] : [],
        );
        expect(turns).toHaveLength(6);
        expect(Math.min(...turns)).toBeGreaterThan(2.5);
      }
  });

  it("names the plate umpire once, after the lineups, for as long as it takes to read", () => {
    const { before, ...rest } = sessionFor(games[0]);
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
    const { before, ...rest } = sessionFor(games[0]);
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
    for (const first of games) {
      const script = pregame(first);
      const { spareBalls, duration } = onTheField(script);
      const thrown = spareBalls.flat().filter(({ kind }) => kind === "flight");
      expect(thrown.length).toBeGreaterThan(12);
      expect(Math.max(...thrown.map(({ t1 }) => t1))).toBeGreaterThan(duration - 20);
    }
  });

  it("leads to a first pitch that needs little time", () => {
    for (const first of games) {
      const script = pregame(first);
      const field = onTheField(script);
      const pitch = buildPlayScript(firstPitch(first), {
        stage: stageAfter(field),
        pacing: "realistic",
      });
      const booth = pitch.cues.filter(({ kind }) => kind === "booth");
      expect(booth[0]).toMatchObject({ beat: "matchup" });
      expect(booth[1].t).toBeLessThan(16);
      const mound = pitch.actors.find(({ role }) => role === "P")!;
      const was = field.actors.find(({ role }) => role === "P")!;
      const [a, b] = [sampleRoot(mound, 0).at, sampleRoot(was, field.duration).at];
      expect(distance(a, b)).toBeLessThan(0.3);
    }
  });

  it("opens on both teams loosening up, except at Fast, and takes no longer for it on the air", () => {
    const first = games[0];
    for (const pacing of ["realistic", "brisk"] as const) {
      const script = pregame(first, { pacing });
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
    expect(pregame(first, { pacing: "fast" }).acts).toBeUndefined();
  });

  it("shows each camera and plays each sound once, on the clock of the whole", () => {
    const script = pregame(games[0]);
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

  it.each([{ fromStands: true }, { fromStands: false }])(
    "lets nobody jump as the home side takes the field ($fromStands from the stands)",
    ({ fromStands }) => {
      const offField = /^(bench|pen|coach)_/;
      for (const first of games.slice(0, 2)) {
        const script = pregame(first, { pacing: "realistic", fromStands });
        const [{ script: before }, { script: after, from }] = script.acts!;
        const was = before.actors.filter(({ visible }) => visible[1] > from);
        const jumped = after.actors.filter((track) => {
          if (offField.test(track.role) || track.visible[0] > 0 || track.visible[1] <= 0)
            return false;
          const { at } = sampleRoot(track, 0);
          return !was.some((other) => distance(sampleRoot(other, from).at, at) < 0.4);
        });
        // On the air the picture cuts to the pitcher at that moment. A fan sees them come out.
        expect(jumped.map(({ role }) => role).sort()).toEqual(fromStands ? ["P"] : ["C", "P"]);
        const pitcher = after.actors.find(({ role }) => role === "P")!;
        const way = distance(sampleRoot(pitcher, 0).at, [0, -18]);
        if (fromStands) expect(way).toBeGreaterThan(20);
        else expect(way).toBeLessThan(1);
      }
    },
  );

  it("keeps everybody apart on the way to their positions", () => {
    const wrong: string[] = [];
    for (const options of [
      { pacing: "brisk" },
      { pacing: "realistic", fromStands: true },
    ] as const) {
      const { actors } = onTheField(pregame(games[0], options));
      const people = actors.filter(({ role }) => !/^(bench|pen)_/.test(role));
      for (let t = 0; t < 24; t += 0.1) {
        const there = people.filter(({ visible }) => t >= visible[0] && t < visible[1]);
        const roots = there.map((track) => sampleActor(track, t).root);
        roots.forEach((a, i) => {
          if (a.speed > 8) wrong.push(`${there[i].role} runs ${a.speed.toFixed(1)} m/s`);
          roots.slice(i + 1).forEach((b, k) => {
            if (distance(a.at, b.at) < 0.6)
              wrong.push(`${there[i].role} ${there[i + 1 + k].role} at ${t.toFixed(1)}`);
          });
        });
      }
    }
    expect(wrong).toEqual([]);
  });

  it("is only for a game in which nothing has happened", () => {
    const before = games[0];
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
