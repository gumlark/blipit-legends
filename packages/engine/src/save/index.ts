import { openBook, writeBook } from "../book";
import type {
  Advance,
  Book,
  FielderNow,
  FlyTouch,
  Game,
  GameEvent,
  Phase,
  PitchFlight,
  PlayerId,
  Question,
  RunnerNow,
  Setup,
  Side,
  SwingAnswer,
  TeamNow,
} from "../contract";
import { kindsOf, PITCH_KINDS, playerOf, sheetProblem } from "../people";
import { isShape, isUmpire } from "../physics";
import { ENGINE_VERSION } from "../steps";

/**
 * Layout of a saved game. Goes up when a field changes meaning, or can hold something that an older
 * app doesn't know. 2: seven kinds of pitches, and the question for one lists the pitcher's own.
 */
export const SAVE_FORMAT = 2;

/** A half inning that is over, with everything that happened in it. */
export interface ClosedHalf {
  inning: number;
  batting: Side;
  events: GameEvent[];
}

/** A game with its box score and the events of the half inning being played. */
export interface Running {
  game: Game;
  book: Book;
  current: GameEvent[];
  /** Half innings that ended in the last `keepUp`, for the app to file away. */
  closed: ClosedHalf[];
}

/** One whole game as plain data, small enough to be written after every pitch. */
export interface SavedGame {
  format: number;
  /** Engine version that began it. */
  engine: string;
  setup: Setup;
  /** Where the game stands. Null once it is over. */
  snapshot: Omit<Game, "setup"> | null;
  current: GameEvent[];
  book: Book;
}

/** What a finished game leaves for a season: who pitched, and how much. */
export interface Workload {
  side: 0 | 1;
  pitcher: PlayerId;
  pitches: number;
  outs: number;
  started: boolean;
}

export const startRunning = (game: Game): Running => ({
  game,
  book: openBook(game.setup),
  current: [],
  closed: [],
});

/** Tracks are only for the picture and far bigger than the rest, so they are never saved. */
const withoutTrack = (e: GameEvent): GameEvent => {
  if (e.type === "playOver" && e.track) return { ...e, track: null };
  if (e.type !== "misplayed" || !e.glove) return e;
  const { glove: _, ...rest } = e;
  return rest;
};

/**
 * Adds what `advance` returned. Only the half inning in progress stays in `current`. Adding the
 * same result twice does nothing the second time.
 */
export const keepUp = (running: Running, { game, events }: Advance): Running => {
  const closed: ClosedHalf[] = [];
  let current = [...running.current];
  for (const e of events) {
    if (e.n < running.book.next) continue;
    // The end of the game belongs to the half inning that ended it.
    if (e.type === "gameEnd" && closed.length > 0) closed[closed.length - 1]!.events.push(e);
    else current.push(e);
    if (e.type !== "halfEnd") continue;
    const { inning, batting } = e;
    closed.push({ inning, batting, events: current.map(withoutTrack) });
    current = [];
  }
  return { game, book: writeBook(running.book, events), current, closed };
};

export const saveGame = ({ game, book, current }: Running): SavedGame => {
  const { setup, ...now } = game;
  const { phase } = now;
  const snapshot = {
    ...now,
    phase:
      phase.at === "live" && phase.play.track
        ? { ...phase, play: { ...phase.play, track: { ...phase.play.track, rows: [] } } }
        : phase.at === "dead" && phase.play?.track
          ? { ...phase, play: { ...phase.play, track: null } }
          : phase,
  };
  return {
    format: SAVE_FORMAT,
    engine: game.engine,
    setup,
    snapshot: phase.at === "final" ? null : snapshot,
    current: current.map(withoutTrack),
    book,
  };
};

export type Opened =
  | { ok: true; running: Running }
  | { ok: false; why: "newer" | "finished" | "damaged" };

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isSpot = (spot: unknown): boolean =>
  isObject(spot) && Number.isFinite(spot.x) && Number.isFinite(spot.y);

const isCount = (value: number, most: number): boolean =>
  Number.isInteger(value) && value >= 0 && value <= most;

const KINDS: readonly unknown[] = PITCH_KINDS;
const STYLES: unknown[] = ["balanced", "aggressive", "patient", "contact", "power"];

