import { buildBowl } from "@blipit/scene3d/renderer/ballpark/bowl";
import { designFor } from "@blipit/scene3d/renderer/ballpark/design";
import { buildDugouts } from "@blipit/scene3d/renderer/ballpark/dugouts";
import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { MeshBuilder } from "@blipit/scene3d/renderer/ballpark/meshBuilder";
import type { CameraMode } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import type { ShotKind } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { Box3, PerspectiveCamera, Raycaster, Vector2, Vector3 } from "three";
import { beforeAll, expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { filmWhere } from "../../regressions/games.testHelper";
import type { PlayScript } from "../../timeline/playScript";

const team = { abbreviation: "HOM", primary: "#123456", secondary: "#abcdef" };
const SCREENS = { upright: 0.46, tablet: 0.72, wide: 1.6, sideways: 2.2 };
/** Manual choices in the camera menu. */
const CHOICES: ShotKind[] = ["center_field", "behind_plate", "infield_action", "wide", "overview"];
/** Where in the picture to look for something standing in the way. */
const SPOTS = [[0, 0], [-0.5, 0], [0.5, 0], [0, 0.4], [0, -0.4], [-0.5, -0.4], [0.5, -0.4]]; // prettier-ignore
/** Anything this close is the building the camera is standing in, not something in the shot. */
const IN_THE_WAY = 4;

/** Metres along each side of a square of the ground plan, and how far to look round a camera. */
const SQUARE = 4;
const REACH = 8;
interface Piece {
  corners: [Vector3, Vector3, Vector3];
  box: Box3;
}
const squares = (from: number, to: number): number[] =>
  Array.from(
    { length: Math.floor(to / SQUARE) - Math.floor(from / SQUARE) + 1 },
    (_, i) => Math.floor(from / SQUARE) + i,
  );

/** The building, sorted by where it stands, so that a camera is held only against what is near. */
const structure = () => {
  const parts = {
    masonry: new MeshBuilder(),
    painted: new MeshBuilder(),
    metal: new MeshBuilder(),
    glow: new MeshBuilder(),
  };
  const design = designFor("clear-view", team as never);
  buildBowl(parts, design);
  buildDugouts([team, team] as never, parts, design);
  const plan = new Map<string, Piece[]>();
  for (const part of [parts.masonry, parts.painted]) {
    const geometry = part.build();
    const [{ position }, index] = [geometry.attributes, geometry.index!];
    const corner = (i: number) => new Vector3().fromBufferAttribute(position, index.getX(i));
    for (let i = 0; i < index.count; i += 3) {
      const corners: Piece["corners"] = [corner(i), corner(i + 1), corner(i + 2)];
      const box = new Box3().setFromPoints(corners);
      const piece = { corners, box };
      for (const x of squares(box.min.x, box.max.x))
        for (const z of squares(box.min.z, box.max.z)) {
          const key = `${x} ${z}`;
          if (!plan.has(key)) plan.set(key, []);
          plan.get(key)!.push(piece);
        }
    }
  }
  return plan;
};

/** Metres from the camera to the building at each spot in the picture, if it is in reach. */
const nearest = (camera: PerspectiveCamera, spots: readonly number[][]): number[] => {
  const { x, z } = camera.position;
  const around = new Set(
    squares(x - REACH, x + REACH).flatMap((i) =>
      squares(z - REACH, z + REACH).flatMap((j) => park.get(`${i} ${j}`) ?? []),
    ),
  );
  const close = [...around].filter(({ box }) => box.distanceToPoint(camera.position) < REACH);
  const hit = new Vector3();
  return spots.map(([across, up]) => {
    ray.setFromCamera(new Vector2(across, up), camera);
    const hits = close.flatMap(({ corners: [a, b, c] }) =>
      ray.ray.intersectTriangle(a, b, c, false, hit) ? [hit.distanceTo(camera.position)] : [],
    );
    return Math.min(...hits, Infinity);
  });
};

const ray = new Raycaster();
let park: Map<string, Piece[]>;
let events: PlayEvent[];
const scripts: PlayScript[] = [];
beforeAll(() => {
  park = structure();
  events = playGame(42).events as PlayEvent[];
});
/** Every pitch of the first inning, then those that end something, which have pictures of their own. */
const wanted = (event: PlayEvent): boolean =>
  event.inning === 1 || event.kind !== "pitch" || event.result !== null || event.outs > 0;
// An inning a step, so that no step is long on a slow computer.
for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9])
  beforeAll(() => {
    scripts.push(
      ...filmWhere(
        events.filter(({ inning }) => inning === n),
        wanted,
      ),
    );
  });

it("notices a camera buried under the seats behind home plate", () => {
  const buried = new PerspectiveCamera(45, SCREENS.upright, 0.3, 900);
  buried.position.set(0, 2, 27);
  buried.updateMatrixWorld();
  expect(nearest(buried, [[0, -0.4]])[0]).toBeLessThan(IN_THE_WAY * 2);
});

it.each(Object.entries(SCREENS))("never puts a camera inside the building (%s)", (_, aspect) => {
  const problems = new Set<string>();
  const seen = new Set<string>();
  const look = (script: PlayScript, time: number, mode: CameraMode, label: string): void => {
    const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
    new CameraRig(camera).update({ script, time, replaying: false }, mode, 1);
    camera.updateMatrixWorld();
    // Out on the field there is nothing to be inside of.
    if (distanceToWall(camera.position.x, camera.position.z) > IN_THE_WAY + 3) return;
    const at = camera.position.toArray().map((v) => v.toFixed(0));
    const turn = [camera.rotation.x, camera.rotation.y].map((v) => v.toFixed(1));
    const key = [...at, ...turn].join();
    if (seen.has(key)) return;
    seen.add(key);
    nearest(camera, SPOTS).forEach((metres, i) => {
      if (metres < IN_THE_WAY)
        problems.add(`${label}: ${metres.toFixed(1)} m at ${SPOTS[i].join()}`);
    });
  };
  for (const script of scripts) {
    script.shots.forEach((shot, i) => {
      const end = script.shots[i + 1]?.t ?? script.duration;
      for (const k of [0.05, 0.6]) look(script, shot.t + (end - shot.t) * k, "auto", shot.kind);
    });
  }
  const live = scripts.filter(({ hit }) => hit).slice(0, 12);
  for (const script of live) {
    for (const kind of CHOICES)
      for (const time of [1, script.revealAt]) look(script, time, kind, `chosen ${kind}`);
  }
  expect([...problems].slice(0, 20)).toEqual([]);
});
