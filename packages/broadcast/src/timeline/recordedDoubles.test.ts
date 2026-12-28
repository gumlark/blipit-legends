import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { bagInset, BALL_RADIUS, distance, SECOND, THIRD } from "@blipit/scene3d/field/geometry";
import { getMotionInfo, jointsOf } from "@blipit/scene3d/motion";
import { ballPoint, solePoint } from "@blipit/scene3d/motion/reach";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import {
  HAND_CHANGE,
  handPoint,
  sampleActor,
  sampleBall,
  sampleRoot,
  toWorld,
} from "@blipit/scene3d/timeline/sampling";
import type { ActorSegment } from "@blipit/scene3d/timeline/types";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import * as gamePhysics from "@feat/gameplay/engineAdapter/physics";
import { expect, it, vi } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { recordedGame } from "@test/helpers/recordedGame";

import { isSlide, slidesWith, turnFor } from "./baserunning";
import { buildPlayScript } from "./buildScript";
import { wayOf } from "./followTrack";
import { gotAwayOf } from "./gotAway";
import { TICKS } from "./recordedBall";

const playback = () => {
  const movement = gamePhysics.currentMovement();
  if (!movement) throw Error("Load the game physics before replaying a live pitch");
  return { stage: null, pacing: "realistic" as const, movement };
};

// Exercise today's pitch tracking independently of the fixed motion fixtures.
// Pick the first clean hops by their recorded facts, never by pitch number.
it("shows the live engine's first bounce at its recorded time and position", async () => {
  const game = startEngineGame(37, {}, await loadGameEngine());
  let checked = 0;
  for (let i = 0; i < 100 && checked < 3; i++) {
    const previous = game.events().at(-1)?.seq ?? -1;
    game.pitch();
    const event = game.events().findLast((e) => e.seq > previous && e.kind === "pitch");
    if (event?.kind !== "pitch" || !event.recorded?.path || !event.recorded.track) continue;
    const { path, steps } = event.recorded;
    const pickup = steps.find((step) => step.type === "fielded");
    if (!pickup || pickup.inAir || pickup.tick <= path.lands + 2) continue;
    const bounce = path.points.find(([tick]) => tick === path.lands);
    if (!bounce || bounce[0] < 2) continue;
    const script = buildPlayScript(event, playback());
    const t = contactOf(script) + path.lands / TICKS;
    const ball = sampleBall(script, t)!;
    expect(ball[0]).toBeCloseTo(bounce[1], 4);
    expect(ball[1]).toBeCloseTo(BALL_RADIUS, 4);
    expect(ball[2]).toBeCloseTo(bounce[3], 4);
    expect(sampleBall(script, t - 0.01)![1]).toBeGreaterThan(BALL_RADIUS);
    checked++;
  }
  expect(checked).toBe(3);
}, 30000);

it("keeps the solved sliding glove on a deflection and shows it carom away", async () => {
  const event = await pitchAt(15, 14);
  const miss = event.recorded!.steps.find((s) => s.type === "misplayed");
  if (!miss?.deflection || miss.touchTick === undefined) throw Error("No recorded ricochet");
  expect(miss.skid?.kind).toBe("slide");
  expect(event.result).toBe("single");
  const script = buildPlayScript(event, playback());
  const contact = contactOf(script);
  const actor = script.actors.find((a) => a.playerId === miss.by)!;
  const t = contact + miss.touchTick / TICKS;
  const { pose, root, scale } = sampleActor(actor, t);
  const joints = jointsOf(pose);
  const pocket = toWorld(
    root,
    scale,
    ballPoint({ ...pose, handL: joints.hand_l, handR: joints.hand_r }, "glove", actor.throws),
  );
  const gap = (time: number) =>
    Math.hypot(...sampleBall(script, time)!.map((v, i) => v - pocket[i]));
  expect(gap(t + 0.1)).toBeGreaterThan(0.5);
  expect(gap(t)).toBeLessThan(0.01);
  expect(gap(t - 0.1)).toBeGreaterThan(0.5);
}, 45000);

