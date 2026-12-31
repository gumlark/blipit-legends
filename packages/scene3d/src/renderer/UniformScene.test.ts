import { Group, PerspectiveCamera } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SAMPLE_PLAYERS, UniformScene } from "./UniformScene";

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  return {
    ...actual,
    WebGLRenderer: class {
      constructor({ canvas }: { canvas: HTMLCanvasElement }) {
        this.domElement = canvas;
      }
      domElement: HTMLCanvasElement;
      shadowMap = { enabled: false, type: 0 };
      getPixelRatio = () => 2;
      setViewport = vi.fn();
      setScissor = vi.fn();
      setScissorTest = vi.fn();
      setPixelRatio = vi.fn();
      setSize = vi.fn();
      render = vi.fn();
      dispose = vi.fn();
      forceContextLoss = vi.fn();
    },
  };
});

const dressed = vi.hoisted(() => vi.fn());
const disposed = vi.hoisted(() => vi.fn());
const logosDrawn = vi.hoisted(() => vi.fn(async () => {}));
const swing = vi.hoisted(() => vi.fn((_carry: { time: number; pace: number }) => false));
vi.mock("./characters", () => ({
  loadCharacterLibrary: vi.fn(async () => ({
    welcome: vi.fn(),
    logosDrawn,
    create: ({ id, look }: { id: string; look: { home: boolean } }) => {
      dressed(id, look.home);
      return {
        object: new Group(),
        scale: id === "tall" ? 1.1 : 1,
        setDistance: vi.fn(),
        applyPose: vi.fn(),
        setBat: vi.fn(),
        swing,
        outdated: id === "faceless" ? () => false : undefined,
        dispose: () => disposed(id),
      };
    },
    dispose: vi.fn(),
  })),
}));

afterEach(() => vi.unstubAllGlobals());

describe("UniformScene shots", () => {
  it("frames the face, survives resize and redressing, and restores normal framing", async () => {
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const scene = await UniformScene.create(
      document.createElement("canvas"),
      "/",
      new AbortController().signal,
      vi.fn(),
    );
    const camera = (scene as unknown as { camera: PerspectiveCamera }).camera;
    const team = {
      colors: { primary: "#000000", secondary: "#ffffff" },
      abbreviation: "ABC",
      logo: { id: "team", name: "Team", city: "City" },
    };
    scene.resize(400, 600);
    await scene.dress(team, [SAMPLE_PLAYERS[0]]);
    const normalDistance = camera.position.z;
    const projection = camera.projectionMatrix.elements[5];
    scene.zoom(1.25);
    expect(camera.projectionMatrix.elements[5]).toBeCloseTo(projection * 1.25);
    scene.zoom(Number.NaN);
    expect(camera.zoom).toBe(1.25);
    scene.frameOn("face");
    expect(camera.position.y).toBeCloseTo(1.695);
    expect(camera.position.z).toBeLessThan(normalDistance);
    const portraitDistance = camera.position.z;
    await scene.dress({ ...team, site: "road" }, [SAMPLE_PLAYERS[0]]);
    expect(dressed).toHaveBeenLastCalledWith(SAMPLE_PLAYERS[0].id, false);
    const { cast } = scene as unknown as { cast: { object: Group }[] };
    expect(cast[0].object.visible).toBe(true);
    scene.clear();
    expect(cast[0].object.visible).toBe(false);
    // Nor does somebody who was still on the way when it was cleared.
    const late = scene.dress(team, [SAMPLE_PLAYERS[1]]);
    dressed.mockClear();
    scene.clear();
    await late;
    expect(dressed).not.toHaveBeenCalled();
    await scene.dress({ ...team, site: "road" });
    expect(dressed).toHaveBeenLastCalledWith(SAMPLE_PLAYERS[1].id, false);
    await scene.dress({ ...team, site: "home" });
    expect(dressed).toHaveBeenLastCalledWith(SAMPLE_PLAYERS[0].id, true);
    scene.resize(600, 400);
    expect(camera.position.z).toBeLessThanOrEqual(portraitDistance);
    expect(camera.zoom).toBe(1.25);
    scene.zoom(1);
    expect(camera.projectionMatrix.elements[5]).toBeCloseTo(projection);
    await scene.dress(team, [SAMPLE_PLAYERS[0]]);
    expect(camera.position.y).toBeCloseTo(1.695);
    await scene.dress(team, [{ ...SAMPLE_PLAYERS[0], id: "tall" }]);
    expect(camera.position.y).toBeCloseTo(1.695 * 1.1);
    scene.frameOn("whole");
    expect(camera.position.y).toBeCloseTo(0.98 * 1.1);
    scene.zoom(1.25);
    scene.turn(Math.PI / 2);
    scene.resize(320, 720);
    await scene.dress(team, [SAMPLE_PLAYERS[0]]);
    expect(camera.position.y).toBeCloseTo(0.98);
    expect(camera.zoom).toBe(1.25);
    scene.resize(600, 400);
    await scene.dress(team, [{ ...SAMPLE_PLAYERS[0], id: "tall" }]);
    scene.frameOn("legs");
    expect(camera.position.y).toBeCloseTo(0.42 * 1.1);
    await scene.dress(team, SAMPLE_PLAYERS);
    expect(camera.position.y).toBeCloseTo(1.35);
    scene.frameOn(undefined);
    await scene.dress(team, [SAMPLE_PLAYERS[0]]);
    expect(camera.position.y).toBeCloseTo(1.5);
    scene.dispose();
  });

  it("shows hair from the side, with room for a long beard, and turns back afterwards", async () => {
    vi.stubGlobal("requestAnimationFrame", (draw: () => void) => (draw(), 0));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const abort = new AbortController();
    const canvas = document.createElement("canvas");
    const scene = await UniformScene.create(canvas, "/", abort.signal, vi.fn());
    const inside = scene as unknown as { camera: PerspectiveCamera; stands: Group[] };
    const team = {
      colors: { primary: "#000000", secondary: "#ffffff" },
      abbreviation: "ABC",
      logo: { id: "team", name: "Team", city: "City" },
    };
    scene.resize(400, 600);
    await scene.dress(team, [SAMPLE_PLAYERS[0]]);
    scene.frameOn("face");
    const facing = inside.stands[0].rotation.y;
    const near = inside.camera.position.z;
    scene.frameOn("hair");
    expect(inside.stands[0].rotation.y - facing).toBeGreaterThan(0.5);
    expect(inside.camera.position.z).toBeGreaterThan(near);
    scene.frameOn("face");
    expect(inside.stands[0].rotation.y).toBeCloseTo(facing);
    scene.dispose();
  });
});

