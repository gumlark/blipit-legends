import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { CrowdMusic } from "@blipit/scene3d/renderer/types";
import type {
  ActorRole,
  BenchLine,
  CrowdReaction,
  Cue,
  OrganPiece,
  PlayerCall,
  SoundId,
  Touch,
  UmpireCall,
} from "@blipit/scene3d/timeline/types";

export type { CrowdMusic };

export type AudioChannel = "booth" | "crowd" | "effects" | "music" | "pa";

/** A sound that ends together with something else: a pitch as it arrives, a swing at the crack. */
export interface Lasting {
  /** It goes on for at most so many seconds from now. Does nothing once it is over. */
  lasts(seconds: number): void;
}

/** Shared by Classic and 3D. Every method is safe to call before audio is unlocked. */
export interface StadiumAudio {
  /** Resume the AudioContext from a user gesture. */
  unlock(): Promise<void>;
  /**
   * Leaves the connection to something more urgent: only the crowd's hum is fetched until this
   * is called with false.
   */
  holdClips(held: boolean): void;
  /** 0–1. A channel at 0 schedules nothing. */
  setVolume(channel: AudioChannel, volume: number): void;
  /**
   * Freeze or resume everything, including tails, with a short fade. `murmurs` leaves the stands
   * quietly to be heard meanwhile.
   */
  setPaused(paused: boolean, murmurs?: boolean): void;
  /** Stop scheduled and sounding one-shots: skip, replay seek, view change. */
  flush(): void;
  /** Listener follows the camera in 3D; null = plain stereo for Classic. */
  setListener(pose: { position: Vec3; forward: Vec3 } | null): void;
  /**
   * On TV or radio, field microphones bring the action close and the broadcast's own music opens
   * a break. Off it, the listener sits in the park: the farther the seat, the quieter, duller and
   * later the field sounds, with the crowd all round.
   */
  setOnAir(onAir: boolean): void;
  /** Baseline crowd energy 0–1 from the game situation. */
  setExcitement(level: number): void;
  /** Makes the sounds of a play after a moment of it ahead, so that none keeps a picture waiting. */
  prepareSounds(cues: readonly Cue[], after?: number): void;
  /**
   * `seconds` is how long it goes on, for a sound that lasts as long as what makes it. What comes
   * back can change that later. `touch` is how hard it was, where that is known.
   */
  playSound(
    sound: SoundId,
    at: Vec3 | null,
    gain: number,
    seconds?: number,
    touch?: Touch,
  ): Lasting | null;
  playUmpire(call: UmpireCall): void;
  /** A fielder shouting to the others. Nothing is heard if they have no recording of it. */
  playPlayer(call: PlayerCall, by: ActorRole, at: Vec3): void;
  /** Someone in the home dugout. Silent when the same words were heard a short while ago. */
  playBench(line: BenchLine): void;
  playCrowd(reaction: CrowdReaction, intensity: number, favors: 0 | 1 | null): void;
  /**
   * Returns the seconds the piece will last; it fades out by `maxDuration`. When a home hitter
   * walks up, named by place in the order, their own song plays instead if all of it fits.
   * `after` holds the first note back for so many seconds of `maxDuration`.
   */
  playOrgan(
    piece: OrganPiece,
    options: { maxDuration: number; walkUp?: number | null; after?: number },
  ): number;
  /**
   * A spoken commercial over the park's loudspeakers, one recorded line after another, in place of
   * the organ, which comes back if there is time. Nothing is heard unless all of it has arrived
   * and ends within `maxDuration` from now. Whatever ends the organ's number ends this too.
   * `onLine` hears the number of each line as it starts, or null if it won't be read at all.
   */
  playCommercial(
    lines: Promise<string[] | null>,
    options: { maxDuration: number; onLine?: (line: number | null) => void },
  ): void;
  /**
   * The organist leads the park in clapping for up to `seconds`. The number for the break waits
   * until it is over, and is left out if little of the break remains.
   */
  playClapAlong(seconds: number): void;
  /** Fade whatever the organ is playing, e.g. as the pitcher comes set. */
  fadeOrgan(seconds: number): void;
  /**
   * Hears about each tune as it is scheduled, even while the crowd is muted, and null when one is
   * faded or stopped. A tune that plays to its end sends nothing more. Returns the unsubscriber.
   */
  onMusic(listener: (music: CrowdMusic | null) => void): () => void;
  /** Node for synthesized speech; ducks crowd and music while it is sounding. */
  boothInput(): AudioNode | null;
  dispose(): void;
}

export type CreateStadiumAudio = (options: {
  /** Home ballpark identity: picks organ registration, keys and repertoire order. */
  identity: string;
  /** Stable text for this matchup, so one park's organist varies the program between games. */
  game?: string;
}) => StadiumAudio;
