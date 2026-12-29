import type { SavedPlayerLooks } from "@blipit/broadcast/timeline/physique";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import type { PitchCall, PracticeGame, PracticePitch } from "@feat/gameplay/engineAdapter/practice";

import { FLIES } from "./ballBasket";
import type { Toss } from "./catcherThrows";
import { followOn } from "./followOn";
import type { Stop } from "./intoTheNet";
import { type Forgiving, ON_TIME } from "./ladder";
import { type Landing, landingOf } from "./landing";
import { type LivePitch, showPitch, showSwing } from "./livePitch";
import { type Height, RAISED, touchedIt } from "./words";

/** The picture slows down just before the ball leaves the hand. */
const EASES = 0.05;
/** Seconds, for whoever watches, from a tap until the bat gets there. Nobody swings in no time. */
const BAT_NEEDS = 0.05;
/**
 * Seconds from a picture being drawn until it is seen and a finger on it is felt. Somebody who taps
 * as the ball gets there is on time, so this comes off again.
 */
const LAG = { touch: 0.05, other: 0.035 } as const;
/** How long after the ball has passed a swing still counts as a late one. */
const TOO_LATE = 0.13;
/** Seconds that the picture stays on, counted from the plate, the bat or where the ball came down. */
const LINGERS = { missed: 0.5, foul: 1.6, landed: 1.8 } as const;
/** Seconds after the bat got there from which another tap asks for the next pitch. */
const ENOUGH_SEEN = 0.6;
/** Seconds, for whoever watches, that a finger has to say up or down. The bat waits at the ball. */
const DECIDES = 0.11;
/** Seconds after the bat from which anybody can see that a ball is foul. */
const FOUL_IS_CLEAR = 0.9;
/** Seconds for reading what came of it, after a tap that asked for the next pitch before that. */
const READS = 0.8;
const JUST_BEFORE = 0.002;

/** What came of a pitch. */
export interface Outcome {
  event: PitchEvent;
  /** Seconds early (below zero) or late that count, in a real game's time; null without a swing. */
  off: number | null;
  touched: boolean;
  /** What the finger or the key asked for. */
  height: Height;
  /** What stopped a ball that was hit. */
  stopped: Stop["by"] | null;
}

interface Options {
  /** Who throws this pitch. */
  game: (number: number) => PracticeGame;
  saved?: SavedPlayerLooks;
  choose: (number: number, kinds: PracticeGame["kinds"]) => PitchCall;
  /** How many times slower the next pitch comes in. */
  slower: () => number;
  /** How much the bat makes up for. */
  forgiving?: () => Forgiving;
  /** Whether the pitcher has no ball left to throw, so that the catcher throws him more first. */
  isEmpty?: () => boolean;
  /** The bat has met the ball or missed it, or the ball has gone by. */
  onSettled: (outcome: Outcome) => void;
  /**
   * What came of a hit can be told: the ball came down, was caught, flew into a net or is clearly
   * foul. Never before, or there would be nothing left to watch. `landing` is for fair balls only.
   */
  onShown?: (outcome: Outcome, landing: Landing | null) => void;
}

interface Tap {
  /** Seconds between the last picture and the tap. */
  since: number;
  height?: Height;
  /** The bat waits at the ball for a moment, so that the finger can still say where to with `steer`. */
  isTouch?: boolean;
  mayFlick?: boolean;
}

interface Swung {
  event: PitchEvent;
  off: number;
  height: Height;
  meets: number;
  /** When it was tapped, in the script's time and in that of the ball's flight. */
  now: number;
  at: number;
  /** The picture before it. */
  before: LivePitch;
  /** For how long a finger has been saying where the ball should go; null once it has. */
  undecided: number | null;
}

/** One pitch after another. Knows the clock and the picture, and nothing about the screen. */
export class BattingRound {
  time = 0;
  number = 0;
  /** When the pitcher has the ball in his hand. */
  takes = 0;
  /** What the catcher throws to the basket before this pitch. */
  tosses: Toss[] = [];
  /** The pitcher on the mound. */
  game!: PracticeGame;
  private pitch!: PracticePitch;
  private live!: LivePitch;
  private watched!: PitchEvent;
  private slow = 1;
  private forgiving: Forgiving = { timing: 1, read: 1 };
  private swung: Swung | null = null;
  private landing: Landing | null = null;
  private isShown = false;
  private settled = false;
  /** When a tap asked for the next pitch, and how long this one still stays. */
  private leavesAt: number | null = null;

  constructor(private readonly options: Options) {
    this.next();
  }

  get picture(): LivePitch {
    return this.live;
  }

  /** The bat met the ball, and this is where it goes from there. */
  get hitAt(): number | null {
    return this.isHit ? this.swung!.meets : null;
  }

  private get isHit(): boolean {
    return this.swung !== null && touchedIt(this.swung.event);
  }

  private get stopped(): Stop["by"] | null {
    return this.isHit && this.live.stop ? this.live.stop.by : null;
  }

  get canSwing(): boolean {
    const { release, plate } = this.live;
    return !this.swung && this.time >= release && this.time <= plate + TOO_LATE;
  }

  /** The ball has not left the hand yet. */
  get waiting(): boolean {
    return this.time < this.live.release;
  }

  /** The catcher is at it, and what he threw is still on its way. */
  get isRefilling(): boolean {
    const last = this.tosses.at(-1);
    return last !== undefined && this.time < last.t + FLIES;
  }

  /** Seconds of play in each second of the viewer's. */
  get rate(): number {
    const { release, plate } = this.live;
    const until = this.swung ? this.swung.meets : plate + TOO_LATE;
    return this.time >= release - EASES && this.time < until ? 1 / this.slow : 1;
  }

