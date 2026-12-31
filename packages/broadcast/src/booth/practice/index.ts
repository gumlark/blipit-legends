import { recordings } from "../recorded";
import { createRecordedVoice } from "../recorded/engine";
import type { ClipLibrary } from "../recorded/library";
import type { BoothLine } from "../types";
import { createPausableTimers, until } from "../voice/pausable";
import { PRIORITY } from "../writer/context";
import { PRACTICE } from "../writer/phrases/practice";
import { estimateSeconds } from "../writer/words";
import type { PracticeSwing } from "./remarks";
import { createRemarks } from "./remarks";

export { ANNOUNCERS } from "../announcers";
export type { BoothLine } from "../types";
export type { PracticeSwing } from "./remarks";

interface Welcomed {
  /** Goes on with an earlier practice. */
  isBack: boolean;
  /** The first pitch is about to come. */
  isLate: () => boolean;
}

export interface PracticeWalt {
  /**
   * Practice is opened. To be told while the picture still loads, so that there is time to fetch the
   * words. Once it `isLate`, he doesn't start any more.
   */
  welcome(visit: Welcomed): void;
  /** Seconds that the welcome may still take, for the first pitch to wait. */
  welcomesFor(): number;
  /** Everybody has seen what came of a swing. Never before, or he gives it away. */
  swung(swing: PracticeSwing): void;
  setPaused(paused: boolean): void;
  /** Off cuts him short and fetches nothing. */
  setOn(on: boolean): void;
  /** Whether his words can be read. Then he goes on when he can't be heard, and takes as long. */
  setCaptions(on: boolean): void;
  dispose(): void;
}

/** What came of a moment to speak. Most need no words, and those are not told. */
export type Told = "heard" | "failed" | "muted";

interface Options {
  /** Another one for every visit, so that he starts with other words. */
  seed: number | string;
  /** Where he is heard: `boothInput` of the stadium's sound. Null until a tap allows sound. */
  output: () => AudioNode | null;
  library?: ClipLibrary;
  /** For the usage reports. */
  onTold?: (told: Told) => void;
  /** The line now being said, for captions. Null when he falls quiet. */
  onLine?: (line: BoothLine | null) => void;
}

/** A remark that starts later than this would run into the next pitch. */
const IN_TIME_MS = 1500;
/** Milliseconds after which a welcome is under way, if it still comes. */
const STARTS_MS = 1200;
/** Whoever reads along gets the words without his voice if it takes longer than this to be ready. */
const PATIENCE_MS = { welcome: 2000, remark: 500 } as const;
/** Letters in a second, when he takes his time. */
const LETTERS = 12;

/**
 * Walt at batting practice, from recordings only. A line whose recording is missing is never
 * picked, so new ones join in as they are recorded. Where nobody can hear him, his captions go on
 * without them.
 */
