import * as React from "react";

import type { SceneStatus } from "@blipit/broadcast/hooks/useBroadcastScene";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import { zoneBox } from "@blipit/scene3d/field/strikeZone";
import type { ZoneHelp } from "@blipit/scene3d/renderer/ballpark/timingFrame";
import { bucketOf } from "@blipit/scene3d/timeline/bucket";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";

import { type BallBasket, type Knock, loadBasket } from "../../utils/ballBasket";
import type { BattingRound } from "../../utils/battingRound";
import { battingView, comeBack, liftOver, lookAfter, refillView, RETURNS, standsOf } from "../../utils/battingView"; // prettier-ignore
import { bodyOf, coachOf, isFullAt } from "../../utils/bucketCoach";
import { armOf } from "../../utils/livePitch";

/** Longer than this between two pictures and the pitch waited for the device. */
const LONGEST_FRAME = 0.1;
/** Seconds on which the result stays up before the next pitch. */
const BETWEEN = 0.15;

interface Options {
  status: SceneStatus;
  round: BattingRound;
  basket: React.RefObject<BallBasket | null>;
  paused: boolean;
  /** Off for whoever asked their device for less movement. */
  follows: boolean;
  /** Pixels at the bottom that the words about a hit cover. */
  covered: number;
  help: { box: boolean; timing: boolean; isFaint: boolean };
  /** The arm of whoever throws from now on. What came of the last pitch may still be told. */
  onThrower: (arm: "L" | "R") => void;
  onNext: () => void;
  /** Time to stop telling what came of the last pitch. */
  onRead: () => void;
  onSeen: (seconds: number) => void;
  /** Seconds that the first pitch waits for Walt. */
  welcomesFor: () => number;
  /** The balls that knocked on something since the last picture. */
  onKnocks: (knocks: readonly Knock[]) => void;
  onHeard: (script: PlayScript, heard: { from: number; to: number; rate: number }) => void;
}

const batterOf = (script: PlayScript) => script.actors.find(({ role }) => role === "batter")!;

