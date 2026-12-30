import { recordings } from "../recorded";
import { createRecordedVoice } from "../recorded/engine";
import type { ClipLibrary } from "../recorded/library";
import { PRIORITY } from "../writer/context";
import type { PracticeSwing } from "./remarks";
import { createRemarks } from "./remarks";

export type { PracticeSwing } from "./remarks";

export interface PracticeWalt {
  /** Practice is opened again after an earlier visit. To be told while the picture still loads. */
  welcomeBack(): void;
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
    if (!clips) return;
    talking = true;
    const line = {
      speaker: "play_by_play",
      text,
      energy: "calm",
      priority: PRIORITY.chatter,
      within,
    } as const;
    const isSaid = await voice.speak({ ...line, clips }, over.signal).catch(() => false);
    if (!isSaid) remarks.unheard(text);
    talking = false;
    // Turned off or left in the middle of it, nothing went wrong.
    if (isSaid) onTold?.("heard");
    else if (on && !over.signal.aborted) onTold?.("failed");
  };

  return {
    welcomeBack: () => void say(remarks.welcome),
    swung: (swing) => void say(remarks.about(swing)),
    setPaused: (paused) => voice.setPaused(paused),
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
