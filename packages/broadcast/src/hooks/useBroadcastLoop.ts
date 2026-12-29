import * as React from "react";

import { visitFailed } from "../analytics/visit";
import type { BroadcastSettings } from "../components/settings";
import type { Director } from "../director/Director";
import { failureReason } from "../downloadProblem";
import type { BroadcastScene } from "../renderer/scene/BroadcastScene";
import { FrameBudget } from "./frameBudget";

type LoopStatus =
  | { phase: "sound" | "loading" | "failed" }
  | {
      phase: "ready";
      scene: BroadcastScene;
      signal?: AbortSignal;
      recover?: (error: unknown) => void;
    };

interface LoopOptions {
  director: Director;
  status: LoopStatus;
  camera: BroadcastSettings["camera"];
  /** A floating window is showing the picture, so keep drawing while the page is hidden. */
  floating?: boolean;
  /** The game goes on for listeners while the page is hidden; nothing needs drawing then. */
  playsUnseen?: boolean;
  /** Sample the overhead field after the Radio clock advances. */
  onFieldFrame?: () => void;
  onFrame?: (scene: BroadcastScene) => void;
}

/** Hidden tabs get no animation frames; a slow timer keeps the clock current instead. */
const HIDDEN_TICK_MS = 500;
/** Without a frame for this long, the page is not being shown even if it claims to be. */
const FRAME_OVERDUE_MS = 250;
/** Breathing room between background frames, so a slow device never builds up a backlog. */
const BACKGROUND_GAP_MS = 15;
/** Both Radio displays use the same timer, including the optional overhead field. */
const SOUND_TICK_MS = 50;
/** The game never waits longer than this for people to be built, whatever goes wrong. */
const LONGEST_WAIT = 6;

export const useBroadcastLoop = (options: LoopOptions): void => {
  const { director, status, camera, floating = false, playsUnseen = false, onFrame } = options;
  const latest = React.useRef({ camera, onFrame, onFieldFrame: options.onFieldFrame, floating });
  latest.current = { camera, onFrame, onFieldFrame: options.onFieldFrame, floating };
  const overdue = React.useRef<() => void>(() => {});

  // Timers instead of animation frames, which stop as soon as a phone looks at something else.
  React.useEffect(() => {
    if (status.phase !== "sound") return;
    let last = performance.now();
    const tick = (draw: boolean) => {
      const now = performance.now();
      director.advance((now - last) / 1000);
      last = now;
      if (draw && !document.hidden) latest.current.onFieldFrame?.();
    };
    // The worker keeps audio current in the background. Only the page timer paints.
    overdue.current = () => tick(false);
    const ticker = window.setInterval(() => tick(true), SOUND_TICK_MS);
    // A game that waited while the page was away must not make up for it on return.
    const onVisibility = () => {
      if (!document.hidden) last = performance.now();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      overdue.current = () => {};
      window.clearInterval(ticker);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [director, status.phase]);

  React.useEffect(() => {
    if (status.phase !== "ready") return;
    const { scene, signal } = status;
    if (signal?.aborted) return;
    let last = performance.now();
    let visited = last;
    const budget = new FrameBudget();
    let elapsed = 0;
    let frame = 0;
    const advance = (): number => {
      const now = performance.now();
      const seconds = (now - last) / 1000;
      last = now;
      director.advance(seconds);
      return seconds;
    };
    let building = false;
    /** Time the game went on without a picture. */
    let unseen = 0;
    let waited = 0;
    let broken = false;
    let stopped = false;
    const show = (timestamp: number) => {
      const now = performance.now();
      const incomplete = building && (director.frame()?.elapsed ?? 0) < scene.settingUp;
      waited = incomplete ? waited + (now - last) / 1000 : 0;
      const early = incomplete && waited < LONGEST_WAIT;
      const seconds = early ? (now - last) / 1000 : advance();
      if (early) last = now;
      const shown = director.frame();
      const { clip, paused } = director.snapshot();
      const still = paused && !clip;
      const { camera, floating } = latest.current;
      if (!still) elapsed += seconds;
      try {
        if (
          !budget.shouldDraw({
            now: timestamp,
            scene,
            camera,
            frame: shown,
            still,
            building,
            continuous: !!clip || floating,
          })
        )
          return;
        building = !!shown && !shown.replaying && scene.prepare(shown.script);
        // A highlight opens in the middle of a play, so its people must all be there first. The
        // last picture stays up behind the cover meanwhile.
        if (clip && building && waited < LONGEST_WAIT) {
          elapsed = 0;
          return;
        }
        // Deliberate pauses, caps and background frames say nothing about the device.
        if (!document.hidden && !still && !scene.manualLow) scene.measure(seconds);
        scene.render(shown, camera, still ? 0 : Math.min(elapsed, 0.1), elapsed + unseen);
      } catch (error) {
        if (!status.recover) throw error;
        // React may not tear down the failed scene until the next tick. Retire its
        // clocks now so no worker or timer advances the play during recovery.
        stop();
        status.recover(error);
        return;
      }
      elapsed = unseen = 0;
      latest.current.onFrame?.(scene);
    };
    const draw = (timestamp = performance.now()) => {
      try {
        show(timestamp);
        // A skipped picture is still a clock tick. Don't let the worker tick it again.
        visited = performance.now();
      } catch (error) {
        budget.reset();
        if (!broken) visitFailed(failureReason(error));
        broken = true;
        throw error;
      }
    };
    const loop = (timestamp: number) => {
      if (stopped) return;
      frame = requestAnimationFrame(loop);
      if (!document.hidden || latest.current.floating) draw(timestamp);
    };
    frame = requestAnimationFrame(loop);
    overdue.current = () => {
      if (document.hidden && !latest.current.floating) {
        advance();
        return;
      }
      const wait = document.hidden ? BACKGROUND_GAP_MS : FRAME_OVERDUE_MS;
      if (performance.now() - visited >= wait) draw();
    };
    const hidden = window.setInterval(() => {
      if (!document.hidden) return;
      const seconds = advance();
      if (!director.snapshot().paused) unseen += seconds;
    }, HIDDEN_TICK_MS);
    // Even that timer slows down or stops in the background. The game waited meanwhile, so the
    // time away must not be made up for on return.
    const onVisibility = () => {
      budget.reset();
      if (!document.hidden) last = visited = performance.now();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const stop = () => {
      if (stopped) return;
      stopped = true;
      signal?.removeEventListener("abort", stop);
      overdue.current = () => {};
      cancelAnimationFrame(frame);
      window.clearInterval(hidden);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // Device loss may arrive between frames, before React replaces the scene.
    signal?.addEventListener("abort", stop, { once: true });
    return stop;
  }, [director, status]);

  React.useEffect(() => {
    if (!floating && !playsUnseen) return;
    // Written in one expression so that the bundler recognises the worker.
    const ticker = new Worker(new URL("../floating/ticker.worker.ts", import.meta.url), {
      type: "module",
    });
    ticker.onmessage = () => overdue.current();
    return () => ticker.terminate();
  }, [floating, playsUnseen]);
};
