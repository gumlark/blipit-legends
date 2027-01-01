import {
  BAG_HALF,
  BAG_HEIGHT,
  bagInset,
  distance,
  FIRST,
  HOME,
  SECOND,
  THIRD,
} from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleActor, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { repositoryPath } from "@blipit/testing/paths";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import { buildPlayScript } from "../timeline/buildScript";
import { TICKS } from "../timeline/recordedBall";

// Engine 30, game 16, pitch 175. The two states share common fields, and the
// state after the pitch stores only changes from the one before it.
const loadedPlay = (): PitchEvent => {
  const file = repositoryPath("src/test/plays/ground-ball-single-outs.json");
  const { shared, plays } = JSON.parse(readFileSync(file, "utf8")) as {
    shared: Partial<PitchEvent["before"]>;
    plays: { game: number; event: PitchEvent; gone: string[] }[];
  };
  const saved = plays.find(({ game, event }) => game === 16 && event.seq === 180);
  if (!saved) throw Error("Missing loaded force in game 16");
  const { event, gone } = saved;
  const before = { ...shared, ...event.before };
  const after = { ...before, ...event.after };
  for (const key of gone) Reflect.deleteProperty(after, key);
  return { ...event, before, after };
};

// The same solved sole and bag-top tolerance as the close races in firstBaseRace.
const onFirst = (actor: ActorTrack, t: number) => {
  const { root, scale, pose } = sampleActor(actor, t);
  const { foot_l, foot_r } = jointsOf(pose);
  const feet = { ...pose, footL: foot_l, footR: foot_r };
  return (["l", "r"] as const).some((side) => {
    const [x, y, z] = toWorld(root, scale, solePoint(feet, side));
    const edge = Math.abs(x - FIRST[0] - bagInset(1)) + Math.abs(z - FIRST[1]);
    return edge < BAG_HALF * Math.SQRT2 && Math.abs(y - BAG_HEIGHT) < 0.01;
  });
};

it("keeps all four runners moving on the same clock through a loaded force at second", async () => {
  await loadGameEngine();
  const event = loadedPlay();
  if (!event.recorded?.track) throw Error("Expected tracked advances");
  const { steps, track } = event.recorded;
  const out = steps.find((s) => s.type === "out")?.out;
  const toss = steps.find((s) => s.type === "threw");
  if (out?.how !== "force" || out.at !== 2 || toss?.type !== "threw" || toss.to !== out.at)
    throw Error("Expected a throw for the force at second");
  const caught = steps.find((s) => s.type === "fielded" && s.tick === out.tick);
  if (caught?.type !== "fielded") throw Error("Expected the throw to arrive on the out tick");
  const script = buildPlayScript(event, {
    stage: null,
    pacing: "realistic",
    movement: currentMovement,
  });
  const zero = contactOf(script);
  const time = (tick: number) => zero + tick / TICKS;
  const release = time(toss.tick);
  const force = time(out.tick);
  const actor = (id: string) => {
    const found = script.actors.find((a) => a.playerId === id);
    if (!found) throw Error(`Missing actor ${id}`);
    return found;
  };

  const lanes = [
    ["batter", "batter", 0, FIRST],
    ["runner_1", 0, "out", SECOND],
    ["runner_2", 1, 2, THIRD],
    ["runner_3", 2, "home", HOME],
  ] as const;
  for (const [role, from, to, goal] of lanes) {
    const id = from === "batter" ? event.batterId : event.before.baseRunnerIds?.[from];
    const move = event.moves.find((m) => m.from === from);
    if (!id || move?.playerId !== id) throw Error(`Missing move from ${from}`);
    expect(move.to).toBe(to);
    const runner = actor(id);
    expect(runner.role).toBe(role);
    const left = (t: number) => distance(sampleRoot(runner, t).at, goal);
    expect(left(release), role).toBeLessThan(left(zero));
    expect(left(force), role).toBeLessThan(left(release));

    if (move.to === "out") {
      expect(id).toBe(out.id);
      expect(move.outAt).toBe(out.at - 1);
      const receiver = actor(caught.by);
      expect(out.credit).toEqual([toss.by, caught.by]);
      expect(left(force)).toBeGreaterThan(distance(sampleRoot(receiver, force).at, SECOND));
      const catchIndex = script.ball.findIndex(
        (s) => s.kind === "held" && s.by === receiver.role && s.t0 >= zero,
      );
      expect(script.ball[catchIndex - 2]).toMatchObject({
        kind: "held",
        by: actor(toss.by).role,
        hand: "throwing",
      });
      expect(script.ball[catchIndex - 1]).toMatchObject({ kind: "flight", t0: release, t1: force });
      expect(script.ball[catchIndex]).toMatchObject({ t0: force, hand: "glove" });
      const calls = script.cues.filter((c) => c.kind === "umpire" && c.call === "out");
      expect(calls).toHaveLength(1);
      expect(calls[0].t).toBeGreaterThan(force);
      continue;
    }

    const step = steps.find((s) => s.type === "touched" && s.runner === id);
    if (step?.type !== "touched") throw Error(`No touch for ${role}`);
    expect(step.bag).toBe(move.to === "home" ? 4 : move.to + 1);
    const touch = time(step.tick);
    expect(left(touch), role).toBeLessThan(left(force));
    expect(script.revealAt).toBeGreaterThanOrEqual(touch);
    if (move.to === "home") {
      // The scorer crosses the plate and keeps going, unlike the stop at third.
      const sample = track.every / TICKS;
      expect(left(touch)).toBeLessThan(left(touch - sample));
      expect(left(touch)).toBeLessThan(left(touch + sample));
    } else {
      expect(event.after.baseRunnerIds?.[move.to]).toBe(id);
      if (move.to === 0) {
        expect(onFirst(runner, touch - track.every / TICKS)).toBe(false);
        expect(onFirst(runner, touch)).toBe(true);
      } else {
        // This recording has no measured slide or planted shoe at third.
        // The runner must finish at the bag before the result is revealed.
        expect(left(script.revealAt)).toBeLessThan(BAG_HALF);
        expect(sampleRoot(runner, script.revealAt).speed).toBe(0);
      }
    }
  }
});
