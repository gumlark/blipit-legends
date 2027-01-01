import type {
  Ballpark,
  CreateBallpark,
  QualityLevel,
  TeamLook,
} from "@blipit/scene3d/renderer/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { madeUpEvent, madeUpScript } from "../director/madeUp.testHelper";
import type { SceneFrame } from "../renderer/scene/BroadcastScene";
import { BroadcastScene } from "../renderer/scene/BroadcastScene";

/** What the drawing surface was told to do, in order. */
const calls: string[] = [];
let ratio = 0;
let buffer: { width: number; height: number } | null = null;

vi.mock("three", async (original) => {
  class Recorder {
    toneMapping = 0;
    toneMappingExposure = 1;
    shadowMap = {};
    info = { autoReset: true, reset: () => {}, render: { calls: 0, triangles: 0 } };
    compile = () => new Set();
    initTexture = () => {};
    getRenderTarget = () => null;
    setRenderTarget = () => {};
    clear = () => {};
    dispose = () => {};
    forceContextLoss = () => {};
    getContext = () => ({
      MAX_VIEWPORT_DIMS: 1,
      fenceSync: () => null,
      getParameter: (key: number) => (key === 1 ? [8192, 8192] : 8192),
      drawingBufferWidth: buffer?.width ?? this.width,
      drawingBufferHeight: buffer?.height ?? this.height,
    });
    width = 0;
    height = 0;
    setDrawingBufferSize = (width: number, height: number, value: number) => {
      ratio = value;
      this.width = Math.floor(width * value);
      this.height = Math.floor(height * value);
      calls.push("wipe");
    };
    render = () => calls.push("draw");
  }
  return { ...(await original<typeof import("three")>()), WebGLRenderer: Recorder };
});
vi.mock("@blipit/scene3d/renderer/finish/PictureFinish", () => ({
  PictureFinish: { create: () => null },
}));

/** The half innings that the board behind the plate was turned to. */
const turned: number[] = [];
/** How much of the game the park was told has been played. */
const played: number[] = [];
const park: Ballpark = {
  update: () => {},
  react: () => {},
  setScoreboard: () => {},
  watchBall: () => {},
  setPortrait: () => {},
  setReducedMotion: () => {},
  openGate: () => {},
  pushNet: () => {},
  tendGround: () => {},
  wearGround: () => {},
  dirtyPlate: () => {},
  turnSign: (half: number) => turned.push(half),
  setWeather: () => {},
  setPlayed: (halves: number) => played.push(halves),
  dispose: () => {},
} as unknown as Ballpark;
const look = { primary: "#123456", secondary: "#ffffff", home: true, abbreviation: "HOM" };
const NOTHING_YET: SceneFrame | null = null;

const open = (
  quality: QualityLevel,
  {
    looks = [look, look],
    createBallpark = async () => park,
    trial,
  }: {
    looks?: readonly [TeamLook, TeamLook];
    createBallpark?: CreateBallpark;
    trial?: { sample: (seconds: number, eased: boolean) => void };
  } = {},
): Promise<BroadcastScene> =>
  BroadcastScene.create(
    {
      canvas: document.createElement("canvas"),
      quality,
      adaptive: true,
      trial,
      shirtNumbers: {},
      timeOfDay: "day",
      looks,
      identity: "regression",
      baseUrl: "/",
      reducedMotion: false,
      signal: new AbortController().signal,
      onContextLost: () => {},
    },
    { loadCharacterLibrary: null, createBallpark },
  );

beforeEach(() => {
  calls.length = 0;
  ratio = 0;
  buffer = null;
  vi.stubGlobal("devicePixelRatio", 3);
});
afterEach(() => vi.unstubAllGlobals());

/** Feeds enough slow frames for the picture to give up all the sharpness it may. */
const struggle = (scene: BroadcastScene): void => {
  for (let i = 0, slow = 0.4; i < 45 * 12; i++) {
    // Every cut helps a little, so it keeps cutting.
    if (i % 45 === 0) slow *= 0.85;
    scene.measure(slow);
  }
};

/** Reported: skipped frames. Changing size wipes the canvas, which showed as a blank frame. */
it("never leaves a wiped canvas on screen when the size or sharpness changes", async () => {
  const scene = await open("medium");
  calls.length = 0;
  scene.resize(390, 700);
  struggle(scene);
  scene.resize(700, 390);
  expect(calls).toEqual([]);
  scene.render(NOTHING_YET, "auto", 1 / 60);
  expect(calls).toEqual(["wipe", "draw"]);
  scene.dispose();
});

