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
import { BATTERS_EYE, distanceToWall } from "./layout";
import { MeshBuilder } from "./meshBuilder";
import { windAlong } from "./wind";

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

describe("windAlong", () => {
  it.each([
    [0, "out to center field", [0, -1]],
    [90, "to the first-base side", [1, 0]],
    [180, "in from center field", [0, 1]],
    [270, "to the third-base side", [-1, 0]],
  ] as const)("blows %i degrees %s", (degrees, _, [x, z]) => {
    const [alongX, alongZ] = windAlong(degrees);
    expect(alongX).toBeCloseTo(x);
    expect(alongZ).toBeCloseTo(z);
  });
});

describe("flying", () => {
  it("hangs without wind, half flies in a breeze and stands straight out in a strong wind", () => {
    expect(flying(0)).toBe(0);
    expect(flying(3)).toBeLessThan(0.3);
    expect(flying(7)).toBeGreaterThan(0.4);
    expect(flying(20)).toBeGreaterThan(0.95);
  });

  it("only rises with the wind", () => {
    for (let mph = 1; mph <= 20; mph++) expect(flying(mph)).toBeGreaterThan(flying(mph - 1));
  });
});

describe("flags", () => {
  it("stand outside the field, above the wall that batters look at", () => {
    const poles = flagPoles();
    expect(poles.length).toBeGreaterThan(8);
    for (const { foot, height, flag } of poles) {
      expect(distanceToWall(foot[0], foot[2])).toBeLessThan(-BATTERS_EYE.out + 0.5);
      // Hanging down, a flag is as long as it is wide and high together.
      expect(height - 0.25 - flag[0] - flag[1]).toBeGreaterThan(BATTERS_EYE.top);
    }
  });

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