it("carries just one slide through the high attempt and the dropped ball", async () => {
  const event = await pitchAt(37, 4);
  const spill = event.recorded!.steps.find((s) => s.type === "misplayed");
  if (spill?.touchTick === undefined || spill.skid?.kind !== "slide")
    throw Error("Expected a sliding deflection");
  const script = buildPlayScript(event, playback());
  const t = contactOf(script) + spill.touchTick / TICKS;
  const actor = script.actors.find((a) => a.playerId === spill.by)!;
  const pelvis = (when: number) => {
    const { root, scale, pose } = sampleActor(actor, when);
    const [x, , z] = toWorld(root, scale, pose.pelvis);
    return [x, z] as const;
  };
  const speed = (i: number) => distance(pelvis(t + i / 10), pelvis(t + (i + 1) / 10)) * 10;
  // A 20 ms contact interval can contain a start or end of the step.
  // Compare 100 ms windows to distinguish stride variation from another push.
  expect(speed(-1)).toBeGreaterThan(5);
  for (let i = -3; i <= 6; i++) expect(speed(i + 1)).toBeLessThan(speed(i) + 0.65);
  expect(speed(6)).toBeLessThan(speed(0) * 0.6);
  expect(
    Math.hypot(...handPoint(actor, t, "glove").map((v, i) => v - sampleBall(script, t)![i])),
  ).toBeLessThan(0.01);
  // Brake before the pocket reaches the ball, then turn low to pick up
  // the drop. Standing between clips made the gather look like a new play.
  expect(speed(0)).toBeLessThan(speed(-4) * 0.8);
  const pickup = event.recorded!.steps.find((s) => s.type === "fielded");
  if (!pickup || pickup.by !== spill.by) throw Error("Expected a second chance");
  const at = t + (pickup.tick - spill.touchTick) / TICKS;
  for (let frame = 0; frame <= TICKS; frame++) {
    const { root, scale, pose } = sampleActor(actor, at - frame / TICKS);
    expect(toWorld(root, scale, pose.pelvis)[1]).toBeLessThan(0.7);
  }
  expect(
    Math.hypot(...handPoint(actor, at, "glove").map((v, i) => v - sampleBall(script, at)![i])),
  ).toBeLessThan(0.01);
}, 45000);

it.each([
  [3, 18, "P", 3.82, "live"],
  [18, 121, "P", 4.08, "live"],
  [5, 44, "SS", 1.88, "live"],
  [4, 42, "1B", 0.4, "live"],
  // Preserve the original tag up the first-base line and the slide
  // before a throw to third. Their pursuit changed with leg drive.
  [37, 81, "P", 4.08, "preBody"],
  [17, 241, "1B", 0.4, "preBody"],
] as const)(
  "keeps the rendered pursuit continuous in %i/%i for %s",
  async (seed, pitch, role, when, source) => {
    const event = await pitchAt(seed, pitch, source);
    const script = buildPlayScript(event, playback());
    const zero = contactOf(script);
    const actor = script.actors.find((a) => a.role === role)!;
    expect(
      actor.segments.some(
        (s) =>
          s.motion ===
          (role === "P" ? "field_catch_run" : role === "SS" ? "field_catch_high" : "field_slide"),
      ),
    ).toBe(true);
    const hips = (t: number) => {
      const { root, scale, pose } = sampleActor(actor, t);
      const [x, , z] = toWorld(root, scale, pose.pelvis);
      return [x, z] as const;
    };
    // Compare adjoining 80 ms intervals at several frame offsets. A key
    // discontinuity can otherwise fall on the boundary of two samples.
    const dt = 4 / TICKS;
    const speed = (t: number) => distance(hips(t - dt), hips(t)) / dt;
    for (let frame = -12; frame <= 12; frame++) {
      const at = zero + when + frame / 60;
      const pace = speed(at);
      expect(pace).toBeLessThan(12);
      expect(pace - speed(at - dt)).toBeLessThan(4);
    }
  },
  45000,
);

it("gets to one knee without standing or moving back to the dive takeoff", async () => {
  const event = await pitchAt(8, 221);
  const steps = event.recorded!.steps;
  const grab = steps.find((s) => s.type === "fielded");
  const pass = steps.find((s) => s.type === "threw");
  if (grab?.touchTick === undefined || !pass?.fromKnees) throw Error("No kneeling throw");
  expect(grab.skid?.kind).toBe("dive");
  expect(event.result).toBe("ground_out");
  const script = buildPlayScript(event, playback());
  const contact = contactOf(script);
  const actor = script.actors.find((a) => a.playerId === pass.by)!;
  const touch = contact + grab.touchTick / TICKS;
  const frame = sampleActor(actor, touch);
  const joints = jointsOf(frame.pose);
  const pocket = toWorld(
    frame.root,
    frame.scale,
    ballPoint({ ...frame.pose, handL: joints.hand_l, handR: joints.hand_r }, "glove", actor.throws),
  );
  expect(Math.hypot(...sampleBall(script, touch)!.map((v, i) => v - pocket[i]))).toBeLessThan(0.01);
  const release = contact + pass.tick / TICKS;
  const pelvis = (t: number) => {
    const { pose, root, scale } = sampleActor(actor, t);
    return toWorld(root, scale, pose.pelvis);
  };
  for (let t = contact + grab.touchTick / TICKS; t < release; t += 0.01) {
    const [x, y, z] = pelvis(t);
    const [a, , b] = pelvis(t + 0.01);
    expect(y).toBeLessThan(0.57);
    expect(Math.hypot(x - a, z - b)).toBeLessThan(0.13);
  }
  expect(sampleBall(script, release)).toEqual(handPoint(actor, release, "throwing"));
}, 45000);

