import { FrontSide, type Texture, Vector3 } from "three";
import {
  abs,
  attribute,
  clamp,
  dot,
  floor,
  fract,
  fwidth,
  int,
  materialColor,
  max,
  min,
  mix,
  mod,
  normalViewGeometry,
  positionGeometry,
  positionViewDirection,
  positionWorld,
  reference,
  sin,
  smoothstep,
  step,
  texture,
  uniformArray,
  uv,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { MeshStandardNodeMaterial } from "three/webgpu";

import type { SurfaceOptions } from "./materials";
import { FACADES } from "./photos";

const tint = () => varying(attribute("color", "vec3"));

// Node equivalents of the stadium's GL material patches. Both renderers use
// the same concrete photo, facade array, seeded geometry and floodlight level.
export const stadiumNodes = {
  surface(detail: Texture, options: SurfaceOptions, concrete?: Texture | null) {
    const { wear, side = FrontSide, roughness, metalness = 0 } = options;
    const material = new MeshStandardNodeMaterial({ roughness, metalness, side });
    const dye = tint();
    const stain = texture(detail, uv().mul(vec2(0.09, 0.03)).add(0.2)).b.sub(0.5);
    if (concrete) {
      const marks = texture(concrete, uv().mul(0.37)).rgb.mul(4);
      const stone = dye.mul(mix(vec3(1), marks, wear)).mul(stain.mul(wear * 0.9).add(1));
      const red = step(max(dye.b.mul(1.6), dye.g.mul(1.3)), dye.r);
      const row = uv().div(vec2(0.23, 0.076));
      const course = row.add(vec2(mod(floor(row.y), 2).mul(0.5), 0));
      const blur = fwidth(row);
      const edge = abs(fract(course).sub(0.5)).negate().add(0.5);
      const brick = min(
        smoothstep(0.02, blur.x.add(0.05), edge.x),
        smoothstep(0.06, blur.y.add(0.14), edge.y),
      );
      const fired = fract(sin(dot(floor(course), vec2(12.9898, 78.233))).mul(43758.5453));
      const seen = smoothstep(0.35, 0.9, max(blur.x, blur.y)).oneMinus();
      const laid = mix(
        stone.mul(fired.mul(0.6).add(0.68)),
        vec3(0.32, 0.29, 0.25),
        brick.oneMinus().mul(0.7),
      );
      material.colorNode = mix(stone, mix(stone.mul(0.95).add(0.012), laid, seen), red);
    } else {
      const flecks = texture(detail, uv().mul(0.45)).a.sub(0.5);
      const foot = smoothstep(0, 0.45, uv().y.add(stain.mul(0.3)))
        .mul(0.22)
        .add(0.78);
      material.colorNode = dye.mul(flecks.mul(0.55).add(stain.mul(0.9)).mul(wear).add(1)).mul(foot);
    }
    return material;
  },

  glass(lit: { value: number }) {
    const glass = new MeshStandardNodeMaterial({ roughness: 0.14, metalness: 0.1 });
    glass.colorNode = vec3(0.03);
    glass.emissiveNode = tint().mul(reference("value", "float", lit));
    return glass;
  },

  city(facades: Texture, windows: { value: number }) {
    const power = reference("value", "float", windows);
    const wall = new MeshStandardNodeMaterial();
    const layer = int(varying(attribute("kind", "float")).add(0.5));
    const grid = uniformArray<"vec3">(
      FACADES.map((f) => new Vector3(f.bays, f.floors, f.centre)),
      "vec3",
    ).element(layer);
    const photo = texture(facades, uv().div(grid.xy)).depth(layer);
    const bay = uv().add(0.5).sub(grid.z);
    const span = fwidth(uv());
    const seen = clamp(max(span.x, span.y).mul(1.1).oneMinus(), 0, 1);
    const edge = step(abs(fract(bay).sub(0.5)), vec2(0.33, 0.3));
    const pane = mix(0.4, edge.x.mul(edge.y), seen);
    const who = fract(sin(dot(floor(bay), vec2(41.3, 289.1))).mul(9173.7));
    const awake = mix(0.35, step(0.62, who), seen);
    wall.colorNode = photo.rgb.mul(tint()).mul(materialColor.rgb);
    wall.roughnessNode = mix(0.9, 0.12, pane);
    wall.emissiveNode = vec3(1, 0.76, 0.44)
      .mul(pane)
      .mul(awake)
      .mul(power.mul(power))
      .mul(who.mul(0.5).add(0.35))
      .mul(photo.g.mul(2).add(0.6));
    return wall;
  },

  trees(detail: Texture) {
    const leaves = new MeshStandardNodeMaterial({ roughness: 1, alphaTest: 0.5 });
    const p = varying(positionGeometry).add(positionWorld.mul(0.13));
    const leaf = texture(detail, p.xy.mul(0.55))
      .g.add(texture(detail, p.zy.mul(0.55).add(0.3)).g)
      .mul(0.5);
    const clump = texture(detail, p.xz.mul(0.21).add(p.y.mul(0.17))).b;
    const edge = abs(dot(normalViewGeometry, positionViewDirection));
    leaves.opacityNode = max(step(0.62, edge), step(edge.oneMinus().mul(0.62), leaf));
    leaves.colorNode = materialColor.rgb
      .mul(leaf.mul(leaf).mul(1.9).add(0.05))
      .mul(clump.mul(1.1).add(0.25));
    return leaves;
  },
};
