import * as React from "react";

import type { TimeOfDay } from "@blipit/league";
import { loadRealSwings } from "@blipit/scene3d/motion";
import type { TeamLook } from "@blipit/scene3d/renderer/types";
import { useGamePlace } from "@feat/gameplay/context/gamePlace";
import type { State } from "@feat/gameplay/context/index";
import { appLog } from "@shared/utils/logger";

import {
  type FailureCause,
  type FailureReason,
  type RecoveryReason,
  type Renderer,
  track,
} from "../analytics/events";
import { visitDraws, visitFailed } from "../analytics/visit";
import type { BroadcastSettings } from "../components/settings";
import type { Director } from "../director/Director";
import {
  failureCause,
  failureReason,
  GraphicsLost,
  NeverCame,
  whyFailed,
} from "../downloadProblem";
import { isTouch } from "../isTouch";
import { fetchCode } from "../offline/fetchCode";
import type { BroadcastScene } from "../renderer/scene/BroadcastScene";
import type { Laundry } from "../renderer/scene/dirt";
import { rostersOf } from "../renderer/scene/rosters";
import { type SavedNumbers, Shirts } from "../renderer/scene/shirts";
import type { SavedPlayerLooks } from "../timeline/physique";
import { FrameBudget } from "./frameBudget";
import { FrameRate } from "./frameRate";
import { lighterThan, type OpenPicture, pictureOpens } from "./pageDeaths";
import { PictureTrial } from "./pictureLevel";
import { isExhibitionTV } from "./rendererEligibility";
import { WebGPUPacing } from "./webgpuPacing";
import { offersWebGPU, useWebGPUTrial } from "./webgpuTrial";

export type SceneStatus =
  /** Radio: there is no picture, and nothing for one is downloaded. */
  | { phase: "sound" }
  | { phase: "loading"; progress: number }
  | {
      phase: "ready";
      scene: BroadcastScene;
      canvas: HTMLCanvasElement;
      signal?: AbortSignal;
      renderer?: Renderer;
      /** False only while validating the first draw against the new canvas. */
      live?: boolean;
      recover?: (error: unknown) => void;
      pacing?: WebGPUPacing;
      frameRate?: FrameRate;
    }
  | {
      phase: "failed";
      reason: string;
      cause?: FailureReason;
      /** More about the cause, for the reports. */
      detail?: FailureCause;
      needsUpdate?: boolean;
    };

/** The picture's code is on the page, so nothing needs to be fetched for it any more. */
let arrived = false;
const pictureCode = async (pitchingOnly: boolean) => {
  if (!arrived) await fetchCode({ picture: true });
  // Full swings swung by forces (story 18.68) come with the picture. Without them, as when their
  // file can't be fetched, the recorded swing is drawn.
  const [code] = await Promise.all([
    import("../renderer/stadium"),
    pitchingOnly ? undefined : loadRealSwings().catch(() => {}),
  ]);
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
  /** Another number starts a picture that failed again. The canvas must still be on the page. */
  attempt?: number;
  /** Pitching practice never needs a swing, even with a batter in the box. */
  pitchingOnly?: boolean;
}

/**
 * How long a phone may go without getting any further once nothing is left to download. An iPhone
 * was seen waiting for Ultra without end.
 */
const STUCK_MS = 60_000;
/** While downloading: one big file on a poor connection takes its time. */
const STALLED_MS = 5 * 60_000;

