import { BufferAttribute, BufferGeometry, DataArrayTexture, DataTexture } from "three";

import type { CrowdLibrary } from "./library";

/** A crowd file in which every body is the same triangle. */
export const madeUp = (): CrowdLibrary => {
  const poses = new Map<string, number>();
  const triangle = new BufferGeometry();
  for (const [name, size] of [
    ["position", 3],
    ["normal", 3],
    ["uv", 2],
    ["skin", 4],
  ] as const)
    triangle.setAttribute(name, new BufferAttribute(new Float32Array(3 * size), size));
  triangle.setIndex([0, 1, 2]);
  const body = { levels: Array.from({ length: 5 }, () => triangle), strands: false, neck:[0,1.4,0], cloth:0.5 } as unknown as CrowdLibrary["bodies"][number]; // prettier-ignore
  return {
    header: { unitsPerMetre: 1000, gape: 0, bones: 2, headBones: [0, 1], poses: [] },
    bodies: Array.from({ length: 24 }, () => body),
    faces: new DataArrayTexture(),
    flat: null,
    matrices: new DataTexture(),
    poseCount: 1,
    // Each movement has a number of its own, far from the other numbers sent to the GPU.
    pose: (name) => poses.get(name) ?? poses.set(name, 1000 + poses.size).get(name)!,
    dispose: () => {},
  };
};
