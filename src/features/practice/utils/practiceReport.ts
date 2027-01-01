import type { Told } from "@blipit/broadcast/booth/practice";
import { sendEvent } from "@shared/utils/analytics";

import { type Speed } from "./ladder";

export type Mode = "batting" | "pitching";
/** Only a requested swing trial has a result. Ordinary sessions keep their existing fields. */
export type SwingTrial = "active" | "fallback";
export type Control = "touch" | "mouse" | "keyboard";
/** What decides how high a swing goes: the flick itself, or one choice for every tap. */
export type SwingChoice = "flick" | "tap_up" | "tap_straight" | "tap_down";

export interface Controlled {
  control: Control;
  /** Where the button for swinging is. */
  side: "off" | "left" | "right";
  swing: SwingChoice;
  /** Whether a swing shows when and where the bat met the ball. */
  meters: "on" | "off";
}

/** What a player did between two pitches: another level, other pitches, or a key instead of a button. */
export type Choice = "level" | "pitches" | "shortcut";

const NONE = { pitches: 0, swings: 0, contacts: 0 };

/** The best that is known of the announcer. "quiet": nothing called for a word. */
const TOLD: readonly (Told | "quiet")[] = ["quiet", "muted", "failed", "heard"];

/**
 * Counts how much practice is played: totals and fixed words, never who or where. Each report has
 * only what was added since the last one, because a phone may end a hidden page without a word.
 */
export class PracticeReport {
  private readonly session: { mode: Mode; swing_trial?: SwingTrial };
  private counts = { ...NONE };
  private seconds = 0;
  private told = "";
  private announcer: Told | "quiet" = "quiet";
  private captions: "on" | "off" = "on";
  private readonly chosen = new Set<Choice>();

  constructor(
    mode: Mode,
    private speed: Speed,
    trial?: SwingTrial,
  ) {
    this.session = mode === "batting" && trial ? { mode, swing_trial: trial } : { mode };
    sendEvent("practice_opened", this.session);
  }

  /** Time during which practice could be seen. */
  watched(seconds: number): void {
    this.seconds += seconds;
  }

  /** Once a practice, and again after another choice was tried. */
  controlled({ control, side, swing, meters }: Controlled): void {
    const told = `${swing} ${meters}`;
    if (this.told === told) return;
    this.told = told;
    sendEvent("practice_controls", { ...this.session, control, side, swing, meters });
  }

  drew(control: Control, side: "left" | "right"): void {
    if (this.told) return;
    this.told = "draw";
    sendEvent("practice_controls", { ...this.session, control, side });
  }
  pitched({ swung, touched }: { swung: boolean; touched: boolean }): void {
    this.counts.pitches += 1;
    if (swung) this.counts.swings += 1;
    if (touched) this.counts.contacts += 1;
  }

  /** Only what the player chose. A level that goes up by itself doesn't count. */
  chose(choice: Choice): void {
    this.chosen.add(choice);
  }

  /** Once a line was heard, that counts, whatever else went wrong. */
  announced(told: Told): void {
    if (TOLD.indexOf(told) > TOLD.indexOf(this.announcer)) this.announcer = told;
  }

  /** Whether what Walt says can be read. A report tells how it was last. */
  shows(captions: boolean): void {
    this.captions = captions ? "on" : "off";
  }

  /** Each report has one speed, so what was played at the old one goes first. */
  changeSpeed(speed: Speed): void {
    if (speed === this.speed) return;
    this.send();
    this.speed = speed;
  }

  send(): void {
    if (this.counts.pitches === 0) return;
    const { session, counts, speed, announcer } = this;
    const seconds = Math.round(this.seconds);
    // Nobody talks at pitching practice, so omit the batting settings.
    const batting: Record<string, string> = {
      announcer,
      captions: this.captions,
      level_choice: this.chosen.has("level") ? "changed" : "kept",
      pitch_choice: this.chosen.has("pitches") ? "changed" : "kept",
      shortcuts: this.chosen.has("shortcut") ? "used" : "none",
    };
    sendEvent("practice_played", {
      ...session,
      ...counts,
      speed,
      seconds,
      ...(session.mode === "batting" ? batting : {}),
    });
    this.chosen.clear();
    this.announcer = "quiet";
    this.counts = { ...NONE };
    this.seconds = 0;
  }
}
