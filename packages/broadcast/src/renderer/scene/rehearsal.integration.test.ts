import { SHARP } from "@blipit/scene3d/renderer/finish/optics";
import { BallView } from "@blipit/scene3d/renderer/scene/BallView";
import type {
  Ballpark,
  Character,
  CharacterLibrary,
  ScoreboardFeed,
} from "@blipit/scene3d/renderer/types";
import { Group, Scene, WebGLRenderTarget } from "three";
import { beforeEach, expect, it, vi } from "vitest";

import { GraphicsLost } from "../../downloadProblem";
import { ActorPool } from "./ActorPool";
import { BroadcastScene, type SceneFrame } from "./BroadcastScene";

/** What happened while the scene was opening, in order. */
const log: string[] = [];
const exposure = new WebGLRenderTarget(1, 1);
let viewport: number[] | null = [8192, 8192];
let finished = true;
let drawing: () => void = () => {};
let building: () => void = () => {};
/** How many times the graphics card says that it is still at work. */
let busy = 0;
const contextLost = vi.fn();

vi.mock("three", async (original) => {
  class Recorder {
    shadowMap = {};
    info = { autoReset: true, reset: () => {}, render: { calls: 0, triangles: 0 } };
    target: unknown = null;
    getRenderTarget = () => this.target;
    setRenderTarget = (target: unknown) => (this.target = target);
    compile = () => {
      log.push(this.target === exposure ? "build offscreen" : "build");
      building();
      return new Set();
    };
    initTexture = () => {};
    getContext = () => ({
      MAX_VIEWPORT_DIMS: 1,
      TIMEOUT_EXPIRED: 1,
      fenceSync: () => ({}),
      flush: () => {},
      clientWaitSync: () => (busy > 0 ? 1 : 2),
      deleteSync: () => {},
      getParameter: (key: number) => (key === 1 ? viewport : 8192),
    });
    setDrawingBufferSize = (width: number, height: number) => log.push(`size ${width}x${height}`);
    render = () => log.push("draw");
    clear = () => log.push("clear");
    dispose = () => log.push("free renderer");
    forceContextLoss = () => log.push("give back the graphics");
  }
  return { ...(await original<typeof import("three")>()), WebGLRenderer: Recorder };
});
vi.mock("@blipit/scene3d/renderer/finish/PictureFinish", () => ({
  PictureFinish: {
    create: () =>
      finished
        ? {
            exposure,
            render: ({ focus, night }: { focus: { blur: number }; night: number }) => {
              drawing();
              if (night) log.push(`night ${night}`);
              log.push(focus.blur > SHARP ? "draw soft" : "draw sharp");
            },
            dispose: () => log.push("free finish"),
          }
        : null,
  },
}));

const park = {
  update: () => {},
  setReducedMotion: () => {},
  setScoreboard: () => false,
  tendGround: () => {},
  wearGround: () => {},
  dirtyPlate: () => {},
  turnSign: () => {},
  setPlayed: () => {},
  setWeather: () => {},
  openGate: () => {},
  pushNet: () => {},
  watchBall: () => {},
  dispose: () => log.push("free park"),
} as unknown as Ballpark;
const look = { primary: "#123456", secondary: "#ffffff", home: true, abbreviation: "HOM" };

interface Rehearsal {
  signal?: AbortSignal;
  canvas?: HTMLCanvasElement;
  manualLow?: boolean;
}

const open = (
  {
    signal = new AbortController().signal,
    canvas = document.createElement("canvas"),
    manualLow = false,
  }: Rehearsal = {},
  parts?: Parameters<typeof BroadcastScene.create>[1],
): Promise<BroadcastScene> => {
  Object.defineProperties(canvas, { clientWidth: { value: 800 }, clientHeight: { value: 450 } });
  return BroadcastScene.create(
    {
      canvas,
      quality: manualLow ? "low" : "high",
      adaptive: !manualLow,
      shirtNumbers: {},
      timeOfDay: "day",
      looks: [look, look],
      identity: "rehearsal",
      baseUrl: "/",
      reducedMotion: false,
      signal,
      onProgress: (fraction, downloading) =>
        log.push(`${Math.round(fraction * 100)}%${downloading ? " downloading" : ""}`),
      onContextLost: contextLost,
    },
    parts ?? { loadCharacterLibrary: null, createBallpark: async () => park },
  );
};

/** A moment without players or a ball. */
const QUIET = {
  time: 1,
  replaying: false,
  script: {
    event: {
      kind: "session",
      seq: 1,
      before: { inning: 1, atBat: 0, outs: 0, teams: ["away", "home"] },
    },
    actors: [],
    ball: [],
    spareBalls: [],
    cues: [],
    shots: [],
    duration: 5,
    revealAt: 3,
  },
} as unknown as SceneFrame;

beforeEach(() => {
  log.length = 0;
  viewport = [8192, 8192];
  finished = true;
  drawing = () => {};
  building = () => {};
  busy = 0;
  contextLost.mockClear();
});

/** Reported: the picture froze for seconds right after the loading bar went away. */
it("draws a full-size picture behind the loading bar and leaves nothing of it on screen", async () => {
  await open();
  expect(log).toEqual([
    ...["65%", "build offscreen", "80%"],
    ...["size 800x450", "draw soft", "clear", "95%"],
  ]);
});

it("develops the picture for as much of the night as the park has", async () => {
  await open(
    {},
    {
      loadCharacterLibrary: null,
      createBallpark: async () => Object.create(park, { night: { value: 0.6 } }) as Ballpark,
    },
  );
  expect(log).toContain("night 0.6");
});

it("builds for the screen where the picture is drawn straight to it", async () => {
  finished = false;
  await open();
  expect(log).toEqual([...["65%", "build", "80%"], ...["size 800x450", "draw", "clear", "95%"]]);
});