  /** Enough was seen of this one for a tap to mean the next. */
  private get canSkip(): boolean {
    const since = this.swung ? this.swung.meets : this.live.plate;
    return this.settled && this.time > since + ENOUGH_SEEN;
  }

  get isOver(): boolean {
    const { hitAt, landing } = this;
    if (this.leavesAt !== null) return this.time > this.leavesAt;
    if (hitAt === null) return this.time > this.live.plate + LINGERS.missed;
    if (landing) return this.time > landing.t + LINGERS.landed;
    return this.time > Math.max(hitAt + LINGERS.foul, this.clearAt + READS);
  }

  /** On to the next pitch, for somebody who has seen enough of this one. */
  skip(): boolean {
    if (this.leavesAt !== null) return true;
    if (!this.canSkip) return false;
    this.leavesAt = this.time + (this.isHit && !this.isShown ? READS : 0);
    this.show();
    return true;
  }

  next(): void {
    const { game, choose, saved, slower, isEmpty } = this.options;
    const left = this.number > 0 ? { script: this.live.script, time: this.time } : null;
    this.number += 1;
    this.game = game(this.number);
    this.pitch = this.game.pitch(this.number, choose(this.number, this.game.kinds));
    this.watched = this.pitch.answer({ swing: false });
    const { pitch, begins, takes, tosses } = followOn(showPitch(this.watched, saved), left, isEmpty?.()); // prettier-ignore
    this.live = pitch;
    this.takes = takes;
    this.tosses = tosses;
    this.slow = slower();
    this.forgiving = this.options.forgiving?.() ?? { timing: 1, read: 1 };
    this.swung = null;
    this.landing = null;
    this.settled = this.isShown = false;
    this.leavesAt = null;
    this.time = begins;
  }

  advance(seconds: number): void {
    const { swung } = this;
    const until = this.time + seconds * this.rate;
    if (swung?.undecided != null) {
      swung.undecided += seconds;
      if (swung.undecided < DECIDES) {
        this.time = Math.max(this.time, Math.min(until, swung.meets - JUST_BEFORE));
        return;
      }
      swung.undecided = null;
    }
    this.time = until;
    this.settle();
    if (this.isHit && this.time >= this.clearAt) this.show();
  }

  /** From when on everybody can see what became of the hit. */
  private get clearAt(): number {
    return this.live.stop?.t ?? this.landing?.t ?? this.swung!.meets + FOUL_IS_CLEAR;
  }

  private get outcome(): Outcome {
    const { swung, watched, isHit: touched, stopped } = this;
    return swung
      ? { event: swung.event, off: swung.off, height: swung.height, touched, stopped }
      : { event: watched, off: null, height: "level", touched, stopped };
  }

  private show(): void {
    if (!this.isHit || this.isShown) return;
    this.isShown = true;
    this.options.onShown?.(this.outcome, this.landing);
  }

  private settle(): void {
    const { swung, settled } = this;
    if (settled || this.time < (swung ? swung.meets : this.live.plate + TOO_LATE)) return;
    this.settled = true;
    this.options.onSettled(this.outcome);
  }

  swing({ since, height = "level", isTouch = false, mayFlick = false }: Tap): boolean {
    if (!this.canSwing) return false;
    const { release } = this.live;
    const now = this.time + since * this.rate;
    const needs = BAT_NEEDS - (isTouch ? LAG.touch : LAG.other);
    const at = Math.max(0.05, now + needs * this.rate - release);
    const swung = { at, now: this.time, before: this.live, undecided: mayFlick ? 0 : null };
    this.answer(swung, height);
    return true;
  }

  /** How far a pitch still has to come, from 1 to 0, and whether a swing now would be on time. */
  get timing(): { ahead: number; isNow: boolean } | null {
    const { release, plate } = this.live;
    if (this.swung || this.time < release || this.time > plate + TOO_LATE) return null;
    const isNow = Math.abs(this.time - plate) <= ON_TIME / this.forgiving.timing;
    return { ahead: Math.max(0, (plate - this.time) / (plate - release)), isNow };
  }

  /** The bat is on its way to the ball. */
  get isSwinging(): boolean {
    return this.swung !== null && this.time < this.swung.meets;
  }

  /** The finger went up or down, or came off again. When it touched stays what counts. */
  steer(height: Height | null): void {
    const { swung } = this;
    if (swung?.undecided == null) return;
    if (height) this.answer({ ...swung, undecided: null }, height);
    else swung.undecided = null;
  }

  private answer(
    { at, now, before, undecided }: Pick<Swung, "at" | "now" | "before" | "undecided">,
    height: Height,
  ): void {
    const { flight, answer } = this.pitch;
    const { timing, read } = this.forgiving;
    const { spot } = flight;
    const seen = flight.tracked ?? flight.seen;
    const aim = {
      x: spot.x + (seen.x - spot.x) * read,
      y: spot.y + (seen.y - spot.y) * read + RAISED[height],
    };
    const off = (at - flight.arrives) * timing;
    const event = answer({ swing: true, at: flight.arrives + off, aim });
    const { saved } = this.options;
    const { meets, ...live } = showSwing(before, event, {
      now,
      heard: this.time,
      swings: before.release + at,
      saved,
    });
    this.live = live;
    this.swung = { event, off, height, meets, now, at, before, undecided };
    this.landing =
      event.outcome === "in_play" && !this.live.stop ? landingOf(this.live.script, meets) : null;
    if (!this.isHit) return;
    // The crowd doesn't know it either.
    const { clearAt } = this;
    const cues = live.script.cues.map((cue) =>
      cue.kind === "crowd" ? { ...cue, t: Math.max(cue.t, clearAt) } : cue,
    );
    this.live = { ...live, script: { ...live.script, cues } };
  }
}
