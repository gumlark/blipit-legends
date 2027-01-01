import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { castPlanned } from "@blipit/scene3d/renderer/cameras/casting";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { PerspectiveCamera, Vector3 } from "three";
import { beforeAll, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { jointsOf } from "../regressions/games.testHelper";
import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";
import type { Stage } from "./stage";
import { stageAfter } from "./stage";
import { weariness } from "./weariness";

const events = new Map<number, PlayEvent>();
beforeAll(async () => {
  const game = startEngineGame(4, {}, await loadGameEngine());
  for (let n = 0; n < 130; n++) {
    game.pitch();
    for (const event of game.events()) events.set(event.seq, event);
  }
});

const film = (pacing: "realistic" | "fast"): PlayScript[] => {
  let stage: Stage | null = null;
  return [...events.values()].map((event) => {
    const script = buildPlayScript(event, { stage, pacing, movement: currentMovement() });
    stage = stageAfter(script);
    return script;
  });
};

// Both shot checks inspect the same broadcast. Keep the Fast cut independent.
let realistic: PlayScript[] | undefined;
const liveFilm = () => (realistic ??= film("realistic"));
/** Whether the top of the catcher's mask is outside the picture. */
const cutOff = (script: PlayScript, time: number): string[] => {
  const catcher = script.actors.find(({ role }) => role === "C")!;
  const { root, scale, pose } = sampleActor(catcher, time);
  const [x, y, z] = toWorld(root, scale, jointsOf(pose).head);
  // Only the projection depends on the screen. Use exactly the same head position for all three.
  return [16 / 9, 390 / 560, 390 / 844].flatMap((aspect) => {
    const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
    new CameraRig(camera).update({ script, time, replaying: false }, "auto", 0.3);
    camera.updateMatrixWorld();
    const top = new Vector3(x, y + 0.24, z).project(camera).y;
    return top > 1
      ? [`${script.event.seq} at ${time.toFixed(2)} (${aspect}): ${top.toFixed(2)}`]
      : [];
  });
};

it("shows the catcher's signs now and then, all of them, and is back for the pitch", () => {
  const pitches = liveFilm().filter(({ event }) => event.kind === "pitch");
  const shown = pitches.filter(({ shots }) => shots.some(({ kind }) => kind === "signs"));
  expect(shown.length / pitches.length).toBeGreaterThan(0.12);
  expect(shown.length / pitches.length).toBeLessThan(0.4);
  const headsOff: string[] = [];
  for (const script of shown) {
    const { shots, actors, thrownAt } = script;
    const i = shots.findIndex(({ kind }) => kind === "signs");
    const [before, close, pitch] = shots.slice(i - 1, i + 2);
    expect(close.t - before.t).toBeGreaterThan(3.9);
    expect(pitch.kind).toBe("center_field");
    expect(thrownAt! - pitch.t).toBeGreaterThan(2.9);
    const catcher = actors.find(({ role }) => role === "C")!;
    const segment = catcher.segments.find(({ motion }) => motion === "catcher_signs")!;
    const signs = segment.params!.signs!;
    expect(segment.t0 + signs[0].at).toBeGreaterThan(close.t + 0.44);
    const last = signs[signs.length - 1];
    expect(segment.t0 + last.at + last.shown).toBeLessThan(pitch.t);
    for (let t = close.t + 0.05; t < pitch.t; t += 0.1) headsOff.push(...cutOff(script, t));
    // From past the pitcher, who would hide them from right behind.
    expect(castPlanned(script, i)).toMatch(/^(right|tight)_center$/);
  }
  expect(headsOff).toEqual([]);
});

it("keeps a tired pitcher and a hitter's first picture", () => {
  for (const { event, shots } of liveFilm()) {
    if (event.kind !== "pitch" || shots.every(({ kind }) => kind !== "signs")) continue;
    if (weariness(event.before) >= 0.3)
      expect(shots.some(({ subject }) => subject === "P")).toBe(true);
    const kinds = shots.map(({ kind }) => kind);
    // Back from a break the batter comes last.
    if (kinds[0] === "overview" || kinds[0] === "skyline") expect(kinds).toContain("batter_close");
  }
});

it("has no time for them on Fast", () => {
  const kinds = film("fast").flatMap(({ shots }) => shots.map(({ kind }) => kind));
  expect(kinds).not.toContain("signs");
});
