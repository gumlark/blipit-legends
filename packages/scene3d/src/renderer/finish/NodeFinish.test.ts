import { type DepthTexture, PerspectiveCamera, RenderTarget, Scene, type Vector2 } from "three";
import type { MeshBasicNodeMaterial, QuadMesh, WebGPURenderer } from "three/webgpu";
import { expect, it, vi } from "vitest";

import { createNodeFinish } from "./NodeFinish";
import type { Shot } from "./PictureFinish";

// Only allocation, sizing and restoration matter here. The shot fails before the screen pass.
vi.mock("three", async (original) => {
  const { FloatType, HalfFloatType, NoBlending, Vector2, Vector4 } =
    await original<typeof import("three")>();
  return {
    FloatType,
    HalfFloatType,
    NoBlending,
    Vector2,
    Vector4,
    Scene: class implements Pick<Scene, "isScene"> {
      readonly isScene = true;
    },
    PerspectiveCamera: class implements Pick<PerspectiveCamera, "isPerspectiveCamera"> {
      readonly isPerspectiveCamera = true;
    },
    DepthTexture: class implements Pick<DepthTexture, "isDepthTexture"> {
      readonly isDepthTexture = true;
    },
    RenderTarget: class implements Pick<RenderTarget, "setSize" | "dispose" | "samples"> {
      readonly setSize = vi.fn<RenderTarget["setSize"]>();
      readonly dispose = vi.fn<RenderTarget["dispose"]>();
      readonly samples: number;
      readonly depthTexture: DepthTexture | null;

      constructor(...[, , options]: ConstructorParameters<typeof RenderTarget>) {
        this.samples = options?.samples ?? 0;
        this.depthTexture = options?.depthTexture ?? null;
      }
    },
  };
});

vi.mock("three/webgpu", () => ({
  MeshBasicNodeMaterial: class implements Pick<MeshBasicNodeMaterial, "dispose"> {
    readonly dispose = vi.fn<MeshBasicNodeMaterial["dispose"]>();
  },
  QuadMesh: class implements Pick<QuadMesh, "render"> {
    readonly render = vi.fn<QuadMesh["render"]>();
  },
}));

// Expressions are never evaluated. Only uniform values cross into render().
vi.mock("three/tsl", () => {
  const expression: () => unknown = new Proxy(() => expression, { get: () => expression });
  const operators = [
    "abs",
    "clamp",
    "dot",
    "length",
    "max",
    "min",
    "mix",
    "screenUV",
    "sign",
    "smoothstep",
    "step",
    "texture",
    "textureLoad",
    "vec2",
    "vec3",
    "vec4",
  ] satisfies (keyof typeof import("three/tsl"))[];
  return {
    ...Object.fromEntries(operators.map((key) => [key, expression])),
    uniform: (value: unknown) =>
      new Proxy({ value }, { get: (target, key) => (key === "value" ? target.value : expression) }),
  };
});

vi.mock("./Swing", () => ({
  Swing: class {
    readonly before = { value: null };
  },
}));

vi.mock(
  "./PictureFinish",
  () =>
    ({
      RECIPES: { medium: { samples: 4, blur: 18, crisp: 0.4, occlusion: 8 } },
      switchedOff: () => new Set<string>(),
    }) satisfies Pick<typeof import("./PictureFinish"), "RECIPES" | "switchedOff">,
);

it("keeps Low on the direct path", () => {
  expect(createNodeFinish({} as WebGPURenderer, "low")).toBeNull();
});

it("finishes at native buffer size and restores the target after a failed shot", () => {
  const previous = new RenderTarget();
  const renderer = {
    getDrawingBufferSize: (size: Vector2) => size.set(1600, 900),
    getRenderTarget: () => previous,
    setRenderTarget: vi.fn<WebGPURenderer["setRenderTarget"]>(),
    render: vi.fn<WebGPURenderer["render"]>(() => {
      throw new Error("device lost");
    }),
  } satisfies Pick<
    WebGPURenderer,
    "getDrawingBufferSize" | "getRenderTarget" | "setRenderTarget" | "render"
  >;
  const finish = createNodeFinish(renderer as unknown as WebGPURenderer, "medium")!;
  try {
    const shot: Shot = {
      scene: new Scene(),
      camera: new PerspectiveCamera(),
      focus: { metres: 6, blur: 0.01 },
      night: 0,
      dt: 1 / 60,
    };
    expect(() => finish.render(shot)).toThrow("device lost");
    const target = renderer.setRenderTarget.mock.calls[0]![0]!;
    expect(target.setSize).toHaveBeenCalledWith(1600, 900);
    expect(target.samples).toBe(4);
    expect(target.depthTexture).toBeTruthy();
    expect(renderer.setRenderTarget.mock.calls.at(-1)?.[0]).toBe(previous);
  } finally {
    finish.dispose();
  }
});
