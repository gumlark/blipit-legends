import type {
  BallPath,
  BatterResult,
  Call,
  CheckedSwing,
  Effort,
  FieldSkid,
  Game,
  GloveMoment,
  Launch,
  OutMade,
  Pickoff,
  PitchFlight,
  Ruling,
  Situation,
  SwungBat,
  Track,
} from "./game";
import type { Bag, FieldSpot, PlayerId, Side } from "./people";
import type {
  AskKind,
  DecidedBy,
  GroundSpot,
  Order,
  Question,
  Seat,
  Strategy,
  SwingAnswer,
  ThrowTo,
  Why,
} from "./seats";

export type RefusalReason =
  | "noSuchQuestion"
  | "notAnOption"
  | "notInGame"
  | "alreadyUsed"
  /** A bench player can't take the mound from the field; that takes a reliever. */
  | "notAPitcher"
  | "threeBatterMinimum"
  | "ballIsLive"
  | "ballIsDead"
  | "seatNotHeld"
  | "gameOver";

/** What moving a game on gives back. */
export interface Advance {
  game: Game;
  events: GameEvent[];
}

/** One recorded fact. Screens, the picture, stats and saves all read these and nothing else. */
export type GameEvent = { n: number; pitchNo: number } & EventBody;

export type EventBody =
  | { type: "gameStart" }
  | { type: "halfStart"; inning: number; batting: Side; runnerOnSecond: PlayerId | null }
  | { type: "asked"; question: Question }
  | {
      type: "decided";
      seat: Seat;
      kind: AskKind;
      by: DecidedBy;
      value: unknown;
      /** Chance of success the seat was shown or worked out, if there was one. */
      chance: number | null;
    }
  | { type: "ordered"; order: Order }
  | { type: "refused"; reason: RefusalReason; order: Order | null }
  /** One player takes another's place. `as` is what for. */
  | {
      type: "changed";
      side: Side;
      out: PlayerId;
      in: PlayerId;
      as: "bat" | "run" | "field" | "pitch";
      by: "person" | "computer";
      /** A pitcher who leaves the mound but bats on, as the designated hitter. */
      stays: boolean;
    }
  /** The computer changed its team's strategy. A person's change is an `ordered` event. */
  | { type: "strategy"; side: Side; value: Strategy }
  | { type: "seat"; seat: Seat; holder: "person" | "computer" }
  | { type: "pickoff"; pickoff: Pickoff }
  | { type: "pitch"; pitcher: PlayerId; batter: PlayerId; flight: PitchFlight }
  /** What the batter did with the pitch, just before the `call` or the `contact`. */
  | {
      type: "swing";
      batter: PlayerId;
      answer: SwingAnswer;
      /** Where the bat is at `answer.at`, hit or miss. Only for a swing that somebody shaped. */
      bat?: SwungBat;
    }
  | {
      type: "call";
      call: Call;
      /** A swept ball fouled out of play. The picture may show it, but there is no live contact. */
      deflection?: Launch;
      /** Balls and strikes before the pitch. */
      count: { balls: number; strikes: number };
      /** False when the umpire missed a taken pitch. */
      correct: boolean;
      /** Only when the batter tried to hold up. */
      check?: CheckedSwing;
      /** Off the bat straight into the catcher's glove, and held: a strike like any miss, and live. */
      tip?: true;
      /** The same, but he couldn't hold it, so it is a foul. `offTheMitt` tells where it went. */
      unheld?: true;
    }
  /**
   * A pitch in the dirt that the catcher didn't pick: he went down in front of it, `aside` metres
   * toward first base. `path` begins as the pitch passes the front of the plate, at tick 0 of the play.
   */
  | { type: "blocked"; by: PlayerId; aside: number; path: BallPath }
  | { type: "contact"; batter: PlayerId; launch: Launch }
  | { type: "going"; runner: PlayerId; to: Bag }
  | { type: "infieldFly" }
  | {
      type: "fielded";
      by: PlayerId;
      inAir: boolean;
      effort: Effort;
      skid?: FieldSkid;
      tick: number;
      touchTick?: number;
    }
  | {
      type: "misplayed";
      by: PlayerId;
      how: "drop" | "throw";
      effort: Effort;
      tick: number;
      touchTick?: number;
      skid?: FieldSkid;
      deflection?: BallPath;
      /** The ball's way through the glove until `deflection` begins. */
      glove?: readonly GloveMoment[];
      untouched?: boolean;
    }
  /** A dive or a leap that came up empty. Never an error. */
  | { type: "missed"; by: PlayerId; how: "dive" | "leap"; tick: number; skid?: FieldSkid }
  /** A runner or a fielder chose something that isn't routine. */
  | {
      type: "chose";
      by: PlayerId;
      what: "advance" | "throw" | "dive" | "leap";
      why: Why;
      tick: number;
    }
  | { type: "threw"; by: PlayerId; to: ThrowTo; tick: number; path?: BallPath; fromKnees?: true }
  /** A throw struck a runner and bounced off him. The ball stays live. `by` threw it. */
  | { type: "struck"; runner: PlayerId; by: PlayerId; tick: number; path?: BallPath }
  /**
   * Somebody ran into `by`, or the other way round, and went down. He is up again at tick `stands`.
   * `push` is what the blow changed about his speed over the ground, in m/s.
   */
  | {
      type: "fell";
      who: PlayerId;
      by: PlayerId;
      tick: number;
      stands: number;
      push: GroundSpot;
      skid?: FieldSkid;
    }
  | { type: "touched"; runner: PlayerId; bag: Bag; tick: number }
  | { type: "out"; out: OutMade }
  | { type: "ballOver"; how: "fence" | "bounce" | "foul" | "outOfPlay"; tick: number }
  /** The last-resort stop: a play ran too long and runners were sent to their bags. */
  | { type: "stopped"; tick: number }
  | {
      type: "playOver";
      pickoff?: Pickoff;
      batting: Side;
      batter: PlayerId;
      pitcher: PlayerId;
      ruling: Ruling;
      /** Who picked up a ball in play first, for "grounds out to short". */
      fieldedBy: FieldSpot | null;
      steal: { runner: PlayerId; to: Bag; safe: boolean } | null;
      /** A pitch that got away. */
      away: "wildPitch" | "passedBall" | null;
      errors: PlayerId[];
      launch: Launch | null;
      /** Where the batted ball came down, or would have had nobody caught it. */
      landing: GroundSpot | null;
      /** Caught at the wall, on its way out: a home run taken away. */
      robbed?: true;
      track: Track | null;
      /** Score, outs, count and bases right after the play. */
      after: Pick<Situation, "score" | "outs" | "balls" | "strikes" | "bases">;
    }
  | { type: "halfEnd"; inning: number; batting: Side }
  | { type: "gameEnd"; score: [number, number]; walkOff: boolean };

export type EventOf<T extends EventBody["type"]> = Extract<GameEvent, { type: T }>;
export type { BatterResult };
