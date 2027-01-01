import * as React from "react";

import type { Attendance } from "@blipit/scene3d/renderer/types";

import type { SaveRecord } from "@storage/types";

import type { SeriesPlace } from "./seriesPlace";

/** What the page around a game decides for the buttons inside it. */
export interface GamePlace {
  /** Where leaving the game leads. The page does the navigating; this picks the words. */
  leadsTo: "home" | "schedule" | "final" | "playoffs";
  /** Resume only the game named by the route, even if this tab left another game open. */
  seasonGameId?: string;
  /** League crowd at first pitch. Lives on the page, outside game saves. */
  attendance?: Attendance;
  /** Which game of a playoff series this is. Also lives on the page, outside game saves. */
  series?: SeriesPlace;
  /**
   * Opens a save that the player picked, on another page or with `loadHere`, which replaces the
   * game on screen. Without it every save is loaded here.
   */
  openSave?: (save: SaveRecord, loadHere: () => void) => void;
}

/** The words on the button that leaves the game, and on the one that ends it. */
export const LEAVING: Record<GamePlace["leadsTo"], { leave: string; afterGame: string }> = {
  home: { leave: "← Home", afterGame: "New Game" },
  schedule: { leave: "← Schedule", afterGame: "Back to schedule" },
  final: { leave: "← The final", afterGame: "Back to the final" },
  playoffs: { leave: "← The playoffs", afterGame: "Back to the playoffs" },
};

const GamePlaceContext = React.createContext<GamePlace>({ leadsTo: "home" });

export const GamePlaceProvider = GamePlaceContext.Provider;

export const useGamePlace = (): GamePlace => React.useContext(GamePlaceContext);