it("keeps the bar up until the graphics card has finished that picture", async () => {
  drawing = () => (busy = 1);
  const opening = open();
  await vi.waitFor(() => expect(log).toContain("clear"));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(log).not.toContain("95%");
  busy = 0;
  await opening;
  expect(log.at(-1)).toBe("95%");
});

it("releases the park if the phone loses its context while checking resolution limits", async () => {
  viewport = null;
  const canvas = document.createElement("canvas");
  await expect(open({ canvas })).rejects.toBeInstanceOf(GraphicsLost);
  expect(log).toEqual(["65%", "free park", "free renderer", "give back the graphics"]);
  canvas.dispatchEvent(new Event("webglcontextlost"));
  expect(contextLost).not.toHaveBeenCalled();
});

it("frees everything when the rehearsal fails", async () => {
  drawing = () => {
    throw new Error("out of memory");
  };
  const canvas = document.createElement("canvas");
  await expect(open({ canvas })).rejects.toThrow("out of memory");
  expect(log.filter((entry) => entry.startsWith("free")).sort()).toEqual([
    "free finish",
    "free park",
    "free renderer",
  ]);
  canvas.dispatchEvent(new Event("webglcontextlost"));
  expect(contextLost).not.toHaveBeenCalled();
});

it("does not draw for a viewer who left while shaders were being built", async () => {
  const abort = new AbortController();
  building = () => abort.abort();
  await expect(open({ signal: abort.signal })).rejects.toThrow();
  expect(log).toContain("build offscreen");
  expect(log).toContain("free finish");
  expect(log.some((entry) => entry.startsWith("draw"))).toBe(false);
});

it("frees players who arrive after the viewer left the park half built", async () => {
  const freed = vi.fn();
  let arrive = (_: CharacterLibrary): void => {};
  const people = new Promise<CharacterLibrary>((resolve) => (arrive = resolve));
  const left = new Error("left");
  const opening = open(
    {},
    {
      loadCharacterLibrary: () => people,
      createBallpark: async ({ onProgress }) => {
        onProgress?.(0.5);
        throw left;
      },
    },
  );
  await expect(opening).rejects.toBe(left);
  expect(log[0]).toBe("8% downloading");
  expect(freed).not.toHaveBeenCalled();
  arrive({ dispose: freed } as unknown as CharacterLibrary);
  await vi.waitFor(() => expect(freed).toHaveBeenCalledOnce());
});

it("says that nothing is left to download as soon as the players and the park's files are in", async () => {
  const library = { dispose: () => {} } as unknown as CharacterLibrary;
  let peopleIn = (): void => {};
  const opening = open(
    {},
    {
      loadCharacterLibrary: ({ onProgress }) =>
        new Promise((resolve) => {
          peopleIn = () => {
            onProgress?.(1);
            resolve(library);
          };
        }),
      createBallpark: async ({ onProgress }) => {
        onProgress?.(0);
        peopleIn();
        onProgress?.(0.5);
        throw new Error("enough");
      },
    },
  );
  await expect(opening).rejects.toThrow("enough");
  expect(log.slice(0, 3)).toEqual(["0% downloading", "50%", "57%"]);
});

it("keeps the stand-ins, whose shaders the players share, until the scene closes", async () => {
  const freed: string[] = [];
  const bats: unknown[] = [];
  const library = {
    create: ({ id }: { id: string }) =>
      ({
        object: new Group(),
        setBat: (direction: unknown) => bats.push(direction),
        dispose: () => freed.push(id),
      }) as unknown as Character,
  } as unknown as CharacterLibrary;
  const root = new Scene();
  const pool = new ActorPool(root, library, [look, look]);
  let inScene = 0;
  await pool.rehearse(async () => void (inScene = root.children.length));
  expect(inScene).toBe(3);
  expect(bats).toHaveLength(3);
  expect(root.children).toHaveLength(0);
  expect(freed).toEqual([]);
  pool.dispose();
  expect(freed).toHaveLength(3);
});

it("invalidates a paused Low picture on resize, park changes, reduced motion and restoration", async () => {
  const canvas = document.createElement("canvas");
  const scene = await open({ canvas, manualLow: true });
  expect(scene.manualLow).toBe(true);
  const refresh = () => {
    expect(scene.needsFrame).toBe(true);
    scene.render(null, "auto", 0);
    expect(scene.needsFrame).toBe(false);
  };
  scene.resize(400, 200);
  refresh();
  scene.setScoreboard({} as ScoreboardFeed);
  refresh();
  scene.setReducedMotion(true);
  refresh();
  canvas.dispatchEvent(new Event("webglcontextrestored"));
  refresh();
  scene.dispose();
});

it("tells the ball how many dots high the picture is, as drawn if those are larger than the page's", async () => {
  const update = vi.spyOn(BallView.prototype, "update");
  const scene = await open({ manualLow: true });
  const dots = () => {
    update.mockClear();
    scene.render(QUIET, "center_field", 0);
    return update.mock.calls[0]![1].dots;
  };
  expect(dots()).toBe(450);
  scene.resize(400, 200);
  expect(dots()).toBe(200);
  scene.setResolution(50);
  expect(dots()).toBeCloseTo(100);
  scene.dispose();
  update.mockRestore();
});

it("holds the paused shot only after the actual TV lens settles", async () => {
  const scene = await open();
  expect(scene.manualLow).toBe(false);
  for (const camera of ["center_field", "behind_plate"] as const) {
    scene.render(QUIET, camera, 0);
    expect(scene.needsFrame).toBe(true);
    scene.render(QUIET, camera, 0);
    expect(scene.needsFrame).toBe(false);
  }
  scene.dispose();
});
