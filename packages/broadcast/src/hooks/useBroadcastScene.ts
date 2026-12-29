import * as React from "react";

import type { TimeOfDay } from "@blipit/league";
import type { QualityLevel, TeamLook } from "@blipit/scene3d/renderer/types";
import { useGamePlace } from "@feat/gameplay/context/gamePlace";
import type { State } from "@feat/gameplay/context/index";
import { appLog } from "@shared/utils/logger";

import { visitFailed } from "../analytics/visit";
import type { BroadcastSettings } from "../components/settings";
import { failureReason, GraphicsLost, whyFailed } from "../downloadProblem";
import { fetchCode } from "../offline/fetchCode";
import type { BroadcastScene } from "../renderer/scene/BroadcastScene";
import type { Laundry } from "../renderer/scene/dirt";
import { rostersOf } from "../renderer/scene/rosters";
import { type SavedNumbers, Shirts } from "../renderer/scene/shirts";
import type { SavedPlayerLooks } from "../timeline/physique";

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
      signal?: AbortSignal;
      recover?: (error: unknown) => void;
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
  const { quality, renderScale } = settings;
  const scale = React.useRef(renderScale);
  scale.current = renderScale;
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
    const recover = (reason: unknown) => {
      if (abort.signal.aborted || failed) return;
      failed = true;
      appLog.error("[broadcast] WebGPU unavailable, restoring WebGL 2:", reason);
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
        renderScale: scale.current,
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
    const watchdog = gpu
      ? window.setTimeout(() => recover("took too long to start"), 45_000)
      : undefined;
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
          ...(preview && { backend }),
          ...(gpu && { recover, signal: abort.signal }),
        });
      },
      (error: unknown) => {
        window.clearTimeout(watchdog);
        if (gpu) recover(error);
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

  React.useEffect(() => {
    if (status.phase !== "ready") return;
    const { scene } = status;
    let display: MediaQueryList | undefined;
    const refresh = () => {
      scene.setResolution(renderScale);
      display?.removeEventListener("change", refresh);
      display = window.matchMedia?.(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      display?.addEventListener("change", refresh);
    };
    refresh();
    return () => display?.removeEventListener("change", refresh);
  }, [status, renderScale]);

  return status;
};

export { useBroadcastLoop } from "./useBroadcastLoop";
