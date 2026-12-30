import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { bigNetBetween, netHolds, netPushed } from "@blipit/scene3d/renderer/ballpark/bigNet";
import { createCordNet } from "@blipit/scene3d/renderer/ballpark/cordNet";
import { flight, flightPosition, flightVelocity } from "@blipit/scene3d/timeline/ballistics";
import { sampleBallTurn } from "@blipit/scene3d/timeline/ballTurn";
import { sampleBall, sampleLeftBall } from "@blipit/scene3d/timeline/sampling";
import type { BallSegment, BigNetTouch, Cue } from "@blipit/scene3d/timeline/types";
import type { Mesh } from "three";
import { describe, expect, it } from "vitest";

import { planFoul } from "./foulBall";
import { dropFromNet, isOnTime, pocketed, stoppedByNet, throughNet, thudFromNet } from "./intoBigNet"; // prettier-ignore
import type { PlayScript } from "./playScript";

const straightBack = flight(0, 0.8, [0, 1, 0], [2, 6, 32]);
const placeOf = (ball: BallSegment[], t: number): Vec3 => {
  const s = ball.find((b) => b.t0 <= t && b.t1 >= t)!;
  if (s.kind === "flight") return flightPosition(s, t);
  if (s.kind !== "roll") throw new Error(`${s.kind} at ${t}`);
  const k = (t - s.t0) / (s.t1 - s.t0);
  return s.from.map((v, n) => v + (s.to[n] - v) * k) as unknown as Vec3;
};

