import { Group, PerspectiveCamera } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SAMPLE_PLAYERS, UniformScene } from "./UniformScene";

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  return {
    ...actual,
    WebGLRenderer: class {
      shadowMap = { enabled: false, type: 0 };
      setPixelRatio = vi.fn();
      setSize = vi.fn();
      render = vi.fn();
      dispose = vi.fn();
      forceContextLoss = vi.fn();
    },
  };
});

const dressed = vi.hoisted(() => vi.fn());
vi.mock("./characters", () => ({
  loadCharacterLibrary: vi.fn(async () => ({
    welcome: vi.fn(),
    create: ({ id, look }: { id: string; look: { home: boolean } }) => {
      dressed(id, look.home);
      return {
        object: new Group(),
        scale: id === "tall" ? 1.1 : 1,
        setDistance: vi.fn(),
        applyPose: vi.fn(),
        setBat: vi.fn(),
        dispose: vi.fn(),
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