it("tells what it learns from how smoothly it runs, and whether that took fewer pixels", async () => {
  const sample = vi.fn();
  const scene = await open("medium", { trial: { sample } });
  scene.resize(390, 700);
  scene.measure(1 / 60);
  expect(sample).toHaveBeenLastCalledWith(1 / 60, false);
  scene.measure(1 / 60, false);
  expect(sample).toHaveBeenCalledTimes(1);
  struggle(scene);
  scene.measure(1 / 60);
  expect(sample).toHaveBeenLastCalledWith(1 / 60, true);
  scene.dispose();
});

it("changes the paused picture in place and preserves the selected ceiling across rotation", async () => {
  const scene = await open("medium");
  scene.resize(390, 844);
  scene.render(null, "auto", 0);
  const preset = { width: 877, height: 1899 };
  const initial = {
    ...preset,
    preset,
    ceiling: preset,
    reduced: false,
    limit: null,
    backend: "WebGL 2",
  };
  expect(scene.drawingSize()).toEqual(initial);
  calls.length = 0;
  scene.setResolution(75);
  expect(scene.drawingSize()).toEqual(initial);
  expect(calls).toEqual([]);
  expect(scene.needsFrame).toBe(true);
  scene.render(null, "auto", 0);
  expect(calls).toEqual(["wipe", "draw"]);
  const ceiling = { width: 658, height: 1424 };
  const scaled = { ...ceiling, preset, ceiling, reduced: false, limit: null, backend: "WebGL 2" };
  expect(scene.drawingSize()).toEqual(scaled);
  struggle(scene);
  expect(scene.drawingSize()).toEqual(scaled);
  scene.resize(844, 390);
  scene.render(null, "auto", 0);
  expect(ratio).toBe(1.125);
  expect(scene.drawingSize()).toEqual({
    backend: "WebGL 2",
    width: 949,
    height: 438,
    preset: { width: 1899, height: 877 },
    ceiling: { width: 1424, height: 658 },
    reduced: true,
    limit: null,
  });
  scene.setResolution(50);
  scene.render(null, "auto", 0);
  struggle(scene);
  scene.render(null, "auto", 0);
  expect(ratio).toBe(0.75);
  scene.setResolution(100);
  scene.render(null, "auto", 0);
  expect(ratio).toBe(2.25);
  scene.dispose();
});

it("does not downscale a standard desktop at default quality or exceed the chosen scale", async () => {
  vi.stubGlobal("devicePixelRatio", 1);
  const scene = await open("high");
  scene.resize(1280, 720);
  struggle(scene);
  scene.render(null, "auto", 0);
  expect(ratio).toBe(1);
  scene.setResolution(75);
  scene.render(null, "auto", 0);
  const ceiling = { width: 960, height: 540 };
  expect(scene.drawingSize()).toEqual({
    backend: "WebGL 2",
    ...ceiling,
    preset: { width: 1280, height: 720 },
    ceiling,
    reduced: false,
    limit: null,
  });
  scene.dispose();
});

it("uses the current display density, with GPU limits and a bounded optional boost", async () => {
  vi.stubGlobal("devicePixelRatio", 1);
  const scene = await open("ultra");
  scene.resize(1280, 720);
  scene.setResolution(125);
  scene.render(null, "auto", 0);
  expect(ratio).toBe(1.875);
  vi.stubGlobal("devicePixelRatio", 3);
  scene.setResolution(125);
  scene.render(null, "auto", 0);
  expect(ratio).toBe(3);
  const preset = { width: 3840, height: 2160 };
  expect(scene.drawingSize()).toEqual({
    backend: "WebGL 2",
    ...preset,
    preset,
    ceiling: preset,
    reduced: false,
    limit: "density",
  });
  // At this density 100% and 125% draw the same buffer. The cap still changes.
  calls.length = 0;
  scene.setResolution(100);
  expect(scene.drawingSize()?.limit).toBeNull();
  scene.setResolution(125);
  expect(scene.drawingSize()?.limit).toBe("density");
  expect(calls).toEqual([]);
  vi.stubGlobal("devicePixelRatio", 2);
  scene.resize(1920, 1080);
  scene.render(null, "auto", 0);
  expect(ratio).toBe(2);
  expect(scene.drawingSize()?.limit).toBe("budget");
  scene.resize(8192, 180);
  scene.render(null, "auto", 0);
  expect(ratio).toBe(1);
  expect(scene.drawingSize()?.limit).toBe("device");
  scene.dispose();
});

