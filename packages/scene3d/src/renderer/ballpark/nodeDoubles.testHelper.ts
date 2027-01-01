import { Color, FrontSide, type Texture } from "three";
import type { MeshStandardNodeMaterial } from "three/webgpu";

/** Inputs to a material builder are identity tokens. No images or buffers are allocated. */
export const textureToken = <T extends Texture = Texture>(): T => ({}) as T;

// Record dependencies, not shader arithmetic. Keep shared subexpressions shared, as the
// field material can reuse the same distance in dozens of later expressions.
const links = new WeakMap<object, readonly unknown[]>();
const updates = new WeakMap<object, () => unknown>();

function expression(...args: unknown[]): object {
  const node: object = new Proxy(
    {},
    {
      get(_, key) {
        if (key === "value") return args[0];
        if (key === "onRenderUpdate")
          return (read: () => unknown) => {
            updates.set(node, read);
            return node;
          };
        if (typeof key !== "string" || key === "then") return undefined;
        if (/^(?:[xyzw]{1,4}|[rgba]{1,4})$/.test(key)) return expression(node);
        return (...inputs: unknown[]) => expression(node, ...inputs);
      },
    },
  );
  links.set(node, args);
  return node;
}

export function inputsOf(output: unknown) {
  const seen = new Set<unknown>();
  function walk(value: unknown) {
    if (seen.has(value)) return;
    seen.add(value);
    if (typeof value === "object" && value) links.get(value)?.forEach(walk);
  }
  walk(output);
  return seen;
}

/** Read the same onRenderUpdate callbacks a later frame would visit. */
export function updatesOf(output: unknown): unknown[] {
  const results: unknown[] = [];
  for (const input of inputsOf(output)) {
    if (typeof input !== "object" || !input) continue;
    const read = updates.get(input);
    if (read) results.push(read());
  }
  return results;
}

const operators = [
  "abs",
  "asin",
  "atan",
  "attribute",
  "clamp",
  "cos",
  "cross",
  "dFdx",
  "dFdy",
  "dot",
  "exp",
  "float",
  "floor",
  "fract",
  "fwidth",
  "int",
  "ivec2",
  "length",
  "log",
  "max",
  "min",
  "mix",
  "mod",
  "normalize",
  "normalMap",
  "pow",
  "reference",
  "sign",
  "sin",
  "smoothstep",
  "step",
  "texture",
  "textureLoad",
  "transformNormalToView",
  "uniform",
  "uniformArray",
  "uv",
  "varying",
  "vec2",
  "vec3",
  "vec4",
] satisfies (keyof typeof import("three/tsl"))[];
const attributes = [
  "cameraPosition",
  "cameraProjectionMatrix",
  "faceDirection",
  "materialColor",
  "materialEmissive",
  "materialRoughness",
  "modelViewMatrix",
  "modelWorldMatrixInverse",
  "normalGeometry",
  "normalViewGeometry",
  "output",
  "positionGeometry",
  "positionLocal",
  "positionView",
  "positionViewDirection",
  "positionWorld",
  "tangentGeometry",
  "tangentLocal",
] satisfies (keyof typeof import("three/tsl"))[];

export const tsl: Record<string, unknown> = Object.fromEntries([
  ...operators.map((name) => [name, expression]),
  ...attributes.map((name) => [name, expression()]),
]);

class MaterialDouble implements Pick<MeshStandardNodeMaterial, "color" | "alphaTest" | "side"> {
  color = new Color();
  alphaTest = 0;
  side: MeshStandardNodeMaterial["side"] = FrontSide;
  constructor(options: Record<string, unknown> = {}) {
    Object.assign(this, options);
  }
}

export const webgpu = {
  MeshStandardNodeMaterial: class extends MaterialDouble {},
  MeshLambertNodeMaterial: class extends MaterialDouble {},
  ShadowNodeMaterial: class extends MaterialDouble {},
  MeshBasicNodeMaterial: class extends MaterialDouble {},
} satisfies Partial<Record<keyof typeof import("three/webgpu"), typeof MaterialDouble>>;
