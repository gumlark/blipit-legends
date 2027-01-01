import { Mesh, PerspectiveCamera, Scene } from "three";
import { describe, expect, it } from "vitest";

import type { BallSegment } from "../../timeline/types";
import { BallView } from "./BallView";
import { baseballMaterial, baseballShape } from "./baseball";
import { sewnBall } from "./sewnBall";

const ball: BallSegment[] = [{ t0: 0, t1: 9, kind: "dead", at: [0, 1, 0] }];
const turned = () => ({ turn: [0, 1, 0, 0] as const, spin: 240, axis: [1, 0, 0] as const });

describe("the node baseball", () => {
  it("feeds one local shutter vector into colour, normals, roughness and glow", () => {
    const material = sewnBall();
    const spare = sewnBall();
    const shutter = material.userData.smear.value;
    expect(shutter).not.toBe(spare.userData.smear.value);
    for (const output of [
      material.colorNode,
      material.normalNode,
      material.roughnessNode,
      material.emissiveNode,
    ]) {
      let linked = false;
      output?.traverse((node) => {
        if ("isUniformNode" in node && "value" in node && node.value === shutter) linked = true;
      });
      expect(linked).toBe(true);
    }
    material.dispose();
    spare.dispose();
  });

  it("matches WebGL spin, playback, glow and clearance with independent geometry", () => {
    const scene = new Scene();
    const reference = new Mesh(baseballShape().clone(), baseballMaterial());
    const candidate = new Mesh(baseballShape().clone(), sewnBall());
    const gl = new BallView(scene, reference);
    const gpu = new BallView(scene, candidate);
    expect(candidate.geometry.getAttribute("seam").array).not.toBe(
      reference.geometry.getAttribute("seam").array,
    );
    expect(candidate.material.color.equals(reference.material.color)).toBe(true);
    expect(candidate.material.roughness).toBe(reference.material.roughness);
    const camera = new PerspectiveCamera(30, 1);
    for (const [distance, rate] of [
      [1, 1],
      [1, 0.25],
      [120, 1],
      [1, 0],
    ]) {
      camera.position.set(0, 1, distance);
      const moment = { ball, time: 1, turned, rate };
      for (const view of [gl, gpu]) view.update([0, 0, 0], moment, camera);
      expect(candidate.position.toArray()).toEqual(reference.position.toArray());
      expect(candidate.scale.x).toBe(reference.scale.x);
      expect(candidate.quaternion.toArray()).toEqual(reference.quaternion.toArray());
      expect(candidate.material.emissiveIntensity).toBe(reference.material.emissiveIntensity);
      const smear = candidate.material.userData.smear.value;
      expect(smear.toArray()).toEqual(reference.material.userData.smear.value.toArray());
      expect(smear.x).toBeCloseTo(distance === 1 ? -0.12 * rate : 0);
    }
    gpu.dispose();
    expect(scene.children).toHaveLength(1);
    expect(scene.children[0]).toBe(reference);
    gl.dispose();
  });
});