const validOpponents = (team: TeamNow, opponents: Setup["teams"][number]): boolean => {
  const ids = team.facedOnPitches;
  if (ids === undefined) return true;
  if (!Array.isArray(ids) || ids.length > team.battersFaced || ids.length > team.pitches)
    return false;
  const counts = new Map<PlayerId, number>();
  for (const id of ids) {
    if (typeof id !== "string" || !Object.prototype.hasOwnProperty.call(opponents.players, id))
      return false;
    const count = (counts.get(id) ?? 0) + 1;
    if (count > 2) return false;
    counts.set(id, count);
  }
  return true;
};

const isWholeTeam = (team: TeamNow): boolean =>
  team.batting.length === 9 &&
  isCount(team.up, 8) &&
  STYLES.includes(team.strategy) &&
  [team.bench, team.bullpen, team.used].every(Array.isArray) &&
  isCount(team.pitches, Number.MAX_SAFE_INTEGER) &&
  isCount(team.battersFaced, Number.MAX_SAFE_INTEGER) &&
  Number.isFinite(team.allowed) &&
  (team.thisHalf === undefined || isCount(team.thisHalf, team.pitches)) &&
  (team.finishedHalf === undefined || typeof team.finishedHalf === "boolean") &&
  [team.fielders, team.turns, team.settings].every(isObject);

const isFlight = ({ kind, speed, arrives, spot, seen, tracked, readTime }: PitchFlight): boolean =>
  KINDS.includes(kind) &&
  [speed, arrives].every((value) => Number.isFinite(value) && value > 0) &&
  isSpot(spot) &&
  isSpot(seen) &&
  (tracked === undefined || isSpot(tracked)) &&
  (readTime === undefined || (Number.isFinite(readTime) && readTime > 0));

const isSwing = (swing: SwingAnswer): boolean =>
  swing.swing === false ||
  swing.swing === "bunt" ||
  ((swing.swing === true || swing.swing === "check") &&
    Number.isFinite(swing.at) &&
    isSpot(swing.aim) &&
    isShape(swing.shape));

/** Earlier saves have neither a movement multiplier nor an impact history. */
const validMovement = ({ quick, pushed }: FielderNow | RunnerNow): boolean =>
  (quick === undefined || (Number.isFinite(quick) && quick > 0)) &&
  (pushed === undefined ||
    (isObject(pushed) &&
      [pushed.since, pushed.tick, pushed.change].every(Number.isFinite) &&
      Array.isArray(pushed.push) &&
      pushed.push.length === 2 &&
      Number.isFinite(pushed.push[0]) &&
      Number.isFinite(pushed.push[1])));

/** Beside his line, or on the ground after a collision. */
const validAside = ({ aside, down }: RunnerNow): boolean =>
  (aside === undefined ||
    (isObject(aside) && [aside.x, aside.z, aside.vx, aside.vz].every(Number.isFinite))) &&
  (down === undefined || Number.isFinite(down));

const validSlide = (r: RunnerNow, tick: number): boolean => {
  if (r.sliding !== undefined && typeof r.sliding !== "boolean") return false;
  const s = r.slide;
  if (s === undefined) return true;
  if (
    !s ||
    !["head", "feet", "hook"].includes(s.kind) ||
    !["enter", "held", "miss", "over", "return"].includes(s.phase)
  )
    return false;
  if (
    !isCount(s.bag, 4) ||
    s.bag < 1 ||
    (s.way !== 1 && s.way !== -1) ||
    (s.bag === 4 && s.way === -1)
  )
    return false;
  if (
    !isCount(s.start, tick) ||
    ![s.offset, s.lateral, s.speed, s.entry, s.aim, s.drag, s.brace].every(Number.isFinite)
  )
    return false;
  if (s.entry <= 0 || s.drag <= 0 || s.brace <= 0 || Math.abs(s.lateral) > 1 || Math.abs(s.aim) > 1)
    return false;
  const { contact, lost, retouch } = s;
  if (
    contact !== undefined &&
    (!Number.isFinite(contact) || contact < s.start - 1 || contact > tick)
  )
    return false;
  if (
    lost !== undefined &&
    (!Number.isFinite(lost) || contact === undefined || lost < contact || lost > tick)
  )
    return false;
  if (
    retouch !== undefined &&
    (!Number.isFinite(retouch) || lost === undefined || retouch < lost || retouch > tick)
  )
    return false;
  switch (s.phase) {
    case "enter":
    case "miss":
      return contact === undefined && s.speed > 0;
    case "held":
      return contact !== undefined && (lost === undefined || retouch !== undefined);
    case "over":
      return lost !== undefined && retouch === undefined;
    case "return":
      return retouch === undefined && (contact === undefined || lost !== undefined);
  }
};

