import "fake-indexeddb/auto";

import { BASKET, basketSpot, spareSpot } from "@blipit/scene3d/field/ballBasket";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { CAGE } from "@blipit/scene3d/field/practiceNets";
import { jointsOf } from "@blipit/scene3d/motion";
import { sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorRole, ActorTrack } from "@blipit/scene3d/timeline/types";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { type PracticeGame, practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { FLIES } from "./ballBasket";
import { standsOf } from "./battingView";
import { inHisHand } from "./catcherThrows";
import { followOn } from "./followOn";
import { type LivePitch, showPitch, showSwing } from "./livePitch";

let game: PracticeGame;
beforeAll(async () => {
  game = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
});

const thrown = (number: number) =>
  game.pitch(number, { kind: game.kinds[0]!, target: { x: 0, y: 0 } });
const letGo = (number: number) => showPitch(thrown(number).answer({ swing: false }));
/** Swung at, `off` seconds from on time. */
const swungAt = (number: number, off: number): LivePitch => {
  const pitch = thrown(number);
  const { arrives, spot } = pitch.flight;
  const before = letGo(number);
  const event = pitch.answer({ swing: true, at: arrives + off, aim: spot });
  const swings = before.release + arrives + off;
  return showSwing(before, event, { now: swings - 0.15, swings });
};
const actorOf = ({ script }: LivePitch, role: ActorRole) =>
  script.actors.find((track) => track.role === role)!;

/** Where every joint of the body is. */
const bodyAt = (track: ActorTrack, t: number): [string, Vec3][] => {
  const { root, scale, pose } = sampleActor(track, t);
  return Object.entries(jointsOf(pose)).map(([joint, at]) => [joint, toWorld(root, scale, at)]);
};
const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Metres that the joint which moves most is away from where it was. */
const farthest = (a: [string, Vec3][], b: [string, Vec3][]) =>
  Math.max(...a.map(([, at], i) => apart(at, b[i]![1])));

const FRAME = 1 / 60;
/** The most that anyone's joints move, and those of an arm that is just throwing, metres a second. */
const FASTEST = 25;
const THROWING = { from: 0.1, fastest: 45 };

describe("from one pitch to the next", () => {
  it.each([
    ["a pitch that was let go", () => letGo(1)],
    ["a miss", () => swungAt(1, -0.09)],
    ["a foul or a hit", () => swungAt(1, 0)],
  ])("nobody jumps after %s", (_, last) => {
    const left = { script: last().script, time: last().plate + 0.8 };
    const { pitch, begins } = followOn(letGo(2), left);
    for (const role of ["P", "batter"] as const) {
      const [was, is] = [actorOf(last(), role), actorOf(pitch, role)];
      expect(farthest(bodyAt(was, left.time), bodyAt(is, begins)), role).toBeLessThan(0.03);
      for (let t = begins; t < pitch.release; t += FRAME) {
        const moved = farthest(bodyAt(is, t), bodyAt(is, t + FRAME));
        const throwing = role === "P" && t > pitch.release - THROWING.from;
        expect(moved / FRAME, `${role} ${(t - pitch.release).toFixed(2)}`).toBeLessThan(
          throwing ? THROWING.fastest : FASTEST,
        );
      }
    }
  });

  // A tap asks for the next pitch early on. A foul goes by itself, just as the pitcher stands up.
  it.each([0.6, 0.65, 0.8, 1, 1.2, 1.4, 1.6, 1.7, 1.8])(
    "the pitcher's arms don't jump %s s after the plate, whether he winds up or not",
    async (after) => {
      const view = startEngineGame().view();
      const was = view.rosterPitchers[1][view.activePitcherIdx[1]]!;
      const physics = await loadGamePhysics();
      for (const id of [was, "pitcher-7"]) {
        const teams = JSON.parse(JSON.stringify(view).replaceAll(`"${was}"`, `"${id}"`));
        const his = practiceGame(teams as typeof view, 7, physics);
        const call = { kind: his.kinds[0]!, target: { x: 0, y: 0 } };
        const shown = (n: number) => showPitch(his.pitch(n, call).answer({ swing: false }));
        const last = shown(1);
        const left = { script: last.script, time: last.plate + after };
        const { pitch, begins } = followOn(shown(2), left);
        const [before, now] = [bodyAt(actorOf(last, "P"), left.time), bodyAt(actorOf(pitch, "P"), begins)]; // prettier-ignore
        expect(farthest(before, now), id).toBeLessThan(0.05);
      }
    },
  );

  it("takes the ball out of the basket and holds it from then on", () => {
    const { pitch, takes } = followOn(letGo(2), { script: letGo(1).script, time: 11 });
    const [x, y, z] = basketSpot("R");
    expect(apart(sampleBall(pitch.script, takes + 0.08)!, [x, y + BASKET.rim, z])).toBeLessThan(
      0.2,
    );
    let was = sampleBall(pitch.script, takes + 0.08)!;
    for (let t = takes + 0.08 + FRAME; t < pitch.release; t += FRAME) {
      const is = sampleBall(pitch.script, t)!;
      expect(apart(was, is) / FRAME, (t - pitch.release).toFixed(2)).toBeLessThan(45);
      was = is;
    }
  });

  it("never shuts a glove without a ball in it", () => {
    const last = letGo(1);
    expect(actorOf(last, "C").ballInGlove).toEqual([]);
    const { pitch, takes } = followOn(letGo(2), { script: last.script, time: last.plate + 0.65 });
    const pitcher = actorOf(pitch, "P");
    // The ball goes into his glove with his hand around it, and nobody throws it back to him.
    for (const [from, to] of pitcher.ballInGlove!) expect(to, `from ${from}`).toBeLessThan(takes);
    const hand = pitcher.throws === "R" ? "gripL" : "gripR";
    for (let t = takes; t < pitch.script.duration; t += 0.1)
      expect(sampleActor(pitcher, t).pose[hand], (t - pitch.release).toFixed(1)).toBeLessThan(0.75);
  });

  it("takes somebody who bats from the other side now for somebody new", async () => {
    const view = startEngineGame().view();
    const left = view.lineupOrder.map((ids) => Object.fromEntries(ids.map((id) => [id, "L"])));
    const teams = { ...view, handednessByTeam: left as unknown as typeof view.handednessByTeam };
    const other = practiceGame(teams, 7, await loadGamePhysics());
    const call = { kind: other.kinds[0]!, target: { x: 0, y: 0 } };
    const next = showPitch(other.pitch(2, call).answer({ swing: false }));
    const before = letGo(1);
    expect(actorOf(next, "batter").playerId).toBe(actorOf(before, "batter").playerId);
    const { pitch, begins } = followOn(next, { script: before.script, time: before.plate + 0.65 });
    expect(standsOf(pitch.script)).toBe(1);
    for (let t = begins; t < pitch.release; t += 0.1)
      expect(sampleActor(actorOf(pitch, "batter"), t).root.at[0]).toBeGreaterThan(-0.2);
  });

  it("keeps the pitcher's arms and legs off the basket", () => {
    const { pitch, takes } = followOn(letGo(2), { script: letGo(1).script, time: 11 });
    const track = actorOf(pitch, "P");
    const [x, floor, z] = basketSpot("R");
    for (let t = takes + 0.6; t < pitch.release + 1; t += FRAME)
      for (const [joint, at] of bodyAt(track, t)) {
        if (at[1] > floor + BASKET.rim + 0.05) continue;
        const gap = Math.max(Math.abs(at[0] - x), Math.abs(at[2] - z)) - BASKET.half;
        expect(gap, `${joint} ${(t - pitch.release).toFixed(2)}`).toBeGreaterThan(0.03);
      }
  });

  it("doesn't take long, and goes on without a pitcher from before", () => {
    const { begins, pitch } = followOn(letGo(2), { script: letGo(1).script, time: 11 });
    // His steps back take the longest. Up to 0.4 s more go by if he has just begun to stand up.
    expect(pitch.release - begins).toBeLessThan(4.4);
    const first = followOn(letGo(1), null);
    expect(first.pitch.release - first.begins).toBeCloseTo(2);
    expect(sampleActor(actorOf(first.pitch, "P"), first.begins).root.at[1]).toBeCloseTo(-18.44, 1);
  });

  it("waits for the catcher, who throws three handfuls out of his own basket", () => {
    const last = letGo(1);
    const left = { script: last.script, time: last.plate + 0.65 };
    const { pitch, begins, takes, tosses } = followOn(letGo(2), left, true);
    expect(tosses).toHaveLength(3);
    expect(tosses[0]!.takes).toBeGreaterThan(begins);
    expect(takes).toBeGreaterThan(tosses[2]!.t + FLIES);
    const catcher = actorOf(pitch, "C");
    const [x, floor, z] = spareSpot("R");
    for (const { takes: reaches } of tosses) {
      const held = inHisHand(catcher, tosses, reaches);
      expect(held).toHaveLength(4);
      expect(apart(held[0]!.at, [x, floor + BASKET.rim, z])).toBeLessThan(0.15);
    }
    expect(inHisHand(catcher, tosses, tosses[0]!.t + 0.1)).toHaveLength(0);
    const was = actorOf(last, "C");
    expect(farthest(bodyAt(was, left.time), bodyAt(catcher, begins))).toBeLessThan(0.03);
    for (let t = begins; t < takes; t += FRAME) {
      const moved = farthest(bodyAt(catcher, t), bodyAt(catcher, t + FRAME));
      expect(moved / FRAME, (t - begins).toFixed(2)).toBeLessThan(25);
      // Only his arm is quick.
      const [hips, then] = [t, t + FRAME].map((at) => bodyAt(catcher, at).find(([joint]) => joint === "pelvis")![1]); // prettier-ignore
      expect(apart(hips!, then!) / FRAME, (t - begins).toFixed(2)).toBeLessThan(3);
    }
  });

  it("leaves the catcher standing outside the cage between two pitches", () => {
    const last = letGo(1);
    const left = { script: last.script, time: last.plate + 0.65 };
    const { pitch, begins, tosses } = followOn(letGo(2), left);
    expect(tosses).toHaveLength(0);
    const { at } = sampleActor(actorOf(pitch, "C"), begins + 1).root;
    expect(Math.abs(at[0])).toBeGreaterThan(CAGE.half + 0.5);
  });
});
