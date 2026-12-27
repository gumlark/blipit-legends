import * as React from "react";

import type { HomeLeagues } from "@feat/leagues/utils/homeLeagues";
import { LeagueRows } from "@gumlark/blipit-components/game/Home/index";

export type LeagueBoxProps = {
  /** Undefined while they are being read. */
  leagues?: HomeLeagues;
  /** Called with the season to go on with. */
  onContinueSeason?: (id: string) => void;
  /** Opens the leagues page, which shows every league. */
  onOpenLeagues?: () => void;
  /** Opens the setup of a new league. */
  onStartLeague?: () => void;
};

/** Navigation to the complete list stays in the shortcut grid. */
const LeagueBox: React.FunctionComponent<LeagueBoxProps> = ({ leagues, onContinueSeason }) => {
  return <LeagueRows leagues={leagues?.inPlay} onLeague={onContinueSeason} />;
};

export default LeagueBox;
