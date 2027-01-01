import type { PlayerFeatures, PlayerLook, TeamRecord } from "@blipit/league";
import type {
  BufferGeometry,
  Camera,
  Material,
  Mesh,
  Object3D,
  Scene,
  Texture,
  WebGLRenderer,
} from "three";

import type { ScreenCall } from "../bigscreen/calls";
import type { Vec3 } from "../field/geometry";
import type { GroundCare } from "../field/groundCare";
import type { Physique } from "../motion/physique";
import type { GloveKind } from "../motion/skeleton";
import type { SolvedPose } from "../motion/types";
import type { Rapier } from "../physics/rapier";
import type { Sponsor } from "../timeline/commercials";
import type { ShowKind } from "../timeline/shows";
import type { BigNetTouch, CrowdReaction, Pacing, PitchGrip } from "../timeline/types";
import type { Scuff } from "./ballpark/wear";

/** Contracts between the scene runner, the character library and the ballpark. */

export type QualityLevel = "low" | "medium" | "high" | "ultra";
export type TimeOfDay = "day" | "sunset" | "night";

export interface TeamLook {
  /** Merchandise keeps the original colors even if the road uniform changes. */
  fanColors?: { primary: string; secondary: string };
  fanShirts?: readonly { name: string; number: number }[];
  /** Matchup colors for the players. */
  primary: string;
  secondary: string;
  home: boolean;
  /** Short text for the cap and chest. */
  abbreviation: string;
  /** What the logo and the jersey are drawn from. */
  logo?: Pick<TeamRecord, "id" | "name" | "city" | "colors" | "logo" | "jersey">;
}

export interface CharacterSpec {
  /** Stable identity. Without a saved look, everything comes from this and who the teammates are. */
  id: string;
  /** For an umpire: everybody in the same crew. They all look different. */
  crew?: readonly string[];
  /** Only here while things are made ready; not worth fetching a face for. */
  passing?: boolean;
  /** Hair and beard to make ready with them, in place of what is saved with a player. */
  features?: PlayerFeatures;
  kind: "player" | "umpire" | "coach" | "crew";
  /** Size and build; an average athlete when left out. */
  physique?: Physique;
  look: TeamLook | null;
  jerseyName: string;
  jerseyNumber: string;
  head: "cap" | "helmet" | "mask" | "hockey" | "shell" | "none";
  /** The ear that a batting helmet covers; the left one if not said. */
  earFlap?: "l" | "r";
  glove: "none" | GloveKind;
  throws: "L" | "R";
  catcherGear: boolean;
}

export type Mood = "calm" | "focused" | "happy" | "annoyed" | "tired" | "shouting" | "hurt";

/** Infield clay on a uniform; each from 0, none, to 1, caked. */
export interface Dirt {
  /** From standing, kneeling and running all day: shoes, hems and knees. */
  worn: number;
  /** From feet-first slides. */
  hip: number;
  /** From head-first slides and dives. */
  chest: number;
}
/** What a mouth is busy with, whatever the mood. */
export interface MouthHabit {
  chewing: "gum" | "seeds" | null;
  act: MouthAct | null;
}
export interface MouthAct {
  kind: "bubble" | "spit" | "shell" | "talk" | "laugh";
  /** Seconds into it. For `spit` and `shell` 0 is when it leaves the lips; before that is negative. */
  at: number;
  /** How long all of it takes; a bubble pops at the end. */
  seconds: number;
}

/** What someone's face should show right now. */
export interface FaceCue {
  mood: Mood;
  /** 0 barely … 1 fully. */
  intensity: number;
  /** World point the eyes follow, or null to look ahead. */
  lookAt: readonly [number, number, number] | null;
  habit?: MouthHabit;
  /** Presentation seconds, so that faces pause with the broadcast. */
  time: number;
}

export interface BatCarry {
  /** The practice bat keeps its real dimensions across character scales. */
  drill?: boolean;
  /** Presentation seconds. */
  time: number;
  /** How fast its holder moves over the ground, in metres a second. */
  pace: number;
  /** True in the first picture of a play that follows the last one, whose clock starts again. */
  opens?: boolean;
}