/** Loads the ballpark and players, and rebuilds them when quality or time of day changes. */
export const useBroadcastScene = (options: Options): SceneStatus => {
  const { canvas, settings, timeOfDay, looks, identity, reducedMotion, laundry } = options;
  const { attempt = 0, pitchingOnly = false } = options;
  const { attendance, seasonGameId, leadsTo } = useGamePlace();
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
  // Batting practice uses the default home context. League games always use GL.
  const [fallback, setFallback] = React.useState(false);
  const requested = useWebGPUTrial();
  React.useEffect(() => {
    if (!requested) setFallback(false);
  }, [requested]);
  const eligible = isExhibitionTV(settings.watching, leadsTo, seasonGameId);
  const compare = React.useRef(eligible);
  compare.current = eligible;
  const gpu = requested && !fallback && eligible && offersWebGPU();
  const [status, setStatus] = React.useState<SceneStatus>(
    pictured ? { phase: "loading", progress: 0 } : { phase: "sound" },
  );
  const looksKey = JSON.stringify(looks);
  const gaveUp = React.useRef(false);
  const lastAttempt = React.useRef(attempt);
  const picture = React.useRef<OpenPicture | null>(null);
  /** Frees the scene's memory. */
  const letGo = React.useRef(() => {});
  const reduced = React.useRef(reducedMotion);
  reduced.current = reducedMotion;

  React.useEffect(() => {
    if (!pictured) {
      gaveUp.current = false;
      setStatus({ phase: "sound" });
      return;
    }
    if (lastAttempt.current !== attempt) gaveUp.current = false;
    lastAttempt.current = attempt;
    const host = canvas.current;
    // The lighter settings for next time must not load a picture on the way out of this one.
    if (!host || gaveUp.current) return;
    const abort = new AbortController();
    let scene: BroadcastScene | null = null;
    letGo.current = () => {
      scene?.dispose();
      scene = null;
    };
    const trial = new PictureTrial(quality, attempt > 0);
    const open3D = pictureOpens(trial.level, scale.current);
    picture.current = open3D;
    visitDraws(open3D.drawn);
    // A canvas keeps its first context for life, so every scene gets a fresh one.
    const surface = document.createElement("canvas");
    surface.setAttribute("aria-hidden", "true");
    surface.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    host.replaceWith(surface);
    const restore = () => surface.replaceWith(host);
    setStatus({ phase: "loading", progress: 0 });
    let failed = false;
    let openingNative = false;
    // The effect teardown restores React's host before the next effect allocates a fresh GL surface.
    const recover = (error: unknown, reason: RecoveryReason = "frame") => {
      if (abort.signal.aborted) return;
      appLog.warn("[broadcast] WebGPU failed, switching to WebGL 2", error);
      abort.abort();
      stopWaiting();
      track("broadcast_renderer", { action: "fallback", renderer: "webgpu", reason });
      setStatus({ phase: "loading", progress: 0 });
      setFallback(true);
    };
    let stuck: number | undefined;
    let downloading = true;
    const stopWaiting = () => {
      window.clearTimeout(stuck);
      document.removeEventListener("visibilitychange", wait);
    };
    /** Starts over with every step the loading takes, and when the viewer comes back to it. */
    const wait = () => {
      window.clearTimeout(stuck);
      // Nothing loads on a page nobody sees.
      if ((!gpu && !isTouch()) || document.hidden) return;
      const giveUp = () =>
        fail(new NeverCame(downloading ? "downloading" : "drawing"), !downloading);
      stuck = window.setTimeout(giveUp, downloading ? STALLED_MS : STUCK_MS);
    };
    const fail = (error: unknown, tooHeavy = false) => {
      // Losing the graphics while loading also ends the loading.
      if (abort.signal.aborted || failed) return;
      if (openingNative) return recover(error, error instanceof NeverCame ? "timeout" : "startup");
      failed = gaveUp.current = true;
      stopWaiting();
      open3D.end();
      appLog.error("[broadcast] 3D view unavailable:", error);
      trial.end();
      // Before anybody shows a page without the picture: React can only take away its own canvas.
      restore();
      const code = failureReason(error);
      setStatus({
        phase: "failed",
        reason: whyFailed(error, tooHeavy && lighterThan(open3D.drawn)),
        cause: code,
        detail: failureCause(error),
        needsUpdate: code === "old_version",
      });
    };
    const open = async () => {
      const { BroadcastScene, createBallpark, loadCharacterLibrary } =
        await pictureCode(pitchingOnly);
      abort.signal.throwIfAborted();
      if (failed) throw new NeverCame("downloading");
      const game = state.current();
      const shirts = new Shirts(shirtNumbers.current);
      const looks = JSON.parse(looksKey) as [TeamLook, TeamLook];
      for (const side of [0, 1] as const) looks[side].fanShirts = shirts.fanShirts(game, side);
      const options = {
        canvas: surface,
        quality: trial.level,
        adaptive: quality === "auto",
        trial: gpu ? undefined : trial,
        renderScale: scale.current,
        timeOfDay,
        looks,
        identity,
        attendance,
        weather: game.weather,
        rosters: rostersOf(game, playerLooks.current),
        baseUrl: import.meta.env.BASE_URL,
        reducedMotion: reduced.current,
        laundry,
        shirtNumbers: shirtNumbers.current,
        playerLooks: playerLooks.current,
        signal: abort.signal,
        onProgress: (progress: number, still: boolean) => {
          if (abort.signal.aborted || failed) return;
          downloading = still;
          open3D.update({ loaded: Math.round(progress * 100) });
          wait();
          setStatus({ phase: "loading", progress });
        },
        onContextLost: () => {
          const tooHeavy = !abort.signal.aborted && trial.lost();
          fail(new GraphicsLost("WebGL context lost"), tooHeavy);
        },
      };
      const parts = { createBallpark, loadCharacterLibrary };
      if (gpu) {
        openingNative = true;
        downloading = false;
        wait();
        const { openPreview } = await import("../renderer/previewTV");
        const preview = await openPreview(options, recover, () => {
          if (abort.signal.aborted) return;
          open3D.update({ stage: "playing", loaded: 100 });
          track("broadcast_renderer", { action: "ready", renderer: "webgpu" });
          setStatus((current) =>
            current.phase === "ready" && current.canvas === surface
              ? { ...current, live: true }
              : current,
          );
        });
        if (abort.signal.aborted) {
          preview.dispose();
          abort.signal.throwIfAborted();
        }
        return BroadcastScene.create(options, parts, preview);
      }
      return BroadcastScene.create(options, parts);
    };
    document.addEventListener("visibilitychange", wait);
    wait();
    open().then(
      (created) => {
        stopWaiting();
        if (abort.signal.aborted || failed) {
          created.dispose();
          return;
        }
        scene = created;
        if (!gpu) {
          if (compare.current) track("broadcast_renderer", { action: "ready", renderer: "webgl" });
          open3D.update({ stage: "playing", loaded: 100 });
        }
        setStatus({
          phase: "ready",
          scene: created,
          canvas: surface,
          signal: abort.signal,
          renderer: gpu ? "webgpu" : "webgl",
          live: !gpu,
          recover: gpu ? recover : undefined,
          pacing: gpu ? new WebGPUPacing() : undefined,
          frameRate: new FrameRate(),
        });
      },
      (error) => fail(error),
    );
    return () => {
      abort.abort();
      trial.end();
      stopWaiting();
      open3D.end();
      letGo.current();
      restore();
    };
  }, [
    canvas,
    pictured,
    gpu,
    quality,
    timeOfDay,
    looksKey,
    identity,
    attendance,
    laundry,
    attempt,
    pitchingOnly,
  ]);

  // A lost picture may wait in the background for long. By now nobody uses its scene any more.
  React.useEffect(() => {
    if (status.phase === "failed") letGo.current();
  }, [status]);

  React.useEffect(() => {
    if (status.phase === "ready") status.scene.setReducedMotion(reducedMotion);
  }, [status, reducedMotion]);

  React.useEffect(() => {
    if (status.phase !== "ready") return;
    const { scene } = status;
    let display: MediaQueryList | undefined;
    const refresh = () => {
      if (status.signal?.aborted) return;
      try {
        scene.setResolution(renderScale);
      } catch (error) {
        if (!status.recover) throw error;
        return status.recover(error);
      }
      picture.current?.update({ resolution: renderScale });
      display?.removeEventListener("change", refresh);
      display = window.matchMedia?.(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      display?.addEventListener("change", refresh);
    };
    refresh();
    return () => display?.removeEventListener("change", refresh);
  }, [status, renderScale]);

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
  /** The game can be seen for the first time in this scene. */
  onFirstPicture?: () => void;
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
  const { onFieldFrame, onFirstPicture } = options;
  const latest = React.useRef({ camera, onFrame, onFieldFrame, onFirstPicture, floating });
  latest.current = { camera, onFrame, onFieldFrame, onFirstPicture, floating };
  const overdue = React.useRef<() => void>(() => {});

  // Timers instead of animation frames, which stop as soon as a phone looks at something else.
  React.useEffect(() => {
    if (status.phase !== "sound") return;
    let last = performance.now();
    const tick = (draw: boolean) => {
      const now = performance.now();
      director.advance((now - last) / 1000);
      last = now;
      // The floating window shows the field too, and that is seen with the page hidden.
      if (draw ? !document.hidden : document.hidden && latest.current.floating)
        latest.current.onFieldFrame?.();
    };
    // The worker keeps audio current in the background. Only the page timer paints the page.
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
    // Submit the frozen park once. No tick source may advance the play until
    // validation and queue completion hand us a live scene with a fresh clock.
    if (status.live === false) {
      let submitted = false;
      const submit = () => {
        if (submitted || signal?.aborted) return;
        submitted = true;
        try {
          const frozen = director.frame();
          if (frozen && !frozen.replaying) scene.prepare(frozen.script);
          scene.render(frozen, latest.current.camera, 0, 0);
        } catch (error) {
          if (!status.recover) throw error;
          status.recover(error);
        }
      };
      const first = requestAnimationFrame(submit);
      overdue.current = () => {
        if (latest.current.floating) submit();
      };
      return () => {
        submitted = true;
        overdue.current = () => {};
        cancelAnimationFrame(first);
      };
    }
    let stopped = false;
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
    let pictured = false;
    const opened = last;
    const show = (timestamp: number, onTime: boolean) => {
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
        status.frameRate?.sample(now, false);
        status.pacing?.sample(now, false);
        elapsed = 0;
        return;
      }
      // Deliberate pauses, caps, background and floating frames say nothing about the device.
      if (!document.hidden && !floating && !still && !scene.manualLow)
        scene.measure(seconds, onTime);
      scene.render(shown, camera, still ? 0 : Math.min(elapsed, 0.1), elapsed + unseen);
      // Keep visible setup delays in the local readout, even when pacing ignores them.
      const drawn = performance.now();
      const active = pictured && !still && !floating && !document.hidden;
      status.frameRate?.sample(drawn, active);
      status.pacing?.sample(
        drawn,
        active && !building && status.canvas.dataset.webgpuFrame === "complete",
      );
      elapsed = unseen = 0;
      latest.current.onFrame?.(scene);
      if (pictured) return;
      // Only while the game waits too. Later in a play, drawing builds whoever is in view, and
      // the game must not run on unseen.
      const waiting = building && (shown?.elapsed ?? 0) < scene.settingUp;
      if (waiting && now - opened < LONGEST_WAIT * 1000) return;
      pictured = true;
      latest.current.onFirstPicture?.();
    };
    const draw = (timestamp = performance.now(), onTime = false) => {
      try {
        show(timestamp, onTime);
        // A skipped picture is still a clock tick. Don't let the worker tick it again.
        visited = performance.now();
      } catch (error) {
        budget.reset();
        if (status.recover) return status.recover(error);
        if (!broken) visitFailed(failureReason(error), failureCause(error));
        broken = true;
        throw error;
      }
    };
    const loop = (timestamp: number) => {
      if (stopped) return;
      frame = requestAnimationFrame(loop);
      if (!document.hidden || latest.current.floating) draw(timestamp, true);
    };
    frame = requestAnimationFrame(loop);
    overdue.current = () => {
      if (stopped) return;
      if (document.hidden && !latest.current.floating) {
        advance();
        return;
      }
      const wait = document.hidden ? BACKGROUND_GAP_MS : FRAME_OVERDUE_MS;
      if (performance.now() - visited >= wait) draw();
    };
    const hidden = window.setInterval(() => {
      if (stopped || !document.hidden) return;
      const seconds = advance();
      if (!director.snapshot().paused) unseen += seconds;
    }, HIDDEN_TICK_MS);
    // Even that timer slows down or stops in the background. The game waited meanwhile, so the
    // time away must not be made up for on return.
    const onVisibility = () => {
      budget.reset();
      status.frameRate?.sample(performance.now(), false);
      status.pacing?.sample(performance.now(), false);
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
    signal?.addEventListener("abort", stop);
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
