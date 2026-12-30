import { drawKit } from "@blipit/league";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  Color,
  Mesh,
  type PerspectiveCamera,
  type Scene,
  Texture,
  TextureLoader,
  Vector3,
} from "three";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { SHEETS } from "./characters/assemble";
import { type UniformPlayer, UniformScene } from "./UniformScene";

vi.mock("three", async (load) => ({
  ...(await load<typeof import("three")>()),
  WebGLRenderer: class {
    shadowMap = {};
    setPixelRatio = vi.fn();
    setSize = vi.fn();
    render = vi.fn();
    dispose = vi.fn();
    forceContextLoss = vi.fn();
  },
}));

const player: UniformPlayer = {
  id: "editor",
  lastName: "Sample",
  number: "24",
  holds: "mitt",
  side: "R",
  look: {
    ...drawKit("editor"),
    face: "male-adult-01",
    tint: 1,
    beard: { full: 0, goatee: 0, scruff: 0 },
    height: 180,
    bulk: 0,
    softness: 0,
    gloveColor: "#572c13",
  },
};
const team = {
  colors: { primary: "#000000", secondary: "#ffffff" },
  abbreviation: "ABC",
  logo: { id: "team", name: "Team", city: "City" },
};
let view: UniformScene;
let draw: FrameRequestCallback;
beforeAll(async () => {
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    draw = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.stubGlobal("fetch", async (url: string) => {
    const bytes = readFileSync(path.resolve("public", url.slice(1)));
    return { ok: true, arrayBuffer: async () => new Uint8Array(bytes).buffer };
  });
  vi.spyOn(TextureLoader.prototype, "loadAsync").mockImplementation(
    async () => new Texture(new Image(8, 8)),
  );
  view = await UniformScene.create(
    document.createElement("canvas"),
    "/",
    new AbortController().signal,
    async () => null,
    [player],
  );
});
afterAll(() => {
  view?.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const builds = [
  { height: 160, bulk: -1, softness: 0 },
  { height: 180, bulk: 0, softness: 0.4 },
  { height: 215, bulk: 1, softness: 0 },
  { height: 215, bulk: 1, softness: 0.8 },
];
const leather = new Color(player.look!.gloveColor).getHex();

// Project every posed vertex. A point a radius r from the turn axis can come
// r nearer to the lens, or move r sideways. Using both bounds covers every yaw.
const measure = (side: UniformPlayer["side"]) => {
  const { scene, camera } = view as unknown as { scene: Scene; camera: PerspectiveCamera };
  draw(0);
  scene.updateMatrixWorld(true);
  const actor = scene.getObjectByName("character-editor")!;
  const point = new Vector3();
  const color = new Color();
  const glove: Vector3[] = [];
  const pants: Vector3[] = [];
  let extent = 0;
  let gloveSideways = 0;
  actor.traverseVisible((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const g = mesh.geometry;
    for (let i = 0; i < g.attributes.position.count; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
      const radius = Math.hypot(point.x, point.z);
      const dy = Math.abs(point.y - camera.position.y);
      const depth = camera.position.z - radius;
      const projection = camera.projectionMatrix.elements;
      extent = Math.max(extent, (radius * projection[0]) / depth, (dy * projection[5]) / depth);

      if (!g.hasAttribute("decal")) continue;
      // Only the glove and its laces wear this dye.
      color.fromBufferAttribute(g.attributes.color, i);
      if (color.getHex() === leather) {
        glove.push(point.clone());
        const sideways = (Math.abs(point.x) * projection[0]) / (camera.position.z - point.z);
        gloveSideways = Math.max(gloveSideways, sideways);
      }
      if (g.attributes.sheet.getX(i) === SHEETS.kit.pants) pants.push(point.clone());
    }
  });
  // How far the glove is outside the cloth at the same height and depth. Overlapping only as
  // seen from the front is how a glove rests on a thigh.
  const outward = side === "R" ? 1 : -1;
  let gap = Infinity;
  for (const g of glove)
    for (const p of pants)
      if (Math.hypot(g.y - p.y, g.z - p.z) < 0.02) gap = Math.min(gap, (g.x - p.x) * outward);
  return { gap, extent, gloveSideways };
};

it.each(builds)("fits the $height cm build with softness $softness", async (build) => {
  view.frameOn("whole");
  // Undo the stand's starting yaw for the lateral clearance measurement.
  view.turn(-0.2);
  for (const side of ["R", "L"] as const) {
    // Catchers wear mitts. First base and all other fielders wear the field glove.
    for (const holds of ["mitt", "glove", "bat"] as const) {
      const look = {
        ...player.look!,
        ...build,
        highSocks: side === "L",
        longSleeves: holds === "mitt",
      };
      await view.dress(team, [{ ...player, side, holds, look }]);
      view.resize(451, 464);
      const { gap, extent } = measure(side);
      if (holds !== "bat") {
        expect(Number.isFinite(gap)).toBe(true);
        expect(gap, side + " " + holds).toBeGreaterThan(0);
      }
      expect(extent, side + " " + holds).toBeLessThan(1);
      view.resize(300, 740);
      expect(measure(side).extent).toBeLessThan(1);
    }
  }
});

it.each(["waist", "hands"] as const)(
  "keeps the glove in an upright picture of the %s",
  async (shot) => {
    view.frameOn(shot);
    view.turn(0);
    view.resize(300, 450);
    for (const build of builds)
      for (const side of ["R", "L"] as const)
        for (const holds of ["mitt", "glove"] as const) {
          await view.dress(team, [{ ...player, side, holds, look: { ...player.look!, ...build } }]);
          expect(measure(side).gloveSideways, `${build.height} ${side} ${holds}`).toBeLessThan(1);
        }
  },
);
