import type { TeamLook } from "@blipit/scene3d/renderer/types";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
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

it("shows a helmet on the ground while a teammate in the same kind has his on again", () => {
  const scene = new Scene();
  const looseGear = () => new Mesh(new BufferGeometry(), new MeshStandardMaterial());
  const looks = [{}, {}] as unknown as [TeamLook, TeamLook];
  const gear = new LooseGear(scene, { looseGear } as never, looks);
  const [lost, back] = [wearer({ lies: [3, -20] }), wearer({ lies: [5, -9], taken: 1, on: 2 })];
  for (const actors of [
    [lost, back],
    [back, lost],
  ]) {
    gear.update({ actors } as unknown as PlayScript, 5);
    const [mesh] = scene.children;
    expect(mesh.visible).toBe(true);
    expect([mesh.position.x, mesh.position.z]).toEqual([3, -20]);
  }
  gear.update({ actors: [back] } as unknown as PlayScript, 5);
  expect(scene.children[0].visible).toBe(false);
  gear.dispose();
  expect(scene.children).toHaveLength(0);
});
