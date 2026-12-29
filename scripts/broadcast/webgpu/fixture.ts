import { buildPlayScript } from "../../../packages/broadcast/src/timeline/buildScript";
import { TICKS } from "../../../packages/broadcast/src/timeline/recordedBall";
import { BAG_HALF, bagInset, BALL_RADIUS, FIRST } from "@blipit/scene3d/field/geometry";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { handPoint, sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { startEngineGame } from "@test/helpers/engine";

import { pitchAnchor } from "./comparison.mjs";

export const bagX = FIRST[0] + bagInset(1);
export type Moment = import("./camera.mjs").Moment;

// Mirrors regressions/firstBase.test.ts. Keep the very same recording for every renderer.
export async function record() {
  const game = startEngineGame(37, {}, await loadGameEngine());
  for (let i = 0; i < 350 && game.session().running.game.now.pitchNo < 254; i++) {
    if (game.view().gameOver) throw Error("Seed 37 ended before the covering play");
    game.pitch();
    if (i % 8 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const events = game.events().filter((e) => e.kind === "pitch");
  const event = events.at(-1);
  if (game.session().running.game.now.pitchNo !== 254 || !event?.recorded?.track)
    throw Error("Missing recorded pitch 254");
  const { steps } = event.recorded;
  const call = steps.find((step) => step.type === "out")?.out.call;
  if (call?.kind !== "force" || call.bag !== 1) throw Error("First-base fixture changed");
  const caught = steps.find((step) => step.type === "fielded" && step.by === call.by);
  if (caught?.type !== "fielded") throw Error("Missing catch");
  const options = { stage: null, pacing: "realistic" as const, movement: currentMovement() };
  const play = buildPlayScript(event, options);
  const pitcher = play.actors.find((a) => a.role === "P");
  const batter = play.actors.find((a) => a.role === "batter");
  if (!pitcher || pitcher.playerId !== call.by || !batter) throw Error("Covering players changed");

  // Prefer the same play. An unfielded theoretical path beyond a catch is not a bounce.
  for (const candidate of events.reverse()) {
    const path = candidate.recorded?.path;
    if (!path || !candidate.recorded?.track || candidate.outcome !== "in_play") continue;
    const index = path.points.findIndex(([tick, , y]) => tick === path.lands && y === 0);
    if (index < 1 || !(path.points[index + 1]?.[2] > 0)) continue;
    const [, x, , z] = path.points[index];
    if (Math.hypot(x, z + 18) < 4) continue;
    const script = candidate === event ? play : buildPlayScript(candidate, options);
    const at = contactOf(script) + path.lands / TICKS;
    const ball = sampleBall(script, at);
    if (!ball || Math.hypot(ball[0] - x, ball[1] - BALL_RADIUS, ball[2] - z) > 0.001) continue;
    const fixture = {
      actors: [pitcher, batter],
      launch: event.recorded.launch,
      pitch: { script: play, tick: pitchAnchor, seq: event.seq },
      bat: { script: play, tick: 0, seq: event.seq },
      run: { script: play, tick: call.contactTick - TICKS, seq: event.seq },
      catch: { script: play, tick: caught.tick, seq: event.seq },
      force: { script: play, tick: call.contactTick, seq: event.seq },
      bounce: { script, tick: path.lands, seq: candidate.seq },
    };
    return fixture;
  }
  throw Error("No measured bounce matched the recorded ball");
}

export type Fixture = Awaited<ReturnType<typeof record>>;

export function sample(fixture: Fixture, moment: Moment, offset: number) {
  const { script, tick, seq } = fixture[moment];
  const time = contactOf(script) + (tick + offset) / TICKS;
  const ball = sampleBall(script, time);
  if (!ball) throw Error("No ball at recorded tick");
  const frame = { seed: 37, seq, tick: tick + offset, ball, time };
  if (moment === "bounce") return { ...frame, poses: [], clearanceM: ball[1] - BALL_RADIUS };
  const poses = fixture.actors.map((actor) => sampleActor(actor, time));
  if (moment === "bat" || moment === "pitch" || moment === "run") {
    const hitter = poses[1];
    const { launch } = fixture;
    const origin = launch?.origin;
    const atImpact = frame.tick === 0;
    return {
      ...frame,
      poses,
      hasBat: hitter.hasBat && !!hitter.pose.batDir,
      launchGapM: atImpact && origin ? Math.hypot(...ball.map((v, i) => v - origin[i])) : undefined,
      recordedBarrel: atImpact ? launch?.bat : undefined,
    };
  }
  const { root, scale, pose } = poses[0];
  const glove = handPoint(fixture.actors[0], time, "glove");
  // Exactly at a catch the held segment can already own the ball. Also test the
  // incoming endpoint so a bad throw cannot disappear inside the glove.
  const arrival = script.ball.find(
    (part) => part.kind === "flight" && Math.abs(part.t1 - time) < 1e-6,
  );
  const target =
    moment === "catch" && offset === 0 && arrival?.kind === "flight" ? arrival.to : ball;
  const gloveGapM = Math.hypot(...glove.map((v, i) => v - target[i]));
  const soles = (["l", "r"] as const).map((side) => {
    const [x, y, z] = toWorld(root, scale, solePoint(pose, side));
    const edgeM = (Math.abs(x - bagX) + Math.abs(z - FIRST[1])) / Math.SQRT2 - BAG_HALF;
    return { side, edgeM, aboveBagM: y - 0.064 };
  });
  return { ...frame, poses, gloveGapM, soles, incoming: arrival?.kind === "flight" };
}
