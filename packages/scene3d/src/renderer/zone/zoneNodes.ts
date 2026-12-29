import { DoubleSide } from "three";
import {
  abs,
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  length,
  max,
  min,
  mix,
  positionGeometry,
  reference,
  screenCoordinate,
  smoothstep,
  step,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";

import type { ZoneMaterials } from "./ZoneView";

type F = Node<"float">;
type V = Node<"vec4">;

const graphic = () =>
  new MeshBasicNodeMaterial({
    side: DoubleSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
const cover = (edge: F) => clamp(edge.add(0.5), 0, 1);
const over = (below: V, ink: Node<"vec3">, alpha: F) =>
  vec4(ink.mul(alpha), alpha).add(below.mul(alpha.oneMinus()));

// The GL graphic writes display-space, premultiplied swatches. Three's node
// renderer blends linear, straight-alpha colors before its screen transform.
function finish(color: V, opacity: F) {
  const rgb = color.rgb.div(max(color.a, 0.00001));
  const linear = mix(rgb.div(12.92), rgb.add(0.055).div(1.055).pow(2.4), step(0.04045, rgb));
  return vec4(linear, color.a.mul(opacity));
}

export const zoneNodes: ZoneMaterials = {
  box(values) {
    const material = graphic();
    const sheet = uniform(values.sheet.value);
    const depth = reference("value", "float", values.depth);
    const zone = uniform(values.zone.value);
    const ball = uniform(values.ball.value);
    const metre = reference("value", "float", values.metre);
    const line = reference("value", "float", values.line);
    const verdict = reference("value", "float", values.verdict);
    const where = mix(sheet.xy, sheet.zw, positionGeometry.xy);
    material.positionNode = vec3(where, depth);
    const at = varying(where);
    const p = at.sub(zone.xy.add(zone.zw).mul(0.5));
    const half = zone.zw.sub(zone.xy).mul(0.5);
    const q = abs(p).sub(half);
    const outside = length(max(q, 0))
      .add(min(max(q.x, q.y), 0))
      .mul(metre);
    const into = min(outside.negate(), outside.add(line));
    const shadow = smoothstep(line.mul(-1.3).sub(1), 0, into).mul(0.34);
    const third = abs(abs(p).sub(half.div(3)))
      .mul(metre)
      .sub(line.mul(0.32));
    const grid = cover(min(third.x, third.y).negate()).mul(step(outside, 0));
    let color = over(vec4(0, 0, 0, shadow), vec3(1), grid.mul(0.36));
    color = over(color, vec3(1), cover(into).mul(0.96));

    const radius = ball.z.mul(metre);
    const inside = radius.sub(length(at.sub(ball.xy)).mul(metre));
    const rim = max(line.mul(1.35), radius.mul(0.3));
    const ring = cover(min(inside, rim.sub(inside)));
    const backdrop = over(color, vec3(0), smoothstep(line.mul(-1.6).sub(1), 0, inside).mul(0.7));
    const strike = over(backdrop, uniform(values.strike.value).rgb, cover(inside));
    const hollow = over(backdrop, vec3(0.03, 0.05, 0.08), cover(inside).mul(0.8));
    const miss = over(hollow, uniform(values.miss.value).rgb, ring);
    const mark = mix(strike, miss, step(1.5, verdict));
    material.fragmentNode = finish(
      mix(color, mark, step(0.5, verdict)),
      reference("value", "float", values.opacity),
    );
    return material;
  },
  trail(values) {
    const material = graphic();
    const screen = uniform(values.screen.value);
    const width = uniform(values.width.value);
    const ball = uniform(values.ball.value);
    const place = attribute("place", "vec2");
    const project = (at: Node<"vec3">) =>
      cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(at, 1)));
    const here = project(positionGeometry);
    const next = project(positionGeometry.add(attribute("onward", "vec3")));
    const way = next.xy.div(next.w).sub(here.xy.div(here.w)).mul(screen);
    const span = length(way);
    const direction = mix(vec2(1, 0), way.div(max(span, 0.0001)), step(0.0001, span));
    const offset = place.x.mul(mix(width.x, width.y, place.y).add(3));
    const move = vec2(direction.y.negate(), direction.x).mul(offset).mul(2).div(screen).mul(here.w);
    material.vertexNode = vec4(here.xy.add(move), here.zw);

    const share = varying(place.y);
    const inside = mix(width.x, width.y, share).sub(abs(varying(offset)));
    const shadow = smoothstep(-3, 0, inside).mul(0.3);
    const color = over(vec4(0, 0, 0, shadow), vec3(1), cover(inside));
    // ZoneView projects the ball from the bottom of the picture. WebGPU starts at the top.
    const pixel = vec2(screenCoordinate.x, screen.y.sub(screenCoordinate.y));
    const clear = cover(length(pixel.sub(ball.xy)).sub(ball.z));
    const opacity = reference("value", "float", values.opacity)
      .mul(mix(0.25, 0.9, smoothstep(0, 0.7, share)))
      .mul(clear)
      .mul(step(share, reference("value", "float", values.head)));
    material.fragmentNode = finish(color, opacity);
    return material;
  },
};