it.each([
  [5, 288, "preBody", "slide"],
  [15, 25, "preBody", "dive"],
  [8, 221, "live", "dive"],
  [9, 112, "live", "dive"],
  [4, 215, "live", "dive"],
  [26, 56, "live", "dive"],
] as const)(
  "supports the rise into a kneeling throw %i/%i",
  async (seed, pitch, source, skid) => {
    const event = await pitchAt(seed, pitch, source);
    const pass = event.recorded!.steps.find((s) => s.type === "threw");
    if (!pass?.fromKnees) throw Error("No kneeling throw");
    const grab = event.recorded!.steps.find((s) => s.type === "fielded");
    expect(grab?.skid?.kind).toBe(skid);
    const script = buildPlayScript(event, playback());
    const actor = script.actors.find((a) => a.playerId === pass.by)!;
    const release = contactOf(script) + pass.tick / TICKS;
    const front = actor.throws === "R" ? "l" : "r";
    const rear = front === "l" ? "r" : "l";
    const frames = Array.from({ length: 73 }, (_, i) => {
      const { root, scale, pose } = sampleActor(actor, release - 0.6 + i / 120);
      const joints = jointsOf(pose);
      const feet = { ...pose, footL: joints.foot_l, footR: joints.foot_r };
      const world = (p: Vec3) => toWorld(root, scale, p);
      return {
        lead: world(solePoint(feet, front)),
        trail: world(solePoint(feet, rear)),
        frontKnee: world(joints[`calf_${front}`]),
        knee: world(joints[`calf_${rear}`]),
        hip: world(pose.pelvis),
      };
    });
    const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    // Two frames on a 24 fps broadcast. The rear cleat used to cover
    // almost a metre here and leave the seated fielder hanging in midair.
    const stride = 10;
    frames.forEach(({ lead, trail, knee, frontKnee, hip }, i) => {
      expect(Math.min(lead[1], trail[1])).toBeGreaterThan(-0.003);
      expect(Math.min(knee[1], frontKnee[1])).toBeGreaterThan(0.015);
      // A seated player braces with the lead sole. From a prone dive the
      // rear knee supports the roll until the cleat comes around.
      if (hip[1] > 0.19) expect(lead[1] < 0.02 || knee[1] < 0.11).toBe(true);
      if (i >= (skid === "slide" ? 10 : 17)) expect(lead[1]).toBeLessThan(0.01);
      if (i >= 36) {
        expect(knee[1]).toBeGreaterThan(0.065);
        expect(knee[1]).toBeLessThan(0.14);
        expect(trail[1]).toBeLessThan(0.01);
      }
      if (i > 0) {
        const last = frames[i - 1];
        expect(gap(trail, last.trail)).toBeLessThan(0.095);
        expect(gap(knee, last.knee)).toBeLessThan(0.095);
        expect(gap(frontKnee, last.frontKnee)).toBeLessThan(0.095);
      }
      if (i >= stride) {
        expect(gap(trail, frames[i - stride].trail)).toBeLessThan(skid === "slide" ? 0.7 : 0.85);
      }
    });
  },
  45000,
);

const recordedSteal = async () => {
  const event = recordedGame(38, 25, await loadGameEngine()).findLast((e) => e.kind === "steal");
  if (event?.kind !== "steal" || !event.recorded?.track) throw Error("No recorded steal");
  return { event, steps: event.recorded.steps, track: event.recorded.track };
};

it("shows a retouch followed by the catch without inventing a tag on a steal", async () => {
  const { event, steps, track } = await recordedSteal();
  const slide = track.slides!.find((s) => s.bag === 2)!;
  const taken = steps.find((s) => s.type === "fielded")!;
  expect(track.calls?.some((c) => c.kind === "tag")).toBeFalsy();
  expect(slide.kind).toBe("head");
  expect(slide.contact).toBeLessThan(slide.lost!);
  expect(slide.lost).toBeLessThan(slide.retouch!);
  expect(slide.retouch).toBeLessThan(taken.tick);
  const script = buildPlayScript(event, playback());
  const runner = script.actors.find((a) => a.playerId === slide.runner)!;
  const segment = runner.segments.find((s) => s.motion === "slide_head")!;
  const zero = moment(segment, "touch") - slide.contact! / TICKS;
  const got = script.ball.find((s) => s.kind === "held" && s.by !== "C" && s.t0 > zero)!;
  expect(got.t0).toBeCloseTo(zero + taken.tick / TICKS, 5);
  const receiver = script.actors.find((a) => a.playerId === taken.by)!;
  expect(receiver.segments.some((s) => s.motion === "field_tag")).toBe(false);
  expect(sampleBall(script, got.t0 + 0.1)).toEqual(handPoint(receiver, got.t0 + 0.1, "glove"));
  expect(script.revealAt).toBeGreaterThan(got.t0);
  for (const [tick, x, z] of [...slide.points].reverse()) {
    if (tick < slide.contact!) break;
    const { pose, scale, root } = sampleActor(runner, zero + tick / TICKS);
    const hand = toWorld(root, scale, pose[slidesWith("slide_head", segment.params.side)]);
    expect(Math.hypot(hand[0] - x / 100, hand[2] - z / 100)).toBeLessThan(0.01);
  }
}, 45000);

