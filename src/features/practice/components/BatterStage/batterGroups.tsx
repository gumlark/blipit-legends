import { parseLook } from "@blipit/league";
import PlayerPicture from "@feat/customTeams/components/CustomTeamEditor/PlayerPicture";
import Icon from "@shared/components/Icon";
import type { PlayerGroup } from "@shared/components/PlayerStage/PlayerList";

import type { TeamPlayer, TeamWithRoster } from "@storage/types";

import { factsOf } from "../../utils/batterFacts";
import { armOf } from "../../utils/picks";
import { NoFace } from "./styles";

export const pitchingFacts = (player: TeamPlayer) => {
  const short = armOf(player) === "L" ? "Throws left" : "Throws right";
  const p = player.pitching;
  const ratings: [string, number][] = p
    ? [
        ["Velocity", p.velocity],
        ["Control", p.control],
        ["Movement", p.movement],
      ]
    : [];
  return { short, about: short, ratings, look: parseLook(player.look) };
};

/** Everybody on a team who can bat, with what counts at the plate. */
export const batterGroups = (
  { id: teamId, roster }: TeamWithRoster,
  pitching = false,
): PlayerGroup[] => {
  const personOf = (batter: TeamPlayer) => {
    const { short, look, ratings } = pitching ? pitchingFacts(batter) : factsOf(batter);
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
  if (pitching) return [{ title: "Pitchers", people: roster.pitchers.map(personOf) }];
  return [
    { title: "Lineup", people: roster.lineup.map(personOf) },
    { title: "Bench", people: (roster.bench ?? []).map(personOf) },
  ];
};
