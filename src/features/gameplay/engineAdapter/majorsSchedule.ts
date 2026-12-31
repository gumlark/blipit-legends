import { fnv1a, playerLooks } from "@blipit/league";
import { FULL_ROSTER, generateLeagueTeams } from "@feat/league/autogen/generateLeagueTeams";

import type { TeamWithRoster } from "@storage/types";
import { startEngineGame } from "@test/helpers/engine";
import { customMatchup } from "@test/helpers/metricsTeams";

const leagueTeams = (league: number, parity: "mixed" | "balanced"): TeamWithRoster[] => {
  const teams = generateLeagueTeams({
    ...{ count: 8, theme: "whimsical", parity },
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

export type Schedule = "original" | "unique" | "mixed";

export function assignment(g: number, schedule: Schedule) {
  const day = Math.floor(g / 8);
  const game = g % 8;
  if (schedule !== "unique") {
    const slot = day % 5;
    return {
      pool: Math.floor(g / 40),
      away: game,
      home: (game + 1 + (day % 7)) % 8,
      slots: [slot, slot],
    };
  }
  // Interleave two pools on a ring. For each stride, alternate edges form a
  // perfect matching. Five dates later everyone takes the other edge.
  const pool = 2 * Math.floor(g / 80);
  const distance = (day % 5) + 1;
  const cycles = distance === 4 ? 4 : distance % 2 === 0 ? 2 : 1;
  const leg = Math.floor(day / 5) % 2;
  const away = ((game % cycles) + (2 * Math.floor(game / cycles) + leg) * distance) % 16;
  const home = (away + distance) % 16;
  const slots = [away, home].map((index) => {
    const offset = Number.parseInt(fnv1a(`rotation-${pool}-${index}`), 16) % 5;
    return (day + offset) % 5;
  });
  return { pool, away, home, slots };
}

/** The original schedule remains the default for the app test. */
export const majorsSchedule = (schedule: Schedule = "original") => {
  let teams: TeamWithRoster[] = [];
  let current = -1;
  return (g: number) => {
    const match = assignment(g, schedule);
    if (current !== match.pool) {
      const first = leagueTeams(match.pool, schedule === "mixed" ? "mixed" : "balanced");
      if (schedule === "unique") {
        const second = leagueTeams(match.pool + 1, "balanced");
        teams = first.flatMap((team, i) => [team, second[i]]);
      } else teams = first;
      current = match.pool;
    }
    const [away, home] = [teams[match.away], teams[match.home]].map((team, side) => {
      // The next of the five starters every day.
      const pitchers = [...team.roster.pitchers];
      const [starter] = pitchers.splice(match.slots[side], 1);
      return { ...team, roster: { ...team.roster, pitchers: [starter, ...pitchers] } };
    });
    const { setup, teams: sheets, pitcherRoles } = customMatchup(away, home);
    const game = startEngineGame(1 + g, { ...setup, teams: sheets, pitcherRoles }).session();
    return game.running.game.setup;
  };
};
