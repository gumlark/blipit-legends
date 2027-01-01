import {
  type BufferGeometry,
  type DataArrayTexture,
  type DataTexture,
  DoubleSide,
  FrontSide,
  Vector2,
} from "three";
import {
  materialColor,
  normalViewGeometry,
  positionGeometry,
  positionLocal,
  positionViewDirection,
  positionWorld,
} from "three/tsl";
import { expect, it, vi } from "vitest";

import type { CrowdLibrary } from "./crowd/library";
import { seatNodes, spectatorNodes } from "./crowd/spectatorNodes";
import { flagNodes } from "./flagNodes";
import { homePlateNodes } from "./homePlateNodes";
import { inputsOf, textureToken, webgpu } from "./nodeDoubles.testHelper";
import { stadiumNodes } from "./stadiumNodes";

vi.mock("three/tsl", async () => (await import("./nodeDoubles.testHelper")).tsl);
vi.mock("three/webgpu", async () => (await import("./nodeDoubles.testHelper")).webgpu);

it("leaves the seat location out of its paint and the paint out of the seat transform", () => {
  const seat = seatNodes();
  const position = inputsOf(seat.positionNode);
  expect(position.has("place")).toBe(true);
  expect(position.has("color")).toBe(false);
  expect(inputsOf(seat.normalNode).has("place")).toBe(true);
  expect(inputsOf(seat.colorNode).has("color")).toBe(true);
});

it.each([
  { walking: true, rich: false, level: 0, mouth: true },
  { walking: false, rich: true, level: 1, mouth: false },
  { walking: true, rich: true, level: 2, mouth: true },
])(
  "keeps movement independent from spectator shading at level $level",
  ({ walking, rich, level, mouth }) => {
    const shape = {
      hasAttribute: (name: string) => name === "gape" || (mouth && name === "purse"),
    };
    const library: CrowdLibrary = {
      header: { unitsPerMetre: 100, gape: 0.2, bones: 2, headBones: [0, 1], poses: [] },
      bodies: [
        {
          name: "fan",
          stature: 1.8,
          neck: [0, 1.5, 0],
          crown: [0, 1.7, 0],
          strands: false,
          cloth: 0.5,
          levels: Array<BufferGeometry>(3).fill(shape as BufferGeometry),
        },
      ],
      flat: null,
      poseCount: 1,
      pose: vi.fn(() => 0),
      dispose: vi.fn(),
      matrices: textureToken<DataTexture>(),
      faces: textureToken<DataArrayTexture>(),
    };
    const person = spectatorNodes({
      library,
      people: textureToken(),
      letters: textureToken(),
      body: 0,
      level,
      walking,
      rich,
      light: 0.65,
    });
    expect(person).toBeInstanceOf(
      rich ? webgpu.MeshStandardNodeMaterial : webgpu.MeshLambertNodeMaterial,
    );
    const position = inputsOf(person.positionNode);
    expect(position.has("spot")).toBe(walking);
    expect(position.has("gaze")).toBe(true);
    expect(position.has("heft")).toBe(true);
    for (const face of ["gape", "purse"]) expect(position.has(face)).toBe(mouth && level < 2);
    expect(person.alphaTest).toBe(0);
    expect(person.side).toBe(FrontSide);
  },
);

it("lights the room interiors without changing the finish of the windows and walls", () => {
  const lit = { value: 0.2 };
  const wall = stadiumNodes.city(textureToken(), lit);
  expect(inputsOf(wall.roughnessNode).has("kind")).toBe(true);
  expect(inputsOf(wall.roughnessNode).has(lit)).toBe(false);
  const pane = stadiumNodes.glass(lit);
  expect(inputsOf(pane.colorNode).has(lit)).toBe(false);
  expect(inputsOf(pane.emissiveNode).has("color")).toBe(true);
  for (const photo of [null, textureToken()]) {
    const surface = stadiumNodes.surface(textureToken(), { roughness: 0.9, wear: 0.6 }, photo);
    expect(surface.side).toBe(FrontSide);
    expect(surface.metalness).toBe(0);
    expect(inputsOf(surface.colorNode).has("color")).toBe(true);
  }
});

it("cuts clumps from the outline of a tree without moving the leaf color as the lens turns", () => {
  const tree = stadiumNodes.trees(textureToken());
  const outline = inputsOf(tree.opacityNode);
  const paint = inputsOf(tree.colorNode);
  for (const axis of [positionWorld, positionGeometry]) {
    expect(paint.has(axis)).toBe(true);
    expect(outline.has(axis)).toBe(true);
  }
  for (const lens of [normalViewGeometry, positionViewDirection]) {
    expect(outline.has(lens)).toBe(true);
    expect(paint.has(lens)).toBe(false);
  }
  expect(paint.has(materialColor)).toBe(true);
});

it("sizes the cloth without shifting the pole or stretching the printed team mark", () => {
  const flag = flagNodes({
    map: textureToken(),
    wind: { value: new Vector2() },
    fly: { value: 0 },
    beat: { value: 0 },
  });
  const cloth = inputsOf(flag.positionNode);
  for (const input of [positionLocal, positionGeometry, "flagSize"])
    expect(cloth.has(input)).toBe(true);
  expect(inputsOf(flag.normalNode).has("flagSize")).toBe(true);
  expect(inputsOf(flag.colorNode).has("flagSize")).toBe(false);
  expect(flag.side).toBe(DoubleSide);
});

it("uses each plate's own brush and width without linking the two parks", () => {
  const one = new Vector2();
  const other = new Vector2();
  const mark = inputsOf(homePlateNodes(one, 0.2159).colorNode);
  const second = inputsOf(homePlateNodes(other, 0.24).colorNode);
  expect(mark.has(one)).toBe(true);
  expect(second.has(one)).toBe(false);
  expect(second.has(other)).toBe(true);
  expect(mark.has(0.2159)).toBe(true);
  expect(second.has(0.2159)).toBe(false);
});
