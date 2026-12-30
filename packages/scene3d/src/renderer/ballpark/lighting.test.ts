import type { DirectionalLight, HemisphereLight, WebGLRenderer } from "three";
import { Group, Mesh, PerspectiveCamera, Scene, Texture, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createLighting } from "./lighting";
import { type Atmosphere, ATMOSPHERES } from "./sky";
import { weathered } from "./weather";

/** What each picture of the park was lit by, and what the shaders were built for. */
const log: { drawn: (Texture | null)[]; built: (Texture | null)[]; seen: boolean[] } = vi.hoisted(
  () => ({ drawn: [], built: [], seen: [] }),
);
const freed = vi.hoisted(() => vi.fn());

vi.mock("three", async (importOriginal) => {
  const three = await importOriginal<typeof import("three")>();
  class PMREMGenerator {
    fromScene(scene: Scene) {
      if (scene.children.length) log.drawn.push(scene.environment);
      return { texture: new three.Texture(), dispose: () => {} };
    }
    dispose = freed;
  }
  return { ...three, PMREMGenerator };
});

vi.mock("./blendedLight", () => ({
  createBlendedLight: () => ({ texture: new Texture(), blend: () => {}, dispose: () => {} }),
}));

const lightsAt = (time: keyof typeof ATMOSPHERES) => {
  const renderer = {
    domElement: document.createElement("canvas"),
    shadowMap: {},
  } as unknown as WebGLRenderer;
  const { group } = createLighting(new Scene(), renderer, "high", ATMOSPHERES[time], new Mesh());
  return group.children;
};

describe.each(["day", "sunset", "night"] as const)("light at %s", (time) => {
  /** Reported by the game review: a runner's eyes vanished under the brim of the helmet. */
  it("reaches faces from the ground, which a brim does not block", () => {
    const fromBelow = lightsAt(time).filter(
      (light) =>
        "isHemisphereLight" in light &&
        (light as HemisphereLight).color.getHex() === 0 &&
        (light as HemisphereLight).intensity >= 1,
    );
    expect(fromBelow).toHaveLength(1);
  });

  /** Reported by the game review: soft shadow edges came apart into dots. */
  it("keeps shadow edges narrow enough for their few samples", () => {
    const sun = lightsAt(time).find((light) => light.castShadow) as DirectionalLight;
    expect(sun.shadow.radius).toBeLessThanOrEqual(2);
  });
});

it.each(["low", "medium", "high", "ultra"] as const)(
  "says how dark a shadow is: deep in the sun, faint under clouds, none at sundown, at %s",
  (quality) => {
    const renderer = {
      domElement: document.createElement("canvas"),
      shadowMap: {},
    } as unknown as WebGLRenderer;
    const shadeIn = (light: Atmosphere, darkens = false, asks: "shade" | "direct" = "shade") => {
      const lighting = createLighting(new Scene(), renderer, quality, light, new Mesh(), darkens);
      const { shade, direct } = lighting;
      lighting.dispose();
      return asks === "shade" ? shade : direct;
    };
    const { day, night } = ATMOSPHERES;
    expect(shadeIn(day)).toBeGreaterThan(0.75);
    expect(shadeIn(night)).toBeGreaterThan(0.6);
    const clouds = { temperatureF: 50, windMph: 5, windTowardDeg: 0, wetness: 0.6 };
    expect(shadeIn(weathered(day, clouds))).toBeGreaterThan(0.4);
    expect(shadeIn(weathered(day, clouds))).toBeLessThan(0.6);
    expect(shadeIn({ ...day, sunPower: 0 })).toBe(0);
    // A low sun and lamps that are half on both make it fainter.
    const low = { ...day, sun: new Vector3(0.9, 0.3, 0.2).normalize() };
    expect(shadeIn(low)).toBeLessThan(shadeIn(day) - 0.1);
    expect(shadeIn({ ...low, haze: 3 }, true)).toBeLessThan(shadeIn(low) - 0.05);
    // The glow of the sky at sundown comes from the same side, and casts no shadows.
    expect(shadeIn(day, false, "direct")).toBe(1);
    expect(shadeIn({ ...low, haze: 3 }, true, "direct")).toBeLessThan(0.9);
    expect(shadeIn({ ...low, haze: 3, sunPower: 0 }, true, "direct")).toBe(0);
  },
);