describe("a ball in the net behind the plate", () => {
  it("meets it behind the plate and past the dugouts, not over it and not from the seats", () => {
    expect(bigNetBetween([0, 5, 10], [0, 5, 25])?.at[2]).toBeCloseTo(18.6, 1);
    expect(bigNetBetween([20, 6, 5], [40, 6, 10])).not.toBeNull();
    expect(bigNetBetween([0, 9.5, 10], [0, 9.5, 25])).toBeNull();
    expect(bigNetBetween([0, 0.5, 10], [0, 0.5, 25])).toBeNull();
    expect(bigNetBetween([0, 5, 25], [0, 5, 10])).toBeNull();
    expect(bigNetBetween([0, 5, -80], [0, 5, -140])).toBeNull();
  });

  it("goes with the net without a jump, and falls down in front of it", () => {
    const touch = throughNet(straightBack)!;
    const flown = [
      { ...straightBack, t1: touch.t, to: touch.at },
      ...dropFromNet(straightBack, touch),
    ];
    const seen = stoppedByNet(flown)!;
    expect(seen.t).toBeCloseTo(touch.t, 2);
    const ball = pocketed(flown, seen);
    let deepest = 0;
    let was = placeOf(ball, 0);
    const until = ball[ball.length - 1].t1;
    for (let t = 1 / 240; t < until; t += 1 / 240) {
      const is = placeOf(ball, t);
      // Never faster than it came.
      expect(Math.hypot(...is.map((v, n) => v - was[n]))).toBeLessThan(0.25);
      deepest = Math.max(deepest, is[2] - touch.at[2]);
      was = is;
    }
    expect(deepest).toBeGreaterThan(0.4);
    expect(was[1]).toBeCloseTo(BALL_RADIUS, 5);
    expect(was[2]).toBeLessThan(touch.at[2] - 0.5);
  });

  it("spins on the way it came, less and less, until the net has stopped that", () => {
    const touch = throughNet(straightBack)!;
    const flown = [
      { ...straightBack, t1: touch.t, to: touch.at },
      ...dropFromNet(straightBack, touch),
    ];
    const seen = stoppedByNet(flown)!;
    const ball = pocketed(flown, seen);
    const script = { ball, actors: [], inNet: null } as unknown as PlayScript;
    const spinAt = (t: number) => {
      const { axis = [0, 0, 0], spin } = sampleBallTurn(script, ball, t);
      return axis[0] * spin;
    };
    const came = spinAt(touch.t - 0.01);
    expect(came).toBeLessThan(-100);
    let was = came;
    for (let t = touch.t; t < touch.t + 0.6; t += 0.005) {
      expect(spinAt(t), `${t - touch.t} s`).toBeGreaterThan(was - 0.01);
      expect(spinAt(t)).toBeLessThan(0.01);
      was = spinAt(t);
    }
    expect(was).toBeCloseTo(0, 5);
  });

  it("follows the net's own ball in how it turns", () => {
    const turns = () => ({ turn: [0, 0, 1, 0] as const, spin: [0, 0, 7] as Vec3 });
    const ball = [straightBack];
    const inNet = { t: 0.5, at: [0, 5, 18], way: [0, 0, 1], speed: 30, turns };
    const script = { ball, actors: [], inNet } as unknown as PlayScript;
    const { turn, spin, axis } = sampleBallTurn(script, ball, 0.6);
    expect([spin, axis]).toEqual([7, [0, 0, 1]]);
    // Turned halfway round from how it came.
    const came = sampleBallTurn(script, ball, 0.5).turn;
    expect(Math.abs(turn.reduce((sum, v, i) => sum + v * came[i], 0))).toBeLessThan(0.01);
    expect(sampleBallTurn(script, ball, 0.4).spin).toBeGreaterThan(100);
  });

  it("stays in the pocket when it was still rising, and doesn't climb up the net", () => {
    const rising = flight(0, 0.75, [0, 1, 0], [1.5, 7.5, 19.5]);
    const touch = throughNet(rising)!;
    // The engine's ball slides on along its still net.
    const [x, y, z] = touch.at;
    const on = flight(touch.t, touch.t + 0.6, touch.at, [x + 0.4, y + 0.7, z - 0.6]);
    const ball = pocketed([{ ...rising, t1: touch.t, to: touch.at }, on], touch);
    const deep = (after: number) => netPushed(touch.speed, after);
    let was = placeOf(ball, touch.t);
    for (let after = 0; after < netHolds(touch.speed); after += 1 / 120) {
      const is = placeOf(ball, touch.t + after);
      const off = is.map((v, n) => v - touch.at[n]!);
      const out = off.reduce((sum, v, n) => sum + v * touch.way[n]!, 0);
      const beside = Math.hypot(...off.map((v, n) => v - out * touch.way[n]!));
      if (after < 0.2) expect(beside).toBeLessThan(0.06);
      expect(Math.hypot(...is.map((v, n) => v - was[n]))).toBeLessThan(0.35);
      was = is;
    }
  });

  it.each([1.2, 1.8, 3, 5, 7.5, 8.6])("never gets ahead of the drawn net, %f m up", (up) => {
    const hard = flight(0, 0.6, [0, up + 1, 0], [1, up - 0.2, 21]);
    const touch = { ...throughNet(hard)!, speed: 35 };
    const on = flight(touch.t, touch.t + 1, touch.at, [0.9, BALL_RADIUS, 17]);
    const ball = pocketed([{ ...hard, t1: touch.t, to: touch.at }, on], touch);
    const net = createCordNet();
    const out = (v: readonly number[]) => v.reduce((sum, p, n) => sum + (p - touch.at[n]!) * touch.way[n]!, 0); // prettier-ignore
    for (let after = 0.01; after < netHolds(touch.speed); after += 0.02) {
      const is = placeOf(ball, touch.t + after);
      net.push(touch, after);
      const { position } = (net.group.children[1] as Mesh).geometry.attributes;
      // The cord nearest to it, seen along the way it went.
      let [cord, nearest] = [0, Infinity];
      for (let i = 0; i < position!.count; i++) {
        const spot = [position!.getX(i), position!.getY(i), position!.getZ(i)];
        const deep = out(spot);
        const beside = Math.hypot(...spot.map((v, n) => v - is[n]! - (deep - out(is)) * touch.way[n]!)); // prettier-ignore
        if (beside < nearest) [cord, nearest] = [deep, beside];
      }
      expect(out(is) - cord, `${after} s`).toBeLessThan(0.1);
    }
    net.dispose();
  });

  it("sees a stop that the engine wrote down before the ball was there", () => {
    const touch = throughNet(straightBack)!;
    const t = touch.t - 0.012;
    const before = flightPosition(straightBack, t);
    const after: Vec3 = [before[0], before[1], touch.at[2] - 0.15];
    const ball: BallSegment[] = [
      { ...straightBack, t1: t, to: before },
      flight(t, t + 0.02, before, after),
      flight(t + 0.02, t + 0.6, after, [before[0], BALL_RADIUS, 17]),
    ];
    expect(stoppedByNet(ball)!.t).toBeCloseTo(touch.t, 2);
  });

  it("leaves the fall to the net, unless somebody still gets the ball", () => {
    const touch = throughNet(straightBack)!;
    const falls = dropFromNet(straightBack, touch);
    const ball: BallSegment[] = [{ ...straightBack, t1: touch.t, to: touch.at }, ...falls];
    const speed = flightVelocity(straightBack, touch.t);
    stoppedByNet(ball)!.velocity!.forEach((v, n) => expect(v).toBeCloseTo(speed[n]!, 1));
    const { t1 } = falls.at(-1)!;
    const picked: BallSegment = { t0: t1, t1: t1 + 1, kind: "held", by: "C", hand: "glove" };
    expect(stoppedByNet([...ball, picked])!.velocity).toBeUndefined();
    // After a foul the catcher has the next ball, and this one falls as the net lets it.
    expect(stoppedByNet([...ball, picked], true)).toMatchObject({ until: t1 });
    expect(stoppedByNet([...ball, picked], true)!.velocity).toBeDefined();
  });

  it("leaves a foul where it fell, while the next ball is in play", () => {
    const touch = throughNet(straightBack)!;
    const falls = (since: number): Vec3 => [1, Math.max(0.04, 5 - 4.9 * since ** 2), 17];
    const held: BallSegment = { t0: 2, t1: 9, kind: "dead", at: [0, 1, 0] };
    const ball = [{ ...straightBack, t1: touch.t, to: touch.at }, held];
    const inNet = { ...touch, t: 1, falls, until: 2 };
    const script = { ball, inNet, actors: [], spareBalls: [] } as unknown as PlayScript;
    expect(sampleBall(script, 1.5)).toEqual(falls(0.5));
    expect(sampleLeftBall(script, 1.5)).toBeNull();
    expect(sampleBall(script, 3)).toEqual([0, 1, 0]);
    expect(sampleLeftBall(script, 3)).toEqual(falls(2));
  });

  it("starts out as fast as the ball and hangs still in the end", () => {
    for (const speed of [8, 20, 45]) {
      expect(netPushed(speed, 0.001) / 0.001 / speed).toBeCloseTo(1, 1);
      expect(netPushed(speed, 2)).toBe(0);
    }
  });

  it("stops low fouls beside the dugouts too, and lets high ones into the seats", () => {
    expect(planFoul({ speed: 40, angle: 12, spray: 95 }).net).toBeDefined();
    expect(planFoul({ speed: 34, angle: 50, spray: 150 }).net).toBeUndefined();
  });
});

