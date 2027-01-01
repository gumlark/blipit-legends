import type { WebGLRenderer } from "three";
import { PerspectiveCamera, Scene, WebGLRenderTarget } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildShaders, graphicsDone, warmUp } from "./warmUp";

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

/** `busy` is how many looks each shader still takes, one number for each material. */
const fakeRenderer = (busy: number[] = [0]) => {
  let target: WebGLRenderTarget | null = null;
  const compiledInto: (WebGLRenderTarget | null)[] = [];
  const whileBuilding: (WebGLRenderTarget | null)[] = [];
  const programs = busy.map((looks) => ({
    isReady: () => {
      whileBuilding.push(target);
      return looks-- <= 0;
    },
    getUniforms: vi.fn(),
  }));
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (next: WebGLRenderTarget | null) => (target = next),
    compile: () => {
      compiledInto.push(target);
      return new Set(busy.keys());
    },
    properties: { get: (material: number) => ({ currentProgram: programs[material] }) },
    initTexture: () => {},
  };
  return {
    renderer: renderer as unknown as WebGLRenderer,
    compiledInto,
    whileBuilding,
    programs,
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

/** Reported: the loading bar stood still, then went from about 30% to 90% at once. */
describe("buildShaders", () => {
  const view = { scene: new Scene(), camera: new PerspectiveCamera(), into: null };

  it("finishes both sides of transparent cloth even when only the front is current", async () => {
    const { renderer, programs } = fakeRenderer([0, 1]);
    const [front, back] = programs;
    vi.spyOn(renderer.properties, "get").mockReturnValue({
      currentProgram: front,
      programs: new Map([
        ["front", front],
        ["back", back],
      ]),
    });
    await buildShaders(renderer, view);
    expect(front.getUniforms).toHaveBeenCalledOnce();
    expect(back.getUniforms).toHaveBeenCalledOnce();
  });

  it("lets the page go on and tells how far it is while shaders are being built", async () => {
    const { renderer, programs } = fakeRenderer([0, 3, 3, 9]);
    const told: number[] = [];
    let turns = 0;
    const ticking = setInterval(() => turns++, 0);
    await buildShaders(renderer, { ...view, onProgress: (fraction) => told.push(fraction) });
    clearInterval(ticking);
    // Only when there is something to tell: silence is how a stuck phone is noticed.
    expect(told).toEqual([0.25, 0.75, 1]);
    expect(turns).toBeGreaterThan(5);
    // The first look at a shader is slow too, so none is left for the first drawing.
    for (const program of programs) expect(program.getUniforms).toHaveBeenCalledOnce();
  });

  it("takes a breath between shaders on a browser that can only build them one by one", async () => {
    const { renderer, programs } = fakeRenderer([0, 0, 0]);
    let now = 0;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    for (const program of programs) program.getUniforms.mockImplementation(() => (now += 60));
    const told: number[] = [];
    await buildShaders(renderer, { ...view, onProgress: (fraction) => told.push(fraction) });
    clock.mockRestore();
    expect(told).toHaveLength(3);
  });

  it("stops for a viewer who left", async () => {
    const leave = new AbortController();
    const { renderer } = fakeRenderer([Infinity]);
    const building = buildShaders(renderer, { ...view, signal: leave.signal });
    leave.abort();
    await expect(building).rejects.toThrow();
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
