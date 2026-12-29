import * as React from "react";

import { SrOnly } from "@blipit/broadcast/components/shared.styles";
import UniformModel from "@blipit/broadcast/components/UniformModel";
import { canRun3D } from "@blipit/broadcast/support";
import { surnameOf } from "@blipit/league";
import { Select } from "@feat/exhibition/styles";
import TeamLogo from "@feat/teamLogos/components/TeamLogo";
import Icon from "@shared/components/Icon";
import { teamColorsOf } from "@shared/utils/teamColors";
import { teamShirtNumbers } from "@shared/utils/teamShirtNumbers";

import type { TeamPlayer, TeamWithRoster } from "@storage/types";

import { factsOf } from "../../utils/batterFacts";
import { Card, Facts, Name, NameMenu, Next, Picture, Plate, Ratings, Still } from "./styles";

interface Props {
  team: TeamWithRoster;
  batters: readonly TeamPlayer[];
  batter: TeamPlayer;
  onChoose: (id: string) => void;
}

/** The batter in the team's uniform, to turn around, with what a hitter goes by. */
const BatterStage: React.FunctionComponent<Props> = ({ team, batters, batter, onChoose }) => {
  const [canShow3D] = React.useState(canRun3D);
  const { id, name, city, logo, jersey, abbreviation } = team;
  const colors = teamColorsOf(team);
  const number = teamShirtNumbers(team).get(batter.id);
  const { about, look, ratings } = factsOf(batter);
  const place = batters.indexOf(batter);
  /** After the last one comes the first again. */
  const step = (by: 1 | -1) => onChoose(batters.at((place + by) % batters.length)!.id);
  const still = (
    <Still>
      <TeamLogo team={team} size={96} />
    </Still>
  );
  return (
    <Card data-testid="batter-stage" aria-label="Batter">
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
      <Plate>
        <Next type="button" aria-label="Previous batter" onClick={() => step(-1)}>
          <Icon name="back" size={24} />
        </Next>
        <div>
          <Name>{batter.name}</Name>
          <NameMenu>
            <Select
              aria-label="Batter"
              data-testid="practice-batter-menu"
              value={batter.id}
              onChange={({ target }) => onChoose(target.value)}
            >
              {batters.map((each) => (
                <option key={each.id} value={each.id}>
                  {each.name}
                </option>
              ))}
            </Select>
          </NameMenu>
          <Facts role="status">
            <SrOnly>{batter.name}: </SrOnly>
            {about}
          </Facts>
          <Ratings>
            {ratings.map(([what, value]) => (
              <li key={what}>
                {what} <strong>{value}</strong>
              </li>
            ))}
            <li>
              {place + 1} of {batters.length}
            </li>
          </Ratings>
        </div>
        <Next type="button" aria-label="Next batter" onClick={() => step(1)} $isForward>
          <Icon name="back" size={24} />
        </Next>
      </Plate>
    </Card>
  );
};

export default BatterStage;
