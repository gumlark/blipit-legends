import { playerNodes } from "@blipit/scene3d/renderer/ballpark/previewNodes";
import { previewPark } from "@blipit/scene3d/renderer/ballpark/previewPark";
import { loadCharacterLibrary } from "@blipit/scene3d/renderer/characters";
import { nativeMovement } from "@blipit/scene3d/renderer/finish/moving";
import { installFilm } from "@blipit/scene3d/renderer/finish/nodeFilm";
import { createNodeFinish } from "@blipit/scene3d/renderer/finish/NodeFinish";
import { BallView } from "@blipit/scene3d/renderer/scene/BallView";
import { baseballShape } from "@blipit/scene3d/renderer/scene/baseball";
import { dustNodes } from "@blipit/scene3d/renderer/scene/dustNodes";
import { sewnBall } from "@blipit/scene3d/renderer/scene/sewnBall";
import type { LoadCharacterLibrary } from "@blipit/scene3d/renderer/types";
import { zoneNodes } from "@blipit/scene3d/renderer/zone/zoneNodes";
import { Mesh, PCFShadowMap, type Scene, SRGBColorSpace } from "three";
import { WebGPURenderer } from "three/webgpu";

import type { RecoveryReason } from "../analytics/events";
import { initializeDevice, verifyDevice } from "./previewDevice";
import type { SceneOptions } from "./scene/BroadcastScene";

export async function openPreview(
  { canvas, signal, quality }: SceneOptions,
  recover: (error: unknown, reason: RecoveryReason) => void,
  live: () => void,
) {
  signal.throwIfAborted();
  const renderer = new WebGPURenderer({
    canvas,
    // Medium and up already multisample the park in the finish target.
    antialias: quality === "low",
    powerPreference: "high-performance",
  });
  let closed = false;
  let watchdog: number | undefined;
  const dispose = () => {
    if (closed) return;
    closed = true;
    window.clearTimeout(watchdog);
    renderer.onDeviceLost = () => {};
    renderer.onError = () => {};
    void renderer.dispose().catch(() => {});
  };
  const lost = (error: unknown, reason: RecoveryReason = "device_lost") => {
    window.clearTimeout(watchdog);
    if (closed || signal.aborted) return;
    recover(error, reason);
  };
  renderer.onDeviceLost = (info) => lost(info);
  renderer.onError = (error) => lost(error, "frame");
  try {
    installFilm(renderer);
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    await initializeDevice(() => renderer.init(), signal, dispose);
    const checks = verifyDevice(renderer, canvas, signal, lost);
    const moving = nativeMovement(quality);
    return {
      renderer,
      moving,
      zone: zoneNodes,
      dust: dustNodes,
      finish: () => createNodeFinish(renderer, quality),
      dispose,
      park: (scene: Scene, options: Parameters<typeof previewPark>[2]) =>
        previewPark(scene, renderer, options),
      players: (options: Parameters<LoadCharacterLibrary>[0]) =>
        loadCharacterLibrary(options, {
          prepareGeometry: playerNodes.prepareGeometry,
          shelfKit: playerNodes.kit,
          moving,
          hair: () => moving(playerNodes.hair()),
          kit: (...args) => moving(playerNodes.kit(...args)),
          skin: (...args) => moving(playerNodes.skin(...args)),
        }),
      pileBall: sewnBall,
      ball: (scene: Scene) =>
        new BallView(scene, new Mesh(baseballShape().clone(), moving(sewnBall()))),
      verify: checks.verify,
      maxSide: checks.maxSide,
      beginLive() {
        const verify = checks.beginLive();
        if (!verify) return;
        return () => {
          watchdog = window.setTimeout(
            () =>
              lost(new Error("First WebGPU frame did not complete within 60 seconds"), "timeout"),
            60_000,
          );
          void verify().then(
            () => {
              window.clearTimeout(watchdog);
              if (closed || signal.aborted) return;
              canvas.dataset.webgpuFrame = "complete";
              live();
            },
            (error: unknown) => lost(error, "frame"),
          );
        };
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

export type PreviewTV = Awaited<ReturnType<typeof openPreview>>;
