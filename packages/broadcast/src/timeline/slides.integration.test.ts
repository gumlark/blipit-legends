import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

import { chooseSlide, isSlide, slidesAgainst, slidesWith, slideVariety } from "./baserunning";
import { buildPlayScript } from "./buildScript";
import type { Bag } from "./fielding";
import { bagSpot } from "./fielding";
import type { PlayScript } from "./playScript";
import { stageAfter } from "./stage";

type Pacing = "realistic" | "brisk" | "fast";
type SlideName = "slide_feet" | "slide_popup" | "slide_hook" | "slide_head";
const near = (a: GroundPoint, b: GroundPoint): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

interface Seen {
  id: string;
  slide: SlideName;
  touch: number;
  script: PlayScript;
  track: ActorTrack;
  event: PlayEvent;
}

/** Plays with runners sliding into second, third and home: steals and hits, of every kind. */
const SAVED = JSON.parse(
  readFileSync(join(import.meta.dirname, "../../../../src/test/plays/slides.json"), "utf8"),
) as PlayEvent[];

const slidesOf = (pacing: Pacing): Seen[] => {
  const seen: Seen[] = [];
  for (const event of SAVED) {
    const script = buildPlayScript(event, { stage: null, pacing });
    for (const track of script.actors)
      for (const { motion, t0, offset } of track.segments)
        if (isSlide(motion) && /^(batter|runner_)/.test(track.role))
          seen.push({
            id: `#${event.seq} ${track.role}`,
            slide: motion,
            touch: t0 - offset + getMotionInfo(motion).markers.touch!,
            script,
            track,
            event,
          });
  }
  return seen;
};

const limbAt = ({ track, slide }: Seen, t: number): [number, number, number] => {
  const { pose, root, scale } = sampleActor(track, t);
  const side = track.segments.find(({ motion }) => motion === slide)!.params.side;
  return toWorld(root, scale, pose[slidesWith(slide, side)]) as [number, number, number];
};
/** How far the nearer of heel and toe, or the hand, is from the bag. */
const reachesBy = (seen: Seen, t: number): number => {
  const { pose, root, scale } = sampleActor(seen.track, t);
  const { side } = seen.track.segments.find(({ motion }) => motion === seen.slide)!.params;
  const limb = slidesWith(seen.slide, side);
  const ends = [limbAt(seen, t)];
  if (limb === "footL" || limb === "footR")
    ends.push(toWorld(root, scale, solePoint(pose, limb === "footL" ? "l" : "r")) as [number, number, number]); // prettier-ignore
  return Math.min(...ends.map(offBagBy));
};

/** From the middle of a drawn bag; first and third lie wholly inside the lines. */
const DRAWN: readonly GroundPoint[] = [
  bagSpot(1),
  [bagSpot(2)[0] + 0.323, bagSpot(2)[1]],
  [0, -0.2],
];
const offBagBy = ([x, , z]: readonly number[]): number =>
  Math.min(...DRAWN.map((bag) => near([x, z], bag)));

/** A bag is a square standing on a corner: metres from its middle to its sides, and a shoe's edge. */
const HALF_BAG = 0.2286 + 0.01;
const besideBagBy = ([x, , z]: readonly number[]): number =>
  Math.min(
    ...DRAWN.map(([bx, bz]) => {
      const [dx, dz] = [x - bx, z - bz];
      return Math.max(Math.abs(dx + dz), Math.abs(dx - dz)) / Math.SQRT2;
    }),
  );

