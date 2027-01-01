import { PEN, penSpotAt } from "@blipit/scene3d/field/bullpen";
import { distance } from "@blipit/scene3d/field/geometry";
import { sampleActor, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent, State } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";
import { buildPregame } from "./pregame";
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

describe("the pregame, with everything in it", () => {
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

  it("takes both starters through the clubhouse before the dugout entrance from a seat", () => {
    const first = games[0];
    const [{ script: warm }, { script: field }] = pregame(first, {
      pacing: "realistic",
      fromStands: true,
    }).acts!;
    for (const team of [0, 1] as const) {
      const id = first.rosterPitchers[team][0];
      const starter = warm.actors.find((a) => a.team === team && a.playerId === id)!;
      expect(starter.segments.some((s) => s.motion === "pitch_stretch")).toBe(true);
      const catcher = stageAfter(warm).players.find(
        (p) => p.team === team && p.role.startsWith("pen_") && p.hasBall,
      );
      expect(catcher?.equipment.glove).toBe("mitt");
      const receiver = warm.actors.find((a) => a.role === catcher?.role)!;
      const rise = receiver.segments.find((s) => s.motion === "catcher_rise_ball");
      expect(rise?.t1).toBeCloseTo(warm.duration);
      const nextCatcher = stageAfter(field, 0).players.find((p) => p.role === catcher?.role);
      expect(nextCatcher?.hasBall).toBe(true);
      const end = starter.visible[1];
      expect(end).toBeLessThan(warm.duration);
      const door = penSpotAt(team, sampleRoot(starter, end).at);
      expect(door.along).toBeCloseTo(PEN.door, 1);
      expect(door.out).toBeGreaterThan(PEN.bench.out - 1);
      const others = warm.actors.filter(
        (a) => a.team === team && a !== starter && a.role.startsWith("pen_"),
      );
      for (let t = 0; t < end; t += 0.1) {
        const root = sampleRoot(starter, t);
        expect(root.speed).toBeLessThan(8);
        for (const other of others)
          expect(distance(root.at, sampleRoot(other, t).at)).toBeGreaterThan(0.6);
      }
      const next = field.actors.filter((a) => a.team === team && a.playerId === id);
      expect(next.map((a) => a.role)).toEqual(team ? ["P"] : []);
    }
  });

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
});
