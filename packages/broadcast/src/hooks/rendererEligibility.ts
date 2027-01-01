import type { GamePlace } from "@feat/gameplay/context/gamePlace";

import type { Watching } from "../components/settings";

/** Both renderers can draw Exhibition TV. Other views always use the regular picture. */
export const isExhibitionTV = (
  watching: Watching,
  leadsTo: GamePlace["leadsTo"],
  seasonGameId: GamePlace["seasonGameId"],
): boolean => watching === "tv" && leadsTo === "home" && seasonGameId == null;