const skidKind = (kind: string): boolean => kind === "dive" || kind === "slide";

const validFlyTouch = (touch: FlyTouch, tick: number): boolean =>
  !!touch &&
  Number.isFinite(touch.touchTick) &&
  touch.touchTick >= 0 &&
  touch.touchTick <= tick &&
  typeof touch.foul === "boolean" &&
  Array.isArray(touch.tagged) &&
  touch.tagged.every((id) => typeof id === "string");

const validFieldMotion = ({ tag, skid, pocket, lunge }: FielderNow, tick: number): boolean => {
  if (lunge?.kind !== undefined && !skidKind(lunge.kind)) return false;
  if (
    tag !== undefined &&
    !(
      tag &&
      isCount(tag.since, tick) &&
      (tag.began === undefined || (isCount(tag.began, tick) && tag.began >= tag.since)) &&
      typeof tag.runner === "string" &&
      Array.isArray(tag.offset) &&
      tag.offset.length === 3 &&
      tag.offset.every(Number.isFinite)
    )
  )
    return false;
  if (
    skid !== undefined &&
    !(
      skid &&
      skidKind(skid.kind) &&
      isCount(skid.knees, skid.stand) &&
      Number.isInteger(skid.stand)
    )
  )
    return false;
  if (
    pocket !== undefined &&
    !(
      pocket &&
      skid &&
      validFlyTouch(pocket, tick) &&
      tick < pocket.landing &&
      isCount(pocket.landing, skid.stand) &&
      Number.isFinite(pocket.shock) &&
      pocket.shock >= 0 &&
      Number.isFinite(pocket.grip)
    )
  )
    return false;
  return true;
};

const isWholePhase = (phase: Phase): boolean => {
  switch (phase.at) {
    case "between":
    case "set":
      return true;
    case "delivery":
      return KINDS.includes(phase.plan.kind) && isSpot(phase.plan.target);
    case "flight":
      return isFlight(phase.flight);
    case "plate":
      return isFlight(phase.flight) && isSwing(phase.swing);
    case "live": {
      const { ball, fielders, runners, control, intents, tick } = phase.play;
      const path = ball.mode === "held" ? null : ball.path;
      return (
        [ball, control, intents, phase.pitch].every(isObject) &&
        (ball.mode !== "thrown" ||
          ball.behindSecond === undefined ||
          (ball.to === 2 && typeof ball.behindSecond === "boolean")) &&
        (ball.mode !== "batted" ||
          ball.tip === undefined ||
          (validFlyTouch(ball.tip, ball.path.startTick) &&
            ball.tip.touchTick <= tick &&
            tick < ball.path.startTick + ball.path.lands)) &&
        fielders.length === 9 &&
        fielders.every(
          (f) =>
            [f.x, f.z, f.vx, f.vz, f.speed, f.arm, f.ran, f.busyUntil].every(Number.isFinite) &&
            validMovement(f) &&
            validFieldMotion(f, tick),
        ) &&
        runners.every(
          (r) =>
            [r.along, r.pace, r.speed, r.from, r.touched, r.starts].every(Number.isFinite) &&
            validMovement(r) &&
            validAside(r) &&
            validSlide(r, tick),
        ) &&
        (path === null ||
          ([path.startTick, path.lands].every(Number.isFinite) && Array.isArray(path.points))) &&
        Number.isFinite(tick)
      );
    }
    case "dead":
      return (
        phase.ruling.bases.length === 3 &&
        Array.isArray(phase.ruling.outs) &&
        isCount(phase.ruling.count.balls, 3) &&
        isCount(phase.ruling.count.strikes, 2)
      );
    default:
      return false;
  }
};

