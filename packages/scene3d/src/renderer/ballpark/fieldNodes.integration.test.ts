import { type Mesh, Texture } from "three";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import { expect, it } from "vitest";

import { designFor } from "./design";
import { createGround } from "./ground";
import { fieldNodes } from "./previewNodes";

const home = { primary: "#a3262e", secondary: "#f4efe4", home: true, abbreviation: "OAK" };

it.each(["stripes", "checker", "diamond"] as const)(
  "keeps the mound, bases and pens on the same playing surface with %s mowing",
  (mowing) => {
    const detail = new Texture();
    const pictures = { grass: new Texture(), clay: new Texture(), logos: new Texture() };
    const design = { ...designFor("x", home), mowing };
    const gl = createGround(detail, pictures, design, true);
    const gpu = createGround(detail, pictures, design, true, null, fieldNodes);
    try {
      expect(gpu.group.children).toHaveLength(5);
      for (const [i, child] of gpu.group.children.entries()) {
        const original = gl.group.children[i] as Mesh;
        const mesh = child as Mesh;
        expect(mesh.receiveShadow).toBe(true);
        expect(mesh.castShadow).toBe(original.castShadow);
        expect(mesh.geometry.getAttribute("position").array).toEqual(
          original.geometry.getAttribute("position").array,
        );
        if (!mesh.castShadow)
          expect((mesh.material as MeshStandardNodeMaterial).normalNode).toBeTruthy();
      }
    } finally {
      gl.dispose();
      gpu.dispose();
      for (const t of [detail, ...Object.values(pictures)]) t.dispose();
    }
  },
);
