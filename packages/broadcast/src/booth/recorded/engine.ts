import { createRecordedVoice as createVoice, type VoiceLibrary } from "@gumlark/blipit-voices";

import type { BoothLine } from "../types";
import { PRIORITY } from "../writer/context";
import { saved } from "./saved";

export interface RecordedVoice {
  /** This line is spoken from recordings. */
  has(line: BoothLine): boolean;
  prepare(line: BoothLine): Promise<void>;
  /** False if the audience never heard all of it. */
  speak(line: BoothLine, signal: AbortSignal): Promise<boolean>;
  /** Fetches the list of recordings, for a booth that is turned on mid-game. */
  warm(): Promise<void>;
  setPaused(paused: boolean): void;
  setVolume(volume: number): void;
  dispose(): void;
}

export function createRecordedVoice(
  library: VoiceLibrary,
  output: () => AudioNode | null,
  options?: { keep?: boolean },
): RecordedVoice {
  const voice = createVoice(library, saved, output, options);
  return {
    ...voice,
    has: (line) => Boolean(line.clips?.length),
    prepare: (line) => voice.prepare({ clips: line.clips ?? [] }),
    speak: (line, signal) =>
      voice.speak(
        {
          clips: line.clips ?? [],
          within: line.within ?? (line.priority >= PRIORITY.call ? 900 : 2200),
        },
        signal,
      ),
    // The mixer already applies the selected level.
    setVolume: (level) => voice.setVolume(level > 0 ? 1 : 0),
  };
}
