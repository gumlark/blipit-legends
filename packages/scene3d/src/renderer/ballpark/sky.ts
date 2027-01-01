import {
  BackSide,
  Color,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
  Vector3,
} from "three";

import { DAYLIGHT } from "../../field/daylight";
import { UNDEVELOPED } from "../finish/filmCurve";
import type { TimeOfDay } from "../types";

export interface Atmosphere {
  /** Direction toward the main light. */
  sun: Vector3;
  /** Where the sky glows from the sun, up or already gone. */
  west: Vector3;
  sunColor: string;
  sunPower: number;
  zenith: string;
  horizon: string;
  /** Glow around the sun, or over the city at night. */
  glow: string;
  cloud: string;
  cloudCover: number;
  ground: string;
  /** Colour of the light that falls from the open sky into shade. */
  skyLight: string;
  skyFill: number;
  /** Light thrown back up by the ground, onto chins and under brims. */
  bounceColor: string;
  bounce: number;
  environment: number;
  fogColor: string;
  fogDensity: number;
  /** How bright the lamps are, from 0, off, to 1. */
  floodlights: number;
  /** Light from the banks of lamps on the other side of the park. */
  banks: number;
  /**
   * What the lamps add from their own side without casting shadows. It covers for them while the
   * sun still has the only shadows, and lets theirs come up slowly.
   */
  haze: number;
  /** Share of the park's light that reaches the stands; floodlights point at the field. */
  stands: number;
  /** 0 while the sky lights what is around the park, 1 when only the city does. */
  night: number;
  /** How much of the sky is the photograph, and what darkens it. */
  photo: number;
  photoTint: string;
  /** How much of the blue is behind a layer of cloud. */
  veil: number;
  /** Haze along the horizon and around the lamps. */
  murk: number;
}

/**
 * Linear-light values are tuned for the curve in finish/filmCurve.ts: sunlit white comes
 * out just short of white.
 */
export const ATMOSPHERES: Record<TimeOfDay, Atmosphere> = {
  day: {
    sun: new Vector3(...DAYLIGHT.day).normalize(),
    west: new Vector3(...DAYLIGHT.day).normalize(),
    sunColor: "#fff0dc",
    sunPower: 7.2,
    zenith: "#1f58a8",
    horizon: "#9fc4e6",
    glow: "#fff3d6",
    cloud: "#ffffff",
    cloudCover: 0.36,
    ground: "#6c7a52",
    skyLight: "#b9d3f0",
    skyFill: 0.16,
    bounceColor: "#cdbfa8",
    bounce: 1.4,
    environment: 0.95,
    fogColor: "#b4cbdf",
    fogDensity: 0.0009,
    floodlights: 0,
    banks: 0,
    haze: 0,
    stands: 1,
    night: 0,
    photo: 1,
    photoTint: "#ffffff",
    veil: 0,
    murk: 0,
  },
  sunset: {
    sun: new Vector3(...DAYLIGHT.sunset).normalize(),
    west: new Vector3(...DAYLIGHT.sunset).normalize(),
    sunColor: "#ffd2a1",
    sunPower: 6,
    zenith: "#5b88d0",
    horizon: "#c9b2b4",
    glow: "#ffa45c",
    cloud: "#ffcdb0",
    cloudCover: 0.46,
    ground: "#57553f",
    skyLight: "#b4c4e4",
    skyFill: 0.55,
    bounceColor: "#d9a884",
    bounce: 1,
    environment: 1.8,
    fogColor: "#b9a6a4",
    fogDensity: 0.0008,
    // They come on during the game; see evening.ts.
    floodlights: 0,
    banks: 0,
    haze: 0,
    stands: 1,
    night: 0,
    photo: 1,
    photoTint: "#ffffff",
    veil: 0,
    murk: 0,
  },
  night: {
    sun: new Vector3(-0.42, 0.86, -0.3).normalize(),
    west: new Vector3(-0.42, 0.86, -0.3).normalize(),
    sunColor: "#f3f6ff",
    sunPower: 5.6,
    zenith: "#050a18",
    horizon: "#1a2238",
    glow: "#3a3550",
    cloud: "#232a3e",
    cloudCover: 0.4,
    ground: "#2c3528",
    skyLight: "#5a6888",
    skyFill: 0.8,
    bounceColor: "#c9c4b4",
    bounce: 1.1,
    environment: 0.6,
    fogColor: "#141b2c",
    fogDensity: 0.0014,
    floodlights: 1,
    banks: 1,
    haze: 0,
    stands: 0.62,
    night: 1,
    photo: 0,
    photoTint: "#ffffff",
    veil: 0,
    murk: 0,
  },
};