export interface Character {
  /** Add to the scene; position and rotation.y are set by the scene runner. */
  object: Object3D;
  /** Uniform scale relative to the 1.83 m reference athlete. */
  scale: number;
  applyPose(pose: SolvedPose): void;
  /**
   * Show or hide the bat, held in the bottom hand along the pose's bat direction. `hand` is the
   * bottom hand; without it, the hand nearer the knob. `carry` says how it is carried, so that it
   * hangs beside the leg of someone at rest; without it, that happens at once.
   */
  setBat(
    direction: readonly [number, number, number] | null,
    hand?: "l" | "r",
    carry?: BatCarry,
  ): void;
  /** Lays the fingers of a hand on a ball, as far as `share` says. Call after `setBat`. */
  setBall?(hand: "l" | "r", share: number, grip?: PitchGrip): void;
  /**
   * Lets long hair and beards swing on to this moment. Call once the pose and place are set.
   * Without it they only go along with the head. `gradually` says that they could be seen to hang still in the
   * picture before, so they go on from there. Says whether they still move, unless that is up to
   * the `moveHair` of their library, which has to follow.
   */
  swing?(carry: BatCarry, gradually?: boolean): boolean;
  /** Instead of `swing`, for somebody far away: lets the hair down and leaves it hanging still. */
  hangHair?(carry: BatCarry): void;
  /** Moves the face. Call after `applyPose`; ignored unless the close-up model is showing. */
  setFace?(cue: FaceCue): void;
  /** How dirty the uniform is. */
  setDirt?(dirt: Dirt): void;
  /** How far the softest body would go on against its bones, from `softGive`. Lean men hardly show it. */
  setGive?(give: Vec3): void;
  /** Leaves the head out of the picture, for a camera that looks out of it. Its shadow stays. */
  setHeadless?(headless: boolean): void;
  /** The hand carries the cap while the hair still fits underneath it. */
  setCapLifted?(lifted: boolean): void;
  /** Pick a level of detail for the distance from the camera in metres. */
  setDistance(metres: number): void;
  /** True once someone built with a borrowed face could be built again with their own. */
  outdated?(): boolean;
  dispose(): void;
}

export interface ShelfGlove {
  base: readonly [number, number, number];
  yaw: number;
  pose: "pocket" | "fingers" | "wrist";
  tone: number;
}

export interface CharacterLibrary {
  /** Available once the equipment models and uniform textures are loaded. */
  shelfGloves?(places: readonly ShelfGlove[]): Mesh<BufferGeometry, Material> | null;
  /**
   * A catcher's mask, a batting helmet or a cap by itself, in the team's colors, about its middle.
   * An umpire's without a team's look.
   */
  looseGear?(
    look: TeamLook | null,
    worn: { head: "mask" | "hockey" | "helmet" | "cap"; earFlap?: "l" | "r" },
  ): Mesh<BufferGeometry, Material> | null;
  create(spec: CharacterSpec): Character;
  /** Gets people ready who weren't in the rosters: their saved looks, if any, and their faces. */
  welcome(people: readonly { id: string; look?: PlayerLook }[]): Promise<void>;
  /**
   * Goes on with work that takes longer than one picture, for that many milliseconds. Nobody has
   * their single hairs before. Returns whether there is more to do.
   */
  tend?(milliseconds: number): boolean;
  /** Hands in Rapier, already started. From then on hair moves by its physics. */
  usePhysics?(rapier: Rapier): void;
  /** The air that hair hangs in. Without weather it stands still. */
  setWind?(weather: Pick<ParkWeather, "windMph" | "windTowardDeg"> | null): void;
  /**
   * Moves the hair of everybody who was asked to `swing`, all at once. Call it when they have their
   * pose, before every picture of theirs, with the same time. Says whether any of it still moves.
   */
  moveHair?(time: number): boolean;
  /** Resolves once everybody's logos are drawn, or can't be. */
  logosDrawn?(): Promise<void>;
  /** Frees what the graphics card holds of faces that nobody wears now. They stay loaded. */
  rest?(): void;
  /** Change caps, gloves and gear without rebuilding the body. */
  dispose(): void;
}

/** People are named by their stable `CharacterSpec` ids. */
export interface TeamRoster {
  everyone: readonly string[];
  /** Of those, the relievers, who are out of sight until they are called. */
  bullpen?: readonly string[];
  /** Needed for the first picture. */
  playing: readonly string[];
  /** Saved with the players. The others get a look that differs from these. */
  looks?: Readonly<Record<string, PlayerLook>>;
}

/** A team's logos as SVG. One that is missing isn't worn. */
export interface TeamDrawings {
  /** Worn on the left sleeve. */
  mascot?: string;
  /** Worn on the front of caps and batting helmets, in place of a plain letter. */
  letter?: string;
  /** Worn on the front of the jersey, in place of the abbreviation. */
  chest?: { picture: string; size: ChestLogoSize };
}
/** A small logo sits over the heart; a big one fills the front. */
export type ChestLogoSize = "small" | "big";

