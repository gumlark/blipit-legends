import { frameShot } from "@blipit/scene3d/renderer/cameras/shots";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";

import { ActorDraft } from "./actorDraft";
import { defenseOf } from "./cast";
import { buildLoosening } from "./loosenUp";
import type { PlayScript } from "./playScript";
import { stageAfter } from "./stage";

/* What makes the movements of a finished script look right has tests of its own, and takes most of
 * the time. Together they are in `loosenUp.integration.test.ts`. */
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

/** The start of a game, as the player hands it over. Its name deals the small differences. */
const opening = (seed: number): PlayEvent => {
  const before = { ...makeMatchupState(), gameInstanceId: `game-${seed}` };
  const { inning, atBat: battingTeam } = before;
  return { kind: "session", seq: 0, before, after: before, inning, battingTeam };
};
const loosen = (seed: number, seconds: number, fromStands: boolean): PlayScript =>
  buildLoosening(opening(seed), { seconds, fromStands });
const built = new Map<string, PlayScript>();
/** Built once for all the tests, so don't change anything in it. */
const build = (seed: number, seconds = 23, fromStands = false): PlayScript => {
  const name = `${seed} ${seconds} ${fromStands}`;
  const script = built.get(name) ?? loosen(seed, seconds, fromStands);
  built.set(name, script);
  return script;
};
/** The players on the grass: nobody on a bench or in a bullpen, and no umpires. */
const onTheGrass = ({ actors }: PlayScript) =>
  actors.filter(({ role }) => !/^(bench|pen|ump)_/.test(role));
/** What `role` does at some point between two moments. */
const doing = ({ actors }: PlayScript, role: string, [from, to]: readonly [number, number]) =>
  actors
    .find((actor) => actor.role === role)!
    .segments.filter(({ t0, t1 }) => t1 > from && t0 < to)
    .map(({ motion }) => motion);