it("keeps a recorded late tag on the runner even when called safe", async () => {
  const { event, steps, track } = await recordedSteal();
  const slide = track.slides!.find((s) => s.bag === 2)!;
  const taken = steps.find((s) => s.type === "fielded")!;
  const contactTick = taken.tick + 12.5;
  const [, x, z] = slide.points.at(-1)!;
  const tagPoint: [number, number, number] = [x / 100, 0.18, z / 100];
  const script = buildPlayScript(
    {
      ...event,
      recorded: {
        ...event.recorded!,
        track: {
          ...track,
          calls: [
            {
              runner: slide.runner,
              by: taken.by,
              bag: 2,
              kind: "tag",
              tagPoint,
              contactTick,
              arrivalTick: slide.retouch,
              out: false,
              correct: true,
              screened: false,
            },
          ],
        },
      },
    },
    playback(),
  );
  const zero = script.ball.find((s) => s.kind === "flight")!.t1;
  const receiver = script.actors.find((a) => a.playerId === taken.by)!;
  const t = zero + contactTick / TICKS;
  expect(receiver.segments.some((s) => s.motion === "field_tag")).toBe(true);
  expect(receiver.reaches.find((r) => r.t === t && r.hand === "glove")?.target).toEqual(tagPoint);
  expect(script.cues.filter((c) => c.kind === "umpire")).toEqual([
    expect.objectContaining({ call: "safe", t: script.revealAt }),
  ]);
  expect(script.revealAt).toBeGreaterThan(t);
}, 45000);

it("keeps an unfielded steal throw loose without a glove sound or tag", async () => {
  const { event, steps, track } = await recordedSteal();
  const pass = steps.find((s) => s.type === "threw");
  if (!pass?.path) throw Error("Missing throw path");
  const script = buildPlayScript(
    {
      ...event,
      recorded: { ...event.recorded!, track, steps: steps.filter((s) => s.type !== "fielded") },
    },
    playback(),
  );
  const release = script.ball.find((s) => s.kind === "flight")!.t1 + pass.tick / TICKS;
  expect(script.actors.some((a) => a.segments.some((s) => s.motion === "field_tag"))).toBe(false);
  expect(
    script.cues.some((c) => c.kind === "sound" && c.sound === "glove_catch" && c.t > release),
  ).toBe(false);
  expect(script.ball.some((s) => s.kind === "held" && s.t1 > release + 1e-6)).toBe(false);
  expect(script.ball.some((s) => s.kind === "flight" && s.t0 >= release - 1e-6)).toBe(true);
}, 45000);

it("slides over the inside corner of third, loses the bag and gets a foot back", async () => {
  // Preserve the original late throw and hook back to third.
  const e = await pitchAt(113, 112, "preBody");
  const slide = e.recorded!.track!.slides!.find((s) => s.bag === 3)!;
  expect(slide.kind).toBe("hook");
  expect(slide.retouch!).toBeGreaterThan(slide.lost!);
  const script = buildPlayScript(e, playback());
  const runner = script.actors.find((a) => a.playerId === slide.runner)!;
  const first = runner.segments.find((s) => s.motion === "slide_hook")!;
  const zero = moment(first, "touch") - slide.contact! / TICKS;
  // The mesh sits entirely inside the foul line. Test the leading shoe
  // against its rotated square, using the corner on the base path.
  const gap = (tick: number) => {
    const { root, pose, scale } = sampleActor(runner, zero + tick / TICKS);
    const [x, , z] = toWorld(root, scale, pose[slidesWith("slide_hook", first.params.side)]);
    const centerX = THIRD[0] + 0.2286 * Math.SQRT2;
    return (Math.abs(x - centerX) + Math.abs(z - THIRD[1])) / Math.SQRT2 - 0.2286;
  };
  // The throw is late. The third baseman must leave the hook lane
  // clear instead of running straight through the slide to meet it.
  const covering = script.actors.find((a) => a.role === "3B")!;
  const hips = (who: typeof runner, t: number) => {
    const { pose, root, scale } = sampleActor(who, t);
    const [x, , z] = toWorld(root, scale, pose.pelvis);
    return [x, z] as const;
  };
  for (let t = zero + slide.contact! / TICKS; t < zero + slide.retouch! / TICKS; t += 0.01)
    expect(distance(hips(covering, t), hips(runner, t))).toBeGreaterThan(0.85);
  const reach = 0.055;
  expect(gap(Math.floor((slide.lost! + slide.retouch!) / 2))).toBeGreaterThan(reach);
  expect(gap(Math.ceil(slide.contact!))).toBeLessThan(reach + 0.008);
  expect(gap(Math.ceil(slide.retouch!))).toBeLessThan(reach + 0.008);
}, 45000);

