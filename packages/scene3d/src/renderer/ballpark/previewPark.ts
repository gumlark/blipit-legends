import {
  type BufferGeometry,
  Color,
  FogExp2,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Scene,
  TextureLoader,
} from "three";
import { PMREMGenerator, type WebGPURenderer } from "three/webgpu";

import { contactNodes } from "../scene/contactNodes";
import { createContactLayer } from "../scene/contactShadows";
import type { Ballpark, CreateBallpark } from "../types";
import { buildBowl } from "./bowl";
import { designFor } from "./design";
import { buildDugouts } from "./dugouts";
import { createFences } from "./fences";
import { basesGeometry, flatGeometry, moundGeometry, penGeometry } from "./ground";
import { MeshBuilder } from "./meshBuilder";
import { createParkLights } from "./parkLights";
import { tiling } from "./photos";
import { fieldNodes } from "./previewNodes";
import { environment, midfield } from "./probe";
import { createScoreboard } from "./scoreboard";
import { createSignSheet } from "./signs";
import { ATMOSPHERES } from "./sky";

type Options = Pick<
  Parameters<CreateBallpark>[0],
  "quality" | "timeOfDay" | "teams" | "identity" | "baseUrl"
>;

/** Static shell of the actual park. Leave out the GLSL crowd, seats and skyline. */
export async function previewPark(
  scene: Scene,
  renderer: WebGPURenderer,
  options: Options,
): Promise<Ballpark> {
  const undo: (() => void)[] = [];
  const own = <T extends { dispose(): void }>(part: T) => {
    undo.push(() => part.dispose());
    return part;
  };
  const dispose = () => {
    while (undo.length) undo.pop()!();
  };
  try {
    const { quality, timeOfDay, teams, identity, baseUrl } = options;
    const sharp = quality === "low" ? 2 : 8;
    const loader = new TextureLoader();
    const photo = async (name: string) =>
      own(
        tiling(
          await loader.loadAsync(
            `${baseUrl.replace(/\/$/, "")}/broadcast/ballpark/photos/${name}.webp`,
          ),
          sharp,
        ),
      );
    const grass = await photo("grass");
    const clay = await photo("clay");
    const design = designFor(identity, teams[1]);
    const sky = ATMOSPHERES[timeOfDay];
    const lights = createParkLights(quality, sky);
    own(lights.key);
    const root = new Group();
    root.add(lights.group);
    const add = (geometry: BufferGeometry, material: Material, casts = false) => {
      const mesh = new Mesh(own(geometry), material);
      mesh.castShadow = casts;
      mesh.receiveShadow = true;
      root.add(mesh);
    };
    const field = own(fieldNodes(grass, clay, false));
    const pen = own(fieldNodes(grass, clay, true));
    add(flatGeometry(), field);
    add(moundGeometry(), field);
    add(penGeometry(0), pen);
    add(penGeometry(1), pen);
    add(
      basesGeometry(),
      own(new MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })),
      true,
    );

    const builders = {
      masonry: new MeshBuilder(),
      painted: new MeshBuilder(),
      metal: new MeshBuilder(),
      glow: new MeshBuilder(),
    };
    buildBowl(builders, design);
    buildDugouts(teams, builders, design);
    const sheet = createSignSheet(design, quality !== "low");
    own(sheet.texture);
    const fences = own(createFences(design, sheet, builders.painted, builders.metal));
    const board = own(
      createScoreboard({
        design,
        teams,
        builders,
        brightness: timeOfDay === "day" ? 1.1 : 0.95,
        small: quality === "low" || quality === "medium",
      }),
    );
    root.add(fences.group, board.group);
    const solid = own(new MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }));
    for (const kind of ["masonry", "painted", "metal"] as const)
      add(builders[kind].build(), solid, quality !== "low");
    const windows = own(new MeshBasicMaterial({ vertexColors: true }));
    windows.color.setScalar(0.1 + sky.floodlights * 1.1);
    add(builders.glow.build(), windows);
    scene.add(root);
    scene.fog = new FogExp2(new Color(sky.fogColor), sky.fogDensity);
    undo.push(() => {
      scene.remove(root);
      scene.fog = null;
    });

    const probe = own(
      environment(scene, (park) => {
        const generator = new PMREMGenerator(renderer);
        try {
          return generator.fromScene(park, 0.02, 0.5, 600, { position: midfield, size: 128 });
        } finally {
          generator.dispose();
        }
      }),
    );
    probe.settle(timeOfDay, lights.ambient);
    lights.early.visible = false;
    root.add(probe.dome, own(createContactLayer(scene, contactNodes())).mesh);
    let still = false;
    return {
      update(time, _dt, camera) {
        camera.updateMatrixWorld();
        lights.update(camera);
        board.update(time, still, camera);
      },
      openGate: fences.openGate,
      turnSign: fences.turnSign,
      setScoreboard: board.show,
      setPortrait: board.setPortrait,
      setReducedMotion(reduced) {
        still = reduced;
      },
      // The in-park views and their second-camera feed stay on WebGL 2.
      wantsLivePicture: () => false,
      setLivePicture() {},
      film: () => () => {},
      keepClear() {},
      watchBall() {},
      keepTime() {},
      react() {},
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
