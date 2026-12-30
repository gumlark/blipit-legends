import * as React from "react";

import TeamLogo from "@feat/teamLogos/components/TeamLogo";
import type { TeamWithLogo } from "@feat/teamLogos/logoTeam";
import { CareerCard as PlayerCard } from "@gumlark/blipit-components/game/CareerCard/index";
import { teamColorsOf } from "@shared/utils/teamColors";

export interface CardPlayer {
  name: string;
  number?: number;
  teamName?: string;
  /** Such as "SS" or "SP". */
  position?: string;
  handedness?: "R" | "L" | "S";
  role: "batter" | "pitcher" | null;
}

type Props = {
  player: CardPlayer;
  team: TeamWithLogo | null | undefined;
  /** Stands where the team's logo is otherwise. */
  portrait?: React.ReactNode;
  fact: string | null;
  /** Shown in place of numbers while there are none. */
  message?: string;
  children?: React.ReactNode;
};

const HANDS = { R: "right", L: "left", S: "both ways" };

/** The back of a baseball card: who the player is, the record, and a line worth telling. */
const CareerCard: React.FunctionComponent<Props> = ({
  player: { name, number, teamName, position, handedness, role },
  team,
  portrait,
  fact,
  message,
  children,
}) => (
  <PlayerCard
    name={name}
    number={number}
    teamName={teamName}
    details={
      position || handedness ? (
        <>
          {position && <span>{position}</span>}
          {position && handedness && " · "}
          {handedness && (
            <span>
              {role === "pitcher" ? "Throws" : "Bats"} {HANDS[handedness]}
            </span>
          )}
        </>
      ) : null
    }
    portrait={portrait ?? (team && <TeamLogo team={team} size={72} />)}
    color={team ? teamColorsOf(team).primary : undefined}
    message={message}
    fact={fact}
  >
    {children}
  </PlayerCard>
);
export default CareerCard;
