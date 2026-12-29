import { Group, Mesh, MeshStandardMaterial } from "three";

import { meshTexture, sheer } from "./fences";
import { MeshBuilder, type Point } from "./meshBuilder";

/** What is rolled onto the field for batting practice. */
export interface PracticeGear {
  group: Group;
  dispose(): void;
}

const STEEL = "#1d2a2b";
const PADDING = "#0f3d3a";
const TUBE = 0.06;

/** Metres. The cage stands round the plate, open toward the field, and is high enough for a pop-up. */
const CAGE = { half: 2.75, height: 3.1, mouth: -1.5, back: 6.2 } as const;
/** In front of where the pitcher's stride ends. */
const SCREEN = { z: -15.6, half: 1.15, height: 2.1, low: 1.15 } as const;
/** Mesh squares to a metre of net. */
const CELLS = 5;

const addCage = (steel: MeshBuilder, net: MeshBuilder): void => {
  const { half, height, mouth, back } = CAGE;
  const corner = (x: number, y: number, z: number): Point => [x * half, y, z];
  for (const x of [-1, 1]) {
    for (const z of [mouth, (mouth + back) / 2, back])
      steel.beam(corner(x, 0, z), corner(x, height, z), TUBE, STEEL);
    for (const y of [0.05, height])
      steel.beam(corner(x, y, mouth), corner(x, y, back), TUBE, STEEL);
    net.strip(
      [corner(x, 0, mouth), corner(x, 0, back)],
      [corner(x, height, mouth), corner(x, height, back)],
      "#ffffff",
      [CELLS, height * CELLS],
    );
  }
  for (const z of [mouth, back]) steel.beam(corner(-1, height, z), corner(1, height, z), TUBE, STEEL); // prettier-ignore
  steel.beam(corner(-1, 0.05, back), corner(1, 0.05, back), TUBE, STEEL);
  net.strip(
    [corner(-1, 0, back), corner(1, 0, back)],
    [corner(-1, height, back), corner(1, height, back)],
    "#ffffff",
    [CELLS, height * CELLS],
  );
  net.strip(
    [corner(-1, height, mouth), corner(-1, height, back)],
    [corner(1, height, mouth), corner(1, height, back)],
    "#ffffff",
    [CELLS, 2 * half * CELLS],
  );
};

/** Shaped like an L, with the corner cut out on the side the pitcher throws from. */
const addScreen = (steel: MeshBuilder, net: MeshBuilder, arm: "L" | "R"): void => {
  const { z, half, height, low } = SCREEN;
  // Toward the plate, a right-hander's arm comes over on the side of third base.
  const open = arm === "R" ? -1 : 1;
  const at = (x: number, y: number): Point => [x * open, y, z];
  const outline = [at(-half, 0), at(-half, height), at(0, height), at(0, low), at(half, low), at(half, 0)]; // prettier-ignore
  outline.forEach((from, i) => steel.beam(from, outline[(i + 1) % outline.length]!, 0.09, PADDING));
  for (const x of [-half, half]) steel.beam([x, 0.04, z - 0.6], [x, 0.04, z + 0.6], TUBE, STEEL);
  net.strip([at(-half, 0), at(half, 0)], [at(-half, low), at(half, low)], "#ffffff", [CELLS, low * CELLS]); // prettier-ignore
  net.strip([at(-half, low), at(0, low)], [at(-half, height), at(0, height)], "#ffffff", [CELLS, (height - low) * CELLS]); // prettier-ignore
};

export const createPracticeGear = (arm: "L" | "R"): PracticeGear => {
  const steel = new MeshBuilder();
  const net = new MeshBuilder();
  addCage(steel, net);
  addScreen(steel, net, arm);
  const texture = meshTexture();
  const paint = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const netting = sheer(texture, "#15181a", 0.3);
  const frame = new Mesh(steel.build(), paint);
  frame.castShadow = frame.receiveShadow = true;
  const sheet = new Mesh(net.build(), netting);
  sheet.renderOrder = 5;
  const group = new Group();
  group.add(frame, sheet);
  return {
    group,
    dispose: () => {
      group.removeFromParent();
      frame.geometry.dispose();
      sheet.geometry.dispose();
      paint.dispose();
      netting.dispose();
      texture.dispose();
    },
  };
};