// Freeze the pre-body physics inputs for old recordings without embedding
// saved games. Only the pitch simulation uses this port. All replays, even
// these edge cases, use the same live movement profile in playback().
const preBodyEngine = async () => {
  const { sweepSphereCapsule, tagArm } = await gamePhysics.loadGamePhysics();
  const original = vi.spyOn(gamePhysics, "loadGamePhysics").mockResolvedValueOnce({
    sweepSphereCapsule,
    tagArm,
  });
  return loadGameEngine().finally(() => original.mockRestore());
};

const pitchAt = async (seed: number, pitch: number, source: "live" | "preBody" = "live") => {
  const engine = source === "preBody" ? await preBodyEngine() : await loadGameEngine();
  const event = recordedGame(seed, pitch, engine).findLast((e) => e.kind === "pitch");
  if (event?.kind !== "pitch" || !event.recorded?.track)
    throw new Error(`Missing pitch ${pitch} for seed ${seed}`);
  return event;
};

it("centres the exchange while the outfielder's hands are together", async () => {
  const event = await pitchAt(20, 55);
  const script = buildPlayScript(event, playback());
  const fielder = script.actors.find((a) => a.role === "CF")!;
  const segment = script.ball.find(
    (b) => b.kind === "held" && b.by === "CF" && b.hand === "throwing",
  )!;
  const t = segment.t0 + HAND_CHANGE / 2;
  const gap = (time: number) => {
    const a = handPoint(fielder, time, "glove");
    const b = handPoint(fielder, time, "throwing");
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  };
  expect(gap(t)).toBeLessThan(0.1);
  expect(gap(t)).toBeLessThan(gap(t + HAND_CHANGE));
  expect(gap(t)).toBeLessThan(gap(t - HAND_CHANGE));
  expect(sampleBall(script, t + HAND_CHANGE)).toEqual(
    handPoint(fielder, t + HAND_CHANGE, "throwing"),
  );
});

const double = async (seed: number, pitch: number) => {
  const event = await pitchAt(seed, pitch);
  if (event.result !== "double" || !event.recorded?.track)
    throw new Error(`Expected a recorded double in game ${seed} on pitch ${pitch}`);
  const { steps, track } = event.recorded;
  const safe = steps.find(
    (s) => s.type === "touched" && s.bag === 2 && s.runner === event.batterId,
  );
  const caught = steps.findLast((s) => s.type === "fielded");
  if (safe?.type !== "touched" || caught?.type !== "fielded") throw new Error("Missing base race");
  const script = buildPlayScript(event, playback());
  const contact = contactOf(script);
  const runner = script.actors.find((a) => a.role === "batter")!;
  const receiver = script.actors.find((a) => a.playerId === caught.by)!;
  return {
    event,
    caught,
    script,
    runner,
    receiver,
    track,
    contact,
    safeAt: contact + safe.tick / TICKS,
    heldAt: contact + caught.tick / TICKS,
  };
};

it("shows a missed bag on the first pass and delays the call until the hand returns", async () => {
  const { event, track, contact } = await double(66, 36);
  const slide = track.slides!.find((s) => s.runner === event.batterId && s.bag === 2)!;
  const first = Math.ceil(slide.contact!);
  // Miss the side of second by a hand's breadth, then reach back from beyond the bag.
  const point = (dt: number, along: number, side: number): [number, number, number] => [
    first + dt,
    Math.round(100 * (side - along) * Math.SQRT1_2),
    Math.round(100 * (SECOND[1] - (along + side) * Math.SQRT1_2)),
  ];
  const points = [
    point(-5, -0.8, 0.25),
    point(0, -0.2, 0.38),
    point(5, 0.22, 0.38),
    point(10, 0.5, 0.38),
    point(15, 0.6, 0.38),
    point(20, 0.47, 0.3),
    point(25, 0.27, 0.17),
  ];
  const recovered = first + 25;
  const script = buildPlayScript(
    {
      ...event,
      recorded: {
        ...event.recorded!,
        track: { ...track, slides: [{ ...slide, kind: "head", contact: recovered, points }] },
      },
    },
    playback(),
  );
  const runner = script.actors.find((a) => a.role === "batter")!;
  const segment = runner.segments.find((s) => s.motion === "slide_head")!;
  const limb = slidesWith("slide_head", segment.params.side);
  for (const [tick, x, z] of points.slice(1)) {
    const { pose, root, scale } = sampleActor(runner, contact + tick / TICKS);
    const hand = toWorld(root, scale, pose[limb]);
    expect(Math.hypot(hand[0] - x / 100, hand[2] - z / 100)).toBeLessThan(0.01);
    expect(hand[1]).toBeLessThan(0.2);
  }
  expect(script.revealAt).toBeGreaterThan(contact + recovered / TICKS);
}, 45000);

