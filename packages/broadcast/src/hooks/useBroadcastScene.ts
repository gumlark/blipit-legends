import * as React from "react";

import type { TimeOfDay } from "@blipit/league";
import type { QualityLevel, TeamLook } from "@blipit/scene3d/renderer/types";
import { useGamePlace } from "@feat/gameplay/context/gamePlace";
import type { State } from "@feat/gameplay/context/index";
import { appLog } from "@shared/utils/logger";

import { visitFailed } from "../analytics/visit";
import type { BroadcastSettings } from "../components/settings";
import type { Director } from "../director/Director";
import { failureReason, GraphicsLost, whyFailed } from "../downloadProblem";
import { fetchCode } from "../offline/fetchCode";
import type { BroadcastScene } from "../renderer/scene/BroadcastScene";
import type { Laundry } from "../renderer/scene/dirt";
import { rostersOf } from "../renderer/scene/rosters";
import { type SavedNumbers, Shirts } from "../renderer/scene/shirts";
import type { SavedPlayerLooks } from "../timeline/physique";
import { FrameBudget } from "./frameBudget";

// Defined only by the build. A query string or saved preference cannot opt a release in.
declare const __WEBGPU_TV_PREVIEW__: boolean;

export type SceneStatus =
  /** Radio: there is no picture, and nothing for one is downloaded. */
  | { phase: "sound" }
  | { phase: "loading"; progress: number }
  | {
      phase: "ready";
      scene: BroadcastScene;
      canvas: HTMLCanvasElement;
      backend?: string;
      recover?: () => void;
    }
  | { phase: "failed"; reason: string };

/** Conservative on phones: heat and battery matter more than the last bit of detail. */
export const autoQuality = (): QualityLevel => {
  const cores = navigator.hardwareConcurrency || 4;
  const touch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  if (touch) return cores >= 6 ? "medium" : "low";
  return cores >= 8 ? "high" : "medium";
};

/** The picture's code is on the page, so nothing needs to be fetched for it any more. */
let arrived = false;
const pictureCode = async () => {
  if (!arrived) await fetchCode({ picture: true });
  const code = await import("../renderer/stadium");
  arrived = true;
  return code;
};

interface Options {
  canvas: React.RefObject<HTMLCanvasElement | null>;
  settings: BroadcastSettings;
  timeOfDay: TimeOfDay;
  looks: readonly [TeamLook, TeamLook];
  identity: string;
  /** Read when the scene is built. */
  state: () => State;
  reducedMotion: boolean;
  /** The same one all game. */
  laundry: Laundry;
  /** Numbers saved with the players of both teams. Read when the scene is built. */
  shirtNumbers: SavedNumbers;
  /** Looks saved with the players of both teams. Read when the scene is built. */
  playerLooks: SavedPlayerLooks;
}

