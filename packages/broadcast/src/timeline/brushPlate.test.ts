import { UMPIRE_SPOTS } from "@blipit/scene3d/field/geometry";
import { headPoint } from "@blipit/scene3d/timeline/headgear";
import { sampleBall, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import { plateDirt } from "./chalkWear";
import type { PlayScript } from "./playScript";
import { type Stage, stageAfter } from "./stage";

const umpireOf = ({ actors }: PlayScript) => actors.find(({ role }) => role === "ump_plate")!;

/** Every play of five innings, and whether the plate was due before it. */
const plays: { due: boolean; script: PlayScript; fast: PlayScript }[] = [];
beforeAll(() => {
  const game = startEngineGame(13);
  let stage: Stage | null = null;
  let last = 0;
  while (game.view().inning < 6 && !game.view().gameOver) {
    game.pitch();
    for (const event of game.events().filter(({ seq }) => seq > last)) {
      last = event.seq;
      const { due } = plateDirt(event.before);
      const script = buildPlayScript(event, { stage, pacing: "realistic" });
      const fast = due ? buildPlayScript(event, { stage, pacing: "fast" }) : script;
      plays.push({ due, script, fast });
      stage = stageAfter(script);
    }
  }
}, 100_000);

const brushed = () => plays.filter(({ due }) => due).map(({ script }) => script);

describe("the plate umpire brushes home plate", () => {
  it("whenever it is too dirty, and only then", () => {
    expect(brushed().length).toBeGreaterThan(3);
    for (const { due, script } of plays) expect(Boolean(script.brushed)).toBe(due);
  });

  it("from in front of it, with his back to the field, and is at his post again long before the pitch", () => {
    for (const script of brushed()) {
      const track = umpireOf(script);
      const { from, until } = script.brushed!;
      for (const t of [from, until]) {
        const { at, yaw } = sampleRoot(track, t);
        expect(Math.hypot(at[0], at[1] + 0.63)).toBeLessThan(0.2);
        expect(Math.cos(yaw)).toBeGreaterThan(0.98);
      }
      const back = sampleRoot(track, script.thrownAt! - 3);
      const [x, z] = UMPIRE_SPOTS.plate;
      expect(Math.hypot(back.at[0] - x, back.at[1] - z)).toBeLessThan(0.1);
      expect(Math.cos(back.yaw)).toBeLessThan(-0.98);
    }
  });

  it("without walking into anybody, and out of the way of the ball", () => {
    for (const script of brushed()) {
      const track = umpireOf(script);
      for (let t = 0; t < script.thrownAt! - 3; t += 0.1) {
        const me = sampleRoot(track, t).at;
        for (const other of script.actors) {
          if (other === track || t < other.visible[0] || t > other.visible[1]) continue;
          const { at } = sampleRoot(other, t);
          const apart = Math.hypot(at[0] - me[0], at[1] - me[1]);
          expect(apart, `${other.role} at ${t.toFixed(1)}`).toBeGreaterThan(0.75);
        }
        const ball = sampleBall(script, t);
        const head = headPoint(track, t);
        if (ball)
          expect(
            Math.hypot(ball[0] - head[0], ball[1] - head[1], ball[2] - head[2]),
          ).toBeGreaterThan(0.6);
      }
    }
  });

  it("out of sight when the wait is cut short", () => {
    for (const { due, fast } of plays) if (due) expect(fast.brushed).toBeUndefined();
  });

  it("in the picture from the side on which the hitter doesn't stand", () => {
    const seen = brushed().filter(({ shots, brushed: brush }) => {
      const on = shots.findLast(({ t }) => t <= brush!.from);
      return on && /^(first|third)_base_side$/.test(on.kind);
    });
    expect(seen.length).toBeGreaterThan(0);
    for (const { shots, brushed: brush } of seen) {
      const next = shots.find(({ t }) => t > brush!.from)!;
      expect(next.t).toBeGreaterThan(brush!.until);
    }
  });
});
