import * as React from "react";

import UniformModel from "@blipit/broadcast/components/UniformModel";
import { canRun3D } from "@blipit/broadcast/support";
import { surnameOf } from "@blipit/league";
import TeamLogo from "@feat/teamLogos/components/TeamLogo";
import { teamColorsOf } from "@shared/utils/teamColors";
import { teamShirtNumbers } from "@shared/utils/teamShirtNumbers";

import type { TeamPlayer, TeamWithRoster } from "@storage/types";

import { factsOf } from "../../utils/batterFacts";
import { Card, Fact, Facts, Name, Picture, Rating, Still } from "./styles";

interface Props {
  team: TeamWithRoster;
  batter: TeamPlayer;
}

/** The batter in the team's uniform, to turn around, with what a hitter goes by. */
const BatterStage: React.FunctionComponent<Props> = ({ team, batter }) => {
  const [canShow3D] = React.useState(canRun3D);
  const { id, name, city, logo, jersey, abbreviation } = team;
  const colors = teamColorsOf(team);
  const number = teamShirtNumbers(team).get(batter.id);
  const { sides, look, ratings } = factsOf(batter);
  const still = (
    <Still>
      <TeamLogo team={team} size={96} />
    </Still>
  );
  return (
    <Card data-testid="batter-stage">
      <Name>{batter.name}</Name>
      <Facts aria-label={`About ${batter.name}`}>
        {sides.map((fact) => (
          <Fact key={fact}>{fact}</Fact>
        ))}
        {ratings.map(([what, value]) => (
          <Rating key={what}>
            {what} <strong>{value}</strong>
          </Rating>
        ))}
      </Facts>
      <Picture>
        {canShow3D ? (
          <UniformModel
            colors={colors}
            abbreviation={(abbreviation?.trim() || "BL").toUpperCase()}
            logo={{ id, name, city, colors, logo, jersey }}
            players={[
              {
                id: `${id}:${batter.id}`,
                lastName: surnameOf(batter.name),
                number: number === undefined ? "" : `${number}`,
                look,
                holds: "bat",
                side: batter.handedness === "L" ? "L" : "R",
              },
            ]}
            label={`${batter.name} with a bat, in the home uniform`}
            shot="whole"
            site="home"
            viewKey={batter.id}
          >
            {still}
          </UniformModel>
        ) : (
          still
        )}
      </Picture>
    </Card>
  );
};

export default BatterStage;
