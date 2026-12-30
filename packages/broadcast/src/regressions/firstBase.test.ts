import { FIRST } from "@blipit/scene3d/field/geometry";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { handPoint, sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { makeEngineTeams, startEngineGame } from "@test/helpers/engine";
import { recordedGame } from "@test/helpers/recordedGame";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { TICKS } from "../timeline/recordedBall";
import { distance, label, segmentAt } from "./games.testHelper";

const hipsAt = (track: ActorTrack, t: number) => {
  const { pose, root, scale } = sampleActor(track, t);
  return toWorld(root, scale, pose.pelvis);
};

// The bag is a rotated 18-inch square with FIRST at its outside corner.
const HALF = 0.2286;
const MIDDLE = FIRST[0] - HALF * Math.SQRT2;

/** Verify the pose at the end of the actual flight, including any blend or reach. */
const checkStretches = (script: PlayScript, hand: "L" | "R"): number => {
  const { actors, ball } = script;
  const first = actors.find(({ role }) => role === "1B")!;
  const batter = actors.find(({ role }) => role === "batter")!;
  let caught = 0;
  for (const [i, span] of ball.entries()) {
    const next = ball[i + 1];
    if (span.kind !== "flight" || next?.kind !== "held" || next.by !== "1B") continue;
    const t = span.t1;
    if (segmentAt(first, t).motion !== "field_stretch_first") continue;
    caught++;
    const where = label(script, "1B", t);
    expect(first.throws, where).toBe(hand);
    const { pose, root, scale } = sampleActor(first, t);
    const back = solePoint(pose, hand === "L" ? "l" : "r");
    const [x, y, z] = toWorld(root, scale, back);
    const across = (x - MIDDLE - (z - FIRST[1])) / Math.SQRT2;
    const gap = (MIDDLE - x + FIRST[1] - z) / Math.SQRT2 - HALF;
    // The ball of the foot sits just outside the infield edge, below the top of the bag.
    expect(Math.abs(across), where).toBeLessThan(HALF);
    expect(y, where).toBeGreaterThanOrEqual(0);
    expect(y, where).toBeLessThan(0.064);
    expect(gap, where).toBeGreaterThanOrEqual(0);
    expect(gap, where).toBeLessThan(0.05);
    expect(distance(handPoint(first, t, "glove"), span.to), where).toBeLessThan(0.05);
    for (let time = t - 0.5; time < t + 1; time += 1 / 30)
      expect(distance(hipsAt(first, time), hipsAt(batter, time)), where).toBeGreaterThan(0.6);
  }
  return caught;
};

it.each(["L", "R"] as const)(
  "keeps the back cleat against first on stretches (throws %s)",
  (hand) => {
    const teams = makeEngineTeams();
    for (const team of teams.playerOverrides)
      for (const player of Object.values(team))
        if (player.position === "1B") player.throwingHand = hand;
    const game = startEngineGame(1, teams);
    let caught = 0;
    let last = 0;
    game.playOut(() => {
      for (const event of game.events()) {
        if (event.seq <= last) continue;
        last = event.seq;
        if (event.kind !== "pitch" || !event.recorded?.track || event.outcome !== "in_play")
          continue;
        const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
        caught += checkStretches(script, hand);
      }
    });
    expect(caught).toBeGreaterThan(2);
  },
);

it("keeps the covering pitcher in possession through the recorded force at first", async () => {
  const event = (await recordedGame(37, 254)).findLast((e) => e.kind === "pitch");
  if (event?.kind !== "pitch" || !event.recorded?.track) throw Error("Missing pitch 254");
  const { steps } = event.recorded;
  const out = steps.find((step) => step.type === "out")?.out;
  const call = out?.call;
  if (!call || call.kind !== "force" || call.bag !== 1) throw Error("Missing force at first");
  const catchStep = steps.find((step) => step.type === "fielded" && step.by === call.by);
  if (catchStep?.type !== "fielded") throw Error("Missing covering catch");
  const script = buildPlayScript(event, {
    stage: null,
    pacing: "realistic",
    movement: currentMovement(),
  });
  const pitcher = script.actors.find((a) => a.role === "P")!;
  const batter = script.actors.find((a) => a.role === "batter")!;
  expect(pitcher.playerId).toBe(call.by);
  const caught = contactOf(script) + catchStep.tick / TICKS;
  const force = contactOf(script) + call.contactTick / TICKS;
  expect(force - caught).toBeGreaterThan(0.1);
  const flight = script.ball.find((s) => s.kind === "flight" && Math.abs(s.t1 - caught) < 1e-6);
  if (flight?.kind !== "flight") throw Error("Missing toss to pitcher");
  expect(distance(handPoint(pitcher, caught, "glove"), flight.to)).toBeLessThan(0.05);
  expect(distance(handPoint(pitcher, force, "glove"), sampleBall(script, force)!)).toBeLessThan(
    0.05,
  );

  const planted = (t: number) => {
    const { pose, root, scale } = sampleActor(pitcher, t);
    return (["l", "r"] as const).some((side) => {
      const [x, y, z] = toWorld(root, scale, solePoint(pose, side));
      const edge = (Math.abs(x - MIDDLE) + Math.abs(z - FIRST[1])) / Math.SQRT2;
      return edge <= HALF && Math.abs(y - 0.064) < 0.005;
    });
  };
  expect(planted(force - 1 / TICKS)).toBe(false);
  expect(planted(force)).toBe(true);
  expect(planted(force + 2 / TICKS)).toBe(true);
  for (let time = caught - 0.5; time < caught + 1; time += 1 / 60)
    expect(distance(hipsAt(pitcher, time), hipsAt(batter, time))).toBeGreaterThan(0.6);
  expect(planted(force)).toBe(true);
}, 60000);

it("gets a first baseman who runs the ball to the bag there in time for the out", async () => {
  const event = (await recordedGame(712, 252)).findLast((e) => e.kind === "pitch");
  if (event?.kind !== "pitch" || !event.recorded?.track) throw Error("Missing pitch 252");
  const out = event.recorded.steps.find((step) => step.type === "out")!.out;
  const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
  const first = script.actors.find(({ role }) => role === "1B")!;
  const called = contactOf(script) + (out.call?.contactTick ?? out.tick) / TICKS;
  const onBag = (t: number) => {
    const { pose, root, scale } = sampleActor(first, t);
    return (["l", "r"] as const).some((side) => {
      const [x, , z] = toWorld(root, scale, solePoint(pose, side));
      return (Math.abs(x - MIDDLE) + Math.abs(z - FIRST[1])) / Math.SQRT2 <= HALF + 0.05;
    });
  };
  let arrives = called - 1;
  while (!onBag(arrives) && arrives < called + 2) arrives += 1 / 60;
  // Up to 0.9 s at a jog, long enough for the batter to look safe.
  expect(arrives - called).toBeLessThan(0.45);
}, 60000);
