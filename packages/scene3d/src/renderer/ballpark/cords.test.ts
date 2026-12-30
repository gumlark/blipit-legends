import { ShaderLib } from "three";
import { describe, expect, it } from "vitest";

import { cordMaterial, cordMesh } from "./cords";

describe("cords as threads of their own", () => {
  it("runs a band through the points of each cord", () => {
    const cords = cordMesh(
      3,
      [
        [0, 1, 2],
        [2, 0],
      ],
      cordMaterial(),
    );
    cords.places.set([0, 0, 0, 1, 0, 0, 1, 2, 0]);
    cords.colors.fill(0.5);
    cords.moved();
    const { position, cordAhead, color } = cords.mesh.geometry.attributes;
    // Two edges for each point of each cord, and two triangles between two points.
    expect(position!.count).toBe(10);
    expect(cords.mesh.geometry.index!.count).toBe(3 * 6);
    expect([position!.getX(4), position!.getY(4)]).toEqual([1, 2]);
    // Halfway along a cord it points from the one before to the one after.
    expect([cordAhead!.getX(2), cordAhead!.getY(2)]).toEqual([1, 2]);
    expect([cordAhead!.getX(6), cordAhead!.getY(6)]).toEqual([-1, -2]);
    expect(color!.getW(9)).toBe(0.5);
  });

  it("finds every place in the shader that it changes", () => {
    const { material, points } = cordMaterial();
    const { vertexShader, fragmentShader } = ShaderLib.standard;
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader, fragmentShader };
    material.onBeforeCompile(shader as never, null as never);
    expect(shader.uniforms["cordPoints"]).toBe(points);
    expect(shader.vertexShader).toContain("attribute vec3 cordAhead");
    expect(shader.vertexShader).toContain("mvPosition.xyz += vCordAcross");
    expect(shader.fragmentShader).toContain("diffuseColor.a * vCordCovers");
    expect(shader.fragmentShader).toContain("vec3 nonPerturbedNormal = normal;");
  });
});
