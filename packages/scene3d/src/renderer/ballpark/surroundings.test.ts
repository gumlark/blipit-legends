import type { Mesh, MeshStandardMaterial } from "three";
import { DataArrayTexture, Texture } from "three";
import { expect, it } from "vitest";

import { designFor } from "./design";
import { createSurfaces } from "./materials";
import { MeshBuilder } from "./meshBuilder";
import { ATMOSPHERES } from "./sky";
import { createSurroundings } from "./surroundings";

const home = { primary: "#a3262e", secondary: "#f4efe4", home: true, abbreviation: "OAK" };

it("keeps the same towers, skyline and foliage when changing stadium shaders", async () => {
  const { stadiumNodes } = await import("./stadiumNodes");
  const detail = new Texture();
  const concrete = new Texture();
  const facades = new DataArrayTexture();
  const design = designFor("x", home);
  const build = (drawing?: typeof stadiumNodes) =>
    createSurroundings(
      design,
      ATMOSPHERES.night,
      detail,
      { facades },
      { masonry: new MeshBuilder(), painted: new MeshBuilder(), metal: new MeshBuilder() },
      0.2,
      drawing,
    );
  const gl = build();
  const gpu = build(stadiumNodes);
  const surfaces = createSurfaces(detail, concrete, stadiumNodes.surface);
  const glass = stadiumNodes.glass(1.2);
  try {
    const vertices = (park: typeof gl) =>
      park.group.children.map((child) => (child as Mesh).geometry.getAttribute("position").count);
    expect(vertices(gpu)).toEqual(vertices(gl));
    for (const material of Object.values(surfaces)) {
      expect(material).toMatchObject({ isNodeMaterial: true });
    }
    expect(glass.emissiveNode).toBeTruthy();
    expect((gpu.group.children[1] as Mesh).material).toMatchObject({ isNodeMaterial: true });
    expect((gpu.group.children[2] as Mesh).material).toMatchObject({ isNodeMaterial: true });
  } finally {
    gl.dispose();
    gpu.dispose();
    for (const material of Object.values(surfaces)) material.dispose();
    glass.dispose();
    for (const texture of [facades, concrete, detail]) texture.dispose();
  }
});

it("never lets the land around the park cover the field", () => {
  const builders = {
    masonry: new MeshBuilder(),
    painted: new MeshBuilder(),
    metal: new MeshBuilder(),
  };
  const { group, dispose } = createSurroundings(
    designFor("x", home),
    ATMOSPHERES.day,
    new Texture(),
    { facades: new DataArrayTexture() },
    builders,
    0.2,
  );
  const land = group.getObjectByName("land") as Mesh<never, MeshStandardMaterial>;
  // The sky is drawn at -10 and the field at 0.
  expect(land.renderOrder).toBeGreaterThan(-10);
  expect(land.renderOrder).toBeLessThan(0);
  expect(land.material.depthWrite).toBe(false);
  dispose();
});
