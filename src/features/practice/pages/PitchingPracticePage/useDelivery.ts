import * as React from "react";

import { useBroadcastSettings } from "@blipit/broadcast/components/settings";
import { autoQuality } from "@blipit/broadcast/hooks/pictureLevel";
import { useLastingScene } from "@blipit/broadcast/hooks/useLastingScene";
import { Laundry } from "@blipit/broadcast/renderer/scene/dirt";
import { type SavedLooks, teamLooks } from "@blipit/broadcast/renderer/scene/teamLooks";
import type { PracticeGame, PracticePitch } from "@feat/gameplay/engineAdapter/practice";

import { delivery, framing } from "./delivery";
import { useBullpenSound } from "./useBullpenSound";

const lead = (ms: number) => Math.max(0.12, 1.48 - (1.36 * ms) / 850);
interface Throwing {
  play: ReturnType<typeof delivery>;
  time: number;
  rate: number;
  done: () => void;
}

export function useDelivery({
  game,
  saved,
  hitter,
  height,
  reduce,
  paused = false,
}: {
  game: PracticeGame;
  saved: SavedLooks;
  hitter: boolean;
  height: number;
  reduce: boolean;
  paused?: boolean;
}) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const [picture] = useBroadcastSettings();
  const reducedMotion = reduce || picture.motion === "reduce";
  const [laundry] = React.useState(() => new Laundry());
  const looks = React.useMemo(() => teamLooks(game.view, saved), [game, saved]);
  const players = React.useMemo(
    () => Object.fromEntries(Object.entries(saved).map(([id, look]) => [id, look.players])),
    [saved],
  );
  const { status, tryAgain } = useLastingScene({
    canvas,
    looks,
    settings: React.useMemo(() => ({ ...picture, watching: "tv" as const }), [picture]),
    timeOfDay: "day",
    identity: game.view.teams.join("/"),
    state: () => game.view,
    reducedMotion,
    laundry,
    shirtNumbers: Object.fromEntries(Object.entries(saved).map(([id, l]) => [id, l.numbers])),
    playerLooks: players,
  });
  const camera = React.useMemo(() => framing(height), [height]);
  const audio = useBullpenSound(game.view.teams.join("/"), paused);
  const setting = React.useRef<number | null>(null);
  const active = React.useRef<Throwing | null>(null);
  // The scene can reload while a paused throw still owns its completion callback.
  const [pending, setPending] = React.useState(false);
  const [phase, setPhase] = React.useState<"loading" | "ready" | "windup" | "flight" | "failed">(
    "loading",
  );
  const scene = status.phase === "ready" ? status.scene : null;
  const [attempt, retry] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    if (paused || !scene || status.phase !== "ready") return;
    const { canvas: surface, frameRate } = status;
    const resetRate = () => frameRate?.sample(performance.now(), false);
    let frame = 0,
      last = performance.now(),
      dirty = true;
    const resize = () => {
      scene.resize(surface.clientWidth, surface.clientHeight);
      dirty = true;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    resize();
    let idle: ReturnType<typeof delivery>;
    let lastIdle = 0;
    const paint = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const current = active.current;
      const held = setting.current;
      const resting = !current && held === null;
      if (
        !document.hidden &&
        surface.clientHeight &&
        surface.clientWidth &&
        (current || dirty || (!reducedMotion && (!resting || now - lastIdle >= 100)))
      ) {
        try {
          if (!idle) {
            idle = delivery(game.pitch(0, { kind: game.kinds[0]!, target: { x: 0, y: 0 } }), {
              saved: players,
              hitter,
            });
            audio.current?.prepareSounds(idle.script.cues);
          }
          const { script, release, end } = current?.play ?? idle;
          if (!scene.prepare(script)) {
            // Settle just before release while the player holds. Stay on the same camera throughout.
            const before =
              held === null
                ? 1.49 + (reducedMotion ? 0 : Math.sin(now / 660) * 0.09)
                : lead(now - held);
            const step = current && current.time < release ? current.rate : 1;
            const time = current
              ? Math.min(step > 1 ? release : end, current.time + dt * step)
              : Math.max(0, release - before);
            const windup = !!current && time < release;
            const view = camera.view(surface);
            if (resting) lastIdle = now;
            if (current && !scene.manualLow) scene.measure(dt, true);
            scene.render({ script, time, replaying: false, rate: 1, view }, "auto", dt);
            frameRate?.sample(performance.now(), true);
            dirty = false;
            if (current) {
              for (const cue of script.cues) {
                if (cue.kind === "sound" && cue.t > current.time && cue.t <= time)
                  audio.current?.playSound(cue.sound, cue.at, cue.gain, cue.seconds, cue.touch);
              }
              current.time = time;
              if (time >= end) {
                active.current = null;
                setPending(false);
                dirty = true;
                current.done();
                setPhase("ready");
              } else setPhase(windup ? "windup" : "flight");
            } else setPhase("ready");
          }
        } catch {
          setPhase("failed");
          return;
        }
      }
      frame = requestAnimationFrame(paint);
    };
    document.addEventListener("visibilitychange", resetRate);
    frame = requestAnimationFrame(paint);
    return () => {
      document.removeEventListener("visibilitychange", resetRate);
      resetRate();
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [game, players, hitter, camera, reducedMotion, scene, attempt, status, audio, paused]);

  const cancel = React.useCallback(() => {
    setting.current = null;
  }, []);
  function set() {
    setting.current = performance.now();
  }
  const cue = React.useCallback(() => {
    audio.current?.playSound("ball_knock", [0, 1, 0], 0.85);
  }, [audio]);
  function play(pitch: PracticePitch, done: () => void) {
    const motion = delivery(pitch, { saved: players, hitter });
    const since = setting.current;
    setting.current = null;
    const remaining = since === null ? 1.3 : lead(performance.now() - since);
    active.current = {
      play: motion,
      rate: reducedMotion ? 1 : Math.max(1, Math.min(motion.release, remaining) / 0.24),
      time: Math.max(0, motion.release - (reducedMotion ? 0.03 : remaining)),
      done,
    };
    setPending(true);
    setPhase(reducedMotion ? "flight" : "windup");
  }
  return {
    canvas,
    ratio: camera.ratio,
    counter:
      picture.showFps &&
      phase !== "failed" &&
      phase !== "loading" &&
      status.phase === "ready" &&
      status.live !== false &&
      status.renderer &&
      status.frameRate
        ? { rate: status.frameRate, renderer: status.renderer }
        : undefined,
    pending,
    picture:
      paused && scene
        ? {
            autoLevel: picture.quality === "auto" ? scene.stats().quality : autoQuality(),
            size: () => scene.drawingSize(),
          }
        : undefined,
    play,
    set,
    cancel,
    cue,
    reducedMotion,
    phase: status.phase === "ready" ? phase : status.phase,
    progress: status.phase === "loading" ? status.progress : 1,
    again: () => {
      setPhase("loading");
      if (status.phase === "failed") tryAgain();
      else retry();
    },
  };
}
