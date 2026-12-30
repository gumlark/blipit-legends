import type { Vec3 } from "@blipit/scene3d/field/geometry";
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
import { handPoint, handTurn, sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { beforeAll, expect, it } from "vitest";

import { makeEngineTeams, startEngineGame } from "@test/helpers/engine";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";

/**
 * Naftali: "Make sure that given how the ball is thrown with the pitchers hand and fingers at the
 * appropriate speed, that the ball really can go that fast and really will spin in the correct way".
 */
const OTHER_GAMES = Number(process.env.BROADCAST_SEED ?? 0);
const PITCHES = 14;

interface Thrown {
  script: PlayScript;
  pitcher: ActorTrack;
  release: number;
  flight: NonNullable<PitchEvent["recorded"]>["flight"];
}

const thrown: Thrown[] = [];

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

/** Four pitchers from as many games, with either hand, so that several builds and slots throw. */
beforeAll(async () => {
  for (const [game, hand] of (["R", "L", "L", "R"] as const).entries()) {
    const teams = JSON.parse(
      JSON.stringify(makeEngineTeams()).replaceAll("-arm", `-${OTHER_GAMES}${game}arm`),
    ) as ReturnType<typeof makeEngineTeams>;
    for (const team of teams.playerOverrides ?? [])
      for (const [id, player] of Object.entries(team))
        if (id.includes("arm")) player.handedness = hand;
    const played = startEngineGame(3 + game + OTHER_GAMES, teams, await loadGameEngine());
    const seen = new Map<number, PitchEvent>();
    for (let i = 0; i < 40; i++) {
      played.pitch();
      for (const event of played.events()) if (event.kind === "pitch") seen.set(event.seq, event);
    }
    const pitches = [...seen.values()].filter((event) => event.recorded?.flight.releaseVelocity);
    for (const event of pitches.slice(0, PITCHES)) {
      await takeTurn();
      thrown.push(build(event));
    }
  }
}, 120_000);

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

it("moves hips, elbow and feet without a jerk, on a stride as long as a professional's", () => {
  const STEP = 0.004;
  for (const { pitcher, release } of thrown) {
    const [front, hand] = pitcher.throws === "R" ? ["footL", "handR"] as const : ["footR", "handL"] as const; // prettier-ignore
    let before: { hips: Vec3; hand: Vec3; foot: Vec3 } | null = null;
    for (let t = release - 0.2; t < release + 0.2; t += STEP) {
      const { pose } = sampleActor(pitcher, t);
      const now = { hips: pose.pelvis, hand: pose[hand], foot: pose[front] };
      if (before) {
        expect(length(sub(now.hips, before.hips)) / STEP).toBeLessThan(6);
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