/** Draws a team's logos in the colors it wears on the field. Null for a team that wears none. */
export type DrawLogos = (
  look: Pick<TeamLook, "logo" | "primary" | "secondary" | "home">,
) => Promise<TeamDrawings | null>;

/** Draws the logo that a team paints on its field, as a square SVG. Null for a team without one. */
export type DrawFieldLogo = (
  look: Pick<TeamLook, "logo" | "primary" | "secondary">,
) => Promise<string | null>;

export type LoadCharacterLibrary = (options: {
  /** Lets teammates get different faces, and only the faces of this game be fetched. */
  rosters?: readonly TeamRoster[];
  quality: QualityLevel;
  baseUrl: string;
  /** Fetch only these faces, for a picture of a few known people. */
  faces?: readonly string[];
  onProgress?: (fraction: number) => void;
  /** Without it nobody wears a team's logo, only its letters. */
  drawLogos?: DrawLogos;
  /** Called when a team's logo appears on its uniforms, a moment after the first player. */
  onLogo?: () => void;
  signal?: AbortSignal;
}) => Promise<CharacterLibrary>;

/** What the stands need to clap and sing along. Its clock stops while the broadcast is paused. */
export interface CrowdMusic {
  /** Seconds from now until the music starts, after any announcement. */
  startsIn: number;
  /** When hands come together, in seconds from the start of the music. */
  claps: readonly number[];
  /** How long the music lasts. */
  seconds: number;
  /** The crowd sings this one. */
  sung: boolean;
}

export interface ScoreboardFeed {
  away: string;
  home: string;
  score: readonly [number, number];
  inning: number;
  half: 0 | 1;
  balls: number;
  strikes: number;
  outs: number;
  /** Stable text for this one game, so two games of the same teams get different shows. */
  game?: string;
  /** Set while an old play is shown. Another moment is not what happened next. */
  moment?: number;
  /** How fast the viewer has it played, which decides how long a break lasts. */
  pacing?: Pacing;
  /** Whose joke commercial belongs to the break before this half, if there is one. Set all half long,
   * and at every pacing, so show it only during the break and never in a fast game. */
  commercial?: Sponsor | null;
  /**
   * Which of its three lines is being said, so that picture and words land together: null while the
   * first is still to come. Left out when nobody reads it, and the screen keeps its own time.
   */
  commercialLine?: 0 | 1 | 2 | null;
  /** True until the teams have been introduced, before anyone bats. */
  opening?: boolean;
  /** Left out for a game that has none, from before games had weather. */
  weather?: BoardWeather;
  /** What the big screen puts on in the break before this half, if anything. Set all half long. */
  show?: ShowKind | null;
  /** Missing until a game is on. */
  stats?: BoardStats;
  /** In practice this is all that the screen and the board under it show. */
  practice?: PracticeBoard;
}

export interface PracticeBoard {
  /** Such as "Batting practice". */
  title: string;
  /** What the last ball did. */
  big: { label: string; value: string };
  small?: string;
  /** Numbers since practice began, four at most. */
  totals: readonly { label: string; value: string }[];
}

/** What the game is played in, in words for people. */
export interface BoardWeather {
  degrees: number;
  /** Such as "Warm". */
  feel: string;
  /** Such as "wind blowing out to left". */
  wind: string;
  damp: boolean;
}

/** What the stadium screen says beyond the score. Pairs are [away, home]. */
export interface BoardStats {
  /** Runs by inning, from the first. */
  runs: readonly [readonly number[], readonly number[]];
  hits: readonly [number, number];
  homers: readonly [number, number];
  /** Strikeouts by each side's pitchers. */
  strikeouts: readonly [number, number];
  /** `today` reads "2-for-3, HR, 2 RBI", or null before a first completed turn at bat. */
  batter: { id: string; name: string; today: string | null };
  /** Strikeouts are null when a save does not know them. */
  pitcher: { name: string; pitches: number; strikeouts: number | null };
  /** A runner on second or third. */
  scoringPosition: boolean;
  final: boolean;
}

