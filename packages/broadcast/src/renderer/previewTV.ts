import { playerNodes } from "@blipit/scene3d/renderer/ballpark/previewNodes";
import { previewPark } from "@blipit/scene3d/renderer/ballpark/previewPark";
import { loadCharacterLibrary } from "@blipit/scene3d/renderer/characters";
import { installFilm } from "@blipit/scene3d/renderer/finish/nodeFilm";
import { createNodeFinish } from "@blipit/scene3d/renderer/finish/NodeFinish";
import { BallView } from "@blipit/scene3d/renderer/scene/BallView";
import { baseballShape } from "@blipit/scene3d/renderer/scene/baseball";
import { sewnBall } from "@blipit/scene3d/renderer/scene/sewnBall";
import type { LoadCharacterLibrary } from "@blipit/scene3d/renderer/types";
import { zoneNodes } from "@blipit/scene3d/renderer/zone/zoneNodes";
import { drawFieldLogo } from "@feat/teamLogos/drawFieldLogo";
import { type Material, Mesh, NoBlending, PCFShadowMap, type Scene, SRGBColorSpace } from "three";
import { WebGPURenderer } from "three/webgpu";

import { verifyDevice } from "./previewDevice";
import type { SceneOptions } from "./scene/BroadcastScene";

export async function openPreview(
  { canvas, signal, quality }: SceneOptions,
  recover: (reason: unknown) => void,
) {
  signal.throwIfAborted();
  const renderer = new WebGPURenderer({
    canvas,
    // Medium and up already multisample the park in the finish target.
    antialias: quality === "low",
    powerPreference: "high-performance",
  });
  let closed = false;
  const dispose = () => {
    if (closed) return;
    closed = true;
    void renderer.dispose().catch(() => {});
  };
  const lost = (reason: unknown) => {
    if (!closed && !signal.aborted) recover(reason);
  };
  renderer.onDeviceLost = lost;
  renderer.onError = lost;
  try {
    installFilm(renderer);
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    await renderer.init();
    const verify = verifyDevice(renderer, canvas, signal, lost);
    const moving = <T extends Material>(material: T) => {
      if (quality !== "low") {
        material.blending = NoBlending;
        material.opacity = 0;
      }
      return material;
    };
    return {
      renderer,
      zone: zoneNodes,
      finish: () => createNodeFinish(renderer, quality),
      dispose,
      park: (scene: Scene, options: SceneOptions) =>
        previewPark(scene, renderer, { ...options, teams: options.looks, drawFieldLogo }),
      players: (options: Parameters<LoadCharacterLibrary>[0]) =>
        loadCharacterLibrary(options, {
          prepareGeometry: playerNodes.prepareGeometry,
          kit: (...args) => moving(playerNodes.kit(...args)),
          skin: (...args) => moving(playerNodes.skin(...args)),
        }),
      ball: (scene: Scene) =>
        new BallView(scene, new Mesh(baseballShape().clone(), moving(sewnBall()))),
      verify,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

export type PreviewTV = Awaited<ReturnType<typeof openPreview>>;