describe("the teams loosening up before a game", () => {
  it("has both teams out there, each player once, throwing, stretching and running", () => {
    for (const seed of [42, 7, 3]) {
      const script = build(seed);
      const actors = onTheGrass(script);
      for (const team of [0, 1]) {
        const side = actors.filter((actor) => actor.team === team);
        expect(side.length).toBeGreaterThanOrEqual(7);
        const did = new Set(side.flatMap(({ segments }) => segments.map(({ motion }) => motion)));
        for (const motion of ["warmup_throw", "field_catch_chest", "idle_stretch", "run"] as const)
          expect([...did]).toContain(motion);
      }
      const ids = actors
        .filter(({ team }) => team !== null)
        .map(({ team, playerId }) => `${team}:${playerId}`);
      expect(new Set(ids).size).toBe(ids.length);
      // One ball for each pair. The bullpens have their own.
      const held = script.spareBalls.map(([first]) => (first.kind === "held" ? first.by : null));
      expect(held.filter((by) => actors.some(({ role }) => role === by)).length).toBe(4);
    }
  });

  it("shows each selected starter delivering in their own bullpen", () => {
    const event = opening(42);
    const state = event.before;
    state.activePitcherIdx = [1, 2];
    const away = state.rosterPitchers[0][1];
    const home = state.rosterPitchers[1][2];
    // A starter also named in the batting order only warms up once.
    state.lineupOrder[0][8] = away;
    state.handednessByTeam = [{ [away]: "L" }, { [home]: "R" }];
    for (const seconds of [11, 23]) {
      const script = buildLoosening(event, { seconds });
      const looks = script.shots.filter(({ kind }) => kind === "bullpen");
      expect(looks).toHaveLength(2);
      for (const team of [0, 1] as const) {
        const id = team ? home : away;
        const starters = script.actors.filter((a) => a.team === team && a.playerId === id);
        expect(starters).toHaveLength(1);
        const [starter] = starters;
        expect(stageAfter(script).players.some((p) => p.team === team && p.playerId === id)).toBe(
          false,
        );
        expect(starter.throws).toBe(team ? "R" : "L");
        expect(starter.equipment.glove).toBe("field");
        const shot = looks.find(({ subject }) => subject === starter.role)!;
        expect(Math.sign(shot.focus![0])).toBe(team ? 1 : -1);
        const cut = script.shots[script.shots.indexOf(shot) + 1]?.t ?? seconds;
        expect(doing(script, starter.role, [shot.t, cut])).toContain("pitch_stretch");
        const ball = script.spareBalls.find(
          ([first]) => first.kind === "held" && first.by === starter.role,
        )!;
        const flight = ball.find((b) => b.kind === "flight" && b.t0 >= shot.t && b.t1 <= cut)!;
        const {
          at: [x, z],
          yaw,
        } = sampleActor(starter, flight.t0).root;
        const { target } = frameShot(shot.kind, {
          subject: [x, 1, z],
          subjectYaw: yaw,
          person: true,
          ball: null,
          ballLive: false,
          focus: shot.focus!,
          battingTeam: 0,
          upright: true,
        });
        expect(Math.hypot(target[0] - x, target[2] - z)).toBeLessThan(1);
        const caught = ball[ball.indexOf(flight) + 1];
        if (caught.kind !== "held") throw new Error("No catch");
        const receiver = script.actors.find((a) => a.role === caught.by)!;
        expect(receiver.team).toBe(team);
        expect(receiver.equipment.glove).toBe("mitt");
        expect(doing(script, receiver.role, [shot.t, cut])).toContain("catcher_receive");
      }
    }
  });

  it("is the same every time for one game", () => {
    expect(loosen(42, 23, false)).toEqual(build(42));
  });

  it("ends with the visitors on the way in and the home side still out there", () => {
    for (const seconds of [24, 11, 9]) {
      const script = build(42, seconds);
      const { players } = stageAfter(script);
      const home = players.filter(({ team, role }) => team === 1 && !/^(bench|pen)_/.test(role));
      expect(home.length).toBe(7);
      const visitors = script.actors.filter(({ role }) => role.startsWith("exit_"));
      expect(visitors.length).toBe(9);
      for (const { role, segments } of visitors)
        expect(
          segments.map(({ motion }) => motion),
          `${role} in ${seconds} s`,
        ).toContain("jog");
    }
  });

  it("only turns to a run, a catch or a stretch that is really there to see", () => {
    for (let seconds = 9; seconds <= 40; seconds += 1) {
      const script = build(seconds, seconds);
      script.shots.forEach(({ t, kind, subject }, i) => {
        const until = script.shots[i + 1]?.t ?? seconds;
        const what = `${kind} in ${seconds} s`;
        expect(until - t, what).toBeGreaterThan(2.5);
        if (kind === "outfield_track") expect(doing(script, subject!, [t, until])).toContain("run");
        if (kind === "player_close")
          expect(doing(script, subject!, [t + 0.5, t + 2]), what).toEqual(["idle_stretch"]);
        if (subject === "crew_7")
          expect(doing(script, subject, [t, until])).toContain("crew_chalk");
        else if (kind === "runner") {
          const actor = script.actors.find(({ role }) => role === subject)!;
          expect(sampleActor(actor, t + 0.2).root.speed, what).toBeGreaterThan(1);
          expect(actor.visible[1], what).toBeGreaterThanOrEqual(until);
        }
        if (kind === "throwing_line") {
          const throws = script.spareBalls
            .flat()
            .filter((ball) => ball.kind === "flight" && ball.t1 > t + 0.5 && ball.t0 < until - 0.5);
          expect(throws.length, what).toBeGreaterThanOrEqual(1);
        }
      });
    }
  });

  it("shows a game of catch from beside the dugout with both ends of a throw in the picture", () => {
    const script = build(42);
    const shot = script.shots.find(({ kind }) => kind === "throwing_line")!;
    for (const upright of [false, true]) {
      const { position, target, span } = frameShot(shot.kind, {
        ...{ subject: null, subjectYaw: 0, person: false, ball: null, ballLive: false },
        ...{ focus: shot.focus!, battingTeam: 0, upright },
      });
      const [ahead, across] = [target[0] - position[0], target[2] - position[2]];
      const metres = Math.hypot(ahead, across);
      const seen = ["LF", "CF"].filter((role) => {
        const { at } = sampleActor(script.actors.find((a) => a.role === role)!, shot.t).root;
        const [x, z] = [at[0] - position[0], at[1] - position[2]];
        const depth = (x * ahead + z * across) / metres;
        const aside = Math.abs(x * across - z * ahead) / metres;
        return depth > 0 && aside / depth < (span[0] / 2 - 0.4) / metres;
      });
      expect(seen, `${upright}`).toEqual(["LF", "CF"]);
    }
  });

  it("has the bullpens and the umpires in their places from the start", () => {
    for (const fromStands of [true, false]) {
      const { actors } = build(42, 23, fromStands);
      for (const team of [0, 1]) {
        const pen = actors.filter((actor) => actor.team === team && actor.role.startsWith("pen_"));
        expect(pen.length).toBeGreaterThan(2);
        for (const { visible } of pen) expect(visible[0]).toBe(0);
      }
      expect(actors.filter(({ role }) => role.startsWith("ump_")).length).toBe(4);
    }
  });

  it("gives both first basemen their own mitt for a game of catch", () => {
    let mitts = 0;
    for (const seed of [42, 7, 3, 11, 12]) {
      const { before } = opening(seed);
      for (const { team, playerId, role, equipment } of onTheGrass(build(seed))) {
        if (equipment.glove === "none") continue;
        const isFirst = playerId === defenseOf(before, team as 0 | 1)["1B"];
        expect(equipment.glove, `${seed} ${team} ${role}`).toBe(isFirst ? "first" : "field");
        if (isFirst && team === before.atBat) mitts++;
      }
    }
    // One of these five has a visiting first baseman among the four who play catch.
    expect(mitts).toBeGreaterThan(0);
  });

  it("puts the reserves on both benches for somebody in the stands", () => {
    const { actors } = build(42, 24, true);
    for (const team of [0, 1]) {
      const seated = actors.filter(
        (actor) => actor.team === team && actor.role.startsWith("bench_"),
      );
      expect(seated.length).toBeGreaterThan(0);
    }
  });
});
