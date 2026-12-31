import PlayerPicture from "@feat/customTeams/components/CustomTeamEditor/PlayerPicture";
import Icon from "@shared/components/Icon";
import type { PlayerGroup } from "@shared/components/PlayerStage/PlayerList";

import type { TeamPlayer, TeamWithRoster } from "@storage/types";

import { factsOf } from "../../utils/batterFacts";
import { NoFace } from "./styles";

/** Everybody on a team who can bat, with what counts at the plate. */
export const batterGroups = ({ id: teamId, roster }: TeamWithRoster): PlayerGroup[] => {
  const personOf = (batter: TeamPlayer) => {
    const { short, look, ratings } = factsOf(batter);
    return {
      id: batter.id,
      name: batter.name,
      detail: short,
      aside: ratings.map(([what, value]) => `${what} ${value}`),
      face: look ? (
        <PlayerPicture person={`${teamId}:${batter.id}`} face={look.face} />
      ) : (
        <NoFace>
          <Icon name="teams" size={22} />
        </NoFace>
      ),
    };
  };
  return [
    { title: "Lineup", people: roster.lineup.map(personOf) },
    { title: "Bench", people: (roster.bench ?? []).map(personOf) },
  ];
};
