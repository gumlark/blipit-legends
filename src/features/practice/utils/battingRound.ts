import type { SavedPlayerLooks } from "@blipit/broadcast/timeline/physique";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import type { PitchCall, PracticeGame, PracticePitch } from "@feat/gameplay/engineAdapter/practice";

import { CRAWLS, type Downswing, startsDown } from "./downswing";
import { followOn, isDelivery, type LeftAt } from "./followOn";
import type { Stop } from "./intoTheNet";
import { type Forgiving, ON_TIME } from "./ladder";
import { type Landing, landingOf } from "./landing";
import { type LivePitch, showPitch, showSwing, squares, TOO_LATE } from "./livePitch";
import type { Plan } from "./plan";
import { LOFT, RAISED, touchedIt } from "./words";

/** The picture slows down just before the ball leaves the hand. */
const EASES = 0.05;
/** Seconds, for whoever watches, from a tap until the bat gets there. Nobody swings in no time. */
const BAT_NEEDS = 0.05;
/**
 * Seconds from a picture being drawn until it is seen and a finger on it is felt. Somebody who taps
 * as the ball gets there is on time, so this comes off again.
 */
const LAG = { touch: 0.05, other: 0.035 } as const;
/** Seconds that the picture stays on, counted from the plate, the bat or where the ball came down. */
const LINGERS = { missed: 0.5, foul: 1.6, landed: 1.8 } as const;
/** A ball that still rolls is watched until it lies still, and up to this long after it came down. */
const ROLLS = 4;
/** Seconds that it is then seen lying there, so that the picture never leaves on its last move. */
const RESTS = 0.1;
/** Seconds after the bat got there from which another tap asks for the next pitch. */
const ENOUGH_SEEN = 0.6;
/** Seconds, for whoever watches, that a finger has to say up or down. The bat comes down meanwhile. */
const DECIDES = 0.11;
/** Seconds, for whoever watches, that the bat needs from there through the ball at least. */
const THROUGH = 0.04;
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
  /** Degrees more or less of climb that the finger or the key asked for. */
  loft: number;
  /** What stopped a ball that was hit. */
  stopped: Stop["by"] | null;
  /** What the batter had said he would do. */
  plan?: Plan | null;
  /** The same as `off`, for a tap to bunt. Null without a tap, and without a bunt. */
  buntOff?: number | null;
}

interface Options {
  /** Who throws this pitch. */
  game: (number: number) => PracticeGame;
  saved?: SavedPlayerLooks;
  choose: (number: number, by: Pick<PracticeGame, "kinds" | "pitcher">) => PitchCall;
  /** How many times slower the next pitch comes in. */
  slower: () => number;
  /** How much the bat makes up for. */
  forgiving?: () => Forgiving;
  /** How many balls the pitcher still has in his basket. With none left the coach pours him more. */
  ballsLeft?: () => number | undefined;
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
  /** What the swing is without a flick. */
  loft?: number;
  /** The ball waits for the bat a moment, so that the finger can still say where to with `steer`, up to `letGo`. */
  isTouch?: boolean;
  mayFlick?: boolean;
}

interface Swung {
  event: PitchEvent;
  off: number;
  loft: number;
  meets: number;
  /** When the bat gets there in the picture, and how fast the clock goes until then. */
  cracks: number;
  rate: number;
}

/** Somebody touched, and the bat is on its way down. Nothing is known yet of what comes of it. */
interface Started {
  /** When the bat gets there, by the clock of the ball's flight. The touch alone decides it. */
  at: number;
  /** What was asked for so far, and what a swing without a flick would be. */
  loft: number;
  usual: number;
  down: Downswing;
  /** The picture before it. */
  before: LivePitch;
  /** For how long the ball has been waiting for the bat, for whoever watches. */
  waited: number;
  /** The finger has said all it can. */
  isDecided: boolean;
}

/** A plan this long after the ball left the hand still counts, for a shape begun before. */
const PLAN_GRACE = 0.2;
/** Seconds before and after the ball is there in which a tap still gets the bunt down. */
const BUNT_WINDOW = 0.07;

