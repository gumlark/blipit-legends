import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import {
  dugoutDoor,
  dugoutTunnel,
  type GroundPoint,
  onDeckSpot,
} from "@blipit/scene3d/field/geometry";
import { bodyAt } from "@blipit/scene3d/timeline/sampling";
import type { ActorRole, ActorTrack } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import { makeState } from "@test/testHelpers";

import { bags } from "../Diamond/markers";
import { project } from "./project";

const player = (role: ActorRole, team: 0 | 1, at: GroundPoint = [0, -18]): ActorTrack => ({
  role,
  team,
  playerId: `player-${role}`,
  visible: [0, 2],
  physique: { height: 1.05, lean: 0, heavy: 0, power: 0 },
  throws: "R",
  reaches: [],
  equipment: { head: "cap", glove: "field" },
  path: [{ t: 0, at, yaw: Math.PI / 2 }],
  segments: [{ t0: 0, t1: 2, motion: "stand", params: { side: "R" }, offset: 0 }],
});

const play = (...actors: ActorTrack[]): PlayScript => {
  const state = makeState();
  return {
    actors,
    event: { kind: "session", seq: 1, inning: 1, battingTeam: 0, before: state, after: state },
    duration: 2,
    revealAt: 1,
    significance: 0,
    highlight: [0, 2],
    ball: [],
    spareBalls: [],
    cues: [],
    shots: [],
    hit: null,
  };
};

describe("Classic projection of a broadcast frame", () => {
  it("distinguishes pinch runners and hitters from incoming pitchers", () => {
    const script = play(player("relief", 0));
    const change = { ...script.event, team: 0 as const, inId: "player-relief", outId: "old" };
    script.event = { ...change, kind: "pinch_runner", base: 1 };
    expect(project({ script, time: 1 }).actors[0]).toMatchObject({
      role: "runner_2",
      offense: true,
    });
    script.event = { ...change, kind: "pinch_hitter" };
    expect(project({ script, time: 1 }).actors[0]).toMatchObject({ role: "batter", offense: true });
  });

  it("leaves an empty field empty and hides a ball with no holder", () => {
    const script = play();
    expect(project({ script, time: 0 })).toEqual({ actors: [] });
    script.ball = [{ kind: "held", by: "P", hand: "glove", t0: 0, t1: 2 }];
    expect(project({ script, time: 1 })).toEqual({ actors: [] });
  });

  it("keeps players' actual roles, teams and positions through a change of sides", () => {
    const exiting = player("exit_4", 0);
    exiting.path = [
      { t: 0, at: [8, -8] },
      { t: 2, at: [4, -2] },
    ];
    exiting.visible = [0.25, 1.5];
    const relief = player("relief", 1);
    relief.playerId = null;
    const script = play(exiting, relief, player("on_deck", 0, onDeckSpot(0)));
    expect(project({ script, time: 1 }).actors).toEqual([
      { role: "exit_4", team: 0, playerId: "player-exit_4", at: [6, -5], offense: true },
      { role: "relief", team: 1, playerId: null, at: [0, -18], offense: false },
      { role: "on_deck", team: 0, playerId: "player-on_deck", at: onDeckSpot(0), offense: true },
    ]);
    expect(project({ script, time: 2 }).actors).toHaveLength(2);
    expect(project({ script, time: 0 }).actors).toHaveLength(2);
    expect(project({ script, time: 0.25 }).actors[0].role).toBe("exit_4");
  });

  it("removes players behind the rail, in the tunnel and away from the field", () => {
    const script = play(
      player("exit_1", 0, dugoutDoor(0, "plate").inside),
      player("exit_2", 1, dugoutTunnel(1, "outfield").hidden),
      player("bench_4", 1),
      player("pen_2", 0),
      player("coach_first", 0),
      player("ump_plate", 1),
    );
    expect(project({ script, time: 1 }).actors).toEqual([]);
  });

  it("follows the hips through a diving catch, with the fielder's own height and facing", () => {
    const fielder = player("RF", 1, [20, -72]);
    fielder.segments[0].motion = "field_layout";
    const time = 0.6;
    const [x, , z] = bodyAt(fielder, time).pelvis;
    const { actors } = project({ script: play(fielder), time });
    expect(actors[0].at[0]).toBeCloseTo(20 + z * 1.05);
    expect(actors[0].at[1]).toBeCloseTo(-72 - x * 1.05);
  });

  it("shows the game ball on its arc and hides it while the pitcher warms up", () => {
    const script = play();
    script.ball = [
      { kind: "flight", t0: 0, t1: 2, from: [0, 1, -18], to: [2, 1, 0], accel: [0, -8, 0] },
    ];
    script.spareBalls = [[{ kind: "held", by: "P", hand: "glove", t0: 0, t1: 0.4 }]];
    expect(project({ script, time: 0.2 }).ball).toBeUndefined();
    expect(project({ script, time: 1 }).ball).toEqual([1, 5, -9]);
  });

  it("shows recorded runner positions between losing and retouching a bag", () => {
    const runnerId = "runner-1";
    const state = makeState({
      baseLayout: [1, 0, 0],
      baseRunnerIds: [runnerId, null, null],
    });
    const who = Array.from({ length: 9 }, (_, i) => `fielder-${i}`).concat(runnerId);
    const rows = Array.from({ length: 6 }, (_, index) => {
      const tick = index * 10;
      return [...Array.from({ length: 9 }, () => [0, 0]).flat(), 100 + tick, 200 + tick, 0, 0, 0];
    });
    const track = {
      from: 0,
      every: 10,
      who,
      rows,
      slides: [
        {
          runner: runnerId,
          bag: 1,
          kind: "head" as const,
          start: 10,
          way: 1 as const,
          contact: 12,
          lost: 20,
          retouch: 40,
          points: [],
        },
      ],
    };
    const event = {
      kind: "pitch",
      battingTeam: 0,
      before: state,
      after: state,
      endsHalf: false,
      recorded: {
        launch: {},
        track,
        steps: [{ type: "touched", runner: runnerId, bag: 1, tick: 12 }],
      },
    } as unknown as PlayScript["event"];
    const actor = player("runner_1", 0);
    actor.playerId = runnerId;
    const script = {
      ...play(actor),
      event,
      cues: [
        {
          t: 0,
          kind: "sound",
          sound: "bat_solid",
          at: [0, 0, 0],
          gain: 0.8,
        } as PlayScript["cues"][number],
      ],
    } as PlayScript;
    const atTick = (tick: number) => project({ script, time: tick / 50 }).actors[0].at;

    expect(atTick(11)).toEqual([1.11, 2.11]);
    expect(atTick(12)).toEqual(bags[0]);
    expect(atTick(16)).toEqual(bags[0]);
    expect(atTick(20)).toEqual([1.2, 2.2]);
    expect(atTick(30)).toEqual([1.3, 2.3]);
    expect(atTick(40)).toEqual(bags[0]);
  });
});