/** Draws the pitches. Returns the moment of the last picture, for taps to be counted from. */
export const useBattingPicture = (options: Options) => {
  const { status, round } = options;
  const latest = React.useRef(options);
  latest.current = options;
  const drawnAt = React.useRef(0);
  const { basket } = options;

  React.useEffect(() => {
    if (status.phase !== "ready") return;
    const { scene, canvas, signal } = status;
    if (signal?.aborted) return;
    if (import.meta.env.DEV) Object.assign(window, { practiceDebug: round });
    const checking = status.live === false;
    if (!checking) round.waitFor(latest.current.welcomesFor());
    let frame = 0;
    let last = performance.now();
    let rest = 0;
    let pictured = false;
    /** Until when what came of the last pitch is still told. */
    let tells = round.number > 1 && round.waiting ? round.time : Infinity;
    let isLoading = false;
    let isStopped = false;
    /** Where the coach has the bucket, and whether all the balls are in it. */
    const bucketNow = () => {
      const { script } = round.picture;
      const coach = coachOf(script);
      const isThere = coach && round.time >= coach.visible[0] && round.time <= coach.visible[1];
      return isThere
        ? {
            pose: bucketOf(coach, round.time),
            isFull: isFullAt(coach, round.time),
            body: bodyOf(coach, round.time),
          }
        : null;
    };
    const drawBasket = (seconds: number) => {
      const { current } = basket;
      const arm = armOf(round.picture.script);
      if (current?.arm === arm) {
        const hadBucket = current.hasBucket;
        const bucket = bucketNow();
        current.carry(bucket?.pose ?? null, bucket?.isFull);
        current.stand(bucket?.body ?? []);
        const isStill = !current.step(seconds) && hadBucket === current.hasBucket;
        if (current.knocks.length) latest.current.onKnocks(current.knocks);
        if (!isStill || drawnFor !== current) scene.fillBasket(current.balls);
        drawnFor = current;
        return;
      }
      if (isLoading) return;
      isLoading = true;
      // The other arm has its basket on the other side, with as many balls as there were. Those that
      // the coach was pouring in are in it too.
      const isPouring = round.isRefilling && bucketNow()?.isFull === false;
      void loadBasket(arm, isPouring ? undefined : current?.left)
        .then((loaded) => {
          if (isStopped) return loaded.dispose();
          current?.dispose();
          basket.current = loaded;
          isLoading = false;
        })
        // The pitcher does without a pile.
        .catch(() => {});
    };
    let drawnFor: BallBasket | null = null;
    let looking: ReturnType<typeof battingView> | null = null;
    /** The camera was on the coach, who brings more balls. */
    let watched = false;
    /** From where the camera is on its way back, and for how long. */
    let returning: { from: ReturnType<typeof battingView>; since: number } | null = null;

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
      const watchesRefill = latest.current.follows && round.isRefilling;
      const still = watchesRefill
        ? refillView(shape, armOf(script))
        : battingView(shape, standsOf(script));
      if (watchesRefill !== watched && looking) returning = { from: looking, since: 0 };
      watched = watchesRefill;
      const { hitAt, time } = round;
      const follows =
        latest.current.follows && hitAt !== null && !round.picture.stop && time > hitAt;
      const ball = follows ? sampleBall(script, time) : null;
      if (!ball && returning) {
        returning.since += seconds;
        const { from, since } = returning;
        if (since >= RETURNS) returning = null;
        return (looking = comeBack(from, still, since));
      }
      if (!ball) return (looking = still);
      const lift = liftOver(latest.current.covered / Math.max(1, canvas.clientHeight));
      return (looking = lookAfter(looking ?? still, { ball, seconds, since: time - hitAt!, lift }));
    };

    const show = (now: number) => {
      const seconds = Math.min(LONGEST_FRAME, Math.max(0, (now - last) / 1000));
      last = now;
      if (document.hidden) return;
      const { paused, onNext, onRead, onSeen, onHeard } = latest.current;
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
          if (looking && latest.current.follows) returning = { from: looking, since: 0 };
          // Whoever is in a hurry has read it.
          const isRead = round.isCutShort;
          round.next();
          latest.current.onThrower(armOf(round.picture.script));
          onNext();
          tells = isRead ? round.time : round.windsUpAt;
          if (round.isRefilling) basket.current?.tidy();
          if (round.isNewBucket) basket.current?.carry(null);
        }
        if (from < round.takes && round.time >= round.takes) basket.current?.take();
        if (round.time >= tells) {
          tells = Infinity;
          onRead();
        }
      }
      drawnAt.current = now;
      drawBasket(waits ? 0 : seconds);
      const { script } = round.picture;
      const { time, rate } = round;
      const { stop } = round.picture;
      scene.pushNet(stop, stop ? time - stop.t : 0);
      scene.helpHitter(helpWith(script), latest.current.follows);
      const view = viewNow(script, waits ? 0 : seconds);
      if (!paused && !scene.manualLow) scene.measure(seconds, true);
      scene.render({ script, time, replaying: false, rate, view }, "auto", waits ? 0 : seconds);
      const drawn = performance.now();
      if (!building) pictured = true;
      status.frameRate?.sample(drawn, pictured && !paused);
      status.pacing?.sample(drawn, !waits && canvas.dataset.webgpuFrame === "complete");
    };
    const resetPacing = () => {
      status.frameRate?.sample(performance.now(), false);
      status.pacing?.sample(performance.now(), false);
    };
    const stop = () => {
      if (isStopped) return;
      isStopped = true;
      signal?.removeEventListener("abort", stop);
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", resetPacing);
      observer.disconnect();
    };
    const fail = (error: unknown) => {
      if (!status.recover) throw error;
      stop();
      status.recover(error);
    };
    const draw = (now: number) => {
      if (isStopped) return;
      try {
        if (checking) {
          const { script } = round.picture;
          scene.prepare(script);
          const view = viewNow(script, 0);
          scene.render(
            { script, time: round.time, rate: round.rate, replaying: false, view },
            "auto",
            0,
          );
          return;
        }
        frame = requestAnimationFrame(draw);
        show(now);
      } catch (error) {
        fail(error);
      }
    };
    const fit = () => {
      if (isStopped) return;
      try {
        scene.resize(canvas.clientWidth, canvas.clientHeight);
      } catch (error) {
        fail(error);
      }
    };
    const observer = new ResizeObserver(fit);
    signal?.addEventListener("abort", stop);
    document.addEventListener("visibilitychange", resetPacing);
    observer.observe(canvas);
    frame = requestAnimationFrame(draw);
    fit();
    return stop;
  }, [status, round, basket]);

  return drawnAt;
};