it("a loose relay skips away from second without a tag or possession until recovered", async () => {
  // The same close race, but the shortstop fails to squeeze the throw.
  const { event, caught, contact, heldAt } = await double(66, 36);
  const recorded = event.recorded!;
  const { by, tick, effort, n, pitchNo } = caught;
  const [x, z] = SECOND;
  const script = buildPlayScript(
    {
      ...event,
      recorded: {
        ...recorded,
        steps: [
          ...recorded.steps.filter((s) => s !== caught),
          {
            type: "misplayed",
            n,
            pitchNo,
            by,
            how: "drop",
            tick,
            effort,
            deflection: {
              startTick: tick,
              lands: 18,
              leaves: null,
              points: [
                [0, x, 1, z],
                [18, x + 0.4, 0, z],
                [24, x + 0.5, 0.18, z],
                [32, x + 0.6, 0, z],
                [60, x + 0.9, 0, z],
              ],
            },
          },
          { type: "fielded", n: n + 1, pitchNo, by, tick: tick + 60, inAir: false, effort },
        ],
      },
    },
    playback(),
  );
  const recovery = contact + (tick + 60) / TICKS;
  const receiver = script.actors.find((a) => a.playerId === by)!;
  expect(
    receiver.segments.some((s) => s.motion === "field_tag" || s.motion === "field_pivot"),
  ).toBe(false);
  expect(
    script.ball.some((s) => s.kind === "held" && s.t1 > heldAt && s.t0 < recovery - 1e-6),
  ).toBe(false);
  expect(
    script.ball.some(
      (s) => s.kind === "held" && s.by === receiver.role && Math.abs(s.t0 - recovery) < 1e-6,
    ),
  ).toBe(true);
  // Scrub in both directions. The sampled player track has no such rebound.
  for (const tickAfter of [18, 24, 32, 24, 18]) {
    const ball = sampleBall(script, heldAt + tickAfter / TICKS)!;
    expect(ball[1]).toBeCloseTo(tickAfter === 24 ? 0.18 : BALL_RADIUS, 5);
  }
  expect(sampleBall(script, recovery + 0.01)).toEqual(
    handPoint(receiver, recovery + 0.01, "glove"),
  );
}, 45000);

it("a throw that goes through untouched never snaps to the glove or cues a tag", async () => {
  const { event, caught, heldAt } = await double(66, 36);
  const recorded = event.recorded!;
  const { by, tick, effort, n, pitchNo } = caught;
  const script = buildPlayScript(
    {
      ...event,
      recorded: {
        ...recorded,
        steps: recorded.steps.map((step) =>
          step === caught
            ? { type: "misplayed", n, pitchNo, by, how: "drop", effort, tick, untouched: true }
            : step,
        ),
      },
    },
    playback(),
  );
  const receiver = script.actors.find((a) => a.playerId === by)!;
  expect(
    receiver.segments.some((s) => s.motion === "field_tag" || s.motion === "field_pivot"),
  ).toBe(false);
  expect(
    script.cues.some(
      (cue) => cue.kind === "sound" && cue.sound === "glove_catch" && cue.t >= heldAt - 1e-6,
    ),
  ).toBe(false);
  expect(script.ball.some((s) => s.kind === "held" && s.t1 > heldAt)).toBe(false);
  for (const t of [heldAt + 0.01, heldAt - 0.01])
    expect(script.ball.some((s) => s.kind === "flight" && s.t0 <= t && t < s.t1)).toBe(true);
}, 45000);

const moment = (segment: ActorSegment, marker: "catch" | "touch") =>
  segment.t0 - segment.offset + getMotionInfo(segment.motion).markers[marker]!;

it("pulls up on second when the cutoff takes the ball far away", async () => {
  const { script, runner, receiver, track, contact, safeAt, heldAt } = await double(2, 17);
  const path = wayOf(track, runner.playerId, contact).filter(({ t }) => t >= safeAt);
  expect(path.length).toBeGreaterThan(1);
  expect(path.every(({ at }) => distance(at, SECOND) < 0.02)).toBe(true);
  expect(distance(sampleRoot(receiver, heldAt).at, SECOND)).toBeGreaterThan(30);
  expect(script.actors.some((a) => a.segments.some((s) => s.motion === "field_tag"))).toBe(false);
  // Include the rest of the picture, even after the recorded samples run out.
  const gap = (t: number) => distance(sampleRoot(runner, t).at, SECOND);
  for (let t = heldAt; t <= script.duration; t += 0.04) expect(gap(t)).toBeLessThan(0.5);
  expect(gap(script.duration)).toBeLessThan(0.5);
  // Second is an 18-inch square turned 45 degrees. Check the planted cleat,
  // not just the actor's centre or its final frame.
  for (let t = heldAt; t <= script.duration; t += 0.1) {
    const { pose, root, scale } = sampleActor(runner, t);
    const planted = (["l", "r"] as const).some((side) => {
      const [x, y, z] = toWorld(root, scale, solePoint(pose, side));
      const [dx, dz] = [x - SECOND[0], z - SECOND[1]];
      return y < 0.11 && (Math.abs(dx) + Math.abs(dz)) / Math.SQRT2 < 0.2286;
    });
    expect(planted).toBe(true);
  }
});

