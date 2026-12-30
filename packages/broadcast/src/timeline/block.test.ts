import { getMotionInfo } from "@blipit/scene3d/motion";
import { ballPoint } from "@blipit/scene3d/motion/reach";
import { sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter/session";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";
import { TICKS } from "./recordedBall";
import { type Stage, stageAfter } from "./stage";

/** Pitches in the dirt of a real game, with the real Rapier. */
vi.setConfig({ hookTimeout: 240_000 });

/** The second one has a runner who steals on a pitch that the catcher blocks. */
const SEEDS = [3, 102];
interface Seen {
  script: PlayScript;
  block: NonNullable<NonNullable<Extract<PlayEvent, { kind: "pitch" }>["recorded"]>["block"]>;
}
const seen: Seen[] = [];
beforeAll(async () => {
  const engine = await loadGameEngine();
  for (const seed of SEEDS) {
    const game = startEngineGame(seed, {}, engine);
    const events: PlayEvent[] = [];
    let last = 0;
    // The rest of a game after such a steal has nothing new.
    const steals = () => events.some((event) => event.kind === "steal" && event.recorded?.block);
    while (!game.view().gameOver && !steals()) {
      game.pitch();
      const news = game.events().filter(({ seq }) => seq > last);
      events.push(...news);
      last = news.at(-1)?.seq ?? last;
    }
    let stage: Stage | null = null;
    for (const event of events) {
      const script: PlayScript = buildPlayScript(event, { stage, pacing: "realistic" });
      stage = stageAfter(script);
      const block =
        event.kind === "pitch" || event.kind === "steal" ? event.recorded?.block : undefined;
      if (block) seen.push({ script, block });
    }
  }
});

const isHis = ({ id }: { id: string }): boolean => id.startsWith("catcher:");
const catcherOf = ({ actors }: PlayScript) => actors.find(({ role }) => role === "C")!;
/** When the first thing that the ball strikes feels it. */
const struckAt = (script: PlayScript) => {
  const down = catcherOf(script).segments.find(({ motion }) => motion === "catcher_block")!;
  return down.t0 - down.offset + getMotionInfo("catcher_block").markers.contact!;
};

describe("a catcher who blocks a pitch in the dirt", () => {
  it("does so a few times a game", () => {
    expect(seen.length).toBeGreaterThan(1);
  });

  it("has the mitt or his body there the moment the ball strikes", () => {
    for (const { script, block } of seen) {
      const [first] = block.path.strikes!;
      const t = struckAt(script);
      const at = sampleBall(script, t)!;
      const point = block.path.points.find(([tick]) => tick >= first.tick)!;
      expect(Math.hypot(at[0] - point[1], at[2] - point[3])).toBeLessThan(0.1);
      if (first.id !== "catcher:mitt") continue;
      const { pose, root, scale } = sampleActor(catcherOf(script), t);
      const mitt = toWorld(root, scale, ballPoint(pose, "glove"));
      expect(Math.hypot(at[0] - mitt[0], at[1] - mitt[1], at[2] - mitt[2])).toBeLessThan(0.3);
    }
  });

  it("is heard: a thud on what is soft, a knock on hard plastic", () => {
    const known = { "catcher:mask": "mask", "catcher:shin": "shin", "catcher:mitt": "glove_catch" };
    for (const { script, block } of seen)
      for (const { id, tick, kind } of block.path.strikes!.filter(isHis)) {
        const t = struckAt(script) + (tick - block.path.strikes![0].tick) / TICKS;
        const sounds = script.cues.filter(
          (cue) => cue.kind === "sound" && Math.abs(cue.t - t) < 0.001,
        );
        const wanted =
          Object.entries(known).find(([start]) => id.startsWith(start))?.[1] ??
          (kind === "gear" ? "chest" : "body");
        expect(sounds.map((cue) => cue.kind === "sound" && cue.sound)).toContain(wanted);
      }
  });

  it("comes in where it strikes him, on a steal too", () => {
    expect(seen.some(({ script }) => script.event.kind === "steal")).toBe(true);
    for (const { script } of seen) {
      const until = struckAt(script);
      for (let t = until - 0.3; t < until; t += 0.01) {
        const [a, b] = [sampleBall(script, t)!, sampleBall(script, t + 0.01)!];
        // The fastest pitch there is covers less than half a metre meanwhile.
        expect(Math.abs(a[1] - b[1]), `${script.event.seq}`).toBeLessThan(0.15);
        expect(Math.hypot(a[0] - b[0], a[2] - b[2])).toBeLessThan(0.6);
      }
    }
  });

  it("gets hold of the ball where it lies, without a jump of the ball", () => {
    for (const { script } of seen) {
      const from = struckAt(script);
      const held = script.ball.find((b) => b.kind === "held" && b.t0 > from)!;
      expect(held.t0 - from).toBeGreaterThan(0.4);
      for (let t = from; t < held.t0 + 0.3; t += 0.01) {
        const [a, b] = [sampleBall(script, t)!, sampleBall(script, t + 0.01)!];
        expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(0.2);
      }
    }
  });
});
