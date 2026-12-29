import type { QualityLevel } from "@blipit/scene3d/renderer/types";
import { appLog } from "@shared/utils/logger";

import { track } from "../analytics/events";
import type { QualityChoice } from "../components/settings";

/** The levels Automatic picks from. Ultra is only ever the player's own choice. */
const LEVELS = ["low", "medium", "high"] as const;
type AutoLevel = (typeof LEVELS)[number];

export const PICTURE_LEVEL_KEY = "broadcastPictureLevel";
/** A bad evening, or a browser that has since been updated, must not count for ever. */
const DAY_MS = 24 * 60 * 60 * 1000;
const FAILED_DAYS = 30;
/** Saving the battery holds a phone at 30 frames a second for an evening, not for good. */
const LESS_SMOOTH_DAYS = 7;

/** What this device has shown about itself. */
interface Learned {
  /** It ran smoothly on Low, though the browser says nothing good about it. */
  proven?: boolean;
  /** Too much for it, until `until`. */
  refused?: { level: AutoLevel; until: number };
  /** On screen right now. Still there when 3D is next opened, the page died under it. */
  open?: { level: QualityLevel; stage: "loading" | "playing" };
}

const read = (): Learned => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(PICTURE_LEVEL_KEY) ?? "{}");
    return stored && typeof stored === "object" ? (stored as Learned) : {};
  } catch {
    return {};
  }
};

const write = (change: Partial<Learned>): void => {
  try {
    localStorage.setItem(PICTURE_LEVEL_KEY, JSON.stringify({ ...read(), ...change }));
  } catch (error) {
    // Private windows and full devices: then every game starts from the first guess.
    appLog.warn("[broadcast] could not remember the picture level", error);
  }
};

const isTouch = () => window.matchMedia?.("(pointer: coarse)").matches ?? false;

/**
 * Every browser on an iPhone or iPad says it has 4 cores when it has fewer than 8, and every
 * iPhone has fewer than 8. So "4" says nothing there, and means a slow phone anywhere else.
 */
const hidesItsCores = () =>
  isTouch() &&
  navigator.hardwareConcurrency === 4 &&
  (window.CSS?.supports?.("-webkit-touch-callout", "none") ?? false);

/** Conservative on phones: heat and battery matter more than the last bit of detail. */
const firstGuess = (): AutoLevel => {
  const cores = navigator.hardwareConcurrency || 4;
  if (isTouch()) return cores >= 6 ? "medium" : "low";
  return cores >= 8 ? "high" : "medium";
};

/** The level for the next picture: a first guess by the device, then what it showed it can do. */
export const autoQuality = (): QualityLevel => {
  const { proven, refused } = read();
  const guess = proven === true && hidesItsCores() ? "medium" : firstGuess();
  const at = LEVELS.indexOf(guess);
  const barred = refused && refused.until > Date.now() ? LEVELS.indexOf(refused.level) : -1;
  return barred > 0 && at >= barred ? LEVELS[barred - 1] : guess;
};

const refuse = (level: QualityLevel, days = FAILED_DAYS): void => {
  if (level !== "medium" && level !== "high") return;
  const { refused } = read();
  const before = refused && refused.until > Date.now() ? refused : null;
  // A lower level that was too much still is, whatever has been tried by hand since.
  if (level === "high" && before?.level === "medium") return;
  const until = Date.now() + days * DAY_MS;
  const longest = before?.level === level ? Math.max(before.until, until) : until;
  write({ refused: { level, until: longest } });
};

/** Below this the picture stutters, as in FrameGovernor, which has tried fewer pixels by then. */
const STUTTERS = 27;
const SMOOTH = 50;
/** A phone that ran smoothly on Low must not get a richer picture and lose that. */
const STAYS_SMOOTH = 45;
/** The start is busy with things that never come back. */
const SETTLES = 10;
const WINDOW = 30;
/** Windows in a row that decide it. */
const ENOUGH = 2;
/** A gap longer than this, in seconds, is a tab switch or a sleep, not a slow picture. */
const ASLEEP = 1;
/** Graphics a phone took away in the background are only missed on the way back. */
const BACK_FOR_MS = 5000;

/**
 * Watches one picture on Automatic, from the moment it starts loading. The level never changes
 * under a game that is on: what was learned counts when 3D is next opened.
 */
export class PictureTrial {
  private skipped = 0;
  private seconds = 0;
  private frames = 0;
  private good = 0;
  private bad = 0;
  private stage: "loading" | "playing" = "loading";
  private inFrontSince = -Infinity;
  private over = false;
  /** Slower than this is too slow. */
  private readonly least: number;
  /** Only what Automatic chose is judged. A page that dies is worth knowing at any level. */
  private readonly automatic: boolean;
  /** What to draw. */
  readonly level: QualityLevel;

  constructor(choice: QualityChoice) {
    const { open } = read();
    if (open) {
      track("broadcast_page_died", { quality: open.level, stage: open.stage });
      // A phone ends a page that takes too much memory. On a computer it was something else.
      if (isTouch()) refuse(open.level);
    }
    this.automatic = choice === "auto";
    // Only now, since how the last picture ended has a say in it.
    this.level = choice === "auto" ? autoQuality() : choice;
    this.least = this.level === "medium" && hidesItsCores() ? STAYS_SMOOTH : STUTTERS;
    this.mark();
    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener("pagehide", this.unmark);
  }

  /** The picture is on the screen. */
  ready(): void {
    this.stage = "playing";
    this.mark();
  }

  /** The graphics went away. In the background phones do that to every page. */
  lost(): void {
    if (!this.automatic || this.over || !isTouch() || document.hidden) return;
    if (performance.now() - this.inFrontSince > BACK_FOR_MS) refuse(this.level);
  }

  /** One frame drawn in time for the screen. `eased` is a picture with fewer pixels than planned. */
  sample(seconds: number, eased: boolean): void {
    if (!this.automatic || seconds > ASLEEP) return;
    if (this.skipped < SETTLES) {
      this.skipped += seconds;
      return;
    }
    this.seconds += seconds;
    this.frames++;
    if (this.seconds < WINDOW) return;
    const rate = this.frames / this.seconds;
    this.seconds = this.frames = 0;
    this.good = rate >= SMOOTH && !eased ? this.good + 1 : 0;
    this.bad = rate < this.least ? this.bad + 1 : 0;
    if (this.good === ENOUGH && this.level === "low" && hidesItsCores()) write({ proven: true });
    if (this.bad === ENOUGH) refuse(this.level, rate < STUTTERS ? FAILED_DAYS : LESS_SMOOTH_DAYS);
  }

  end(): void {
    this.over = true;
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("pagehide", this.unmark);
    this.unmark();
  }

  private mark(): void {
    if (!document.hidden) write({ open: { level: this.level, stage: this.stage } });
  }

  /** Left, closed or put away: whatever ends the page from here on is not the picture's doing. */
  private readonly unmark = (): void => write({ open: undefined });

  private readonly onVisibility = (): void => {
    if (document.hidden) return this.unmark();
    this.inFrontSince = performance.now();
    this.mark();
  };
}