it("a real turn is bounded by both the recorded advance and the return throw", () => {
  expect(turnFor({ arrive: 8, turnLimit: 6.5 })).toBe(6.5);
  expect(turnFor({ arrive: 8, turnLimit: 6.5, ballAt: 9 })).toBe(0);
  expect(turnFor({ arrive: 8, turnLimit: 0.01 })).toBe(0);
});

it("sweeps late with the ball in the glove as the slide beats the throw", async () => {
  const { script, runner, receiver, track, contact, safeAt, heldAt } = await double(66, 36);
  const slide = runner.segments.find((s) => isSlide(s.motion))!;
  const tag = receiver.segments.find((s) => s.motion === "field_tag")!;
  const swipe = moment(tag, "touch");
  expect(heldAt - safeAt).toBeCloseTo(0.3);
  const touch = track.slides!.find((s) => s.runner === runner.playerId && s.bag === 2)!.contact!;
  expect(moment(slide, "touch")).toBeCloseTo(contact + touch / TICKS, 5);
  expect(moment(slide, "touch")).toBeLessThan(heldAt);
  expect(moment(tag, "catch")).toBeCloseTo(heldAt);
  expect(swipe).toBeGreaterThan(heldAt);
  expect(swipe).toBeLessThan(script.revealAt);
  expect(script.revealAt).toBeCloseTo(heldAt + 0.5);
  expect(script.cues.filter((c) => c.kind === "umpire")).toEqual([
    expect.objectContaining({ call: "safe", t: script.revealAt }),
  ]);
  if (!isSlide(slide.motion)) throw new Error("Expected a slide");
  const limb = slidesWith(slide.motion, slide.params.side);
  for (const t of [heldAt, swipe, script.revealAt]) {
    const { root, pose, scale } = sampleActor(runner, t);
    const hand = toWorld(root, scale, pose[limb]);
    expect(distance([hand[0], hand[2]], SECOND)).toBeLessThan(0.25);
    const ball = sampleBall(script, t)!;
    expect(ball).toEqual(handPoint(receiver, t, "glove"));
    if (t === swipe) expect(Math.hypot(...ball.map((v, i) => v - hand[i]))).toBeLessThan(0.45);
  }
});

// The logical hand target can be metres beyond the arm. Use the solved
// joints the mesh draws, for a catcher, a backup and an errant throw.
it.each([
  { seed: 40, pitch: 4, role: "C" },
  { seed: 66, pitch: 56, role: "2B" },
  { seed: 22, pitch: 31, role: "1B" },
])(
  "$role closes the glove on the recorded loose ball ($seed, pitch $pitch)",
  async ({ seed, pitch, role }) => {
    const event = await pitchAt(seed, pitch);
    const steps = event.recorded!.steps;
    const miss = steps.find((s) => s.type === "misplayed");
    const pickup = steps.findLast((s) => s.type === "fielded");
    // On a relay the second throw can get away from the receiver.
    const pass = steps.findLast((s) => s.type === "threw" && miss && s.tick <= miss.tick);
    if (!miss || !pickup || pass?.type !== "threw" || !pass.path)
      throw Error("Missing loose throw");
    const path = miss.deflection ?? pass.path;
    const [, x, , z] = path.points.at(-1)!;
    const script = buildPlayScript(event, playback());
    const contact = contactOf(script);
    const recover = contact + pickup.tick / TICKS;
    const receiver = script.actors.find((a) => a.playerId === pickup.by)!;
    expect(receiver.role).toBe(role);
    expect(
      script.ball.some(
        (s) => s.kind === "held" && s.t1 > contact + miss.tick / TICKS && s.t0 < recover,
      ),
    ).toBe(false);
    const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const pocket = (at: number) => {
      const { pose, root, scale } = sampleActor(receiver, at);
      const joints = jointsOf(pose);
      const actual = ballPoint(
        { ...pose, handL: joints.hand_l, handR: joints.hand_r },
        "glove",
        receiver.throws,
      );
      return toWorld(root, scale, actual);
    };
    // These throws roll to rest before the pickup. The glove has to get
    // there, with the ball staying put until it is actually gathered.
    expect(path.startTick + path.points.at(-1)![0]).toBeLessThanOrEqual(pickup.tick);
    expect(gap(pocket(recover - 0.1), sampleBall(script, recover - 0.1)!)).toBeGreaterThan(0.08);
    expect(gap(sampleBall(script, recover - 0.001)!, [x, BALL_RADIUS, z])).toBeLessThan(0.001);
    expect(gap(pocket(recover), [x, BALL_RADIUS, z])).toBeLessThan(0.001);
    for (let frame = -20; frame <= 40; frame++) {
      const t = recover + frame / 100;
      const glove = pocket(t);
      const ball = sampleBall(script, t)!;
      expect(gap(glove, handPoint(receiver, t, "glove"))).toBeLessThan(0.001);
      if (frame >= 0) expect(gap(ball, glove)).toBeLessThan(0.001);
      // Through the scoop, neither a jump from the turf nor a quick
      // stretch of the wrist may bridge the gap. The arm lifts after it.
      if (Math.abs(frame) <= 10) {
        expect(gap(ball, sampleBall(script, t - 0.01)!)).toBeLessThan(0.03);
        expect(gap(glove, pocket(t - 0.01))).toBeLessThan(0.03);
      }
    }
  },
  45000,
);

