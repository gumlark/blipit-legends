import { recordings } from "../recorded";
import { createRecordedVoice } from "../recorded/engine";
import type { ClipLibrary } from "../recorded/library";
import { PRIORITY } from "../writer/context";
import { PRACTICE } from "../writer/phrases/practice";
import type { PracticeSwing } from "./remarks";
import { createRemarks } from "./remarks";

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
}

/** A remark that starts later than this would run into the next pitch. */
const IN_TIME_MS = 1500;
/** Milliseconds after which a welcome is under way, if it still comes. */
const STARTS_MS = 1200;
/** Letters in a second, when he takes his time. */
const LETTERS = 12;

/**
 * Walt at batting practice, from recordings only. A line whose recording is missing is never
 * picked, so new ones join in as they are recorded.
 */
export const createPracticeWalt = ({
  seed,
  output,
  library = recordings(),
  onTold,
}: Options): PracticeWalt => {
  const voice = createRecordedVoice(library, output, { keep: false });
  const remarks = createRemarks(seed, (text) => library.find("play_by_play", text) !== null);
  const over = new AbortController();
  let on = true;
  let talking = false;
  let pausedAt: number | null = null;
  /** Letters of the welcome that is on its way, and since when it is heard. */
  let greeting: { letters: number; since: number | null } | null = null;

  const lineOf = (text: string, clips: string[]) =>
    ({ speaker: "play_by_play", text, energy: "calm", priority: PRIORITY.chatter, clips }) as const;

  const speak = async (text: string, clips: string[], within: number) => {
    talking = true;
    const line = { ...lineOf(text, clips), within };
    const isSaid = await voice.speak(line, over.signal).catch(() => false);
    if (!isSaid) remarks.unheard(text);
    talking = false;
    // Turned off or left in the middle of it, nothing went wrong.
    if (isSaid) onTold?.("heard");
    else if (on && !over.signal.aborted) onTold?.("failed");
  };

  const welcome = async ({ isBack, isLate }: Welcomed) => {
    if (!on) return onTold?.("muted");
    const lines: readonly string[] = PRACTICE[isBack ? "back" : "hello"];
    greeting = { letters: Math.max(...lines.map(({ length }) => length)), since: null };
    await library.ready();
    if (!library.all().length) return onTold?.("failed");
    const text = remarks.welcome(isBack);
    const clips = text && library.find("play_by_play", text);
    if (!clips) return;
    await voice.prepare(lineOf(text, clips)).catch(() => {});
    if (!on || over.signal.aborted) return;
    const isHeard = output()?.context.state === "running";
    if (talking || !isHeard || isLate()) {
      remarks.unheard(text);
      return isHeard ? onTold?.("failed") : undefined;
    }
    greeting = { letters: text.length, since: performance.now() };
    await speak(text, clips, STARTS_MS);
  };

  /** The words for the next great hits. A ball doesn't fly for long enough to begin only then. */
  const fetchAhead = () => {
    for (const text of on && !over.signal.aborted ? remarks.ahead() : []) {
      const clips = library.find("play_by_play", text);
      if (clips) void voice.prepare(lineOf(text, clips)).catch(() => {});
    }
  };

  const say = async (pick: () => string | null) => {
    if (!on) return onTold?.("muted");
    const asked = performance.now();
    await library.ready();
    if (!on || over.signal.aborted) return;
    const within = IN_TIME_MS - (performance.now() - asked);
    // The list of recordings came too late, or not at all.
    if (within <= 0 || !library.all().length) return onTold?.("failed");
    // A line that waits for the sound to be allowed would come out in the middle of a pitch.
    const isHeard = output()?.context.state === "running";
    if (talking || !isHeard) return;
    const text = pick();
    const clips = text && library.find("play_by_play", text);
    if (clips) await speak(text, clips, within);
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
      const gone = since === null ? 0 : (pausedAt ?? performance.now()) - since;
      return Math.max(0, letters / LETTERS + (STARTS_MS - gone) / 1000);
    },
    swung: (swing) => void say(remarks.about(swing)),
    setPaused(paused) {
      const now = performance.now();
      if (paused) pausedAt ??= now;
      else {
        if (pausedAt !== null && greeting && greeting.since !== null)
          greeting.since += now - pausedAt;
        pausedAt = null;
      }
      voice.setPaused(paused);
    },
    setOn(next) {
      on = next;
      // The first remark shouldn't have to wait for the list.
      if (next) void library.ready();
      voice.setVolume(next ? 1 : 0);
    },
    dispose() {
      over.abort();
      voice.dispose();
    },
  };
};
