import * as React from "react";

import { createStadiumAudio } from "@blipit/broadcast/audio";
import type { Lasting, StadiumAudio } from "@blipit/broadcast/audio/types";
import {
  type BoothLine,
  createPracticeWalt,
  type PracticeSwing,
  type PracticeWalt,
  type Told,
} from "@blipit/broadcast/booth/practice";
import { effectiveVolume, useBroadcastSettings } from "@blipit/broadcast/components/settings";
import { isOnTime, thudFromNet } from "@blipit/broadcast/timeline/intoBigNet";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";

import type { Knock } from "../utils/ballBasket";
import { createKnocks } from "../utils/knocksHeard";

/** Seconds by which the hiss may miss the ball before anybody would notice. */
const UNNOTICED = 0.03;
/** Where the bat goes by. */
const PLATE = [0, 0.9, 0] as const;
/** The people who came early to watch: far fewer to be heard than at a game. */
const EARLY_CROWD = 0.3;
/** Feet from which on a ball that stays in the park gets a hand. */
const LONG = 330;

/** How long after the first picture a welcome may still begin, if the first pitch waits for it. */
const STILL_GREETS_MS = 1000;

/** How long the welcome waits for sound to be allowed, for whoever can read it. */
const SOUND_WAITS_MS = 1000;

interface Visit {
  /** Another one every time, so that Walt starts with other words. */
  seed: number;
  /** Whether it goes on with an earlier practice. */
  isBack: boolean;
  /** The picture is there, and the first pitch is about to come. */
  isReady: boolean;
  /** Whether Walt was heard, for the usage reports. */
  onTold?: (told: Told) => void;
}

interface Heard {
  from: number;
  to: number;
  rate: number;
}

/**
 * Pitch, bat and net, as loud as they are in the 3D broadcast, and now and then a word from Walt.
 * No music. `caption` is what Walt is saying, for whoever wants to read it.
 */
