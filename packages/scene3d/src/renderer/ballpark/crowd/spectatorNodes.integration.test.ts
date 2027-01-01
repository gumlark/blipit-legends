import { DataArrayTexture, DataTexture, DoubleSide, Texture } from "three";
import { cameraPosition, materialColor } from "three/tsl";
import { expect, it, vi } from "vitest";

import { inputsOf } from "../materialInputs.testHelper";
import type { CrowdLibrary } from "./library";
import { flatNodes, seatNodes, spectatorNodes } from "./spectatorNodes";

it.each([false, true])(
  "binds the native flat fan's seat, atlas mask and light (rich %s)",
  (rich) => {
    const sheet = new Texture();
    const people = new DataTexture();
    const fan = flatNodes({ sheet, people, bodies: 17, rich, light: 0.42 });
    try {
      const position = inputsOf(fan.positionNode);
      expect(position.has(people)).toBe(true);
      expect(position.has(cameraPosition)).toBe(true);
      const color = inputsOf(fan.colorNode);
      for (const source of [sheet, people, materialColor]) expect(color.has(source)).toBe(true);
      expect(inputsOf(fan.opacityNode).has(sheet)).toBe(true);
      expect(fan.alphaTest).toBe(0.2);
      expect(fan.transparent).toBe(false);
      expect(fan.color.r).toBeCloseTo(0.42);
      expect(fan.type).toBe(rich ? "MeshStandardNodeMaterial" : "MeshLambertNodeMaterial");
    } finally {
      fan.dispose();
      sheet.dispose();
      people.dispose();
    }
  },
);

it("shades empty seats with the light reaching their section", () => {
  const seat = seatNodes();
  expect(inputsOf(seat.colorNode).has(materialColor)).toBe(true);
  seat.dispose();
});

it.each([0, 2])("uses the pose and face sheets for a level %i spectator", (level) => {
  const library: CrowdLibrary = {
    header: { unitsPerMetre: 100, gape: 0, bones: 2, headBones: [0, 1], poses: [] },
    bodies: [
      {
        name: "fan",
        stature: 1.8,
        neck: [0, 1.5, 0],
        crown: [0, 1.7, 0],
        strands: true,
        cloth: 0.5,
        levels: [],
      },
    ],
    flat: null,
    poseCount: 1,
    pose: vi.fn(() => 0),
    dispose: vi.fn(),
    matrices: new DataTexture(),
    faces: new DataArrayTexture(),
  };
  const people = new DataTexture();
  const letters = new Texture();
  const close = level === 0;
  const fan = spectatorNodes({
    library,
    people,
    letters,
    body: 0,
    level,
    walking: !close,
    rich: close,
    light: 0.35,
  });
  try {
    expect(inputsOf(fan.positionNode).has(library.matrices)).toBe(true);
    expect(inputsOf(fan.normalNode).has(library.matrices)).toBe(true);
    const dye = inputsOf(fan.colorNode);
    for (const source of [people, library.faces, materialColor]) {
      expect(dye.has(source)).toBe(true);
    }
    expect(fan.color.r).toBeCloseTo(0.35);
    expect(fan.side === DoubleSide).toBe(close);
    expect(inputsOf(fan.opacityNode).has(library.faces)).toBe(close);
    expect(fan.alphaTest).toBe(close ? 0.45 : 0);
  } finally {
    fan.dispose();
    for (const t of [people, letters, library.faces, library.matrices]) t.dispose();
  }
});
