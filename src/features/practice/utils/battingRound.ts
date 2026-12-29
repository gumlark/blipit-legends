import type { SavedPlayerLooks } from "@blipit/broadcast/timeline/physique";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import type { PitchCall, PracticeGame, PracticePitch } from "@feat/gameplay/engineAdapter/practice";

import { type LivePitch, showPitch, showSwing } from "./livePitch";
import { type Height, RAISED, touchedIt } from "./words";

/** Seconds of the pitcher's movement that are shown before the ball comes. */
const WINDUP = 2;
/** The picture slows down just before the ball leaves the hand. */
const EASES = 0.05;
/** Seconds, for whoever watches, from a tap until the bat gets there. Nobody swings in no time. */
const BAT_NEEDS = 0.05;
/** How long after the ball has passed a swing still counts as a late one. */
const TOO_LATE = 0.13;
/** Seconds that the picture stays on, counted from the plate or from where the ball was hit. */
const LINGERS = { missed: 0.9, foul: 2.2, longest: 7 } as const;

/** What came of a pitch. */
export interface Outcome {
  event: PitchEvent;
  /** Seconds early (below zero) or late in the time of a real game; null without a swing. */
  off: number | null;
  touched: boolean;
}

interface Options {
  game: PracticeGame;
  saved?: SavedPlayerLooks;
  choose: (number: number) => PitchCall;
  /** How many times slower the next pitch comes in. */
  slower: () => number;
  /** The bat has met the ball or missed it, or the ball has gone by. */
  onSettled: (outcome: Outcome) => void;
}

/** One pitch after another. Knows the clock and the picture, and nothing about the screen. */
export class BattingRound {
  time = 0;
  number = 0;
  private pitch!: PracticePitch;
  private live!: LivePitch;
  private watched!: PitchEvent;
  private slow = 1;
  private swung: { event: PitchEvent; off: number; meets: number } | null = null;
  private settled = false;

  constructor(private readonly options: Options) {
    this.next();
  }

  get picture(): LivePitch {
    return this.live;
  }

  /** The bat met the ball, and this is where it goes from there. */
  get hitAt(): number | null {
    return this.swung && touchedIt(this.swung.event) ? this.swung.meets : null;
  }

  get canSwing(): boolean {
    const { release, plate } = this.live;
    return !this.swung && this.time >= release && this.time <= plate + TOO_LATE;
  }

  /** The ball has not left the hand yet. */
  get waiting(): boolean {
    return this.time < this.live.release;
  }

  /** Seconds of play in each second of the viewer's. */
  get rate(): number {
    const { release, plate } = this.live;
    const until = this.swung ? this.swung.meets : plate + TOO_LATE;
    return this.time >= release - EASES && this.time < until ? 1 / this.slow : 1;
  }

  get isOver(): boolean {
    const { script, plate } = this.live;
    const { hitAt } = this;
    if (hitAt === null) return this.time > plate + LINGERS.missed;
    if (this.swung?.event.outcome === "foul") return this.time > hitAt + LINGERS.foul;
    return this.time > Math.min(hitAt + LINGERS.longest, script.revealAt + 1.2, script.duration);
  }

  next(): void {
    const { game, choose, saved, slower } = this.options;
    this.number += 1;
    this.pitch = game.pitch(this.number, choose(this.number));
    this.watched = this.pitch.answer({ swing: false });
    this.live = showPitch(this.watched, saved);
    this.slow = slower();
    this.swung = null;
    this.settled = false;
    this.time = Math.max(0, this.live.release - WINDUP);
  }

  advance(seconds: number): void {
    this.time += seconds * this.rate;
    if (this.settled) return;
    const { swung, watched } = this;
    if (this.time < (swung ? swung.meets : this.live.plate + TOO_LATE)) return;
    this.settled = true;
    this.options.onSettled(
      swung
        ? { event: swung.event, off: swung.off, touched: touchedIt(swung.event) }
        : { event: watched, off: null, touched: false },
    );
  }

  /** `since` is the seconds between the last picture and the tap. */
  swing(since: number, height: Height = "level"): boolean {
    if (!this.canSwing) return false;
    const { release } = this.live;
    const { flight, answer } = this.pitch;
    const now = this.time + since * this.rate;
    const at = Math.max(0.05, now + BAT_NEEDS * this.rate - release);
    const seen = flight.tracked ?? flight.seen;
    const aim = { x: seen.x, y: seen.y + RAISED[height] };
    const event = answer({ swing: true, at, aim });
    this.live = showSwing(this.live, event, { now: this.time, saved: this.options.saved });
    this.swung = { event, off: at - flight.arrives, meets: release + at };
    return true;
  }
}
