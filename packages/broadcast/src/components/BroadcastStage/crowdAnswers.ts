import type { ScreenCall } from "@blipit/scene3d/bigscreen";
import type { CrowdReaction } from "@blipit/scene3d/timeline/types";

import type { StadiumAudio } from "../../audio/types";
import type { BroadcastScene } from "../../renderer/scene/BroadcastScene";

type Stands = Pick<BroadcastScene, "react">;
type Speakers = Pick<StadiumAudio, "playCrowd" | "playOrgan" | "playClapAlong">;

/** Longest fanfare that fits between two pitches. */
const FANFARE_SECONDS = 6;
/** The organist sees the play end before joining in, as after any other play. */
const FANFARE_AFTER = 1;
/** The organ stops a little before the show does. */
const LAST_NOTE = 0.6;

const LOUDNESS: Record<Exclude<ScreenCall, "clap">, readonly [CrowdReaction, number]> = {
  warm: ["applause", 0.6],
  loud: ["cheer", 0.75],
  loudest: ["roar", 0.9],
};

/** The home crowd is seen and heard doing it. */
const all = (stands: Stands, speakers: Speakers | null, reaction: CrowdReaction, much: number) => {
  stands.react(reaction, much, 1);
  speakers?.playCrowd(reaction, much, 1);
};

/** The big screen has asked for noise during play. A rally gets the organist going too. */
export const answerNoise = (
  stands: Stands,
  speakers: Speakers | null,
  { rally, unhurried }: { rally: boolean; unhurried: boolean },
): void => {
  all(stands, speakers, "applause", 0.9);
  if (rally && unhurried)
    speakers?.playOrgan("charge", { maxDuration: FANFARE_SECONDS, after: FANFARE_AFTER });
};

/** A show between innings has asked for something, with `seconds` of it left. */
export const answerScreen = (
  stands: Stands,
  speakers: Speakers | null,
  { call, seconds }: { call: ScreenCall; seconds: number },
): void => {
  // The stands clap by themselves to whatever the organ plays.
  if (call === "clap") speakers?.playClapAlong(seconds - LAST_NOTE);
  else all(stands, speakers, ...LOUDNESS[call]);
};
