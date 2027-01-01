import type { Camera, Object3D, Scene, WebGLRenderer, WebGLRenderTarget } from "three";
import { Material, Texture } from "three";

/** Longest stretch of work before the page gets a turn to respond. */
const SLICE_MS = 24;

const nextTask = (wait = 0): Promise<void> => new Promise((resolve) => setTimeout(resolve, wait));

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
  /** What the scene will be drawn into; null for straight to the screen. */
  into: WebGLRenderTarget | null;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}

/** Between looks at which shaders are ready. */
const BUILDING_MS = 4;

type Program = { isReady(): boolean; getUniforms(): unknown };

/**
 * Builds every shader the scene needs, all at the same time where the browser can, and in slices
 * where it can't. Left to the first drawing, they are built in one go and the page stands still.
 */
export const buildShaders = async (
  renderer: WebGLRenderer,
  { scene, camera, into, signal, onProgress }: WarmUpOptions,
): Promise<void> => {
  // Shaders differ between the screen and an offscreen picture, so build the ones play will use.
  const target = renderer.getRenderTarget();
  renderer.setRenderTarget(into);
  const materials = renderer.compile(scene, camera);
  renderer.setRenderTarget(target);
  // By now, since a material goes on to another program when the light changes.
  const programs = new Set<Program>();
  for (const material of materials) {
    // Three compiles transparent, double-sided materials twice. Only the front is current.
    const { currentProgram, programs: variants } = renderer.properties.get(material) as {
      currentProgram?: Program;
      programs?: ReadonlyMap<string, Program>;
    };
    if (currentProgram) programs.add(currentProgram);
    if (variants) for (const program of variants.values()) programs.add(program);
  }
  const total = programs.size;
  while (programs.size) {
    await nextTask(BUILDING_MS);
    signal?.throwIfAborted();
    const before = programs.size;
    const since = performance.now();
    for (const program of programs) {
      if (!program.isReady()) continue;
      // The first look at a program waits for it if the browser couldn't tell.
      program.getUniforms();
      programs.delete(program);
      if (performance.now() - since > SLICE_MS) break;
    }
    // Silence is how the page notices that a phone has stopped getting anywhere.
    if (programs.size < before) onProgress?.(1 - programs.size / total);
  }
};

/**
 * Builds shaders and uploads textures while the loading bar is still up, in slices, so the
 * first picture does not freeze the page.
 */
export const warmUp = async (renderer: WebGLRenderer, options: WarmUpOptions): Promise<void> => {
  await buildShaders(renderer, options);
  const { scene, signal } = options;
  let since = performance.now();
  for (const texture of texturesOf(scene)) {
    signal?.throwIfAborted();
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