describe("UniformScene turns", () => {
  const team = {
    colors: { primary: "#000000", secondary: "#ffffff" },
    abbreviation: "ABC",
    logo: { id: "team", name: "Team", city: "City" },
  };
  let frames: ((now: number) => void)[];
  let now: number;
  /** Draws one picture, and says whether there was one to draw. */
  const next = (passed = 16): boolean => {
    now += passed;
    const [draw] = frames.splice(0, 1);
    draw?.(now);
    return !!draw;
  };
  const open = async () => {
    const abort = new AbortController();
    const canvas = document.createElement("canvas");
    const scene = await UniformScene.create(canvas, "/", abort.signal, vi.fn());
    await scene.dress(team, [SAMPLE_PLAYERS[0]]);
    const [stand] = (scene as unknown as { stands: Group[] }).stands;
    next();
    swing.mockClear();
    return { scene, stand, from: stand.rotation.y };
  };

  beforeEach(() => {
    frames = [];
    now = 1000;
    vi.stubGlobal("requestAnimationFrame", (draw: (now: number) => void) => frames.push(draw));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    swing.mockReset().mockReturnValue(false);
  });

  it("lets hair swing on after a turn, and draws nothing more once it rests", async () => {
    const { scene, stand, from } = await open();
    expect(next()).toBe(false);
    swing.mockReturnValue(true);
    scene.turn(0.1);
    for (let i = 0; i < 40; i++) expect(next()).toBe(true);
    expect(stand.rotation.y).toBeCloseTo(from + 0.1);
    const times = swing.mock.calls.map(([{ time }]) => time);
    times.slice(1).forEach((time, i) => expect(time - times[i]).toBeCloseTo(0.016, 5));
    swing.mockReturnValue(false);
    next();
    expect(next()).toBe(false);
    // Long after, hair goes on from where it was, without a jump in time.
    now += 60_000;
    swing.mockClear();
    scene.turn(0.2);
    next();
    expect(swing.mock.calls[0][0].time - times.at(-1)!).toBeLessThan(0.1);
    scene.dispose();
  });

  it("turns somebody quickly for a tap on a button, but not in one jump", async () => {
    const { scene, stand, from } = await open();
    scene.turn(Math.PI / 4);
    next();
    expect(stand.rotation.y - from).toBeGreaterThan(0);
    expect(stand.rotation.y - from).toBeLessThan(0.7);
    for (let i = 0; i < 12; i++) next();
    expect(stand.rotation.y).toBeCloseTo(from + Math.PI / 4);
    expect(next()).toBe(false);
    scene.dispose();
  });

  it("gives up on hair that never rests, and still ends up facing the right way", async () => {
    const { scene, stand, from } = await open();
    swing.mockReturnValue(true);
    scene.turn(3);
    next(5000);
    expect(stand.rotation.y).toBeCloseTo(from + 3);
    expect(next()).toBe(false);
    scene.dispose();
  });

  it("shows only the end of a turn where every picture takes long", async () => {
    const { scene, stand, from } = await open();
    swing.mockReturnValue(true);
    scene.turn(3);
    expect(next()).toBe(true);
    next(400);
    expect(stand.rotation.y).toBeCloseTo(from + 3);
    expect(next()).toBe(false);
    scene.dispose();
  });

  it("turns at once for whoever wants less motion", async () => {
    const { scene, stand, from } = await open();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    scene.turn(1);
    next();
    expect(stand.rotation.y).toBeCloseTo(from + 1);
    expect(next()).toBe(false);
    scene.dispose();
  });
});