/** Has everything a game needs to go on. Throws, or says no, when something is missing. */
const isWhole = ({ setup, snapshot, book, current }: SavedGame): boolean => {
  const { now, phase, chosen, nextEvent, held, waiting } = snapshot!;
  return (
    (setup.rules.pickoffs === undefined || typeof setup.rules.pickoffs === "boolean") &&
    (now.disengagements === undefined ||
      (setup.rules.pickoffs === true &&
        Number.isSafeInteger(now.disengagements) &&
        now.disengagements > 0)) &&
    (phase.at !== "dead" ||
      phase.pickoff === undefined ||
      (setup.rules.pickoffs === true &&
        phase.pitch === null &&
        phase.play === null &&
        phase.pickoff.attempt === (now.disengagements ?? 0) + 1 &&
        phase.pickoff.runner === now.bases[phase.pickoff.base - 1]?.id &&
        ["out", "return", "advance", "excessDisengagement"].includes(phase.pickoff.result) &&
        [
          phase.pickoff.releaseTick,
          phase.pickoff.catchTick,
          phase.pickoff.returnTick,
          phase.pickoff.lead,
        ].every(Number.isFinite) &&
        Array.isArray(phase.pickoff.path.points))) &&
    setup.teams.length === 2 &&
    (setup.weather?.wetness === undefined ||
      (Number.isFinite(setup.weather.wetness) &&
        setup.weather.wetness >= 0 &&
        setup.weather.wetness <= 1)) &&
    (setup.weather?.park?.turf === undefined ||
      ["grass", "synthetic"].includes(setup.weather.park.turf)) &&
    setup.teams.every((sheet) => sheetProblem(sheet) === null) &&
    (setup.pitcherFormSeed === undefined || Number.isSafeInteger(setup.pitcherFormSeed)) &&
    [setup.seed, setup.rules.innings, now.inning, now.pitchNo].every(Number.isFinite) &&
    now.teams.length === 2 &&
    now.teams.every(isWholeTeam) &&
    validOpponents(now.teams[0], setup.teams[1]) &&
    validOpponents(now.teams[1], setup.teams[0]) &&
    now.bases.length === 3 &&
    now.bases.every((r) => r === null || typeof r.id === "string") &&
    isCount(now.outs, 3) &&
    isCount(now.balls, 3) &&
    isCount(now.strikes, 2) &&
    now.thrown.every((pitch) => KINDS.includes(pitch.kind) && isSpot(pitch.spot)) &&
    (now.style === null || STYLES.includes(now.style)) &&
    (!setup.umpires || isUmpire(setup.umpires.plate)) &&
    now.score.every(Number.isFinite) &&
    isWholePhase(phase) &&
    (chosen === null || isObject(chosen)) &&
    [held, waiting, now.asked, now.thrown, current, book.plays, book.decisions].every(
      Array.isArray,
    ) &&
    book.teams.every((team) => Array.isArray(team.mound) && isObject(team.batters)) &&
    // The book and the game are saved together, so they must have counted the same events.
    Number.isInteger(nextEvent) &&
    book.next === nextEvent
  );
};

/** In layout 1 a person who had to choose a pitch wasn't told which ones the pitcher throws. */
const withKinds = (setup: Setup, open: Question | null): Question | null => {
  if (open?.kind !== "pitch" || Array.isArray(open.context.kinds)) return open;
  const pitcher = open.seat.role === "player" ? open.seat.id : "";
  const kinds = kindsOf(playerOf(setup, open.seat.side, pitcher));
  return {
    ...open,
    context: { ...open.context, kinds },
    ifSilent: { ...open.ifSilent, kind: kinds[0]! },
  };
};

/**
 * Opens a saved game to play on. Never throws: a file from a newer app, a finished game and a
 * broken one each say so. A compatible save from an earlier version resumes with an upgrade notice.
 */
export const openSaved = (saved: unknown): Opened => {
  const damaged = { ok: false, why: "damaged" } as const;
  if (!isObject(saved) || !Number.isInteger(saved.format)) return damaged;
  if ((saved.format as number) > SAVE_FORMAT) return { ok: false, why: "newer" };
  if ((saved.format as number) < 1) return damaged;
  const whole = saved as unknown as SavedGame;
  if (whole.snapshot === null && isObject(whole.book)) return { ok: false, why: "finished" };
  try {
    if (!isWhole(whole)) return damaged;
  } catch {
    return damaged;
  }
  const { setup, snapshot, book, current } = whole;
  const versions = [snapshot!.engine, ...snapshot!.continuedBy];
  const continuedBy =
    versions[versions.length - 1] === ENGINE_VERSION
      ? snapshot!.continuedBy
      : [...snapshot!.continuedBy, ENGINE_VERSION];
  const open = withKinds(setup, snapshot!.open);
  const game: Game = { ...snapshot!, continuedBy, setup, open };
  return { ok: true, running: { game, book, current, closed: [] } };
};

export const workloads = (book: Book): Workload[] =>
  ([0, 1] as const).flatMap((side) =>
    book.teams[side].mound.map((pitcher, i) => {
      const { pitches, outs } = book.teams[side].pitchers[pitcher]!;
      return { side, pitcher, pitches, outs, started: i === 0 };
    }),
  );
