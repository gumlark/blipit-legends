import { loadGameEngine } from "@feat/gameplay/engineAdapter";

import { savedPlays } from "@test/plays/saved/savedPlays";

/** These recordings already use the current positions of first and third. */
export const recordedPitch = async (
  file: unknown,
  { seed, seq }: { seed: number; seq: number },
) => {
  await loadGameEngine();
  const pitch = savedPlays(file).find(
    (play) => play.seed === seed && play.event.seq === seq,
  )?.event;
  if (pitch?.kind !== "pitch" || !pitch.recorded?.track)
    throw new Error(`Missing recorded pitch at event ${seq} of game ${seed}`);
  return pitch;
};