export const createPracticeWalt = ({
  seed,
  output,
  library = recordings(),
  onTold,
  onLine,
}: Options): PracticeWalt => {
  const voice = createRecordedVoice(library, output, { keep: false });
  const timers = createPausableTimers();
  const over = new AbortController();
  let on = true;
  let isRead = false;
  const canBeHeard = () => on && output()?.context.state === "running" && library.all().length > 0;
  const clipsOf = (text: string) => library.find("play_by_play", text);
  const remarks = createRemarks(
    seed,
    (text) => clipsOf(text) !== null,
    () => isRead,
  );
  let talking = false;
  let pausedAt: number | null = null;
  let pausedFor = 0;
  /** Milliseconds, which stand still in a pause as his voice does. */
  const clock = () => (pausedAt ?? performance.now()) - pausedFor;
  /** Letters of the welcome that is on its way, and since when it is heard. */
  let greeting: { letters: number; since: number | null } | null = null;

  const lineOf = (text: string, clips: string[] | null): BoothLine => ({
    ...{ speaker: "play_by_play", text, energy: "calm", priority: PRIORITY.chatter },
    ...(clips && { clips }),
  });

  /** Without recordings the words are only shown, for as long as he would take to say them. */
  const speak = async (text: string, clips: string[] | null, within: number) => {
    talking = true;
    const line = { ...lineOf(text, clips), within };
    const began = clock();
    onLine?.(line);
    const isSaid = clips !== null && (await voice.speak(line, over.signal).catch(() => false));
    // Turned off or left in the middle of it, nothing went wrong.
    if (isSaid) onTold?.("heard");
    else if (clips && on && !over.signal.aborted) onTold?.("failed");
    if (!isSaid && !isRead) remarks.unheard(text);
    else if (!isSaid) {
      const left = estimateSeconds(text) * 1000 - (clock() - began);
      await timers.wait(left, over.signal);
    }
    talking = false;
    if (!over.signal.aborted) onLine?.(null);
  };

  /** Resolves when it is done, or after `ms`. */
  const within = async (ms: number, work: (signal: AbortSignal) => Promise<void>) => {
    const stop = new AbortController();
    await Promise.race([work(stop.signal), timers.wait(ms, stop.signal)]);
    stop.abort();
  };

  /** Fetches the list of recordings if it is of any use. False if there is nothing to do. */
  const getReady = async (patience: number) => {
    if (!on) onTold?.("muted");
    else if (isRead) await within(patience, () => library.ready());
    else await library.ready();
    if (over.signal.aborted) return false;
    if (on && !library.all().length) onTold?.("failed");
    return canBeHeard() || isRead;
  };

  const welcome = async ({ isBack, isLate }: Welcomed) => {
    const lines: readonly string[] = PRACTICE[isBack ? "back" : "hello"];
    if (on || isRead)
      greeting = { letters: Math.max(...lines.map(({ length }) => length)), since: null };
    if (!(await getReady(PATIENCE_MS.welcome))) return;
    // In a pause the sound is off, and comes back a moment after it.
    await until(() => pausedAt === null, over.signal);
    if (on && output() && library.all().length)
      await within(PATIENCE_MS.remark, (signal) => until(canBeHeard, signal));
    if (over.signal.aborted || !(canBeHeard() || isRead)) return;
    const text = remarks.welcome(isBack);
    if (!text) return;
    const clips = canBeHeard() ? clipsOf(text) : null;
    if (clips) {
      const fetched = voice.prepare(lineOf(text, clips)).catch(() => {});
      await (isRead ? within(PATIENCE_MS.welcome, () => fetched) : fetched);
    }
    if (over.signal.aborted || !(on || isRead)) return;
    if (talking || isLate()) {
      remarks.unheard(text);
      if (clips) onTold?.("failed");
      return;
    }
    greeting = { letters: text.length, since: clock() };
    await speak(text, clips, STARTS_MS);
  };

  /** The words for the next great hits. A ball doesn't fly for long enough to begin only then. */
  const fetchAhead = () => {
    for (const text of on && !over.signal.aborted ? remarks.ahead() : []) {
      const clips = clipsOf(text);
      if (clips) void voice.prepare(lineOf(text, clips)).catch(() => {});
    }
  };

  const say = async (pick: () => string | null) => {
    const asked = performance.now();
    if (!(await getReady(PATIENCE_MS.remark))) return;
    const left = IN_TIME_MS - (performance.now() - asked);
    // The list of recordings came too late.
    if (left <= 0) return onTold?.("failed");
    if (talking) return;
    const text = pick();
    // A line that waits for the sound to be allowed would come out in the middle of a pitch.
    if (text) await speak(text, canBeHeard() ? clipsOf(text) : null, left);
    fetchAhead();
  };

  return {
    welcome: (visit) =>
      void welcome(visit).finally(() => {
        greeting = null;
        fetchAhead();
      }),
    welcomesFor() {
      if (!greeting) return 0;
      const { letters, since } = greeting;
      const gone = since === null ? 0 : clock() - since;
      return Math.max(0, letters / LETTERS + (STARTS_MS - gone) / 1000);
    },
    swung: (swing) => void say(remarks.about(swing)),
    setPaused(paused) {
      const now = performance.now();
      if (paused) pausedAt ??= now;
      else {
        if (pausedAt !== null) pausedFor += now - pausedAt;
        pausedAt = null;
      }
      voice.setPaused(paused);
      timers.setPaused(paused);
    },
    setOn(next) {
      on = next;
      // The first remark shouldn't have to wait for the list.
      if (next) void library.ready();
      voice.setVolume(next ? 1 : 0);
    },
    setCaptions(next) {
      isRead = next;
    },
    dispose() {
      over.abort();
      timers.dispose();
      voice.dispose();
    },
  };
};
