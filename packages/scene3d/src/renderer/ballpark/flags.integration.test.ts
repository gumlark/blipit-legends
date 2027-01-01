import {
  type BufferGeometry,
  Matrix4,
  type Mesh,
  type MeshStandardMaterial,
  Vector2,
  Vector3,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from "three";
import { describe, expect, it } from "vitest";

import type { TeamLook } from "../types";
import { designFor } from "./design";
import { createFlags, type FlagInputs, flagPoles, flying } from "./flags";
import { MeshBuilder } from "./meshBuilder";

const home: TeamLook = {
  ...{ primary: "#a3262e", secondary: "#f4efe4", abbreviation: "OAK", home: true },
};
const raise = () => {
  const metal = new MeshBuilder();
  const flags = createFlags(designFor("x", home), home, metal);
  const shader = {
    uniforms: {},
    vertexShader: "#include <common>\n#include <uv_vertex>\n#include <begin_vertex>",
    fragmentShader: "",
  } as unknown as WebGLProgramParametersWithUniforms;
  const { material } = flags.mesh as unknown as Mesh<BufferGeometry, MeshStandardMaterial>;
  material.onBeforeCompile(shader, null as unknown as WebGLRenderer);
  const { wind, fly, beat } = shader.uniforms as Record<string, { value: unknown }>;
  return {
    flags,
    wind: () => wind!.value as Vector2,
    fly: () => fly!.value as number,
    beat: () => beat!.value as number,
  };
};

describe("flags", () => {
  it("follow the wind of the moment, and hang still in a game without weather", () => {
    const { flags, wind, fly } = raise();
    flags.setWind({ windMph: 15, windTowardDeg: 90 });
    expect(wind().distanceTo(new Vector2(1, 0))).toBeCloseTo(0);
    expect(fly()).toBe(flying(15));
    flags.setWind(null);
    expect(fly()).toBe(0);
  });

  it("wave faster in more wind, never jump when it changes, and hold still when asked", () => {
    const { flags, beat } = raise();
    flags.setWind({ windMph: 4, windTowardDeg: 0 });
    flags.update(100, false);
    const start = beat();
    flags.update(100.1, false);
    const slow = beat() - start;
    flags.setWind({ windMph: 18, windTowardDeg: 0 });
    expect(beat()).toBe(start + slow);
    flags.update(100.2, false);
    expect(beat() - start - slow).toBeGreaterThan(slow);
    const now = beat();
    flags.update(101, true);
    flags.update(50, false);
    expect(beat()).toBe(now);
  });

  it("feeds both flag designs, pole sizes, wind and a stoppable clock to the WebGPU cloth", async () => {
    const { flagNodes } = await import("./flagNodes");
    let live!: FlagInputs;
    const flags = createFlags(designFor("x", home), home, new MeshBuilder(), (inputs) => {
      live = inputs;
      return flagNodes(inputs);
    });
    try {
      const material = flags.mesh.material as ReturnType<typeof flagNodes>;
      const references = new Set<unknown>();
      material.positionNode!.traverse((node) => {
        if ("object" in node) references.add(node.object);
      });
      for (const input of [live.wind, live.fly, live.beat])
        expect(references.has(input)).toBe(true);
      const tiles = flags.mesh.geometry.getAttribute("own");
      const size = flags.mesh.geometry.getAttribute("flagSize");
      flagPoles().forEach(({ flag }, i) => {
        expect(tiles.getY(i)).toBe(i % 2 ? 0 : 1);
        expect(size.getX(i)).toBeCloseTo(flag[0]);
        expect(size.getY(i)).toBeCloseTo(flag[1]);
      });
      flags.setWind({ windMph: 12, windTowardDeg: 90 });
      flags.update(0.2, false);
      const beat = live.beat.value;
      expect(beat).toBeGreaterThan(0);
      expect(live.wind.value.x).toBeCloseTo(1);
      expect(live.fly.value).toBe(flying(12));
      flags.update(0.4, true);
      expect(live.beat.value).toBe(beat);
    } finally {
      flags.dispose();
    }
  });

  it("have one place on their pole each", () => {
    const { flags } = raise();
    const at = flagPoles().map(({ foot, height }, i) => {
      const matrix = new Matrix4();
      flags.mesh.getMatrixAt(i, matrix);
      const place = new Vector3().setFromMatrixPosition(matrix);
      expect(place.x).toBeCloseTo(foot[0], 4);
      expect(place.y).toBeLessThan(height);
      return place;
    });
    expect(flags.mesh.count).toBe(at.length);
    flags.dispose();
  });
});
