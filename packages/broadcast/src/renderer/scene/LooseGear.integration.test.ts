import type { TeamLook } from "@blipit/scene3d/renderer/types";
import type { ActorTrack, Lying } from "@blipit/scene3d/timeline/types";
import { BufferGeometry, Mesh, MeshStandardMaterial, Scene } from "three";
import { expect, it } from "vitest";

import type { PlayScript } from "../../timeline/playScript";
import { LooseGear } from "./LooseGear";

const wearer = (headgear: ActorTrack["headgear"]) =>
  ({
    team: 0,
    equipment: { glove: "none", head: "helmet", earFlap: "l" },
    physique: { height: 1 },
    visible: [0, 10],
    headgear,
  }) as unknown as ActorTrack;

const lying = (x: number, z: number): Lying => ({ at: [x, 0.07, z], turn: [0, 0, 0, 1] });

it("shows a helmet on the ground while a teammate in the same kind has his on again", () => {
  const scene = new Scene();
  const looseGear = () => new Mesh(new BufferGeometry(), new MeshStandardMaterial());
  const looks = [{}, {}] as unknown as [TeamLook, TeamLook];
  const gear = new LooseGear(scene, { looseGear } as never, looks);
  const [lost, back] = [
    wearer({ lies: lying(3, -20) }),
    wearer({ lies: lying(5, -9), taken: 1, on: 2 }),
  ];
  for (const actors of [
    [lost, back],
    [back, lost],
  ]) {
    gear.update({ actors } as unknown as PlayScript, 5);
    const seen = scene.children.filter(({ visible }) => visible);
    expect(seen.map(({ position }) => [position.x, position.z])).toEqual([[3, -20]]);
  }
  // Two at once each have their own.
  gear.update({ actors: [lost, wearer({ lies: lying(8, -30) })] } as unknown as PlayScript, 5);
  expect(scene.children.map(({ position }) => position.x).sort()).toEqual([3, 8]);
  gear.update({ actors: [back] } as unknown as PlayScript, 5);
  expect(scene.children.some(({ visible }) => visible)).toBe(false);
  gear.dispose();
  expect(scene.children).toHaveLength(0);
});
