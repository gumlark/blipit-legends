import type { QualityLevel } from "@blipit/scene3d/renderer/types";
import { appLog } from "@shared/utils/logger";

import { track } from "../analytics/events";
import type { QualityChoice } from "../components/settings";

/** The levels Automatic picks from. Ultra is only ever the player's own choice. */
const LEVELS = ["low", "medium", "high"] as const;
type AutoLevel = (typeof LEVELS)[number];

export const PICTURE_LEVEL_KEY = "broadcastPictureLevel";
/** A bad evening, or a browser that has since been updated, must not count for ever. */
const REMEMBERED_MS = 30 * 24 * 60 * 60 * 1000;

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

const refuse = (level: QualityLevel): void => {
  if (level !== "medium" && level !== "high") return;
  write({ refused: { level, until: Date.now() + REMEMBERED_MS } });
};

/** Below this the picture stutters, as in FrameGovernor, which has tried fewer pixels by then. */
const STUTTERS = 27;
const SMOOTH = 50;
/** The start is busy with things that never come back. */
const SETTLES = 10;
const WINDOW = 30;
/** Windows in a row that decide it. */
const ENOUGH = 2;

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
    if (this.automatic && !document.hidden && isTouch()) refuse(this.level);
  }

  /** One frame while the game could be seen. `eased` is a picture with fewer pixels than planned. */
  sample(seconds: number, eased: boolean): void {
    // Gaps this long are tab switches or loading, not rendering cost.
    if (!this.automatic || seconds > 0.4) return;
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
    this.bad = rate < STUTTERS ? this.bad + 1 : 0;
    if (this.good === ENOUGH && this.level === "low" && hidesItsCores()) write({ proven: true });
    if (this.bad === ENOUGH) refuse(this.level);
  }

  end(): void {
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("pagehide", this.unmark);
    this.unmark();
  }

  private mark(): void {
    if (!document.hidden) write({ open: { level: this.level, stage: this.stage } });
  }

  /** Left, closed or put away: whatever ends the page from here on is not the picture's doing. */
  private readonly unmark = (): void => write({ open: undefined });

  private readonly onVisibility = (): void => (document.hidden ? this.unmark() : this.mark());
}
