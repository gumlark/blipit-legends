import type { Ballpark } from "@blipit/engine";
import { parkThings } from "@blipit/engine/physics/parkThings";
import type { Part, Pose, Thing } from "@blipit/physics";
import { buildBowl } from "@blipit/scene3d/renderer/ballpark/bowl";
import { designFor } from "@blipit/scene3d/renderer/ballpark/design";
import { buildDugouts } from "@blipit/scene3d/renderer/ballpark/dugouts";
import { createFences } from "@blipit/scene3d/renderer/ballpark/fences";
import { MeshBuilder } from "@blipit/scene3d/renderer/ballpark/meshBuilder";
import { createScoreboard } from "@blipit/scene3d/renderer/ballpark/scoreboard";
import { ATMOSPHERES } from "@blipit/scene3d/renderer/ballpark/sky";
import { createSurroundings } from "@blipit/scene3d/renderer/ballpark/surroundings";
import type { Object3D } from "three";
import {
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Texture,
  Vector3,
} from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";

const look = (abbreviation: string, home: boolean) => ({
  primary: "#123456",
  secondary: "#ffffff",
  abbreviation,
  home,
});
const plain = new MeshBasicMaterial({ side: DoubleSide });

/** The park as it is drawn: all that stands, without people, seats, ground, trees and flags. */
export const drawnPark = (): Group => {
  const teams = [look("AWY", false), look("HOM", true)] as const;
  const design = designFor("x", teams[1]);
  const builders = {
    masonry: new MeshBuilder(),
    painted: new MeshBuilder(),
    metal: new MeshBuilder(),
    glow: new MeshBuilder(),
  };
  // Without the thin railings of the stands, and below without the light towers behind them.
  buildBowl({ ...builders, metal: new MeshBuilder() }, design);
  buildDugouts(teams, builders, design);
  const sheet = {
    texture: new Texture() as CanvasTexture,
    rect: () => [0, 0, 1, 1] as const,
    count: 4,
    house: () => 0,
    calm: [],
  };
  const fences = createFences(design, sheet, builders.painted, builders.metal);
  const board = createScoreboard({ design, teams, builders, brightness: 1, small: true });
  const texture = new Texture();
  createSurroundings(
    design,
    ATMOSPHERES.day,
    texture as never,
    { facades: texture } as never,
    { ...builders, metal: new MeshBuilder() },
    0.1,
  );
  const park = new Group();
  park.add(fences.group, board.group);
  for (const builder of Object.values(builders)) park.add(new Mesh(builder.build(), plain));
  park.traverse((object: Object3D) => {
    if (object instanceof Mesh) object.material = plain;
  });
  park.updateMatrixWorld(true);
  return park;
};

const geometryOf = ({ shape }: Part): BufferGeometry => {
  if (shape.kind === "box")
    return new BoxGeometry(shape.half.x * 2, shape.half.y * 2, shape.half.z * 2);
  if (shape.kind === "hull")
    return new ConvexGeometry(shape.points.map(({ x, y, z }) => new Vector3(x, y, z)));
  if (shape.kind === "ball") throw new Error("Nothing in the park is a ball.");
  const [from, to] = [shape.from, shape.to].map(({ x, y, z }) => new Vector3(x, y, z));
  const middle = from!.clone().add(to!).divideScalar(2);
  return new CapsuleGeometry(shape.radius, from!.distanceTo(to!)).translate(...middle.toArray());
};
const place = (object: Object3D, pose?: Pose): void => {
  if (!pose) return;
  const { position, turn } = pose;
  object.position.set(position.x, position.y, position.z);
  if (turn) object.quaternion.copy(new Quaternion(turn.x, turn.y, turn.z, turn.w));
};

/** The park as a ball strikes it. Every mesh is called by the name of its thing. */
export const struckPark = (park?: Ballpark): Group => {
  const all = new Group();
  for (const { id, kind, parts, pose } of parkThings(park) as readonly Thing[]) {
    const thing = new Group();
    place(thing, pose);
    for (const part of parts) {
      const mesh = new Mesh(geometryOf(part), plain);
      place(mesh, part.pose);
      mesh.name = id;
      mesh.userData.kind = kind;
      thing.add(mesh);
    }
    all.add(thing);
  }
  all.updateMatrixWorld(true);
  return all;
};
