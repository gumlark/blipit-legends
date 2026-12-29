import {
  FloatType,
  Mesh,
  MeshStandardMaterial,
  NoToneMapping,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGLRenderTarget,
} from "three";

const WAYS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/**
 * The light the finished park throws on a white, rough surface facing each way, in the order
 * +x -x +y -y +z -z. The game's own renderer answers, so its picture of the park needs no port.
 */
export function ambientLight(renderer, environment) {
  const scene = new Scene();
  scene.environment = environment;
  const geometry = new PlaneGeometry(2, 2);
  const material = new MeshStandardMaterial({ roughness: 1 });
  scene.add(new Mesh(geometry, material));
  const camera = new OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 2);
  const target = new WebGLRenderTarget(1, 1, { type: FloatType });
  const before = { target: renderer.getRenderTarget(), curve: renderer.toneMapping };
  const light = new Float32Array(24);
  renderer.toneMapping = NoToneMapping;
  for (const [i, way] of WAYS.entries()) {
    const toward = new Vector3(...way);
    if (way[1]) camera.up.set(0, 0, 1);
    else camera.up.set(0, 1, 0);
    scene.children[0].up.copy(camera.up);
    scene.children[0].lookAt(toward);
    camera.position.copy(toward);
    camera.lookAt(0, 0, 0);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, 1, 1, light.subarray(i * 4, i * 4 + 4));
  }
  renderer.toneMapping = before.curve;
  renderer.setRenderTarget(before.target);
  target.dispose();
  geometry.dispose();
  material.dispose();
  return light;
}
