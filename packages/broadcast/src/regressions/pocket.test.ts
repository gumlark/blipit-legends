import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { DEG, dot, length, normalize, rotate, sub } from "@blipit/scene3d/motion/vec";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { handTurn, sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { type Stage, stageAfter } from "../timeline/stage";
import { segmentAt } from "./games.testHelper";

/** Beyond this many degrees a ball would come through the edge or the back of the leather. */
const SHUT = 75;
/** Half of the catches of a kind come out below this. */
const MOSTLY: Partial<Record<MotionName, number>> = {
  catcher_receive: 25,
  field_backhand: 25,
  field_catch_high: 25,
  field_catch_run: 25,
  field_ground: 25,
  field_stretch_first: 25,
  // The pitcher takes the ball tossed back with the fingers to the plate.
  field_catch_chest: 55,
};
/** The most that hips move against the player's own way in a sixtieth of a second, metres. */
const LURCH = 0.045;

const angleAt = (track: ActorTrack, t: number, from: Vec3): number =>
  Math.acos(dot(rotate(handTurn(track, t, "glove"), [0, 1, 0]), normalize(from))) / DEG;

/** Largest jump of the hips from one picture to the next in the half second before a catch. */
const lurchBefore = (track: ActorTrack, t: number): number => {
  const hips = Array.from({ length: 31 }, (_, i) => sampleActor(track, t - i / 60).pose.pelvis);
  return Math.max(...hips.slice(1).map((at, i) => length(sub(at, hips[i]))));
};

/** Seen in recordings: balls went into gloves through the edge or the back of the hand. */
it("the pocket looks at the ball when it comes into the glove", async () => {
  const game = startEngineGame(26, {}, await loadGameEngine());
  const events = new Map<number, PlayEvent>();
  game.playOut(() =>
    (game.events() as PlayEvent[]).forEach((event) => events.set(event.seq, event)),
  );
  const movement = currentMovement();
  const wrong: string[] = [];
  const angles = new Map<MotionName, number[]>();
  const kinds = new Set<string>();
  let stage: Stage | null = null;
  for (const event of events.values()) {
    await takeTurn();
    const script: PlayScript = buildPlayScript(event, { stage, pacing: "realistic", movement });
    stage = stageAfter(script);
    for (const ball of [script.ball, ...script.spareBalls])
      ball.forEach((part, i) => {
        const flight = ball[i - 1];
        if (part.kind !== "held" || part.hand !== "glove" || flight?.kind !== "flight") return;
        const track = script.actors.find(({ role }) => role === part.by);
        const t = flight.t1;
        if (!track || t > script.duration) return;
        const from = sub(flightPosition(flight, t - 0.03), flightPosition(flight, t));
        // Picked up where it lies: it comes from nowhere.
        if (flight.t0 > t - 0.03 || length(from) < 0.02) return;
        const { motion } = segmentAt(track, t);
        const degrees = angleAt(track, t, from);
        kinds.add(ball === script.ball ? event.kind : "warm-up");
        angles.set(motion, [...(angles.get(motion) ?? []), degrees]);
        const where = `#${event.seq} ${part.by} ${motion}`;
        if (degrees > SHUT) wrong.push(`${where} ${degrees.toFixed(0)} degrees`);
        if (motion !== "field_catch_run") return;
        const lurch = lurchBefore(track, t);
        if (lurch > LURCH) wrong.push(`${where} hips ${lurch.toFixed(3)} m`);
      });
  }
  expect([...kinds].sort()).toEqual(expect.arrayContaining(["pickoff", "pitch", "warm-up"]));
  for (const [motion, most] of Object.entries(MOSTLY)) {
    const sorted = (angles.get(motion as MotionName) ?? []).sort((a, b) => a - b);
    expect(sorted.length, motion).toBeGreaterThan(0);
    expect(sorted[sorted.length >> 1], motion).toBeLessThan(most);
  }
  expect(wrong).toEqual([]);
}, 60_000);