it.each([
  { seed: 90, pitch: 47, bag: 4, out: false, kind: "hook", way: 1 },
  { seed: 20, pitch: 55, bag: 4, out: true, kind: "feet", way: 1 },
  { seed: 23, pitch: 60, bag: 2, out: true, kind: "feet", way: 1 },
  { seed: 6, pitch: 67, bag: 3, out: true, kind: "hook", way: 1 },
  { seed: 66, pitch: 111, bag: 3, out: true, kind: "hook", way: 1 },
  { seed: 49, pitch: 49, bag: 2, out: true, kind: "head", way: -1 },
])(
  "plants for the recorded sweep without snapping back to a second tag ($seed, pitch $pitch)",
  async ({ seed, pitch, bag, out, kind, way }) => {
    const event = await pitchAt(seed, pitch);
    const { steps, track } = event.recorded!;
    const call = track!.calls?.find((c) => c.kind === "tag" && c.bag === bag);
    if (!call?.tagPoint) throw Error("Expected a recorded tag");
    expect(call.out).toBe(out);
    expect(track!.slides?.find((s) => s.runner === call.runner && s.bag === bag)).toMatchObject({
      kind,
      way,
    });
    const catchStep = steps.findLast((s) => s.type === "fielded" && s.by === call.by);
    if (catchStep?.type !== "fielded") throw Error("Expected the throw to be caught");
    const script = buildPlayScript(event, playback());
    // A low pitch can bounce before it glances off the mitt (6/67).
    // Its play starts at the catcher, while a hit starts at the bat.
    const away = gotAwayOf(event);
    const zero = away
      ? moment(
          script.actors
            .find((a) => a.role === "C")!
            .segments.find((s) => s.motion === "catcher_receive")!,
          "catch",
        )
      : contactOf(script);
    const caught = zero + catchStep.tick / TICKS;
    const touch = zero + call.contactTick / TICKS;
    const actor = script.actors.find((a) => a.playerId === call.by)!;
    const runner = script.actors.find((a) => a.playerId === call.runner)!;
    const [x, y, z] = call.tagPoint;
    const target: Vec3 = [x + bagInset(call.bag), y, z];
    const tag = actor.segments.find((s) => s.motion === "field_tag")!;
    expect(moment(tag, "catch")).toBeCloseTo(caught, 6);
    const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const solved = (t: number) => {
      const { pose, root, scale } = sampleActor(actor, t);
      const joints = jointsOf(pose);
      const pocket = ballPoint(
        { ...pose, handL: joints.hand_l, handR: joints.hand_r },
        "glove",
        actor.throws,
      );
      return { glove: toWorld(root, scale, pocket), hips: toWorld(root, scale, pose.pelvis) };
    };
    expect(gap(solved(caught).glove, sampleBall(script, caught)!)).toBeLessThan(0.001);
    expect(gap(solved(touch).glove, target)).toBeLessThan(0.001);
    let last = solved(caught);
    for (let t = caught + 0.01; t < touch + 0.14; t += 0.01) {
      const now = solved(t);
      expect(gap(now.glove, sampleBall(script, t)!)).toBeLessThan(0.001);
      expect(gap(now.glove, last.glove)).toBeLessThan(0.11);
      expect(gap(now.hips, last.hips)).toBeLessThan(0.07);
      if (t >= touch && t < touch + 0.1) {
        expect(gap(now.glove, target)).toBeLessThan(0.25);
        const { root, scale, pose } = sampleActor(runner, t);
        expect(gap(now.hips, toWorld(root, scale, pose.pelvis))).toBeGreaterThan(0.5);
      }
      last = now;
    }
    expect(gap(solved(touch).glove, target)).toBeLessThan(0.001);
  },
  45000,
);
