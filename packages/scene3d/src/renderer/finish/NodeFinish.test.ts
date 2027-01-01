import { PerspectiveCamera, Scene, type Vector2 } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { expect, it, vi } from "vitest";

import { createNodeFinish } from "./NodeFinish";

it("keeps Low on the direct path", () => {
  expect(createNodeFinish({} as WebGPURenderer, "low")).toBeNull();
});

it("finishes at native buffer size and restores the target after a failed shot", () => {
  const renderer = {
    getDrawingBufferSize: (size: Vector2) => size.set(1600, 900),
    getRenderTarget: () => null,
    setRenderTarget: vi.fn(),
    render: vi.fn(() => {
      throw new Error("device lost");
    }),
  };
  const finish = createNodeFinish(renderer as unknown as WebGPURenderer, "medium")!;
  try {
    const camera = new PerspectiveCamera(27, 16 / 9, 0.05, 200);
    expect(() =>
      finish.render({
        scene: new Scene(),
        camera,
        focus: { metres: 6, blur: 0.01 },
        night: 0,
        dt: 1 / 60,
      }),
    ).toThrow("device lost");
    const target = renderer.setRenderTarget.mock.calls[0][0];
    expect([target.width, target.height, target.samples]).toEqual([1600, 900, 4]);
    expect(target.depthTexture).toBeTruthy();
    expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null);
  } finally {
    finish.dispose();
  }
});