describe("UniformScene photos", () => {
  const team = {
    colors: { primary: "#000000", secondary: "#ffffff" },
    abbreviation: "ABC",
    logo: { id: "team", name: "Team", city: "City" },
  };
  const print = {
    canvas: { width: 0, height: 0, toDataURL: () => "data:photo" },
    drawImage: vi.fn(),
  };
  const open = async () => {
    vi.stubGlobal("requestAnimationFrame", (draw: () => void) => (draw(), 0));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [800, 1200];
    const scene = await UniformScene.create(canvas, "/", new AbortController().signal, vi.fn());
    await scene.dress(team, [SAMPLE_PLAYERS[0]]);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(print as never);
    disposed.mockClear();
    const { renderer } = scene as unknown as {
      renderer: Record<"render" | "setSize" | "setViewport", ReturnType<typeof vi.fn>>;
    };
    renderer.render.mockClear();
    renderer.setSize.mockClear();
    logosDrawn.mockClear();
    return { scene, canvas, renderer };
  };
  afterEach(() => vi.restoreAllMocks());

  it("takes one of somebody who isn't in the picture, and puts the picture back", async () => {
    const { scene, renderer } = await open();
    const big = (scene as unknown as { scene: unknown }).scene;
    expect(await scene.photograph(team, { ...SAMPLE_PLAYERS[1], id: "guest" })).toBe("data:photo");
    expect(dressed).toHaveBeenLastCalledWith("guest", true);
    expect(renderer.render).toHaveBeenCalledTimes(2);
    expect(renderer.render.mock.calls[0][0]).not.toBe(big);
    expect(renderer.render.mock.calls[1][0]).toBe(big);
    expect(renderer.setViewport).toHaveBeenLastCalledWith(0, 0, 400, 600);
    expect(renderer.setSize).not.toHaveBeenCalled();
    scene.dispose();
  });

  it("keeps the last two people photographed, so the next photo is quick, and then lets go", async () => {
    const { scene } = await open();
    for (const id of ["first", "second", "third"])
      await scene.photograph(team, { ...SAMPLE_PLAYERS[1], id });
    expect(disposed.mock.calls).toEqual([["first"]]);
    scene.dispose();
    expect(disposed.mock.calls).toEqual([["first"], ["second"], ["third"]]);
  });

  it("waits for the logo on the cap", async () => {
    const { scene, renderer } = await open();
    let finish = () => {};
    logosDrawn.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const photo = scene.photograph(team, SAMPLE_PLAYERS[1]);
    await vi.waitFor(() => expect(logosDrawn).toHaveBeenCalled());
    expect(renderer.render).not.toHaveBeenCalled();
    finish();
    expect(await photo).toBe("data:photo");
    scene.dispose();
  });

  it("makes room when the big picture is hidden, as beside the list on a phone", async () => {
    const { scene, canvas, renderer } = await open();
    [canvas.width, canvas.height] = [0, 0];
    expect(await scene.photograph(team, SAMPLE_PLAYERS[1])).toBe("data:photo");
    expect(renderer.setSize).toHaveBeenCalledWith(88, 76, false);
    scene.dispose();
  });

  it("takes none with somebody else's face, or after it was closed", async () => {
    const { scene, renderer } = await open();
    expect(await scene.photograph(team, { ...SAMPLE_PLAYERS[1], id: "faceless" })).toBeNull();
    expect(disposed).toHaveBeenCalledWith("faceless");
    scene.dispose();
    expect(await scene.photograph(team, SAMPLE_PLAYERS[1])).toBeNull();
    expect(renderer.render).not.toHaveBeenCalled();
  });
});
