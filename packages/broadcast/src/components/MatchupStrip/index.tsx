import * as React from "react";

import type { State } from "@feat/gameplay/context/index";

import {
  battingLine,
  battingStat,
  currentBatterId,
  currentPitcher,
  fieldingTeam,
  pitcherEntry,
  pitchingLine,
} from "../gameFacts";
import type { ScorebugView } from "../scorebugView";
import { Fact, Player, Role } from "./styles";

interface Props {
  view: ScorebugView;
  lineup: State;
  totals: State;
}

/** The third out counts for the departing players even though the teams have switched sides. */
const MatchupStrip: React.FunctionComponent<Props> = ({ view, lineup, totals }) => {
  const hitting = battingLine(battingStat(totals, lineup.atBat, currentBatterId(lineup)));
  const pitcher = pitcherEntry(totals, fieldingTeam(lineup), currentPitcher(lineup).id);
  const pitching = pitchingLine(pitcher);
  const count = view.pitchCount;
  return (
    <>
      <Player>
        <Role>At bat</Role>
        <strong>{view.batter}</strong>
        {hitting && <Fact>{hitting}</Fact>}
      </Player>
      <Player>
        <Role>Pitching</Role>
        <strong>{view.pitcher}</strong>
        <Fact>
          {[pitching, `${count} ${count === 1 ? "pitch" : "pitches"}`].filter(Boolean).join(", ")}
        </Fact>
      </Player>
    </>
  );
};

export default MatchupStrip;
