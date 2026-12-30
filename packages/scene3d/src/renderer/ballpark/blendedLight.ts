import {
  BackSide,
  BoxGeometry,
  CubeCamera,
  Mesh,
  NoBlending,
  Scene,
  ShaderMaterial,
  type Texture,
  type WebGLCubeRenderTarget,
  type WebGLRenderer,
} from "three";

export interface BlendedLight {
  readonly texture: Texture;
  /** So much of the second in place of the first. Two pictures as `PMREMGenerator` makes them. */
  blend(first: Texture, second: Texture, share: number): void;
  dispose(): void;
}

/**
 * Light from all around, somewhere between two photographs of the park. Light adds up, so this is
 * as good as taking another one, and it only copies small pictures: it can be done in any frame.
 */
export const createBlendedLight = (
  renderer: WebGLRenderer,
  like: WebGLCubeRenderTarget,
): BlendedLight => {
  const target = like.clone();
  const uniforms = {
    first: { value: null as Texture | null },
    second: { value: null as Texture | null },
    share: { value: 0 },
    level: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    side: BackSide,
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWay;
      void main() {
        vWay = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform samplerCube first, second;
      uniform float share, level;
      varying vec3 vWay;
      void main() {
        gl_FragColor = mix(textureLod(first, vWay, level), textureLod(second, vWay, level), share);
      }`,
  });
  const box = new Mesh(new BoxGeometry(5, 5, 5), material);
  const scene = new Scene().add(box);
  const camera = new CubeCamera(1, 10, target);
  return {
    texture: target.texture,
    blend: (first, second, share) => {
      uniforms.first.value = first;
      uniforms.second.value = second;
      uniforms.share.value = share;
      target.texture.mipmaps.forEach((_, level) => {
        uniforms.level.value = level;
        camera.activeMipmapLevel = level;
        // three.js does not make the viewport smaller for the smaller copies.
        const size = target.width >> level;
        target.viewport.set(0, 0, size, size);
        camera.update(renderer, scene);
      });
      target.viewport.set(0, 0, target.width, target.height);
    },
    dispose: () => {
      target.dispose();
      material.dispose();
      box.geometry.dispose();
    },
  };
};
