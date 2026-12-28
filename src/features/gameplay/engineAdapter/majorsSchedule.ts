import { playerLooks } from "@blipit/league";
import { FULL_ROSTER, generateLeagueTeams } from "@feat/league/autogen/generateLeagueTeams";

import type { TeamWithRoster } from "@storage/types";
import { startEngineGame } from "@test/helpers/engine";
import { customMatchup } from "@test/helpers/metricsTeams";

const leagueTeams = (league: number): TeamWithRoster[] => {
  const teams = generateLeagueTeams({
    ...{ count: 8, theme: "whimsical", parity: "balanced" },
    ...{ masterSeed: `majors-${league}`, autogenSubSeed: "teams" },
    version: 5,
    rosterMinimums: FULL_ROSTER,
  }) as TeamWithRoster[];
  return teams.map((team) => {
    const { lineup, bench = [], pitchers } = team.roster;
    const looks = playerLooks(team.id, { hitters: [...lineup, ...bench], pitchers });
    const withLook = <T extends { id: string }>(player: T) => ({
      ...player,
      look: looks.get(player.id),
    });
    return {
      ...team,
      roster: {
        ...team.roster,
        lineup: lineup.map(withLook),
        bench: bench.map(withLook),
        pitchers: pitchers.map(withLook),
      },
    };
  });
};

/** Five rotation slots per league. Each club is home once and away once per slot. */
export const majorsSchedule = () => {
  let teams: TeamWithRoster[] = [];
  let current = -1;
  return (g: number) => {
    const league = Math.floor(g / 40);
    if (current !== league) {
      teams = leagueTeams(league);
      current = league;
    }
    const day = Math.floor(g / 8);
    const [away, home] = [teams[g % 8], teams[(g + 1 + (day % 7)) % 8]].map((team) => {
      // The next of the five starters every day.
      const pitchers = [...team.roster.pitchers];
      const [starter] = pitchers.splice(day % 5, 1);
      return { ...team, roster: { ...team.roster, pitchers: [starter, ...pitchers] } };
    });
    const { setup, teams: sheets, pitcherRoles } = customMatchup(away, home);
    const game = startEngineGame(1 + g, { ...setup, teams: sheets, pitcherRoles }).session();
    return game.running.game.setup;
  };
};
