import { REST_SKELETON, solvePose } from "@blipit/scene3d/motion";
import { jointPositions } from "@blipit/scene3d/motion/solver";
import { EyesView, lensAt } from "@blipit/scene3d/renderer/eyes/EyesView";
import { headOf } from "@blipit/scene3d/renderer/eyes/head";
import { personAt } from "@blipit/scene3d/renderer/eyes/person";
import type { EyesChoice, EyesRole } from "@blipit/scene3d/renderer/eyes/roles";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { film } from "../../regressions/games.testHelper";
import { handChange, handPlays, handState, handSteal } from "../../testing/handPlays.testHelper";
import { plainCamera } from "../../testing/plainCamera.testHelper";
import type { PlayScript } from "../../timeline/playScript";

const role = (name: EyesRole): EyesChoice => ({ kind: "role", role: name });
const STEP = 1 / 30;
const distance = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(...a.map((v, i) => v - b[i]!));
const ended = (result: string) => (s: PlayScript) =>
  s.event.kind === "pitch" && s.event.result === result;

/** Half an inning, a pinch hitter before the next side is out, and then that side at bat. */
const game = film(
  handPlays(
    handState(),
    { result: "single" },
    { outcome: "ball" },
    (now) => handSteal(now),
    { result: "walk" },
    (now) => handChange(now, "pitching_change"),
    { result: "strikeout" },
    { result: "fly_out" },
    { result: "ground_out" },
    (now) => handChange(now, "pinch_hitter"),
    { result: "homerun" },
    { result: "strikeout" },
  ),
);

const headAt = (track: ActorTrack, time: number) => {
  const { root, scale, pose } = sampleActor(track, time);
  return toWorld(root, scale, jointPositions(solvePose(pose, REST_SKELETON), REST_SKELETON).head);
};

describe("who the viewer sees through", () => {
  it("finds the real head in every kind of movement", () => {
    for (const script of game)
      for (const track of script.actors.slice(0, 14)) {
        const time = Math.min(script.duration, script.revealAt + 0.5);
        expect(distance(headAt(track, time), headOf(track, time).at)).toBeLessThan(0.001);
      }
  });

  it("stays with one player at bat, on base and in the field", () => {
    const hit = game.find(ended("single"))!;
    const batter = hit.actors.find((a) => a.role === "batter")!;
    const choice: EyesChoice = { kind: "player", team: batter.team!, id: batter.playerId! };
    const jobs = new Set(
      game.map((s) => personAt(s, Math.max(0, s.revealAt - 0.1), choice)?.role).filter(Boolean),
    );
    expect(jobs).toContain("batter");
    expect([...jobs].some((job) => job!.startsWith("runner"))).toBe(true);
    expect([...jobs].some((job) => /^(P|C|SS|[123]B|[LCR]F)$/.test(job!))).toBe(true);
  });

  it("goes by the lead runner, and by the batter with nobody on", () => {
    const at = (s: PlayScript) => personAt(s, s.revealAt / 2, role("runner"))?.role;
    const pitches = game.filter((s) => s.event.kind === "pitch");
    const empty = pitches.find((s) => !s.event.before.baseLayout.some(Boolean))!;
    const both = pitches.find((s) => s.event.before.baseLayout.join("") === "110")!;
    expect(at(empty)).toBe("batter");
    expect(at(both)).toBe("runner_2");
  });
});