export const usePracticeSound = (
  identity: string,
  paused: boolean,
  { seed, isBack, isReady, onTold }: Visit,
) => {
  const audio = React.useRef<StadiumAudio | null>(null);
  const walt = React.useRef<PracticeWalt | null>(null);
  const reports = React.useRef(onTold);
  reports.current = onTold;
  const greets = React.useRef(true);
  const visit = React.useRef({ isBack, readyAt: null as number | null, waits: false });
  React.useEffect(() => {
    if (isReady) visit.current.readyAt ??= performance.now();
  }, [isReady]);
  /** The ball on its way, as it is heard, and when it gets there by the clock on the wall. */
  const coming = React.useRef<{ hiss: Lasting; there: number } | null>(null);
  /** The pitch whose sounds are made already. A swing makes another one of it. */
  const heard = React.useRef<PlayScript | null>(null);
  const knocks = React.useRef(createKnocks());
  const swish = React.useRef<Lasting | null>(null);
  const [settings] = useBroadcastSettings();
  const reads = React.useRef(settings.captions);
  reads.current = settings.captions;
  const [line, setLine] = React.useState<BoothLine | null>(null);
  React.useEffect(() => {
    const created = createStadiumAudio({ identity });
    audio.current = created;
    const talker = createPracticeWalt({
      seed,
      output: () => created.boothInput(),
      onTold: (told) => reports.current?.(told),
      onLine: setLine,
    });
    walt.current = talker;
    const unlock = () => void created.unlock();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    // Sound that only a later tap allows is too late for it.
    const isLate = () => {
      const { readyAt, waits } = visit.current;
      return readyAt !== null && (!waits || performance.now() - readyAt > STILL_GREETS_MS);
    };
    // While the picture loads, or he would talk into the first pitch.
    const greet = () => {
      if (!greets.current || walt.current !== talker) return;
      greets.current = false;
      if (!isLate()) talker.welcome({ isBack: visit.current.isBack, isLate });
    };
    void created.unlock().then(greet);
    // A browser may keep the sound waiting for good. Then his words are still there to read.
    const waiting = setTimeout(() => reads.current && greet(), SOUND_WAITS_MS);
    return () => {
      clearTimeout(waiting);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      audio.current = null;
      walt.current = null;
      talker.dispose();
      setLine(null);
      created.dispose();
    };
  }, [identity, seed]);
  React.useEffect(() => {
    const now = audio.current;
    now?.setVolume("effects", effectiveVolume(settings, "effects"));
    now?.setVolume("crowd", effectiveVolume(settings, "crowd") * EARLY_CROWD);
    const booth = effectiveVolume(settings, "booth");
    now?.setVolume("booth", booth);
    walt.current?.setOn(booth > 0);
    walt.current?.setCaptions(settings.captions);
    for (const channel of ["music", "pa"] as const) now?.setVolume(channel, 0);
    now?.setExcitement(0);
  }, [identity, seed, settings]);
  React.useEffect(() => {
    audio.current?.setPaused(paused);
    walt.current?.setPaused(paused);
  }, [identity, seed, paused]);

  /** Every swing swishes, hit or miss, the moment it is made. */
  const onSwing = React.useCallback(() => {
    swish.current = audio.current?.playSound("bat_miss", PLATE, 1) ?? null;
  }, []);

  /** Plays what is heard between two moments. `rate` is how fast the picture runs. */
  const onHeard = React.useCallback((script: PlayScript, { from, to, rate }: Heard) => {
    const now = performance.now() / 1000;
    // A late swing sets the clock back, to before the crack.
    if (heard.current !== script) audio.current?.prepareSounds(script.cues, Math.min(from, to));
    heard.current = script;
    for (const cue of script.cues) {
      if (cue.kind !== "sound" || cue.t > to || !isOnTime(cue, script)) continue;
      const left = cue.seconds && Math.max(0, cue.t + cue.seconds - to) / rate;
      if (cue.t > from) {
        // The ball stops the bat's rush of air. Over the crack, it made the bat sound hollow.
        if (cue.sound.startsWith("bat_")) swish.current?.lasts(0);
        if (cue.sound.startsWith("bat_")) knocks.current.onBat(now);
        const sound = audio.current?.playSound(cue.sound, cue.at, cue.gain, left, cue.touch);
        if (sound && left) coming.current = { hiss: sound, there: now + left };
      } else if (coming.current && left !== undefined) {
        // A swing or a pause changes when the ball gets there.
        const { hiss, there } = coming.current;
        if (Math.abs(there - now - left) > UNNOTICED) {
          hiss.lasts(left);
          coming.current.there = now + left;
        }
        if (left === 0) coming.current = null;
      }
    }
    // The net itself says when a ball that it let fall comes down.
    const thud = thudFromNet(script, to);
    if (thud?.kind === "sound" && !thudFromNet(script, from))
      audio.current?.playSound(thud.sound, thud.at, thud.gain, undefined, thud.touch);
  }, []);

  /** The balls in the coach's bucket and in the basket. */
  const onKnocks = React.useCallback((met: readonly Knock[]) => {
    const heard = knocks.current.pick(met, performance.now() / 1000);
    if (heard) audio.current?.playSound(heard.sound, heard.at, heard.gain);
  }, []);

  /** What the people make of a hit, once they have seen what came of it. */
  const onLanded = React.useCallback(({ feet, isGone }: { feet: number; isGone: boolean }) => {
    if (isGone) audio.current?.playCrowd("cheer", 0.7, 1);
    else if (feet >= LONG) audio.current?.playCrowd("applause", 0.5, 1);
  }, []);

  /** To be told of every swing once everybody has seen what came of it. */
  const onSwung = React.useCallback((swing: PracticeSwing) => walt.current?.swung(swing), []);

  /** Seconds that the first pitch should wait, for Walt to finish his welcome. */
  const welcomesFor = React.useCallback(() => {
    const seconds = walt.current?.welcomesFor() ?? 0;
    visit.current.waits = seconds > 0;
    return seconds;
  }, []);

  return {
    onHeard,
    onKnocks,
    onSwing,
    onLanded,
    onSwung,
    welcomesFor,
    caption: settings.captions ? line : null,
  };
};