export interface Ballpark {
  /** Install shared gear after the park and players finish loading in parallel. */
  stockDugouts?(library: CharacterLibrary): void;
  /** Per frame. `time` is presentation seconds, so pausing the broadcast pauses the crowd. */
  update(time: number, dt: number, camera: Camera): void;
  /** Crowd response; `favors` decides which supporters celebrate and which deflate. */
  react(reaction: CrowdReaction, intensity: number, favors: 0 | 1 | null): void;
  /**
   * Music the crowd can hear, or null when it stops. Comes before a `stretch` reaction, so that
   * they sing with the organ and not with the announcement. Without it they keep their own time.
   */
  keepTime(music: CrowdMusic | null): void;
  /** Swings the gate of a team's bullpen: 0 is shut, 1 is wide open. */
  openGate(team: 0 | 1, share: number): void;
  /** Pushes the net behind the plate out where a ball flew into it, `since` seconds ago. */
  pushNet(touch: BigNetTouch | null, since: number): void;
  /** Lets that net swing by Rapier, which has to be started. Until then a formula moves it. */
  usePhysics?(rapier: Rapier): void;
  /**
   * Turns the board behind the plate to its sign for a half inning, counted from 0. Give it the
   * half of the play on screen, so that a replay has the sign the play had.
   */
  turnSign(half: number): void;
  /** Shows the infield as the grounds crew and the players have left it at the moment on screen. */
  tendGround(care: GroundCare): void;
  /** Shows the chalk as shoes have rubbed it since the first pitch. */
  wearGround(scuffs: readonly Scuff[]): void;
  /** How dirty home plate is, and how far across it the umpire's brush has come, both 0 to 1. */
  dirtyPlate(dirt: number, brushed?: number): void;
  /**
   * How much of the game has been played at the moment on screen, in half innings, with each out as
   * a third of one. A game that starts at sunset gets darker with it. Cheap enough for any frame.
   */
  setPlayed(halves: number): void;
  /**
   * The weather at the moment on screen, or null for a game without any. The sky, the light and the
   * flags follow it. Cheap when nothing changed.
   */
  setWeather(weather: ParkWeather | null): void;
  /** From 0 by day to 1 under the lights, for the picture's own finish. */
  readonly night: number;
  /** Returns true when the big screen has just asked the home crowd for noise. */
  setScoreboard(feed: ScoreboardFeed): boolean;
  /**
   * Hears what a show on the big screen asks of the crowd, and how many seconds of the show are
   * left. Nobody is asked while the viewer wants less movement, since the show stays away then.
   */
  hearScreen(listener: ((call: ScreenCall, seconds: number) => void) | null): void;
  /**
   * Where the ball is, for fans to watch, and where it comes down if that is `soon`, in seconds of
   * the viewer's own clock. Null once nothing is coming, so that nobody goes for a skipped ball.
   */
  watchBall(at: Vec3 | null, soon: { at: Vec3; seconds: number } | null): void;
  /** A picture for a batter's card on the big screen. It is shown only while they are up. */
  setPortrait(playerId: string, picture: CanvasImageSource): void;
  /**
   * Shows this on the big screen while a batter is up, once their card has been seen. Everything
   * else the screen has to say comes first. Null gives the screen back.
   */
  setLivePicture(picture: Texture | null): void;
  /** Whether the big screen has time for a live picture now. Filming at other times is wasted. */
  wantsLivePicture(): boolean;
  /**
   * Swaps in lighter stands for a second camera, whose picture is small. Call what it returns once
   * that picture is drawn, and the viewer's own stands are back as they were.
   */
  film(time: number, camera: Camera): () => void;
  /** Leaves out the fan at this spot and those just in front of it, for someone watching there. */
  keepClear(seat: readonly [number, number, number] | null): void;
  setReducedMotion(reduced: boolean): void;
  dispose(): void;
}

/** The game's own weather. Only shown here; what it does to the ball is up to the game. */
export interface ParkWeather {
  temperatureF: number;
  windMph: number;
  /** Where the wind blows toward: 0 center field, 90 the first-base side, 180 home plate. */
  windTowardDeg: number;
  /** Water on the ground, from 0 to 1. Dry when left out. */
  wetness?: number;
}

/** Pre-game league crowd. The share is how much of the seats is taken, at any quality. */
export interface Attendance {
  readonly seed: number;
  readonly share: number;
}

export type CreateBallpark = (options: {
  scene: Scene;
  renderer: WebGLRenderer;
  quality: QualityLevel;
  timeOfDay: TimeOfDay;
  /** At the start. The light around the park is taken once, in this weather. */
  weather?: ParkWeather | null;
  /** [away, home] */
  teams: readonly [TeamLook, TeamLook];
  /** Stable text; seeds signage and crowd variety without the game PRNG. */
  identity: string;
  attendance?: Attendance;
  baseUrl: string;
  /** Without it the home team's letters are painted on the grass in place of its logo. */
  drawFieldLogo?: DrawFieldLogo;
  signal?: AbortSignal;
  /** How far the work is that follows its downloads: 0 as soon as they are done. */
  onProgress?: (fraction: number) => void;
}) => Promise<Ballpark>;
