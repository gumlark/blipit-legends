import type { PitchKind } from "@blipit/engine";

/** Every pitch that a game can show. */
export type PitchType = PitchKind;

const PITCH_NAMES: Record<PitchType, string> = {
  ...{ fastball: "Fastball", sinker: "Sinker", cutter: "Cutter" },
  ...{ slider: "Slider", curveball: "Curveball", changeup: "Changeup", splitter: "Splitter" },
};

/** Short display name used in play-by-play log messages. */
export const pitchName = (pitch: PitchType): string => PITCH_NAMES[pitch];
