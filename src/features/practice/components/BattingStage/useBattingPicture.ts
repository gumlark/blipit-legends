import * as React from "react";

import type { SceneStatus } from "@blipit/broadcast/hooks/useBroadcastScene";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import { zoneBox } from "@blipit/scene3d/field/strikeZone";
import type { ZoneHelp } from "@blipit/scene3d/renderer/ballpark/timingFrame";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";

import type { BattingRound } from "../../utils/battingRound";
import { battingView, lookAfter, standsOf } from "../../utils/battingView";

/** Longer than this between two pictures and the pitch waited for the device. */
const LONGEST_FRAME = 0.1;
/** Seconds on which the result stays up before the next pitch. */
const BETWEEN = 0.15;

interface Options {
  status: SceneStatus;
  round: BattingRound;
  paused: boolean;
  /** Off for whoever asked their device for less movement. */
  follows: boolean;
  help: { box: boolean; timing: boolean; isFaint: boolean };
  onNext: () => void;
  onSeen: (seconds: number) => void;
  onHeard: (script: PlayScript, heard: { from: number; to: number; rate: number }) => void;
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

    const helpWith = (script: PlayScript): ZoneHelp | null => {
      const { box: hasBox, timing, isFaint } = latest.current.help;
      const isStill = !latest.current.follows;
      const { hitAt, time } = round;
      if (hitAt !== null && time > hitAt) return null;
      const { ahead = null, isNow = false } = (timing && round.timing) || {};
      return {
        zone: zoneBox(batterOf(script).physique.height),
        hasBox,
        ahead,
        isNow,
        isFaint,
        isStill,
      };
    };

    const viewNow = (script: PlayScript, seconds: number) => {
      const shape = canvas.clientWidth / Math.max(1, canvas.clientHeight);
      const still = battingView(shape, standsOf(script));
      const { hitAt, time } = round;
      const follows =
        latest.current.follows && hitAt !== null && !round.picture.stop && time > hitAt;
      const ball = follows ? sampleBall(script, time) : null;
      if (!ball) return (looking = still);
      return (looking = lookAfter(looking ?? still, { ball, seconds, since: time - hitAt! }));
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
        onHeard(round.picture.script, { from, to: round.time, rate: round.rate });
        for (const cue of round.picture.script.cues)
          if (cue.kind === "crowd" && cue.t > from && cue.t <= round.time)
            scene.react(cue.reaction, cue.intensity, cue.favors);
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
      const { stop } = round.picture;
      scene.pushNet(stop, stop ? time - stop.t : 0);
      scene.helpHitter(helpWith(script), latest.current.follows);
      const view = viewNow(script, waits ? 0 : seconds);
      if (!paused && !scene.manualLow) scene.measure(seconds, true);
      scene.render({ script, time, replaying: false, rate, view }, "auto", waits ? 0 : seconds);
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
