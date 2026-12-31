import { armSlot, type PlayerId } from "@blipit/engine";
import { gripPitch } from "@blipit/engine/testing";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { REFERENCE_HEIGHT } from "@blipit/scene3d/motion/physique";
import {
  conjugate,
  dot,
  length,
  multiply,
  normalize,
  rotate,
  scale,
  sub,
} from "@blipit/scene3d/motion/vec";
import { sampleBallTurn } from "@blipit/scene3d/timeline/ballTurn";
import { handPoint, handTurn, sampleActor, sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack, PitchGrip } from "@blipit/scene3d/timeline/types";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { beforeAll, expect, it } from "vitest";

import { makeEngineTeams, startEngineGame } from "@test/helpers/engine";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "./buildScript";
import { releaseOf } from "./pitchRelease";
import type { PlayScript } from "./playScript";

/**
 * The hand that throws a pitch has to be able to: as fast as the ball where the two part, and turned
 * so that the ball rolls off the fingers the way it really spins.
 */
const OTHER_GAMES = Number(process.env.BROADCAST_SEED ?? 0);
const PITCHES = 8;

interface Thrown {
  script: PlayScript;
  pitcher: ActorTrack;
  release: number;
  flight: NonNullable<PitchEvent["recorded"]>["flight"];
}

/** Pitches of games saved before pitchers threw by forces. */
const thrown: Thrown[] = [];
/** The same ones as games have them now. */
const byForces: Thrown[] = [];

const build = (event: PitchEvent): Thrown => {
  const script = buildPlayScript(event, {
    stage: null,
    pacing: "realistic",
    movement: currentMovement,
  });
  const pitcher = script.actors.find(({ role }) => role === "P")!;
  const release = script.ball.find(
    (leg, i) => leg.kind === "held" && leg.grip && script.ball[i + 1]?.kind === "flight",
  )!.t1;
  return { script, pitcher, release, flight: event.recorded!.flight };
};

const asBefore = ({ script, pitcher, flight }: Thrown): PitchEvent => {
  const event = script.event as PitchEvent;
  const by = {
    pitcherId: pitcher.playerId!,
    throws: pitcher.throws,
    movement: 0,
    heightCm: pitcher.physique.height * REFERENCE_HEIGHT,
  };
  return { ...event, recorded: { ...event.recorded!, flight: gripPitch(flight, by) } };
};

/** Hand, height and how high the arm goes, from -1 (sidearm or lower) to 1 (over the top). */
const PITCHERS = [
  { hand: "R", tall: undefined, slots: [-0.4, 0.4] },
  { hand: "L", tall: undefined, slots: [-0.4, 0.4] },
  { hand: "L", tall: 205, slots: [0.7, 1] },
  { hand: "R", tall: 205, slots: [0.7, 1] },
  { hand: "R", tall: 172, slots: [0.7, 1] },
  { hand: "L", tall: 172, slots: [-1, -0.7] },
  { hand: "R", tall: 205, slots: [-1, -0.7] },
] as const;

/** A name with which both teams' first pitchers throw from such a slot. */
const named = ([low, high]: readonly [number, number]): string => {
  for (let i = 0; ; i++) {
    const name = `-${OTHER_GAMES}n${i}arm`;
    const slots = ["A", "H"].map((side) => armSlot(`${side}${name}1` as PlayerId));
    if (slots.every((slot) => slot >= low && slot <= high)) return name;
  }
};

/** As many games, so that several builds, both hands and very different slots throw. */
beforeAll(async () => {
  for (const [game, { hand, tall, slots }] of PITCHERS.entries()) {
    const teams = JSON.parse(
      JSON.stringify(makeEngineTeams()).replaceAll("-arm", named(slots)),
    ) as ReturnType<typeof makeEngineTeams>;
    for (const team of teams.playerOverrides ?? [])
      for (const [id, player] of Object.entries(team))
        if (id.includes("arm"))
          Object.assign(
            player,
            { handedness: hand },
            tall && { physical: { heightCm: tall, bulk: 0.2, softness: 0.2 } },
          );
    const played = startEngineGame(3 + game + OTHER_GAMES, teams, await loadGameEngine());
    const seen = new Map<number, PitchEvent>();
    for (let i = 0; i < 24; i++) {
      played.pitch();
      for (const event of played.events()) if (event.kind === "pitch") seen.set(event.seq, event);
    }
    const pitches = [...seen.values()].filter((event) => event.recorded?.flight.releaseVelocity);
    for (const event of pitches.slice(0, PITCHES)) {
      await takeTurn();
      const now = build(event);
      byForces.push(now);
      thrown.push(build(asBefore(now)));
    }
  }
}, 180_000);

const handSpeed = ({ pitcher, release }: Thrown): Vec3 =>
  scale(
    sub(handPoint(pitcher, release, "throwing"), handPoint(pitcher, release - 5e-4, "throwing")),
    2000,
  );

it("has the hand where the ball leaves, as fast as the ball and going the same way", () => {
  expect(new Set(thrown.map(({ pitcher }) => pitcher.throws)).size).toBe(2);
  for (const pitch of thrown) {
    const { release, velocity } = { ...pitch.flight, velocity: pitch.flight.releaseVelocity! };
    const at = handPoint(pitch.pitcher, pitch.release, "throwing");
    expect(length(sub(at, release as Vec3))).toBeLessThan(0.02);
    const speed = handSpeed(pitch);
    expect(length(speed) / length(velocity as Vec3)).toBeGreaterThan(0.93);
    expect(length(speed) / length(velocity as Vec3)).toBeLessThan(1.07);
    expect(dot(normalize(speed), normalize(velocity as Vec3))).toBeGreaterThan(Math.cos(0.12));
  }
});