describe("the sound of a ball that drops out of the net", () => {
  const crack: Cue = { t: 1, kind: "sound", sound: "bat_foul", at: [0, 1, 0], gain: 1 };
  const said: Cue = { t: 3.1, kind: "sound", sound: "dirt", at: [0, 0, 18], gain: 0.3 };
  const touch: BigNetTouch = { t: 2, at: [0, 5, 18.6], way: [0, 0, 1], speed: 30 };
  // Down after 0.8 s, and it hops once more.
  const falls = (since: number): Vec3 => [0, BALL_RADIUS + (since < 0.8 ? 5 - since * 6.25 : Math.max(0, 0.1 - Math.abs(since - 0.95))), 18]; // prettier-ignore

  it("comes when the net's own ball lands, not when the script says", () => {
    const script = { cues: [crack, said], inNet: { ...touch, falls } };
    expect(isOnTime(crack, script)).toBe(true);
    expect(isOnTime(said, script)).toBe(false);
    expect(thudFromNet(script, 1.5)).toBeNull();
    expect(thudFromNet(script, 2.7)).toBeNull();
    const thud = thudFromNet(script, 2.85)!;
    expect(thud).toMatchObject({ sound: "dirt", gain: 0.3 });
    expect(thud.t).toBeCloseTo(2.8, 1);
  });

  it("stays as the script says for every other ball", () => {
    for (const inNet of [touch, null]) {
      expect(isOnTime(said, { cues: [said], inNet })).toBe(true);
      expect(thudFromNet({ cues: [said], inNet }, 4)).toBeNull();
    }
    expect(thudFromNet({ cues: [crack], inNet: { ...touch, falls } }, 4)).toBeNull();
  });
});
