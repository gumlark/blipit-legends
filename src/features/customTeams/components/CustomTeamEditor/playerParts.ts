import type { PlayerLook } from "@storage/types";

/** The parts of a look that are picked and rolled together. */
export const LOOK_PARTS = ["face", "hair", "body", "gear"] as const;

export type LookPart = (typeof LOOK_PARTS)[number];

export const isLookPart = (value: string): value is LookPart =>
  LOOK_PARTS.some((part) => part === value);

/** The pages of one player, in order. Another one only needs a line here and a panel. */
export const PLAYER_TABS = [
  { id: "info", label: "Info" },
  { id: "face", label: "Face" },
  { id: "hair", label: "Hair" },
  { id: "body", label: "Body" },
  { id: "gear", label: "Gear" },
  { id: "ratings", label: "Ratings" },
] as const;

export type PlayerTab = (typeof PLAYER_TABS)[number]["id"];

/** `look` with what `source` wears and holds. A mask nobody picked is left as it is. */
export const withGear = (look: PlayerLook, source: PlayerLook): PlayerLook => ({
  ...look,
  highSocks: source.highSocks,
  longSleeves: source.longSleeves,
  battingGloves: source.battingGloves,
  battingGloveShade: source.battingGloveShade,
  shoeShade: source.shoeShade,
  gloveColor: source.gloveColor,
  batColor: source.batColor,
  ...(source.catcherMask && { catcherMask: source.catcherMask }),
});