it("has the ball where the engine lets go of it in a throw by forces, on its way already", () => {
  for (const { script, flight, pitcher, release } of byForces) {
    expect(flight.forced).toBeDefined();
    expect(pitcher.forced).toBeDefined();
    const at = (t: number) => sampleBall(script, t)!;
    expect(length(sub(at(release - 1e-4), flight.release as Vec3))).toBeLessThan(0.02);
    const way = sub(at(release - 1e-3), at(release - 2e-3));
    expect(length(way) * 1000).toBeGreaterThan(flight.speed * 0.9);
    expect(dot(normalize(way), normalize(flight.releaseVelocity as Vec3))).toBeGreaterThan(
      Math.cos(0.12),
    );
  }
});

it("lets go of the ball without a jump, however tall he is and however high his arm goes", () => {
  for (const { script, pitcher, release } of [...thrown, ...byForces]) {
    const at = (t: number) => sampleBall(script, t)!;
    const jumps = length(sub(at(release + 1e-5), at(release - 1e-5)));
    expect(jumps, `${pitcher.playerId} ${pitcher.physique.height}`).toBeLessThan(0.005);
  }
});

it("leans no farther than people do, and alike for nearly the same pitch", () => {
  for (const { pitcher, release, flight } of thrown) {
    const joints = jointsOf(sampleActor(pitcher, release).pose);
    const [, up] = normalize(sub(joints.neck_01, joints.pelvis));
    expect(Math.acos(up)).toBeLessThan(0.85);
    const track = { ...pitcher, reaches: pitcher.reaches.filter(({ carries }) => !carries) };
    const [there, beside] = [0, 0.005].map((metres) => {
      const [x, y, z] = flight.release as Vec3;
      const { leans } = releaseOf(track, {
        t: release,
        at: [x + metres, y + metres, z],
        velocity: flight.releaseVelocity as Vec3,
        spin: flight.spin as Vec3,
        grip: flight.kind as PitchGrip,
      });
      return [...leans!.shift, leans!.bend, leans!.tips];
    });
    for (const [i, much] of there.entries()) expect(Math.abs(much - beside[i])).toBeLessThan(0.2);
  }
});

it("has the ball roll off the fingers instead of along them", () => {
  const alongs: number[] = [];
  for (const { pitcher, release, flight } of thrown) {
    const turn = conjugate(handTurn(pitcher, release, "throwing"));
    const [, , along] = rotate(turn, normalize(flight.spin as Vec3));
    // A wrist turns only so far: a hard curveball still goes partly round the fingers.
    expect(Math.abs(along), flight.kind).toBeLessThan(0.75);
    alongs.push(Math.abs(along));
  }
  expect(alongs.reduce((sum, v) => sum + v, 0) / alongs.length).toBeLessThan(0.4);
});

it("builds the spin up in the fingers, with no jump as the ball leaves them", () => {
  for (const { script, release, flight } of thrown) {
    const spin = length(flight.spin as Vec3);
    const at = (t: number) => sampleBallTurn(script, script.ball, t);
    expect(at(release - 0.02).spin).toBe(0);
    expect(at(release - 0.004).spin / spin).toBeCloseTo(0.5, 1);
    expect(at(release - 1e-6).spin / spin).toBeCloseTo(1, 1);
    const jump = multiply(at(release + 1e-6).turn, conjugate(at(release - 1e-6).turn));
    expect(2 * Math.acos(Math.min(1, Math.abs(jump[3])))).toBeLessThan(0.01);
  }
});

it("moves hips and front foot without a jerk, on a stride as long as a professional's", () => {
  const STEP = 0.004;
  for (const { pitcher, release } of thrown) {
    const [front, hand] = pitcher.throws === "R" ? ["footL", "handR"] as const : ["footR", "handL"] as const; // prettier-ignore
    let before: { hips: Vec3; hand: Vec3; foot: Vec3 } | null = null;
    let speed = 0;
    for (let t = release - 0.2; t < release + 0.2; t += STEP) {
      const { pose } = sampleActor(pitcher, t);
      const now = { hips: pose.pelvis, hand: pose[hand], foot: pose[front] };
      if (before) {
        // Hips that go far for a ball are fast, but get there bit by bit. A jerk went 19 in one step.
        const was = speed;
        speed = length(sub(now.hips, before.hips)) / STEP;
        expect(speed).toBeLessThan(8);
        if (was) expect(Math.abs(speed - was)).toBeLessThan(1);
        // Faster than a pitch nothing on him goes.
        expect(length(sub(now.hand, before.hand)) / STEP).toBeLessThan(50);
        if (t > release - 0.1 && t < release + 0.1)
          expect(length(sub(now.foot, before.foot)) / STEP).toBeLessThan(1);
      }
      before = now;
    }
    // Professionals stride 75 to 85 percent of their height (Fleisig et al. 1999).
    const stride = sampleActor(pitcher, release).pose[front][2] / 1.83;
    expect(stride).toBeGreaterThan(0.65);
    expect(stride).toBeLessThan(0.9);
  }
});

it("throws an old recording, which doesn't say how fast the ball left, as it did before", () => {
  const event = structuredClone(thrown[0].script.event) as PitchEvent;
  const { releaseVelocity: _, ...flight } = event.recorded!.flight;
  const old = build({ ...event, recorded: { ...event.recorded!, flight } } as PitchEvent);
  const reach = old.pitcher.reaches.find(({ t }) => Math.abs(t - old.release) < 1e-6)!;
  expect(reach).toEqual({ t: old.release, hand: "throwing", target: flight.release, ease: 0.18 });
  const windup = old.pitcher.segments.findLast(({ motion }) => /windup|stretch/.test(motion))!;
  expect(windup.params.strides).toBeUndefined();
});
