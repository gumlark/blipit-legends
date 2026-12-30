/** Metres a second into the net: hardly to be heard, and as loud as it gets. */
const SPEED = { faintest: 4, loudest: 40 } as const;
/** The crack of the bat is at 1. */
const LOUDNESS = { from: 0.2, to: 0.8 } as const;
/** Seconds after the crack from which on it is heard in full: a thump before that makes it hollow. */
const CLEAR_OF_CRACK = 0.4;

/** How loud a ball is in a cord net that it hits at `speed`, so many seconds after the bat hit it. */
export const netLoudness = (speed: number, sinceCrack = Infinity): number => {
  const { faintest, loudest } = SPEED;
  const hard = Math.min(1, Math.max(0, (speed - faintest) / (loudest - faintest)));
  const clear = Math.min(1, Math.max(0, sinceCrack / CLEAR_OF_CRACK));
  return (LOUDNESS.from + (LOUDNESS.to - LOUDNESS.from) * hard) * clear;
};
