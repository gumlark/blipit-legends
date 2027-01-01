import * as React from "react";

import { useBroadcastSettings } from "@blipit/broadcast/components/settings";
import { useLastingScene } from "@blipit/broadcast/hooks/useLastingScene";
import { Laundry } from "@blipit/broadcast/renderer/scene/dirt";
import { type SavedLooks, teamLooks } from "@blipit/broadcast/renderer/scene/teamLooks";
import type { PracticeGame, PracticePitch } from "@feat/gameplay/engineAdapter/practice";

import { delivery, framing } from "./delivery";

interface Throwing {
  play: ReturnType<typeof delivery>;
  time: number;
  done: () => void;
}

export function useDelivery({
  game,
  saved,
  hitter,
  height,
  reduce,
}: {
  game: PracticeGame;
  saved: SavedLooks;
  hitter: boolean;
  height: number;
  reduce: boolean;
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
  const active = React.useRef<Throwing | null>(null);
  const [phase, setPhase] = React.useState<"loading" | "ready" | "windup" | "flight" | "failed">(
    "loading",
  );
  const scene = status.phase === "ready" ? status.scene : null;
  const [attempt, retry] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    const surface = status.phase === "ready" ? status.canvas : null;
    if (!scene || !surface) return;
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
    const paint = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const current = active.current;
      if (!document.hidden && surface.clientHeight && surface.clientWidth && (current || dirty)) {
        try {
          idle ??= delivery(game.pitch(0, { kind: game.kinds[0]!, target: { x: 0, y: 0 } }), {
            saved: players,
            hitter,
          });
          const { script, release, end } = current?.play ?? idle;
          if (!scene.prepare(script)) {
            const time = current ? Math.min(end, current.time + dt) : 0;
            const windup = !reducedMotion && !!current && time < release;
            const view = camera.view(surface, windup);
            if (current && !scene.manualLow) scene.measure(dt, true);
            scene.render({ script, time, replaying: false, rate: 1, view }, "auto", dt);
            dirty = false;
            if (current) {
              current.time = time;
              if (time >= end) {
                active.current = null;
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
    frame = requestAnimationFrame(paint);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [game, players, hitter, camera, reducedMotion, scene, attempt, status]);

  function play(pitch: PracticePitch, done: () => void) {
    const motion = delivery(pitch, { saved: players, hitter });
    active.current = {
      play: motion,
      time: Math.max(0, motion.release - (reducedMotion ? 0 : 1.6)),
      done,
    };
    setPhase(reducedMotion ? "flight" : "windup");
  }
  return {
    canvas,
    ratio: camera.ratio,
    play,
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
