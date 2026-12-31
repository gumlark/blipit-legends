import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { batSweetSpot, getMotionInfo } from "@blipit/scene3d/motion";
import { sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { PitchEvent, PlayEvent, RecordedPitch } from "@feat/gameplay/context/playEvents";
import { expect, it } from "vitest";

import { playUntil } from "@test/helpers/broadcast";

import { buildPlayScript } from "./buildScript";

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// Hold the batter and delivery fixed and change only the recorded action.
const wanted = (e: PlayEvent): e is PitchEvent =>
  e.kind === "pitch" && e.contact === "bunt" && e.outcome === "in_play";
const play = playUntil(2, { wanted, count: 1 }).flat().find(wanted)!;
const film = (call: "swingingStrike" | "foul" | "inPlay" | "ball", normal = false) => {
  const spot = { x: 0, y: 0 };
  const recorded: RecordedPitch = {
    flight: { kind: "curveball", speed: 35, arrives: 0.48, spot, seen: spot },
    call,
    swing:
      call === "ball"
        ? { swing: false }
        : normal
          ? { swing: true, at: 0.48, aim: spot }
          : { swing: "bunt" },
    launch: call === "inPlay" ? { speed: 8, spray: 15, angle: -14 } : null,
    path: null,
    track: null,
    steps: [],
  };
  const event: PitchEvent =
    call === "inPlay"
      ? { ...play, recorded }
      : {
          ...play,
          recorded,
          swung: normal && call !== "ball",
          outcome: call === "swingingStrike" ? "swinging_strike" : call,
          contact: null,
          result: null,
          moves: [],
          outs: 0,
          runs: 0,
          endsHalf: false,
          endsGame: false,
        };
  const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
  const actor = script.actors.find(({ role }) => role === "batter")!;
  const index = actor.segments.findIndex(({ motion }) =>
    ["bat_bunt", "bat_swing", "bat_take"].includes(motion),
  );
  const swing = actor.segments[index];
  const at = swing.t0 - swing.offset + getMotionInfo(swing.motion, swing.params).markers.contact!;
  const frame = (offset: number) => sampleActor(actor, at + offset);
  const barrel = (offset: number) => {
    const { pose, root, scale } = frame(offset);
    return toWorld(root, scale, batSweetSpot(pose, swing.params.side)!);
  };
  return { script, actor, at, frame, barrel, swing, next: actor.segments[index + 1] };
};

it.each(["swingingStrike", "foul"] as const)(
  "comes out of the square without a swing or a run on a %s",
  (call) => {
    const { actor, at, barrel, next, swing, frame } = film(call);
    expect(swing.motion).toBe("bat_bunt");
    expect(next.motion).toBe("bat_bunt_recover");
    expect(
      actor.segments.some(({ motion }) => motion === "bat_bunt_run" || motion === "bat_swing"),
    ).toBe(false);
    const end = next.t0 - at;
    expect(distance(barrel(end - 0.001), barrel(end + 0.001))).toBeLessThan(0.01);
    expect(distance(frame(end - 0.001).pose.footL, frame(end + 0.001).pose.footL)).toBeLessThan(
      0.005,
    );
    expect(distance(frame(end - 0.001).pose.footR, frame(end + 0.001).pose.footR)).toBeLessThan(
      0.005,
    );
  },
);

it("squares the same way before contact and only breaks for first after putting the ball in play", () => {
  const hit = film("inPlay");
  const foul = film("foul");
  const miss = film("swingingStrike");
  for (const t of [-0.5, -0.35, -0.2, -0.01]) {
    expect(distance(hit.barrel(t), foul.barrel(t))).toBeLessThan(0.001);
    if (t <= -0.35) expect(distance(miss.barrel(t), hit.barrel(t))).toBeLessThan(0.001);
  }
  for (const { script, barrel, at } of [hit, foul]) {
    expect(distance(sampleBall(script, at - 0.00001)!, barrel(0))).toBeCloseTo(0.068, 2);
  }
  expect(hit.next.motion).toBe("bat_bunt_run");
  expect(hit.next.t0 - hit.at).toBeCloseTo(0.35, 4);
});

it("leaves daylight along the whole barrel as the pitch passes a missed bunt", () => {
  const { script, frame, at, barrel } = film("swingingStrike");
  let gap = Infinity;
  for (let ms = -50; ms <= 30; ms++) {
    const t = ms / 1000;
    const { pose, root, scale } = frame(t);
    const mid = barrel(t);
    const axis = toWorld(root, scale, pose.batDir!);
    const origin = toWorld(root, scale, [0, 0, 0]);
    const ball = sampleBall(script, at + t)!;
    for (let i = -45; i <= 15; i++) {
      gap = Math.min(
        gap,
        Math.hypot(...mid.map((v, j) => v + ((axis[j] - origin[j]) * i) / 100 - ball[j])),
      );
    }
  }
  expect(gap).toBeGreaterThan(0.09);
});

it.each(["realistic", "brisk", "fast"] as const)(
  "shows strike three on a recorded foul bunt only after the ball is dead at %s pace",
  (pacing) => {
    const ordinary = film("foul");
    const event = ordinary.script.event;
    if (event.kind !== "pitch") throw new Error("Expected a pitch");
    const script = buildPlayScript(
      {
        ...event,
        before: { ...event.before, strikes: 2 },
        result: "strikeout",
        outs: 1,
        moves: [{ playerId: event.batterId, from: "batter", to: "out" }],
      },
      { stage: null, pacing },
    );
    const hitter = script.actors.find(({ role }) => role === "batter")!;
    const ump = script.actors.find(({ role }) => role === "ump_plate")!;
    const contact = script.cues.find((cue) => cue.kind === "sound" && cue.sound === "bat_foul")!;
    const calls = script.cues.filter((cue) => cue.kind === "umpire");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ call: "strikeout" });
    expect(script.revealAt).toBeGreaterThan(contact.t);
    const signal = ump.segments.find(({ motion }) => motion === "umpire_strikeout")!;
    expect(signal.t0).toBeGreaterThanOrEqual(script.revealAt);
    expect(calls[0].t).toBeCloseTo(signal.t0 + getMotionInfo(signal.motion).markers.call!, 4);
    const exit = hitter.segments.find(({ motion }) => motion === "dejected")!;
    expect(exit.t0).toBeGreaterThan(calls[0].t);
    expect(exit.t0).toBeLessThan(script.duration);
    expect(hitter.segments.some(({ motion }) => motion === "bat_bunt_recover")).toBe(true);
    expect(
      hitter.segments.some(({ motion }) => motion === "bat_leave" || motion === "bat_bunt_run"),
    ).toBe(false);
    expect(ordinary.actor.segments.some(({ motion }) => motion === "dejected")).toBe(false);
  },
);

it("keeps ordinary swings and taken pitches on their own paths", () => {
  const miss = film("swingingStrike", true);
  expect(miss.swing.motion).toBe("bat_swing");
  expect(miss.next.motion).toBe("bat_recover");
  const take = film("ball");
  expect(take.swing.motion).toBe("bat_take");
  expect(take.actor.segments.some(({ motion }) => motion.startsWith("bat_bunt"))).toBe(false);
});
