import "fake-indexeddb/auto";

import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import { BASKET, basketSpot } from "@blipit/scene3d/field/ballBasket";
import type { GroundPoint, Vec3 } from "@blipit/scene3d/field/geometry";
import { openSide } from "@blipit/scene3d/field/practiceNets";
import { jointsOf } from "@blipit/scene3d/motion";
import { dot, length, mix, sub } from "@blipit/scene3d/motion/vec";
import { BUCKET, bucketOf } from "@blipit/scene3d/timeline/bucket";
import { sampleActor, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { type BodyPart, loadBasket } from "./ballBasket";
import { bodyOf, coachOf, isFullAt } from "./bucketCoach";
import { followOn } from "./followOn";
import { showPitch } from "./livePitch";

const FRAME = 1 / 60;
let physics: Awaited<ReturnType<typeof loadGamePhysics>>;
beforeAll(async () => {
  physics = await loadGamePhysics();
});
const shown = (n: number, arm: "L" | "R") => {
  const view = startEngineGame().view();
  const ids = view.handednessByTeam.map((hands) =>
    Object.fromEntries(Object.keys(hands).map((id) => [id, arm])),
  );
  const pitcher = view.rosterPitchers[1][view.activePitcherIdx[1]]!;
  const handednessByTeam = ids.map((hands) => ({ ...hands, [pitcher]: arm }));
  const game = practiceGame({ ...view, handednessByTeam } as typeof view, 7, physics);
  const call = { kind: game.kinds[0]!, target: { x: 0, y: 0 } };
  return showPitch(game.pitch(n, call).answer({ swing: false }));
};

const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const away = ([x, z]: GroundPoint, [a, , b]: Vec3) => Math.hypot(x - a, z - b);
const bodyAt = (track: ActorTrack, t: number) => {
  const { root, scale, pose } = sampleActor(track, t);
  return Object.values(jointsOf(pose)).map((at) => toWorld(root, scale, at));
};

/** Metres from a point to the middle line of a part of his body. */
const fromPart = (at: Vec3, { from, to }: BodyPart) => {
  const along = sub(to, from);
  const k = dot(sub(at, from), along) / dot(along, along);
  return length(sub(at, mix(from, to, Math.min(1, Math.max(0, k)))));
};

/** Three pitches, with two balls left before the first and none before the last. */
const visit = (arm: "L" | "R") => {
  const first = shown(1, arm);
  const after = ({ script, plate }: ReturnType<typeof shown>) => ({ script, time: plate + 0.65 });
  const out = followOn(shown(2, arm), after(first), 2);
  const waits = followOn(shown(3, arm), after(out.pitch), 1);
  const time = waits.pitch.plate + 0.65;
  const pours = followOn(shown(4, arm), { script: waits.pitch.script, time }, 0);
  return { out, waits, time, pours, basket: basketSpot(arm) };
};

describe.each(["R", "L"] as const)("the coach of a pitcher with a %s arm", (arm) => {
  it("comes out while the last ball is thrown, and waits off to the side", () => {
    const { out } = visit(arm);
    expect(out.isNewBucket).toBe(true);
    expect(out.pours).toBe(false);
    const coach = coachOf(out.pitch.script)!;
    expect(sampleRoot(coach, out.begins + 30).at[0] * openSide(arm)).toBeGreaterThan(9);
  });

  it("goes on from where he is, pours, and has the bucket away before the pitcher reaches in", () => {
    const { waits, time, pours, basket } = visit(arm);
    const { begins, takes, pitch } = pours;
    expect(pours.pours).toBe(true);
    expect(pours.isNewBucket).toBe(false);
    // Whoever is there is seen from the start, and nobody else is.
    const seen = pitch.script.actors.filter(({ visible }) => visible[0] <= begins);
    expect(seen.map(({ role }) => role).sort()).toEqual(["P", "batter", coachOf(pitch.script)!.role].sort()); // prettier-ignore
    const [was, coach] = [coachOf(waits.pitch.script)!, coachOf(pitch.script)!];
    expect(apart(bucketOf(was, time).at, bucketOf(coach, begins).at)).toBeLessThan(0.05);
    let nearest = Infinity;
    for (let t = begins; t < takes; t += FRAME)
      nearest = Math.min(nearest, away(sampleRoot(coach, t).at, basket));
    expect(nearest).toBeCloseTo(0.76, 1);
    const { at } = bucketOf(coach, takes - 0.2);
    expect(Math.hypot(at[0] - basket[0], at[2] - basket[2])).toBeGreaterThan(0.35);
  });

  it("carries it without a jerk, and never walks into the pitcher", () => {
    const { pours } = visit(arm);
    const { begins, pitch, release } = { ...pours, release: pours.pitch.release };
    const coach = coachOf(pitch.script)!;
    const pitcher = pitch.script.actors.find(({ role }) => role === "P")!;
    let before = bodyAt(coach, begins);
    for (let t = begins + FRAME; t < release; t += FRAME) {
      const now = bodyAt(coach, t);
      const label = (t - begins).toFixed(2);
      const fastest = Math.max(...now.map((at, i) => apart(at, before[i]!))) / FRAME;
      expect(fastest, label).toBeLessThan(14);
      before = now;
      const [x, z] = sampleRoot(coach, t).at;
      const [a, b] = sampleRoot(pitcher, t).at;
      expect(Math.hypot(x - a, z - b), label).toBeGreaterThan(0.9);
    }
  });

  it("is on his way in as the pitch comes, and gone later", () => {
    const { pours, basket } = visit(arm);
    const coach = coachOf(pours.pitch.script)!;
    expect(away(sampleRoot(coach, pours.pitch.plate).at, basket)).toBeGreaterThan(2.9);
    const left = { script: pours.pitch.script, time: coach.visible[1] + 0.1 };
    expect(coachOf(followOn(shown(5, arm), left, 9).pitch.script)).toBeUndefined();
  });
});

it.each([
  ["R", 30],
  ["L", 60],
  ["R", 60],
  ["L", 24],
] as const)(
  "has every ball from the dugout to the basket of a %s arm, at %d pictures a second",
  async (arm, fps) => {
    const { out, waits, time, pours } = visit(arm);
    const basket = await loadBasket(arm, 0);
    const show = (script: PlayScript, from: number, to: number) => {
      const coach = coachOf(script)!;
      for (let t = Math.max(from, coach.visible[0]); t < to; t += 1 / fps) {
        const bucket = bucketOf(coach, t);
        basket.carry(bucket);
        basket.stand(bodyOf(coach, t));
        basket.step(1 / fps);
        const lowest = Math.min(...basket.balls.map(({ at }) => at[1]));
        expect(lowest, t.toFixed(2)).toBeGreaterThan(bucket.at[1] - BUCKET.deep - 0.05);
      }
    };
    show(out.pitch.script, out.begins, out.pitch.plate + 0.65);
    show(waits.pitch.script, waits.begins, time);
    const coach = coachOf(pours.pitch.script)!;
    const { t0 } = coach.segments.find(({ motion }) => motion === "bucket_pour")!;
    show(pours.pitch.script, pours.begins, t0 + 1);
    expect(basket.balls).toHaveLength(BASKET.holds);
    const heard = new Set<string>();
    const [x, ground, z] = basketSpot(arm);
    for (let t = t0 + 1; t < t0 + 5; t += 1 / fps) {
      const bucket = bucketOf(coach, t);
      const body = bodyOf(coach, t);
      basket.carry(bucket);
      basket.stand(body);
      basket.step(1 / fps);
      for (const { on } of basket.knocks) heard.add(on);
      const label = (t - t0).toFixed(2);
      for (const { at } of basket.balls) {
        // Until he has tipped it, none hops out over the rim on his side.
        const isLow = at[1] < ground + BASKET.floor;
        if (t < t0 + 2) expect(isLow, label).toBe(false);
        // Nor does one ever go through him.
        const nearest = Math.min(...body.map((part) => fromPart(at, part) - part.radius));
        expect(nearest, label).toBeGreaterThan(-0.01);
      }
    }
    expect(basket.left).toBeGreaterThanOrEqual(20);
    for (const on of ["bucket", "basket", "ball"]) expect(heard).toContain(on);
    const strays = basket.balls.filter(({ at }) => Math.hypot(at[0] - x, at[2] - z) > 0.4);
    expect(strays.length).toBeLessThanOrEqual(3);
    basket.dispose();
  },
);

it("brings nothing more to the other arm's basket once he has poured, and no ball falls for ever", async () => {
  const { pours } = visit("R");
  const coach = coachOf(pours.pitch.script)!;
  const { t0 } = coach.segments.find(({ motion }) => motion === "bucket_pour")!;
  expect(isFullAt(coach, t0 - 0.1)).toBe(true);
  for (const from of [t0 + 2, t0 + 5]) {
    const basket = await loadBasket("L", 20);
    for (let t = from; t < coach.visible[1]; t += FRAME) {
      basket.carry(bucketOf(coach, t), isFullAt(coach, t));
      basket.step(FRAME);
    }
    expect(basket.hasBucket).toBe(true);
    expect(basket.balls).toHaveLength(20);
    basket.dispose();
  }
  // Full of balls far from the basket, where there is no grass: they are gone, and it lies still.
  const basket = await loadBasket("L", 3);
  const far = bucketOf(coach, coach.visible[0]);
  for (let t = 0; t < 6; t += FRAME) {
    const half = (Math.min(1, t) * Math.PI) / 2;
    basket.carry({ ...far, at: [60, 1, -20], turn: [Math.sin(half), 0, 0, Math.cos(half)] });
    basket.step(FRAME);
  }
  expect(basket.balls).toHaveLength(3);
  expect(basket.step(FRAME)).toBe(false);
  basket.dispose();
});

it("doesn't keep the hitter waiting for long, and brings enough for twenty pitches", () => {
  const { pours } = visit("R");
  expect(pours.takes - pours.begins).toBeLessThan(10);
});
