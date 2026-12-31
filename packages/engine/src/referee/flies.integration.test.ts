import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, describe, expect, it } from "vitest";

import type { FielderNow, LivePlay } from "../contract";
import { ballAt, type BatPhysics, LEG } from "../physics";
import { diceFor } from "../random";
import { createGame } from "../steps";
import { testSetup } from "../testing";
import { type Hands, type PlayFact, tickPlay } from "./play";
import { ruleOnPlay } from "./ruling";

let physics: BatPhysics;
beforeAll(async () => {
  physics = await loadPhysics();
});

const fielder = (id: string, x: number, z: number): FielderNow => ({
  id,
  spot: id as FielderNow["spot"],
  speed: 7.5,
  arm: 34,
  vx: 0,
  vz: 0,
  x,
  z,
  lunge: null,
  busyUntil: 0,
  ran: 0,
});

/** A line drive that comes to the pitcher or the shortstop at the height of the chest. */
const liner = (spot: "P" | "SS"): LivePlay => ({
  tick: 9,
  start: "contact",
  away: null,
  going: null,
  launch: null,
  bunt: false,
  landing: null,
  foul: false,
  fielders: [fielder(spot, 0, -30)],
  runners: [
    {
      id: "hitter",
      from: 0,
      touched: 0,
      along: 0,
      speed: 8,
      pace: 0,
      starts: 0,
      mustReturn: false,
      done: null,
    },
  ],
  ball: {
    mode: "batted",
    path: {
      startTick: 0,
      points: [
        [0, 0, 1, 0],
        [10, 0, 1.2, -30],
        [30, 0, 0, -80],
      ],
      lands: 30,
      leaves: null,
    },
  },
  outsBefore: 0,
  outs: [],
  scored: [],
  reached: [],
  firstUp: null,
  handled: [],
  errors: [],
  caught: false,
  infieldFly: false,
  over: null,
  throws: 0,
  quiet: 0,
  control: {},
  track: { who: [spot, "hitter"], every: 5, from: 0, rows: [] },
  intents: { hitter: { do: "advance" } },
});

type Answer = ReturnType<NonNullable<BatPhysics["flyInto"]>>;
const still = { x: 0, y: 0, z: 0 };
const IN: Answer = { position: still, velocity: still, spin: still, seen: still };
/** Up and out of the glove, back toward the plate. */
const AWAY = { x: 0, y: 4, z: -3 };
const OUT: Answer = { ...IN, position: { ...still, z: -0.2 }, velocity: AWAY, seen: AWAY };

const tick = (play: LivePlay, answer: () => Answer, ticks = 1, more: Partial<Hands> = {}) => {
  const facts: PlayFact[] = [];
  const hands = { physics: { ...physics, flyInto: answer }, hard: {}, wild: {}, drop: {}, ...more };
  for (let i = 0; i < ticks; i++) tickPlay(play, hands, diceFor(3, 1), facts, true);
  return facts;
};

describe.each(["P", "SS"] as const)("a line drive at the %s", (spot) => {
  it("is out when it stays in the leather", () => {
    const play = liner(spot);
    const facts = tick(play, () => IN);
    expect(facts).toContainEqual(expect.objectContaining({ type: "fielded", inAir: true }));
    expect(play.caught).toBe(true);
    expect(play.errors).toEqual([]);
  });

  it("is an error when it jumps out, and stays in the air for the next glove", () => {
    const play = liner(spot);
    const [fact] = tick(play, () => OUT);
    expect(fact).toMatchObject({ type: "misplayed", by: spot, how: "drop", effort: "routine" });
    expect(play.errors).toMatchObject([{ id: spot, how: "drop", inAir: true }]);
    expect(play.caught).toBe(false);
    if (play.ball.mode !== "batted") throw Error("Expected a ball in the air");
    const { path } = play.ball;
    expect(ballAt(path, play.tick + 5).height).toBeGreaterThan(1.2);
    expect(ballAt(path, play.tick + 5).z).toBeGreaterThan(-30);

    const there = ballAt(path, play.tick + 5);
    play.fielders.push(fielder("3B", there.x + 0.1, there.z));
    const facts = tick(play, () => IN, 6);
    expect(facts).toContainEqual(expect.objectContaining({ type: "fielded", by: "3B" }));
    expect(play.caught).toBe(true);
  });

  it("is decided by the leather alone, and never dropped by chance after that", () => {
    const play = liner(spot);
    tick(play, () => IN, 1, { drop: { [spot]: 1000 }, hard: { [spot]: 1000 } });
    expect(play.caught).toBe(true);
  });

  it("keeps whoever loses it busy, so that it isn't his again at once", () => {
    const play = liner(spot);
    tick(play, () => OUT);
    expect(play.fielders[0]!.busyUntil).toBeGreaterThan(play.tick + 10);
  });

  it("lets a runner who waits on the bag go from the first touch", () => {
    const play = liner(spot);
    play.runners.push({ ...play.runners[0]!, id: "third", from: 3, touched: 3, along: 3 * LEG });
    tick(play, () => OUT);
    expect(play.ball).toMatchObject({ tip: { tagged: ["third"] } });
  });

  it("is a foul once it comes down, when it was first touched there", () => {
    const play = liner(spot);
    const wide = (x: number) => x + 40;
    play.foul = true;
    play.fielders[0]!.x = wide(0);
    if (play.ball.mode !== "batted") throw Error("Expected a batted ball");
    play.ball.path.points = play.ball.path.points.map(([t, x, y, z]) => [t, wide(x), y, z]);
    const facts = tick(play, () => OUT, 90);
    expect(facts).toContainEqual(expect.objectContaining({ type: "misplayed", by: spot }));
    expect(play.over).toBe("foul");
  });

  it("isn't the first to get to a ball that he never touched, so it can be more than a single", () => {
    const play = liner(spot);
    // Past somebody on the run, and into the outfield.
    const { fielders, errors, runners } = play;
    fielders[0]!.ran = 6;
    fielders.push({ ...fielder("LF", 0, -80), busyUntil: 40 });
    const facts = tick(play, () => null, 40);
    expect(facts).toContainEqual(expect.objectContaining({ by: spot, untouched: true }));
    expect(errors).toMatchObject([{ id: spot, effort: "running" }]);
    expect(play.firstUp).toBe("LF");

    const { now, setup } = createGame(testSetup(1));
    Object.assign(runners[0]!, { along: 2 * LEG, touched: 2 });
    play.reached = [
      { id: "hitter", bag: 1, tick: 200 },
      { id: "hitter", bag: 2, tick: 420 },
    ];
    const { batter } = ruleOnPlay(play, now, setup.rules, "hitter", null, null, "P");
    expect(batter).toBe("double");
  });

  it("flies on when the glove isn't where the ball is", () => {
    const play = liner(spot);
    const before = structuredClone(play.ball);
    const [fact] = tick(play, () => null);
    expect(fact).toMatchObject({ type: "misplayed", by: spot, untouched: true });
    expect(play.ball).toEqual(before);
  });
});