/** One pitch after another. Knows the clock and the picture, and nothing about the screen. */
export class BattingRound {
  time = 0;
  number = 0;
  /** When the pitcher has the ball in his hand. */
  takes = 0;
  /** The coach has only just come out with a full bucket. */
  isNewBucket = false;
  private pours = false;
  private begins = 0;
  /** The pitcher on the mound. */
  game!: PracticeGame;
  private pitch!: PracticePitch;
  /** What the pitcher was told to throw, and what the pitch goes on from. */
  private call!: PitchCall;
  private left: LeftAt | null = null;
  private balls: number | undefined;
  private live!: LivePitch;
  /** The picture with nothing planned, and the plan. */
  private unplanned!: LivePitch;
  private planned: Plan | null = null;
  /** How far off a tap was that came too early or too late to get a bunt down. */
  private buntOff: number | null = null;
  private watched!: PitchEvent;
  private slow = 1;
  private forgiving: Forgiving = { timing: 1, read: 1 };
  private started: Started | null = null;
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
    if (this.planned === "take" || this.buntOff !== null) return false;
    return !this.started && !this.swung && this.time >= release && this.time <= plate + TOO_LATE;
  }

  get plan(): Plan | null {
    return this.planned;
  }

  /**
   * What the batter means to do with the pitch on its way. It can be said until the ball leaves the
   * hand, and for a moment after by somebody who `began` to say it before. Says whether it counts.
   */
  setPlan(plan: Plan | null, { began = false } = {}): boolean {
    const until = this.live.release + (began ? PLAN_GRACE * this.rate : 0);
    if (this.started || this.swung || this.leavesAt !== null || this.time >= until) return false;
    this.planned = plan;
    this.live = this.asPlanned(this.unplanned);
    return true;
  }

  private asPlanned(pitch: LivePitch): LivePitch {
    if (this.planned !== "bunt") return pitch;
    return squares(pitch, this.pitch.answer({ swing: "bunt" }), this.options.saved);
  }

  /** The ball has not left the hand yet. */
  get waiting(): boolean {
    return this.time < this.live.release;
  }

  /** This pitch comes in slower than in a real game. */
  get isSlowed(): boolean {
    return this.slow > 1;
  }

  /** The coach is on his way to the basket with more balls, or pours them in. */
  get isRefilling(): boolean {
    return this.pours && this.time < this.takes;
  }

  /** When the pitcher starts to throw. Until then there is time to read what came of the last one. */
  get windsUpAt(): number {
    const { script, release } = this.live;
    const pitcher = script.actors.find(({ role }) => role === "P");
    return pitcher?.segments.findLast(isDelivery)?.t0 ?? release;
  }

  /** A tap asked for the next pitch, before this one was over by itself. */
  get isCutShort(): boolean {
    return this.leavesAt !== null;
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
    if (landing) {
      const still = Math.min(this.live.script.ball.at(-1)!.t0, landing.t + ROLLS) + RESTS;
      return this.time > Math.max(landing.t + LINGERS.landed, still);
    }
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
    const { game, choose, ballsLeft } = this.options;
    this.left = this.number > 0 ? { script: this.live.script, time: this.time } : null;
    this.balls = ballsLeft?.();
    this.number += 1;
    this.started = this.swung = null;
    this.planned = null;
    this.buntOff = null;
    this.landing = null;
    this.settled = this.isShown = false;
    this.leavesAt = null;
    this.game = game(this.number);
    this.throws(choose(this.number, this.game));
    this.time = this.begins;
  }

  private throws(call: PitchCall): void {
    this.call = call;
    this.pitch = this.game.pitch(this.number, call);
    this.watched = this.pitch.answer({ swing: false });
    const shown = showPitch(this.watched, this.options.saved);
    const { pitch, begins, takes, pours, isNewBucket } = followOn(shown, this.left, this.balls);
    this.unplanned = pitch;
    this.live = this.asPlanned(pitch);
    this.begins = begins;
    this.takes = takes;
    this.pours = pours;
    this.isNewBucket = isNewBucket;
    this.setsSpeed();
  }

  private setsSpeed(): void {
    this.slow = this.options.slower();
    this.forgiving = this.options.forgiving?.() ?? { timing: 1, read: 1 };
  }

  /**
   * The player asked for other pitches or another speed. Until the pitcher winds up, that is for the
   * pitch he is getting ready for. After that it is for the next one. Says whether it is for this one.
   */
  chooseAgain(): boolean {
    if (this.time >= this.windsUpAt) return false;
    const call = this.options.choose(this.number, this.game);
    const isSame =
      call.kind === this.call.kind &&
      call.target.x === this.call.target.x &&
      call.target.y === this.call.target.y;
    if (isSame) {
      this.setsSpeed();
      return true;
    }
    const since = this.time - this.begins;
    this.throws(call);
    this.time = this.begins + since;
    return true;
  }

  /** Has the first pitch take at least so many seconds to come. The pitcher jogs in meanwhile. */
  waitFor(seconds: number): void {
    if (this.number === 1 && this.time === this.begins)
      this.time = Math.max(0, Math.min(this.time, this.live.release - seconds));
  }

  advance(seconds: number): void {
    if (this.started) return this.comeDown(this.started, seconds);
    const { swung } = this;
    const rate = swung && this.time < swung.cracks ? swung.rate : this.rate;
    this.time += seconds * rate;
    this.settle();
    if (this.isHit && this.time >= this.clearAt) this.show();
  }

  /** The hitter goes on while the ball waits. Then the engine is asked, once. */
  private comeDown(started: Started, seconds: number): void {
    const { hold } = started.down;
    const until = this.time + seconds * this.rate;
    if (until <= hold) {
      this.time = until;
      return;
    }
    started.waited += Math.min(seconds, (until - hold) / this.rate);
    this.time = hold + CRAWLS * Math.min(1, started.waited / DECIDES);
    if (started.isDecided || started.waited >= DECIDES) this.answer(started);
  }

  /** From when on everybody can see what became of the hit. */
  private get clearAt(): number {
    return this.live.stop?.t ?? this.landing?.t ?? this.swung!.meets + FOUL_IS_CLEAR;
  }

  private get outcome(): Outcome {
    const { swung, watched, isHit: touched, stopped, planned: plan } = this;
    const came = { touched, stopped, plan };
    // A bunt is not a swing: its timing is told apart, and it says nothing about the level.
    if (plan === "bunt") {
      const buntOff = swung ? swung.off : this.buntOff;
      return { ...came, event: swung?.event ?? watched, off: null, loft: 0, buntOff };
    }
    return swung
      ? { ...came, event: swung.event, off: swung.off, loft: swung.loft }
      : { ...came, event: watched, off: null, loft: 0 };
  }

  private show(): void {
    if (!this.isHit || this.isShown) return;
    this.isShown = true;
    this.options.onShown?.(this.outcome, this.landing);
  }

  private settle(): void {
    const { swung, settled } = this;
    if (settled || this.time < (swung ? swung.cracks : this.live.plate + TOO_LATE)) return;
    this.settled = true;
    this.options.onSettled(this.outcome);
  }

  /** A tap with the bat held out: the ball is met if it is there about now. */
  private bunt(now: number, lag: number): void {
    const { live: before, time } = this;
    const off = (now - lag * this.rate - before.plate) * this.forgiving.timing;
    if (Math.abs(off) > BUNT_WINDOW) {
      this.buntOff = off;
      return;
    }
    const event = this.pitch.answer({ swing: "bunt" });
    const { saved } = this.options;
    const shown = showSwing(before, event, { now: time, from: time, swings: before.plate, saved });
    const { meets, cracks, back, ...live } = shown;
    this.live = live;
    this.time -= back;
    this.swung = { event, off, loft: 0, meets, cracks, rate: this.rate };
    this.landing = event.outcome === "in_play" && !live.stop ? landingOf(live.script, meets) : null;
  }

  swing({ since, loft = 0, isTouch = false, mayFlick = false }: Tap): boolean {
    if (!this.canSwing) return false;
    const { release } = this.live;
    const now = this.time + since * this.rate;
    if (this.planned === "bunt") {
      this.bunt(now, isTouch ? LAG.touch : LAG.other);
      return true;
    }
    const needs = BAT_NEEDS - (isTouch ? LAG.touch : LAG.other);
    const at = Math.max(0.05, now + needs * this.rate - release);
    const { live: before, time } = this;
    // The ball waits where the bat would meet it, or where it is, for a late one.
    const hold = Math.max(time, Math.min(release + at, before.plate - JUST_BEFORE));
    const seen = (hold - time) / this.rate;
    const down = { now: time, hold, before: seen / (seen + DECIDES) };
    this.live = { ...before, script: startsDown(before.script, down, before.plate) };
    this.started = { at, loft, usual: loft, down, before, waited: 0, isDecided: !mayFlick };
    return true;
  }

  /** How far a pitch still has to come, from 1 to 0, and whether a swing now would be on time. */
  get timing(): { ahead: number; isNow: boolean } | null {
    const { release, plate } = this.live;
    if (this.started || this.swung || this.time < release || this.time > plate + TOO_LATE)
      return null;
    if (this.planned === "take" || this.buntOff !== null) return null;
    const isNow = Math.abs(this.time - plate) <= ON_TIME / this.forgiving.timing;
    return { ahead: Math.max(0, (plate - this.time) / (plate - release)), isNow };
  }

  /** The bat is on its way to the ball. */
  get isSwinging(): boolean {
    return this.started !== null || (this.swung !== null && this.time < this.swung.cracks);
  }

  /** How far the finger has gone up or down by now, in degrees; null for not far enough. */
  steer(loft: number | null): void {
    const { started } = this;
    if (!started || started.isDecided) return;
    started.loft = loft ?? started.usual;
    // There is no more than all of it, so nothing is left to wait for.
    started.isDecided = loft !== null && (loft >= LOFT.lift || loft <= LOFT.low);
  }

  /** The finger or the key came off. When it touched stays what counts. */
  letGo(): void {
    if (this.started) this.started.isDecided = true;
  }

  private answer({ at, loft, down, before }: Started): void {
    const { flight, answer } = this.pitch;
    const { timing, read } = this.forgiving;
    const { spot } = flight;
    const seen = flight.tracked ?? flight.seen;
    const aim = {
      x: spot.x + (seen.x - spot.x) * read,
      y: spot.y + (seen.y - spot.y) * read + RAISED,
    };
    const off = (at - flight.arrives) * timing;
    const event = answer(
      { swing: true, at: flight.arrives + off, aim, shape: { loft } },
      { protect: this.planned === "protect" },
    );
    const { saved } = this.options;
    const { meets, cracks, back, ...live } = showSwing(before, event, {
      now: down.now,
      down,
      from: this.time,
      swings: before.release + at,
      saved,
    });
    this.live = live;
    const { rate: usual } = this;
    this.time -= back;
    const rate = Math.min(usual, (cracks - this.time) / THROUGH);
    this.started = null;
    this.swung = { event, off, loft, meets, cracks, rate };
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