const FRAGMENT = /* glsl */ `
uniform sampler2D detailMap, photo;
uniform vec3 zenith, horizon, glow, cloud, earth, sun, tint;
uniform float cover, night, time, disc, real, veil, murk;
varying vec3 vWay;
float puff(vec2 p) {
  float n = texture2D(detailMap, p).b * 0.55 + texture2D(detailMap, p * 2.3 + 0.4).b * 0.28;
  return n + texture2D(detailMap, p * 5.1 + 0.7).b * 0.17;
}
// The light that the film curve would turn into this colour.
${UNDEVELOPED}
void main() {
  vec3 d = normalize(vWay);
  float up = max(d.y, 0.0);
  vec3 color = vec3(0.0);
  // Below the horizon there is only ground, which is most of what the high cameras see.
  bool above = d.y > -0.04;
  // Nothing painted shows through a photograph.
  if (above && real * disc < 1.0) {
    color = mix(horizon, zenith, pow(up, 0.52));
    float near = max(dot(d, sun), 0.0);
    color += glow * (pow(near, 6.0) * 0.16 + pow(near, 60.0) * 0.35) * (1.0 - night);
    color += glow * exp(-up * 7.0) * 0.5 * night;
    color += vec3(1.0, 0.95, 0.85) * smoothstep(0.9994, 0.9998, near) * 12.0 * (1.0 - night) * disc;
    if (d.y > 0.02) {
      vec2 p = d.xz / (d.y + 0.16) * 0.085 + time * 0.00022;
      float n = puff(p);
      float amount = smoothstep(0.95 - cover, 1.2 - cover, n + 0.12) * smoothstep(0.02, 0.2, d.y);
      float lit = clamp(0.62 + (n - puff(p + sun.xz * 0.012)) * 3.2, 0.25, 1.15);
      color = mix(color, cloud * lit, amount * 0.86);
      vec2 cell = floor(d.xz / (d.y + 0.35) * 210.0);
      float star = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
      color += vec3(step(0.9975, star)) * (star - 0.997) * 90.0 * night * (1.0 - amount) * up;
    }
  }
  if (above && real * disc > 0.0) {
    float round = atan(d.z, d.x) - atan(sun.z, sun.x);
    vec3 taken = undeveloped(texture2D(photo, vec2(0.5 + round / 6.2831853, asin(up) / 1.5707963)).rgb) * tint;
    if (veil > 0.0) {
      // The photographed clouds go on showing in the layer that covers the blue between them.
      float bright = pow(dot(taken, vec3(0.3, 0.5, 0.2)), 0.45);
      vec2 over = d.xz / (up + 0.22) * 0.16;
      float layer = bright * (0.44 + 0.42 * puff(over) - 0.2 * texture2D(detailMap, over * 0.31 + 0.6).b);
      taken = mix(taken, cloud * vec3(0.93, 0.97, 1.05) * layer, veil * 0.92);
    }
    color = mix(color, mix(earth, taken, smoothstep(-0.01, 0.07, d.y)), real);
  }
  color = mix(color, earth, murk * 0.75 * exp(-up * 7.0));
  color = mix(color, earth, 1.0 - smoothstep(-0.04, 0.0, d.y));
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface Sky {
  mesh: Mesh;
  /** Changes to this light. Calls for no new shader, so it can be done during a game. */
  light(a: Atmosphere): void;
}

/** `photo` is the sky that is seen. The light in the park always comes from the painted one. */
export const skyInputs = (detail: Texture, a: Atmosphere, photo: Texture | null) => {
  const uniforms = {
    detailMap: { value: detail },
    zenith: { value: new Color() },
    horizon: { value: new Color() },
    glow: { value: new Color() },
    cloud: { value: new Color() },
    earth: { value: new Color() },
    tint: { value: new Color() },
    sun: { value: new Vector3() },
    cover: { value: 0 },
    night: { value: 0 },
    time: { value: 0 },
    disc: { value: 1 },
    photo: { value: photo },
    real: { value: 0 },
    veil: { value: 0 },
    murk: { value: 0 },
  };
  const light = (now: Atmosphere): void => {
    for (const part of ["zenith", "horizon", "glow", "cloud"] as const)
      uniforms[part].value.set(now[part]);
    uniforms.earth.value.set(now.fogColor);
    uniforms.tint.value.set(now.photoTint);
    uniforms.sun.value.copy(now.west);
    uniforms.cover.value = now.cloudCover;
    uniforms.night.value = now.night;
    uniforms.veil.value = now.veil;
    uniforms.murk.value = now.murk;
    uniforms.real.value = photo ? now.photo : 0;
  };
  light(a);
  return { uniforms, light };
};

export const createSky = (detail: Texture, a: Atmosphere, photo: Texture | null): Sky => {
  const { uniforms, light } = skyInputs(detail, a, photo);
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWay;
      void main() {
        vWay = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: FRAGMENT,
  });
  const mesh = new Mesh(new SphereGeometry(10, 32, 20), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, light };
};
