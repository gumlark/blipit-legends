import { BAG_HALF, bagInset, BASES } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { takeTurn } from "@test/helpers/takeTurn";

import { isSlide, slidesWith } from "../timeline/baserunning";
import { buildPlayScript } from "../timeline/buildScript";
import { TICKS } from "../timeline/recordedBall";
import { stageAfter } from "../timeline/stage";

const GAMES = [13, 24, 33];
/** The round tip of a hand or a shoe, metres. */
const TIP = 0.056;
/** The recording is in whole centimetres, and its next row can be a little after the touch. */
const ROUNDED = 0.025;

/** From the sides of the base that is drawn. Negative inside. */
const fromBase = (bag: 1 | 2 | 3, x: number, z: number): number => {
  const [dx, dz] = [x - BASES[bag - 1]![0] - bagInset(bag), z - BASES[bag - 1]![1]];
  return Math.max(Math.abs(dx + dz), Math.abs(dx - dz)) / Math.SQRT2 - BAG_HALF;
};

it("runners touch the base that is drawn, where the engine says that they do", async () => {
  const engine = await loadGameEngine();
  const movement = currentMovement();
  const wrong: string[] = [];
  let slides = 0;
  let afterToss = 0;
  for (const seed of GAMES) {
    const game = startEngineGame(seed, {}, engine);
    const events = new Map<number, PlayEvent>();
    game.playOut(() =>
      (game.events() as PlayEvent[]).forEach((event) => events.set(event.seq, event)),
    );
    const all = [...events.values()];
    for (const [at, event] of all.entries()) {
      if (event.kind !== "pitch" && event.kind !== "steal") continue;
      if (!event.recorded?.track?.slides?.length) continue;
      await takeTurn();
      const before = all[at - 1];
      // Picked up where the play before it left off.
      const stage = before
        ? stageAfter(buildPlayScript(before, { stage: null, pacing: "realistic", movement }))
        : null;
      const script = buildPlayScript(event, { stage, pacing: "realistic", movement });
      // There can be a throw back to the mound before the pitch (24, play 74).
      // Live ticks start at bat contact or the block, otherwise when the pitch
      // reaches the mitt, including when the pitch hops once in front of it.
      const cross = script.thrownAt!;
      const end =
        event.recorded.call === "inPlay" || event.recorded.block
          ? cross
          : script.cues.find(
              (cue) =>
                cue.t >= cross &&
                cue.kind === "sound" &&
                (cue.sound === "glove_pop" || cue.sound === "glove_catch"),
            )?.t;
      const pitch = script.ball.find((leg) => leg.kind === "flight" && leg.t1 === end);
      if (!pitch) throw new Error(`${seed} #${event.seq}: missing end of pitch`);
      const zero = pitch.t1;
      if (script.ball.some((leg) => leg.kind === "flight" && leg.t1 < cross)) afterToss += 1;
      for (const slide of event.recorded.track.slides) {
        const { bag, contact, points } = slide;
        if (contact === undefined || bag === 4) continue;
        const track = script.actors.find(({ playerId }) => playerId === slide.runner);
        const touch = zero + contact / TICKS;
        // A runner can make two slides of the same kind on a loose throw.
        const part = track?.segments.find(
          ({ motion, t0, t1 }) => motion === `slide_${slide.kind}` && t0 <= touch && touch < t1,
        );
        if (!track || !part || !isSlide(part.motion)) {
          wrong.push(
            `${seed} #${event.seq} ${slide.runner} to ${bag}: missing ${slide.kind} slide`,
          );
          continue;
        }
        slides += 1;
        // The movement's own touch is when he goes past the near side, now and then before he gets it.
        const t = part.t0 - part.offset + getMotionInfo(part.motion).markers.touch!;
        const { pose, root, scale } = sampleActor(track, t);
        const [x, , z] = toWorld(root, scale, pose[slidesWith(part.motion, part.params.side)]);
        const at = points.findLast(([tick]) => tick <= Math.ceil(contact))!;
        const where = `${seed} #${event.seq} ${track.role} to ${bag}`;
        const later = event.recorded.steps.find(
          (step) =>
            step.type === "touched" &&
            step.runner === slide.runner &&
            step.bag > bag &&
            step.tick > contact,
        );
        if (later?.type === "touched") {
          // Check the actual hand or shoe on the engine clock, before the runner goes on.
          const held = sampleActor(track, touch);
          const [sx, , sz] = toWorld(
            held.root,
            held.scale,
            held.pose[slidesWith(part.motion, part.params.side)],
          );
          if (
            Math.abs(fromBase(bag, sx, sz) - TIP) > ROUNDED ||
            part.t1 >= zero + later.tick / TICKS
          )
            wrong.push(`${where}: missed intermediate touch or did not continue`);
        }
        const recorded = fromBase(bag, at[1] / 100, at[2] / 100);
        if (Math.abs(recorded - TIP) > ROUNDED)
          wrong.push(`${where}: engine ${recorded.toFixed(3)}`);
        const seen = fromBase(bag, x, z);
        if (Math.abs(seen - TIP) > ROUNDED) wrong.push(`${where}: seen ${seen.toFixed(3)}`);
      }
    }
  }
  expect(slides).toBeGreaterThan(20);
  expect(afterToss).toBeGreaterThan(0);
  expect(wrong).toEqual([]);
}, 300_000);
