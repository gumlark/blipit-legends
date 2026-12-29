import type { Camera, Object3D, Scene, WebGLRenderer, WebGLRenderTarget } from "three";
import { Material, Texture } from "three";

/** Longest stretch of work before the page gets a turn to respond. */
const SLICE_MS = 24;

const nextTask = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const texturesOf = (root: Object3D): Set<Texture> => {
  const found = new Set<Texture>();
  root.traverse((object) => {
    const { material } = object as Object3D & { material?: Material | Material[] };
    for (const one of material ? [material].flat() : [])
      for (const value of Object.values(one)) if (value instanceof Texture) found.add(value);
  });
  return found;
};

interface WarmUpOptions {
  scene: Scene;
  camera: Camera;
  /** What the scene is drawn into during play; null for straight to the screen. */
  into: WebGLRenderTarget | null;
  signal: AbortSignal;
  /** The shaders are built, and the textures come next. */
  onShaders?: () => void;
}

/**
 * Builds shaders and uploads textures while the loading bar is still up, in slices, so the
 * first picture does not freeze the page.
 */
export const warmUp = async (
  renderer: WebGLRenderer,
  { scene, camera, into, signal, onShaders }: WarmUpOptions,
): Promise<void> => {
  // Shaders differ between the screen and an offscreen picture, so build the ones play will use.
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(into);
  const compiled = renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(before);
  await compiled;
  // The park has just been photographed for its lighting, which may still be under way.
  await graphicsDone(renderer, signal);
  onShaders?.();
  let since = performance.now();
  for (const texture of texturesOf(scene)) {
    signal.throwIfAborted();
    if (texture.image) renderer.initTexture(texture);
    if (performance.now() - since < SLICE_MS) continue;
    await nextTask();
    since = performance.now();
  }
};

/** A driver that never answers must not keep the game from opening. */
const LONGEST_WAIT_MS = 20_000;

/** Waits for the graphics card to finish what it was given, without blocking the page. */
export const graphicsDone = async (renderer: WebGLRenderer, signal: AbortSignal): Promise<void> => {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  // Nothing to wait for once the graphics are gone.
  if (!fence) return;
  gl.flush();
  const start = performance.now();
  try {
    while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
      if (performance.now() - start > LONGEST_WAIT_MS) return;
      await nextTask();
      signal.throwIfAborted();
    }
  } finally {
    gl.deleteSync(fence);
  }
};