it("reports a smaller real buffer without blaming Automatic and clears a lost buffer", async () => {
  const scene = await open("medium");
  scene.resize(800, 400);
  scene.render(null, "auto", 0);
  buffer = { width: 1200, height: 600 };
  expect(scene.drawingSize()).toEqual({
    backend: "WebGL 2",
    ...buffer,
    preset: { width: 1800, height: 900 },
    ceiling: { width: 1800, height: 900 },
    reduced: false,
    limit: "device",
  });
  buffer = { width: 0, height: 0 };
  expect(scene.drawingSize()).toBeNull();
  scene.dispose();
});

/** Reported from a phone: the picture looked pixelated. */
it.each<[QualityLevel, number]>([
  ["low", 1.2],
  ["medium", 1.5],
  ["high", 1.5],
  ["ultra", 1.5],
])("stays sharp on a struggling phone at %s quality", async (quality, least) => {
  const scene = await open(quality);
  scene.resize(390, 700);
  scene.render(NOTHING_YET, "auto", 1 / 60);
  const sharpest = ratio;
  struggle(scene);
  scene.render(NOTHING_YET, "auto", 1 / 60);
  expect(ratio).toBeLessThan(sharpest);
  expect(ratio).toBeGreaterThanOrEqual(least);
  scene.dispose();
});

it("has the home team's own logo drawn for the field, in the colors it plays in", async () => {
  const team = (id: string, primary: string, home: boolean) => ({
    ...look,
    primary,
    home,
    logo: { id, name: "Foxes", city: "Pomona", colors: { primary: "#999999", secondary: "#fff" } },
  });
  const createBallpark = vi.fn<CreateBallpark>(async () => park);
  const looks = [team("ct_away", "#14305e", false), team("ct_home", "#0a7f3c", true)] as const;
  const scene = await open("medium", { looks, createBallpark });
  const { teams, drawFieldLogo } = createBallpark.mock.calls[0][0];
  expect(teams[1]).toBe(looks[1]);
  expect(await drawFieldLogo?.(teams[1])).toMatch(/^<svg .*#0a7f3c/s);
  scene.dispose();
}, 30_000);

/** A play at this point of the game, as far as the park is told. */
const playAt = (inning: number, atBat: 0 | 1, outs: number) => {
  const before = {
    inning,
    atBat,
    outs,
    baseLayout: [0, 0, 0],
    score: [0, 0],
    teams: ["Away", "Home"],
  };
  return madeUpScript(madeUpEvent(1, { before, after: before }));
};

it("gives the board behind the plate the half inning of the play on screen, replays included", async () => {
  const [top, bottom, next] = [playAt(1, 0, 0), playAt(1, 1, 0), playAt(2, 0, 0)];
  const scene = await open("medium");
  turned.length = 0;
  for (const script of [top, bottom, next])
    scene.render({ script, time: 1, replaying: false }, "auto", 1 / 60);
  scene.render({ script: top, time: 1, replaying: true }, "auto", 1 / 60);
  expect(turned).toEqual([0, 1, 2, 0]);
  scene.dispose();
});

it("tells the park how far along the game was at the play on screen, replays included", async () => {
  const [first, second] = [playAt(1, 1, 2), playAt(5, 0, 1)];
  const scene = await open("medium");
  played.length = 0;
  scene.render({ script: first, time: 1, replaying: false }, "auto", 1 / 60);
  scene.render({ script: second, time: 1, replaying: false }, "auto", 1 / 60);
  // Not even the last moment of a play is any later than its first.
  scene.render({ script: second, time: second.duration, replaying: false }, "auto", 1 / 60);
  scene.render({ script: first, time: 1, replaying: true }, "auto", 1 / 60);
  expect(played).toEqual([1 + 2 / 3, 8 + 1 / 3, 8 + 1 / 3, 1 + 2 / 3]);
  scene.dispose();
});
