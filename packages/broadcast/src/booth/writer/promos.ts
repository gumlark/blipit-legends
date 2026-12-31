import { promoBefore } from "@blipit/scene3d/timeline/commercials";
import type { State } from "@feat/gameplay/context/index";

import type { BoothLine } from "../types";
import type { Booth } from "./context";
import { RADIO_SHOWS, TV_SHOWS, type TvShow } from "./phrases/promos";
import { readSpot, type Spot } from "./spots";

/** Same short break on both feeds. The picture adds a card when the show has one. */
const shows = [...TV_SHOWS, ...RADIO_SHOWS];
export const promoOf = (state: State): Spot | null => {
  const game = state.gameInstanceId ?? state.teamLabels.join("|");
  return promoBefore(shows, game, state.inning, state.atBat as 0 | 1)?.lines ?? null;
};

export const promo = (booth: Booth, state: State): BoothLine[] => {
  const spot = promoOf(state);
  return spot ? readSpot(booth, spot) : [];
};

/** The TV show whose promo has this line in it. */
export const showPromotedBy = (text: string): TvShow | null =>
  TV_SHOWS.find(({ lines }) => lines.includes(text)) ?? null;
