import {
  DepthTexture,
  FloatType,
  HalfFloatType,
  NoBlending,
  RenderTarget,
  Vector2,
  Vector4,
} from "three";
import {
  abs,
  clamp,
  dot,
  length,
  max,
  min,
  mix,
  screenUV,
  sign,
  smoothstep,
  step,
  texture,
  textureLoad,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node, QuadMesh, type WebGPURenderer } from "three/webgpu";

import type { QualityLevel } from "../types";
import { SHARP } from "./optics";
import { RECIPES, type Shot, switchedOff } from "./PictureFinish";
import { Swing } from "./Swing";

/** A single native screen pass. Match the lens, shutter and edge response
 * without allocating a second full-size chain of temporary render targets. */
export function createNodeFinish(renderer: WebGPURenderer, quality: QualityLevel) {
  const recipe = RECIPES[quality];
  if (!recipe) return null;
  const off = switchedOff();
  const depth = new DepthTexture(1, 1, FloatType);
  const target = new RenderTarget(1, 1, {
    type: HalfFloatType,
    samples: recipe.samples,
    depthTexture: depth,
  });
  const size = uniform(new Vector2());
  const lens = uniform(new Vector4());
  const focus = uniform(new Vector2());
  const swing = new Swing();
  const before = uniform(swing.before.value);
  const amount = uniform(0);
  const uv = screenUV;
  const at = (p: Node<"vec2">) => texture(target.texture, p, 0);
  // Depth is multisampled. Read one sample explicitly in native pixel space.
  const metres = (p: Node<"vec2">) => {
    const pixel = clamp(p.mul(size), vec2(0), size.sub(1)).toIVec2();
    const d = textureLoad(depth, pixel, 0).x;
    return lens.x.mul(lens.y).div(lens.y.sub(d.mul(lens.y.sub(lens.x))));
  };
  const z = metres(uv);
  const plain = at(uv);
  const luma = vec3(0.2126, 0.7152, 0.0722);
  const soft = max(0, focus.x.mul(1.04).div(z).oneMinus()).mul(focus.y);
  // Top-left screen coordinates, unlike the GL texture origin in optics.ts.
  const ndc = uv.mul(vec2(2, -2)).add(vec2(-1, 1));
  const prior = before.mul(vec4(ndc.mul(lens.zw).mul(z), z.negate(), 1));
  const was = prior.xy.div(max(prior.w, 0.0001)).mul(vec2(0.5, -0.5)).add(0.5);
  const shift = uv.sub(was).mul(amount).mul(step(0.99, plain.a));
  const slide = shift.mul(min(1, max(length(shift), 0.00001).reciprocal().mul(0.07)));
  const aspect = vec2(lens.z.div(lens.w), 1);
  const far = length(slide.mul(aspect));
  const blur = max(smoothstep(SHARP, SHARP + 0.001, soft), smoothstep(0.0012, 0.003, far));
  const taps = Math.ceil(recipe.blur / 3);
  let sum: Node<"vec3"> = plain.rgb;
  let weight: Node<"float"> = plain.a.mul(0).add(1);
  let shade: Node<"float"> = plain.a.mul(0);
  let glow: Node<"vec3"> = vec3(0);
  // Reject nearer silhouettes at a soft background edge. Alpha zero denotes a
  // moving player or ball, which must not streak with the surrounding park.
  for (let i = 0; i < taps; i++) {
    const k = (i + 0.5) / taps;
    const angle = i * 2.399963;
    const ray = vec2(Math.cos(angle), Math.sin(angle)).div(aspect);
    if (!off.has("blur")) {
      const sample = uv.add(ray.mul(soft).mul(Math.sqrt(k) * 0.5)).add(slide.mul(k - 0.5));
      const neighbor = at(sample);
      const same = step(z.mul(0.94), metres(sample)).mul(
        step(0.5, abs(plain.a.sub(neighbor.a))).oneMinus(),
      );
      sum = sum.add(neighbor.rgb.mul(same));
      weight = weight.add(same);
    }
    if (!off.has("shade")) {
      const reach = min(
        0.08,
        lens.w
          .mul(z)
          .max(0.001)
          .reciprocal()
          .mul(0.21 * k),
      );
      const delta = z.sub(metres(uv.add(ray.mul(reach))));
      shade = shade.add(
        smoothstep(0.012, 0.08, delta).mul(smoothstep(0.08, 0.42, delta).oneMinus()),
      );
    }
    if (!off.has("glow")) {
      const lit = min(at(uv.add(ray.mul(0.013 * k))).rgb, vec3(8));
      glow = glow.add(lit.mul(smoothstep(0.9, 2.2, max(lit.r, max(lit.g, lit.b)))));
    }
  }
  const diffuse = mix(plain.rgb, sum.div(weight), blur);
  const lit = smoothstep(0.25, 1.4, dot(diffuse, luma));
  const dark = shade.mul(0.42 / taps).mul(lit.mul(0.45).oneMinus());
  const developed = diffuse.mul(dark.oneMinus()).add(glow.mul(0.1 / taps));
  const spacing = size
    .reciprocal()
    .mul(max(1, size.y.div(1080)))
    .mul(0.9);
  const pair = (offset: Node<"vec2">) =>
    dot(min(at(uv.add(offset)).rgb, vec3(12)).add(min(at(uv.sub(offset)).rgb, vec3(12))), luma).mul(
      0.5,
    );
  const across = pair(vec2(spacing.x, 0)),
    upright = pair(vec2(0, spacing.y));
  const here = dot(plain.rgb, luma);
  const a = here.sub(across),
    b = here.sub(upright);
  const edge = mix(a.add(b), sign(a).mul(abs(a.sub(b))), step(0.000001, a.mul(b)));
  const crisp = clamp(
    edge.mul(0.5).div(here.mul(2).add(across).add(upright).mul(0.25).add(0.04)),
    -0.35,
    0.35,
  );
  const q = uv.sub(0.5);
  const picture = developed
    .mul(crisp.mul(recipe.crisp).mul(blur.oneMinus()).add(1))
    .mul(dot(q, q).mul(0.2).oneMinus());
  const material = new MeshBasicNodeMaterial({
    blending: NoBlending,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  material.fragmentNode = vec4(picture, 1);
  const screen = new QuadMesh(material);
  return {
    exposure: null,
    render({ scene, camera, focus: subject, dt }: Shot) {
      const { x, y } = renderer.getDrawingBufferSize(size.value);
      target.setSize(x, y);
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(previous);
      }
      const tangent = Math.tan((camera.fov * Math.PI) / 360);
      lens.value.set(camera.near, camera.far, tangent * camera.aspect, tangent);
      swing.follow(camera, dt);
      amount.value = off.has("blur") ? 0 : swing.amount.value;
      focus.value.set(subject.metres, off.has("blur") ? 0 : subject.blur);
      screen.render(renderer);
    },
    dispose() {
      material.dispose();
      target.dispose();
    },
  };
}
