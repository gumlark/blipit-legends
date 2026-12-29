import type { WebGLRenderer } from "three";
import { PerspectiveCamera, Scene, WebGLRenderTarget } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import { graphicsDone, warmUp } from "./warmUp";

/** Graphics that answer "not yet" so many times before their work is done. */
const graphics = (busyFor = 0, lost = false) => {
  let left = busyFor;
  return {
    TIMEOUT_EXPIRED: 1,
    fenceSync: () => (lost ? null : {}),
    flush: vi.fn(),
    clientWaitSync: vi.fn(() => (left-- > 0 ? 1 : 2)),
    deleteSync: vi.fn(),
  };
};
const drawnWith = (gl: ReturnType<typeof graphics>) =>
  ({ getContext: () => gl }) as unknown as WebGLRenderer;

const fakeRenderer = () => {
  let target: WebGLRenderTarget | null = null;
  const compiledInto: (WebGLRenderTarget | null)[] = [];
  const whileBuilding: (WebGLRenderTarget | null)[] = [];
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (next: WebGLRenderTarget | null) => (target = next),
    compileAsync: async () => {
      compiledInto.push(target);
      await Promise.resolve();
      whileBuilding.push(target);
    },
    initTexture: () => {},
    getContext: () => graphics(),
  };
  return {
    renderer: renderer as unknown as WebGLRenderer,
    compiledInto,
    whileBuilding,
    current: () => target,
  };
};

describe("warmUp", () => {
  it("builds shaders for the picture play draws into, then puts the target back", async () => {
    const { renderer, compiledInto, whileBuilding, current } = fakeRenderer();
    const own = new WebGLRenderTarget(1, 1);
    renderer.setRenderTarget(own);
    const into = new WebGLRenderTarget(1, 1);
    const options = { scene: new Scene(), camera: new PerspectiveCamera() };
    await warmUp(renderer, { ...options, into, signal: new AbortController().signal });
    expect(compiledInto).toEqual([into]);
    // Anything drawn while the shaders are being built must not land in that picture.
    expect(whileBuilding).toEqual([own]);
    expect(current()).toBe(own);
  });
});

describe("graphicsDone", () => {
  afterEach(() => vi.useRealTimers());
  const { signal } = new AbortController();

  it("waits for the work the graphics card was given, and lets the page go on meanwhile", async () => {
    const gl = graphics(5);
    let turns = 0;
    const ticking = setInterval(() => turns++, 0);
    await graphicsDone(drawnWith(gl), signal);
    clearInterval(ticking);
    expect(gl.clientWaitSync).toHaveBeenCalledTimes(6);
    expect(turns).toBeGreaterThan(0);
    expect(gl.deleteSync).toHaveBeenCalledTimes(1);
  });

  it("does not wait when the graphics are gone", async () => {
    const gl = graphics(Infinity, true);
    await graphicsDone(drawnWith(gl), signal);
    expect(gl.clientWaitSync).not.toHaveBeenCalled();
  });

  it("gives up on a driver that never answers", async () => {
    vi.useFakeTimers();
    const gl = graphics(Infinity);
    const done = vi.fn();
    void graphicsDone(drawnWith(gl), signal).then(done);
    await vi.advanceTimersByTimeAsync(19_000);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(done).toHaveBeenCalled();
    expect(gl.deleteSync).toHaveBeenCalledTimes(1);
  });

  it("stops for a viewer who left", async () => {
    const leave = new AbortController();
    const gl = graphics(Infinity);
    const waiting = graphicsDone(drawnWith(gl), leave.signal);
    leave.abort();
    await expect(waiting).rejects.toThrow();
    expect(gl.deleteSync).toHaveBeenCalledTimes(1);
  });
});