describe("the view", () => {
  let scene: ReturnType<typeof plainCamera>;
  let canvas: HTMLCanvasElement;
  let view: EyesView;
  beforeEach(() => {
    scene = plainCamera();
    canvas = document.createElement("canvas");
    view = new EyesView(scene.camera, canvas);
  });
  afterEach(() => view.dispose());

  /** Shows a play the way the scene does, and calls back after every picture. */
  const watch = (script: PlayScript, each: (time: number) => void = () => {}) => {
    for (let time = 0; time <= script.duration; time += STEP) {
      view.setActive(true);
      view.update({ script, time }, STEP);
      each(time);
    }
  };

  it("has a place on the field for every position and umpire, whatever happens", () => {
    const missing: string[] = [];
    // Changes between halves come before the next side has left its dugout.
    const stillInside = ({ actors }: PlayScript, name: string) =>
      actors.some((track) => track.role === name && track.visible[1] < 0);
    for (const name of ["batter", "P", "C", "CF", "ump_plate", "ump_first"] as const)
      for (const script of game)
        for (const k of [0.1, 0.5, 0.9])
          if (!personAt(script, k * script.duration, role(name)) && !stillInside(script, name))
            missing.push(`${name}, ${script.event.kind} #${script.event.seq} at ${k}`);
    expect(missing).toEqual([]);
  });

  it("stays put while the next fielder is still inside", () => {
    const inside = ({ actors }: PlayScript) =>
      actors.find((a) => /^([123]B|SS|[LCR]F|C)$/.test(a.role) && a.visible[1] < 0);
    const at = game.findIndex((s) => s.event.kind === "pinch_hitter" && inside(s));
    expect(at).toBeGreaterThan(0);
    view.choose(role(inside(game[at]!)!.role as EyesRole));
    watch(game[at - 1]!);
    const left = scene.at();
    // Eyes sit in front of the neck, so they move a little as the head turns back to the field.
    watch(game[at]!, () => expect(distance(scene.at(), left)).toBeLessThan(0.2));
    expect(view.own).toBeNull();
  });

  it("watches from the dugout rail while its player is nowhere on the field", () => {
    view.choose({ kind: "player", team: 1, id: "in-the-bullpen" });
    view.update({ script: game[5]!, time: 1 }, STEP);
    expect(view.own).toBeNull();
    // Home sits on the first-base side.
    const [x, y] = scene.at();
    expect(x).toBeGreaterThan(15);
    expect(y).toBeGreaterThan(1.4);
    expect(y).toBeLessThan(1.9);
  });

  describe("when the viewer tries to move it", () => {
    const pointer = (type: string, x: number, pointerId = 1) =>
      canvas.dispatchEvent(
        Object.assign(new Event(type), { button: 0, clientX: x, clientY: 100, pointerId }),
      );
    const drag = () => {
      pointer("pointerdown", 100);
      for (const x of [104, 130, 190, 260]) pointer("pointermove", x);
      pointer("pointerup", 260);
    };
    const pinch = () => {
      pointer("pointerdown", 100, 1);
      pointer("pointerdown", 140, 2);
      for (const x of [170, 220]) pointer("pointermove", x, 2);
      for (const id of [1, 2]) pointer("pointerup", 220, id);
    };
    const wheel = () => canvas.dispatchEvent(Object.assign(new Event("wheel"), { deltaY: -240 }));
    const keys = () => {
      for (const key of ["ArrowLeft", "ArrowUp", "+", "-", "Home"])
        canvas.dispatchEvent(Object.assign(new Event("keydown"), { key }));
    };

    it.each([
      ["a drag", drag, 1],
      ["a pinch", pinch, 1],
      ["the wheel", wheel, 1],
      ["the keyboard", keys, 0],
    ])("does not turn or zoom with %s, and tells once", (_, attempt, told) => {
      const script = game.find(ended("fly_out"))!;
      const pictures = (tries: boolean) => {
        const seen: number[][] = [];
        view.choose(role("CF"));
        watch({ ...script, duration: 4 }, (time) => {
          if (tries && Math.abs(time - 1) < STEP / 2) attempt();
          seen.push(scene.picture());
        });
        return seen;
      };
      // Both films start out from where this one ends.
      pictures(false);
      const listener = vi.fn();
      const left = pictures(false);
      view.onAttempt(listener);
      const apart = pictures(true).map((one, i) => distance(one, left[i]!));
      expect(Math.max(...apart)).toBeLessThan(1e-6);
      expect(listener).toHaveBeenCalledTimes(told);
    });

    it("says nothing about a tap, or during a replay", () => {
      const listener = vi.fn();
      view.onAttempt(listener);
      view.choose(role("CF"));
      view.setActive(true);
      pointer("pointerdown", 100);
      pointer("pointermove", 104);
      pointer("pointerup", 104);
      view.setActive(false);
      drag();
      wheel();
      expect(listener).not.toHaveBeenCalled();
    });
  });

  it("gives the lens and the picture back to the cameras for a replay, and when left", () => {
    view.choose(role("C"));
    view.setActive(true);
    view.update({ script: game[5]!, time: 1 }, STEP);
    expect(scene.camera.near).toBeLessThan(0.2);
    expect(view.own?.track.role).toBe("C");
    view.setActive(false);
    expect(scene.camera.near).toBe(0.3);
    expect(view.own).toBeNull();
    view.setActive(true);
    view.choose(null);
    expect(view.taken).toBe(false);
    expect(scene.camera.near).toBe(0.3);
    expect(canvas.getAttribute("role")).toBeNull();
  });

  it("leans in for people far from the plate, and opens up for the play", () => {
    expect(lensAt(90, 1.8, false)).toBeLessThan(lensAt(2, 1.8, false));
    expect(lensAt(90, 1.8, true)).toBeGreaterThan(lensAt(2, 1.8, false));
    expect(lensAt(2, 0.5, false)).toBeGreaterThan(lensAt(2, 1.8, false));
  });
});
