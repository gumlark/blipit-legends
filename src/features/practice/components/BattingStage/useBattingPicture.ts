import * as React from "react";

import type { SceneStatus } from "@blipit/broadcast/hooks/useBroadcastScene";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import { zoneBox } from "@blipit/scene3d/field/strikeZone";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";

import type { BattingRound } from "../../utils/battingRound";
import { battingView, lookAfter, standsOf } from "../../utils/battingView";

/** Longer than this between two pictures and the pitch waited for the device. */
const LONGEST_FRAME = 0.1;
/** Share of the way that the camera turns after a hit ball in a second. */
const FOLLOWS = 3;
/** Seconds on which the result stays up before the next pitch. */
const BETWEEN = 0.5;

interface Options {
  status: SceneStatus;
  round: BattingRound;
  paused: boolean;
  zone: React.RefObject<HTMLElement | null>;
  onNext: () => void;
  onSeen: (seconds: number) => void;
  onHeard: (script: PlayScript, heard: { from: number; to: number; plate: number }) => void;
}

const batterOf = (script: PlayScript) => script.actors.find(({ role }) => role === "batter")!;

/** Draws the pitches. Returns the moment of the last picture, for taps to be counted from. */
export const useBattingPicture = (options: Options) => {
  const { status, round } = options;
  const latest = React.useRef(options);
  latest.current = options;
  const drawnAt = React.useRef(0);

  React.useEffect(() => {
    if (status.phase !== "ready") return;
    const { scene, canvas } = status;
    if (import.meta.env.DEV) Object.assign(window, { practiceDebug: round });
    let frame = 0;
    let last = performance.now();
    let rest = 0;
    let looking: ReturnType<typeof battingView> | null = null;

    const placeZone = (script: PlayScript) => {
      const box = latest.current.zone.current;
      if (!box) return;
      const { left, right, top, bottom, z } = zoneBox(batterOf(script).physique.height);
      const [x0, y0] = scene.whereIs([left, top, z]);
      const [x1, y1] = scene.whereIs([right, bottom, z]);
      const { clientWidth: width, clientHeight: height } = canvas;
      box.style.transform = `translate(${x0 * width}px, ${y0 * height}px)`;
      box.style.width = `${(x1 - x0) * width}px`;
      box.style.height = `${(y1 - y0) * height}px`;
      box.style.visibility = round.hitAt !== null && round.time > round.hitAt ? "hidden" : "";
    };

    const viewNow = (script: PlayScript, seconds: number) => {
      const shape = canvas.clientWidth / Math.max(1, canvas.clientHeight);
      const still = battingView(shape, standsOf(script));
      const { hitAt, time } = round;
      const ball = hitAt !== null && time > hitAt ? sampleBall(script, time) : null;
      if (!ball) return (looking = still);
      const share = 1 - Math.exp(-FOLLOWS * seconds);
      return (looking = lookAfter(looking ?? still, { ball, share }));
    };

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const seconds = Math.min(LONGEST_FRAME, Math.max(0, (now - last) / 1000));
      last = now;
      if (document.hidden) return;
      const { paused, onNext, onSeen, onHeard } = latest.current;
      const building = scene.prepare(round.picture.script);
      const waits = paused || building;
      if (!paused) onSeen(seconds);
      if (!waits) {
        const from = round.time;
        round.advance(seconds);
        onHeard(round.picture.script, { from, to: round.time, plate: round.picture.plate });
        rest = round.isOver ? rest + seconds : 0;
        if (rest > BETWEEN) {
          rest = 0;
          round.next();
          onNext();
        }
      }
      drawnAt.current = now;
      const { script } = round.picture;
      const { time, rate } = round;
      const view = viewNow(script, waits ? 0 : seconds);
      if (!paused && !scene.manualLow) scene.measure(seconds, true);
      scene.render({ script, time, replaying: false, rate, view }, "auto", waits ? 0 : seconds);
      placeZone(script);
    };
    const fit = () => scene.resize(canvas.clientWidth, canvas.clientHeight);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(canvas);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [status, round]);

  return drawnAt;
};
