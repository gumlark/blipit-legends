import { playerNodes } from "@blipit/scene3d/renderer/ballpark/previewNodes";
import { previewPark } from "@blipit/scene3d/renderer/ballpark/previewPark";
import { loadCharacterLibrary } from "@blipit/scene3d/renderer/characters";
import { createNodeFinish } from "@blipit/scene3d/renderer/finish/NodeFinish";
import { installFilm } from "@blipit/scene3d/renderer/finish/nodeFilm";
import { BallView } from "@blipit/scene3d/renderer/scene/BallView";
import { baseballShape } from "@blipit/scene3d/renderer/scene/baseball";
import { sewnBall } from "@blipit/scene3d/renderer/scene/sewnBall";
import type { LoadCharacterLibrary } from "@blipit/scene3d/renderer/types";
import { zoneNodes } from "@blipit/scene3d/renderer/zone/zoneNodes";
import { drawFieldLogo } from "@feat/teamLogos/drawFieldLogo";
import { type Material, Mesh, NoBlending, PCFShadowMap, type Scene, SRGBColorSpace } from "three";
import { WebGPURenderer } from "three/webgpu";

import type { SceneOptions } from "./scene/BroadcastScene";

// Three's public typings omit the native device. Require positive evidence
// before displaying WebGPU, even if Three.init resolved using its GL backend.
interface Device {
  queue: { onSubmittedWorkDone(): Promise<void> };
  lost: Promise<unknown>;
  pushErrorScope(scope: "validation"): void;
  popErrorScope(): Promise<{ message: string } | null>;
}

export async function openPreview({ canvas, signal, quality }: SceneOptions, recover: () => void) {
  signal.throwIfAborted();
  const renderer = new WebGPURenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  let closed = false;
  const dispose = () => {
    if (closed) return;
    closed = true;
    void renderer.dispose().catch(() => {});
  };
  const lost = () => {
    if (!closed && !signal.aborted) recover();
  };
  renderer.onDeviceLost = lost;
  renderer.onError = lost;
  try {
    installFilm(renderer);
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    await renderer.init();
    signal.throwIfAborted();
    const { isWebGPUBackend, device } = renderer.backend as {
      isWebGPUBackend?: boolean;
      device?: Device;
    };
    if (!isWebGPUBackend || !device || !canvas.getContext("webgpu"))
      throw new Error("WebGPU did not initialize");
    // Three ignores intentional device destruction. Also handle it when a
    // developer simulates a loss, except during our own disposal.
    void device.lost.then(lost);
    device.pushErrorScope("validation");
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
      ball: (scene: Scene) => new BallView(scene, new Mesh(baseballShape().clone(), moving(sewnBall()))),
      async verify() {
        const validation = await device.popErrorScope();
        if (validation) throw new Error(validation.message);
        await device.queue.onSubmittedWorkDone();
        signal.throwIfAborted();
        if (!renderer.info.render.drawCalls || !renderer.info.render.triangles)
          throw new Error("No stadium frame submitted");
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

export type PreviewTV = Awaited<ReturnType<typeof openPreview>>;