it.each(["low", "medium", "high", "ultra"] as const)(
  "keeps a single shadow pass near the soles at %s",
  (quality) => {
    for (const light of Object.values(ATMOSPHERES)) {
      const renderer = {
        domElement: document.createElement("canvas"),
        shadowMap: { enabled: false },
      } as unknown as WebGLRenderer;
      const lighting = createLighting(new Scene(), renderer, quality, light, new Mesh());
      const camera = new PerspectiveCamera(30, 1);
      camera.position.set(0, 6, 10);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      lighting.update(camera);
      const casters = lighting.group.children.filter((o) => o.castShadow);
      expect(casters).toHaveLength(1);
      const { shadow } = casters[0] as DirectionalLight;
      const offset =
        Math.abs(shadow.bias) * (shadow.camera.far - shadow.camera.near) + shadow.normalBias;
      expect(offset).toBeLessThan(0.035);
      expect(renderer.shadowMap.enabled).toBe(true);
      lighting.dispose();
      expect(renderer.shadowMap.enabled).toBe(false);
    }
  },
);

it("says how much of the night it is, for the picture's own finish", () => {
  const renderer = {
    domElement: document.createElement("canvas"),
    shadowMap: {},
  } as unknown as WebGLRenderer;
  const { sunset, night } = ATMOSPHERES;
  const lighting = createLighting(new Scene(), renderer, "high", sunset, new Mesh(), true);
  expect(lighting.night).toBe(0);
  lighting.light(night);
  expect(lighting.night).toBe(1);
});

describe("the light taken from the finished park", () => {
  afterEach(() => {
    log.drawn.length = log.built.length = log.seen.length = 0;
    freed.mockClear();
  });

  const open = (programs: { isReady(): boolean }[] = []) => {
    const scene = new Scene();
    const [park, player] = [new Group(), new Group()];
    scene.add(park, player);
    const renderer = {
      domElement: document.createElement("canvas"),
      shadowMap: {},
      getRenderTarget: () => null,
      setRenderTarget: () => {},
      compile: () => {
        log.built.push(scene.environment);
        log.seen.push(player.visible);
        return new Set(programs);
      },
      properties: { get: (currentProgram: unknown) => ({ currentProgram }) },
    } as unknown as WebGLRenderer;
    const sky = new Mesh() as Mesh;
    sky.material = { uniforms: { disc: { value: 1 } } } as never;
    const lighting = createLighting(scene, renderer, "high", ATMOSPHERES.day, sky);
    return { scene, park, player, lighting };
  };

  /** Without light from around in one of them, every shader of the park was built twice. */
  it("is drawn both times the way its shaders were built", async () => {
    const { scene, park, player, lighting } = open();
    const settling = lighting.settle(park, [ATMOSPHERES.day], () => {}, {});
    expect(log.built).toEqual([expect.any(Texture)]);
    expect(log.seen).toEqual([false]);
    expect(player.visible).toBe(true);
    // The players and the old light are back for anybody who draws meanwhile.
    expect(scene.environment).toBeNull();
    await settling;
    expect(log.drawn).toEqual([expect.any(Texture), expect.any(Texture)]);
    expect(log.drawn[0]).not.toBe(log.drawn[1]);
    expect(scene.environment).toBeInstanceOf(Texture);
  });

  it("is taken again as it gets dark, with the same tools and shaders", async () => {
    const { park, lighting } = open();
    const { day, sunset, night } = ATMOSPHERES;
    const shown: unknown[] = [];
    await lighting.settle(park, [sunset, night], (now) => shown.push(now), {});
    expect(shown).toEqual([sunset, night, day]);
    expect(log.built).toHaveLength(1);
    expect(log.drawn).toEqual(Array.from({ length: 3 }, () => expect.any(Texture)));
    expect(freed).toHaveBeenCalledOnce();
  });

  it("frees its tools when the viewer leaves before it is taken", async () => {
    const { park, lighting } = open([{ isReady: () => false }]);
    const leave = new AbortController();
    const { signal } = leave;
    const settling = lighting.settle(park, [ATMOSPHERES.day], () => {}, { signal });
    leave.abort();
    await expect(settling).rejects.toThrow();
    expect(log.drawn).toEqual([]);
    expect(freed).not.toHaveBeenCalled();
    lighting.dispose();
    expect(freed).toHaveBeenCalledOnce();
  });
});
