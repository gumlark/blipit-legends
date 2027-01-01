import * as React from "react";

import { sendEvent } from "@shared/utils/analytics";
import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { openVisit } from "../analytics/visit";
import type { Director } from "../director/Director";
import type { SceneStatus } from "./useBroadcastScene";
import { useBroadcastLoop } from "./useBroadcastScene";

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

it("reports a picture that breaks once, without hiding the error or stopping the game", () => {
  let next: () => void = () => {};
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
    next = callback;
    return 1;
  });
  const director = {
    advance: vi.fn(),
    frame: () => null,
    snapshot: () => ({ paused: false }),
  };
  const render = () => {
    throw new Error("lost a texture");
  };
  const scene = { measure: vi.fn(), render };
  const { unmount } = renderHook(() => {
    // BroadcastGate opens the TV visit before the scene's effects run.
    React.useLayoutEffect(openVisit, []);
    useBroadcastLoop({
      director: director as unknown as Director,
      status: status(scene),
      camera: "auto",
    });
  });
  expect(() => next()).toThrow("lost a texture");
  expect(() => next()).toThrow("lost a texture");
  expect(director.advance).toHaveBeenCalledTimes(2);
  expect(vi.mocked(sendEvent).mock.calls.filter(([name]) => name === "broadcast_failed")).toEqual([
    ["broadcast_failed", { reason: "crash" }],
  ]);
  unmount();
  expect(vi.mocked(sendEvent).mock.calls.map(([name]) => name)).toEqual([
    "broadcast_opened",
    "broadcast_failed",
    "broadcast_closed",
  ]);
});

let made: SceneStatus | null = null;
/** The same object on every render, as the real hook returns. */
const status = (scene: object): SceneStatus =>
  (made ??= { phase: "ready", scene } as unknown as SceneStatus);