/** Loads the ballpark and players, and rebuilds them when quality or time of day changes. */
export const useBroadcastScene = (options: Options): SceneStatus => {
  const { canvas, settings, timeOfDay, looks, identity, reducedMotion, laundry } = options;
  const { attendance, leadsTo, seasonGameId } = useGamePlace();
  const preview = typeof __WEBGPU_TV_PREVIEW__ !== "undefined" && __WEBGPU_TV_PREVIEW__;
  const trial = preview && leadsTo === "home" && !seasonGameId && settings.watching === "tv";
  const [fallback, setFallback] = React.useState(false);
  // Stay on the supported path after loss, including across quality changes.
  const gpu =
    trial && !fallback && window.isSecureContext && !!("gpu" in navigator && navigator.gpu);
  const state = React.useRef(options.state);
  state.current = options.state;
  const shirtNumbers = React.useRef(options.shirtNumbers);
  shirtNumbers.current = options.shirtNumbers;
  const playerLooks = React.useRef(options.playerLooks);
  playerLooks.current = options.playerLooks;
  const { quality } = settings;
  const pictured = settings.watching !== "radio";
  const [status, setStatus] = React.useState<SceneStatus>(
    pictured ? { phase: "loading", progress: 0 } : { phase: "sound" },
  );
  const looksKey = JSON.stringify(looks);
  const reduced = React.useRef(reducedMotion);
  reduced.current = reducedMotion;

  React.useEffect(() => {
    if (!pictured) {
      setStatus({ phase: "sound" });
      return;
    }
    const host = canvas.current;
    if (!host) return;
    const abort = new AbortController();
    let scene: BroadcastScene | null = null;
    // A canvas keeps its first context for life, so every scene gets a fresh one.
    const surface = document.createElement("canvas");
    surface.setAttribute("aria-hidden", "true");
    surface.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    host.replaceWith(surface);
    const restore = () => surface.replaceWith(host);
    setStatus({ phase: "loading", progress: 0 });
    let failed = false;
    const recover = () => {
      if (abort.signal.aborted || failed) return;
      failed = true;
      abort.abort();
      // Recreate only the picture. The Director and game gate outlive this effect.
      setStatus({ phase: "loading", progress: 0 });
      setFallback(true);
    };
    const fail = (error: unknown) => {
      // Losing the graphics while loading also ends the loading.
      if (abort.signal.aborted || failed) return;
      failed = true;
      appLog.error("[broadcast] 3D view unavailable:", error);
      visitFailed(failureReason(error));
      setStatus({ phase: "failed", reason: whyFailed(error) });
    };
    const open = async () => {
      const { BroadcastScene, createBallpark, loadCharacterLibrary } = await pictureCode();
      abort.signal.throwIfAborted();
      const game = state.current();
      const shirts = new Shirts(shirtNumbers.current);
      const looks = JSON.parse(looksKey) as [TeamLook, TeamLook];
      for (const side of [0, 1] as const) looks[side].fanShirts = shirts.fanShirts(game, side);
      const options = {
        canvas: surface,
        quality: quality === "auto" ? autoQuality() : quality,
        adaptive: quality === "auto",
        timeOfDay,
        looks,
        identity,
        attendance,
        rosters: rostersOf(game, playerLooks.current),
        baseUrl: import.meta.env.BASE_URL,
        reducedMotion: reduced.current,
        laundry,
        shirtNumbers: shirtNumbers.current,
        playerLooks: playerLooks.current,
        signal: abort.signal,
        onProgress: (progress: number) =>
          !abort.signal.aborted && setStatus({ phase: "loading", progress }),
        onContextLost: () => fail(new GraphicsLost("WebGL context lost")),
      };
      if (typeof __WEBGPU_TV_PREVIEW__ !== "undefined" && __WEBGPU_TV_PREVIEW__ && gpu) {
        const { openPreview } = await import("../renderer/previewTV");
        const native = await openPreview(options, recover);
        if (abort.signal.aborted) {
          native.dispose();
          abort.signal.throwIfAborted();
        }
        return BroadcastScene.create(options, {
          createBallpark,
          loadCharacterLibrary,
          preview: native,
        });
      }
      return BroadcastScene.create(options, { createBallpark, loadCharacterLibrary });
    };
    const watchdog = gpu ? window.setTimeout(recover, 45_000) : undefined;
    open().then(
      (created) => {
        window.clearTimeout(watchdog);
        if (abort.signal.aborted) {
          created.dispose();
          return;
        }
        scene = created;
        // GPU readiness includes a submitted rehearsal with the live park and cast.
        const backend = gpu ? "WebGPU · simplified TV" : trial ? "WebGL 2 · fallback" : "WebGL 2";
        setStatus({
          phase: "ready",
          scene: created,
          canvas: surface,
          ...(preview && { backend, recover: gpu ? recover : undefined }),
        });
      },
      (error: unknown) => {
        window.clearTimeout(watchdog);
        if (gpu) recover();
        else fail(error);
      },
    );
    return () => {
      window.clearTimeout(watchdog);
      abort.abort();
      scene?.dispose();
      restore();
    };
  }, [
    canvas,
    pictured,
    quality,
    timeOfDay,
    looksKey,
    identity,
    attendance,
    laundry,
    gpu,
    trial,
    preview,
  ]);

  React.useEffect(() => {
    if (status.phase === "ready") status.scene.setReducedMotion(reducedMotion);
  }, [status, reducedMotion]);

  return status;
};

interface LoopOptions {
  director: Director;
  status: SceneStatus;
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
    const { scene } = status;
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
      try {
        scene.render(shown, camera, still ? 0 : Math.min(elapsed, 0.1), elapsed + unseen);
      } catch (error) {
        if (!status.recover) throw error;
        status.recover();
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
    return () => {
      overdue.current = () => {};
      cancelAnimationFrame(frame);
      window.clearInterval(hidden);
      document.removeEventListener("visibilitychange", onVisibility);
    };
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