describe("slides in plays", () => {
  let realistic: Seen[];
  beforeAll(() => {
    realistic = slidesOf("realistic");
  });

  it("get a foot or a hand to the bag and keep it there through the tag and the call", () => {
    expect(new Set(realistic.map(({ slide }) => slide)).size).toBeGreaterThan(2);
    for (const seen of realistic) {
      const until = seen.event.kind === "steal" ? seen.script.revealAt - 0.15 : seen.touch + 0.5;
      for (let t = seen.touch; t < Math.min(until, seen.touch + 0.95); t += 0.05)
        expect(reachesBy(seen, t), `${seen.id} ${seen.slide} at ${t}`).toBeLessThan(0.35);
    }
  });

  it("keep the toe that hooks the bag on the bag until the call, or until the runner is up", () => {
    const hooks = realistic.filter(({ slide }) => slide === "slide_hook");
    expect(hooks.length).toBeGreaterThan(1);
    for (const { id, touch, track, script } of hooks) {
      const { side } = track.segments.find(({ motion }) => motion === "slide_hook")!.params;
      // By then the runner is up and steps off the bag; only now and then does a call take longer.
      for (let t = touch; t <= Math.min(script.revealAt, touch + 1.3); t += 0.05) {
        const { pose, root, scale } = sampleActor(track, t);
        const toe = toWorld(root, scale, solePoint(pose, side === "L" ? "r" : "l"));
        expect(besideBagBy(toe), `${id} ${(t - touch).toFixed(2)} s on`).toBeLessThan(HALF_BAG);
        expect(toe[1], `${id} ${(t - touch).toFixed(2)} s on, height`).toBeLessThan(0.11);
      }
    }
  });

  it("are tagged on whatever reached for the bag", () => {
    const steals = realistic.filter(({ event }) => event.kind === "steal");
    expect(steals.some(({ slide }) => slide === "slide_head")).toBe(true);
    for (const seen of steals) {
      const tag = seen.script.actors
        .flatMap((track) => track.segments.map((segment) => ({ track, segment })))
        .find(({ segment }) => segment.motion === "field_tag")!;
      const { t0, offset, params } = tag.segment;
      const t = t0 - offset + getMotionInfo("field_tag").markers.touch!;
      const { pose, root, scale } = sampleActor(tag.track, t);
      const glove = toWorld(root, scale, params.side === "R" ? pose.handL : pose.handR);
      const limb = limbAt(seen, t);
      const apart = Math.hypot(...glove.map((v, i) => v - limb[i]));
      expect(apart, `${seen.id} ${seen.slide}`).toBeLessThan(0.45);
    }
  });

  it("follow from what is known as the ball is hit, not from the call", () => {
    for (const { id, event, slide, track } of realistic) {
      if (event.kind !== "pitch" && event.kind !== "steal") continue;
      const from = track.role === "batter" ? "batter" : ((Number(track.role.at(-1)) - 1) as Bag);
      const { to, outAt } = event.moves.find((move) => move.from === from)!;
      const caught = event.kind === "pitch" && /fly|line_out|pop_out/.test(event.result ?? "");
      const bag =
        event.kind === "steal"
          ? (((from as Bag) + 1) as Bag)
          : ((to === "out" ? outAt : to === "home" ? 3 : to) as Bag);
      const against =
        event.kind === "steal"
          ? "steal"
          : caught
            ? "throw"
            : slidesAgainst({ from, to: bag }, event.before.baseLayout);
      const hooks = track.segments.find(({ motion }) => motion === slide)!.params.side === "R";
      expect(slide, id).toBe(chooseSlide({ to: bag, against, hooks }, slideVariety(event, from)));
    }
  });

  it("are over before the runner does anything else", () => {
    for (const { id, slide, touch, track, script } of realistic) {
      const { t1 } = track.segments.find(({ motion }) => motion === slide)!;
      const { duration, markers } = getMotionInfo(slide);
      const end = Math.min(script.duration, touch - markers.touch! + duration);
      expect(t1, id).toBeGreaterThan(end - 0.05);
    }
  });

  it("leave nobody short of the bag when the next play begins during one", () => {
    for (const { script, touch, track, id } of realistic) {
      const { at } = stageAfter(script, touch + 0.3).players.find((p) => p.role === track.role)!;
      expect(offBagBy([at[0], 0, at[1]]), id).toBeLessThan(1.4);
    }
  });

  it("are the same at every speed", () => {
    for (const pacing of ["brisk", "fast"] as const) {
      const quick = slidesOf(pacing);
      expect(quick.map(({ id, slide }) => [id, slide])).toEqual(
        realistic.map(({ id, slide }) => [id, slide]),
      );
    }
  });
});
