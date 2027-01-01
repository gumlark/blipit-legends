import { jostle } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "vitest";

import { advance, createGame } from "../index";
import { roomAt, TICKS } from "../physics";
import { diceFor } from "../random";
import { type PlayFact, tickPlay } from "../referee";
import { testSetup } from "../testing/teams";
import { handsOf, startPlay } from "./play";

beforeAll(async () => {
  await R.init();
});

const atFence = (tracks: boolean, cornerDepth: number) => {
  const setup = testSetup(31, { tracks });
  const park = {
    fence: [
      [-45, cornerDepth, 4],
      [0, 75, 4],
      [45, cornerDepth, 4],
    ],
  } as const;
  setup.weather = { park, celsius: 22, wind: [0, 0] };
  const game = advance(createGame(setup), { until: "phase" }).game;
  const dice = diceFor(31, 1);
  const play = startPlay(
    game,
    dice,
    {
      start: "contact",
      launch: { speed: 39, angle: 30, spray: 0, spin: [100, 0, 0] },
      flight: 0.4,
      going: null,
      batterRuns: true,
      bunt: false,
      away: null,
      outs: [],
    },
    true,
  );
  const hands = handsOf(game, true);
  hands.physics = {
    jostle: (people, seconds) => jostle(R, people, seconds),
    sweepSphereCapsule: () => {
      throw Error("unexpected bat contact");
    },
  };
  expect(Boolean(play.track)).toBe(tracks);
  // Both approaches start with a fly still in the air.
  const cf = play.fielders.find((f) => f.spot === "CF")!;
  const lf = play.fielders.find((f) => f.spot === "LF")!;
  return { cf, lf, play, hands, dice, park };
};

it.each([
  { action: "stopping", tracks: true },
  { action: "stopping", tracks: false },
  { action: "chasing", tracks: true },
  { action: "leaping", tracks: true },
])(
  "stops counting steps into the padding while $action (tracked $tracks)",
  ({ action, tracks }) => {
    const { cf, play, hands, dice } = atFence(tracks, 75);
    Object.assign(cf, {
      x: 0,
      z: -74.55,
      vx: 0,
      vz: -7,
      busyUntil: action === "stopping" ? 100 : 0,
    });
    if (action === "chasing") play.intents[cf.id] = { do: "go", to: [0, -75], ball: true };
    if (action === "leaping") cf.lunge = { how: "leap", until: 20 };
    for (let tick = 0; tick < 6; tick++) {
      tickPlay(play, hands, dice, [], true);
      expect(cf.z).toBeCloseTo(-74.6, 6);
      expect(cf.vz).toBeCloseTo(0, 6);
      expect(cf.ran).toBeCloseTo(0.05, 6);
      expect(cf.pushed).toBeUndefined();
    }
  },
);

const collision = (tracks: boolean) => {
  const { cf, lf, play, hands, dice, park } = atFence(tracks, 80);
  Object.assign(cf, { x: 0, z: -74.6, vx: 0, vz: 0, busyUntil: 100 });
  Object.assign(lf, { x: 0, z: -74.17, vx: 0, vz: -7, busyUntil: 100 });
  const facts: PlayFact[] = [];
  const path = [];
  // Stay through all six ticks over which the umpire counts one blow.
  for (let i = 0; i < 6; i++) {
    tickPlay(play, hands, dice, facts, true);
    const gap = Math.hypot(cf.x - lf.x, cf.z - lf.z);
    expect(roomAt([cf.x, cf.z], park)).toBeGreaterThanOrEqual(0.39999);
    // Two 155 mm cores, allowing 1 mm for solver contact error.
    expect(gap).toBeGreaterThanOrEqual(0.309);
    path.push([cf.x, cf.z, lf.x, lf.z, cf.vx, cf.vz, lf.vx, lf.vz]);
  }
  const falls = facts.filter((f) => f.type === "fell");
  expect(falls).toHaveLength(2);
  expect(falls).toContainEqual(expect.objectContaining({ who: cf.id, by: lf.id, tick: 1 }));
  expect(falls).toContainEqual(expect.objectContaining({ who: lf.id, by: cf.id, tick: 1 }));
  return { path, falls };
};

it("keeps both fielders inside the fence through a collision with the same falls watched or skipped", () => {
  expect(collision(true)).toEqual(collision(false));
});

it("retains a secured ball across a saved fall and waits for support before throwing", () => {
  const { cf, lf, play, hands, dice } = atFence(true, 80);
  Object.assign(cf, { x: 0, z: -74.6, vx: 0, vz: 0, busyUntil: 100 });
  Object.assign(lf, { x: 0, z: -74.17, vx: 0, vz: -7, busyUntil: 100 });
  play.ball = { mode: "held", by: cf.id, since: 0 };
  play.intents[cf.id] = { do: "throw", to: 2 };
  const facts: PlayFact[] = [];
  tickPlay(play, hands, dice, facts, true);
  const fall = facts.find((fact) => fact.type === "fell" && fact.who === cf.id);
  if (fall?.type !== "fell") throw Error("missing fall by the ball carrier");
  expect(fall.by).toBe(lf.id);
  expect(fall.skid?.stand).toBe(fall.stands);
  expect(fall.skid!.knees).toBeLessThan(fall.stands);
  expect(cf.busyUntil).toBe(fall.stands);

  // A short relay normally permits a knee throw. A knockdown needs the
  // full recovery and the standing drive, even after reloading the play.
  const windup = 0.26;
  hands.physics!.body = {
    windup,
    kneeWindup: 0.2,
    drive: 6.9,
    stop: 15,
    brace: 13,
    landing: 2.3,
    rig: {
      heightCm: 183,
      massKg: 84,
      stepSeconds: 0.02,
      grip: 0.95,
      run: [],
      field: [],
      slide: [],
      throw: [],
    },
  };
  const resume = (state: typeof play) => {
    const events: PlayFact[] = [];
    const holder = state.fielders.find((f) => f.id === cf.id)!;
    const ready = fall.stands + windup * TICKS;
    while (state.tick < ready) {
      expect(state.ball).toEqual({ mode: "held", by: cf.id, since: 0 });
      tickPlay(state, hands, dice, events, true);
      if (state.tick === fall.stands) expect(holder.skid).toBeUndefined();
    }
    expect(events.filter((e) => e.type === "fell")).toEqual([]);
    const throws = events.filter((e) => e.type === "threw");
    expect(throws).toHaveLength(1);
    expect(throws[0]).toMatchObject({ by: cf.id, to: 2, tick: ready });
    expect(throws[0]!.fromKnees).toBeUndefined();
    expect(state.ball.mode).toBe("thrown");
    return { last: state.lastThrow, at: [holder.x, holder.z] };
  };
  const skipped: typeof play = JSON.parse(JSON.stringify(play));
  skipped.track = null;
  expect(resume(play)).toEqual(resume(skipped));
});
