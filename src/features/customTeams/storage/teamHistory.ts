import type { BallgameDb } from "@storage/db";
import { findStoredDocs, hasStoredDoc } from "@storage/storedDocs";

/** Whether a season or a finished game refers to this team, also one from another tab. */
async function hasPlayed(db: BallgameDb, teamId: string): Promise<boolean> {
  const answers = await Promise.all([
    hasStoredDoc(db.seasonTeams, { customTeamId: teamId }),
    hasStoredDoc(db.completedGames, { homeTeamId: teamId }),
    hasStoredDoc(db.completedGames, { awayTeamId: teamId }),
    hasStoredDoc(db.batterGameStats, { teamId }),
    hasStoredDoc(db.pitcherGameStats, { teamId }),
  ]);
  return answers.includes(true);
}

/** The teams of every saved game, of both the present and the previous format. */
async function teamsOfSavedGames(db: BallgameDb): Promise<Set<string>> {
  const [saves, games] = await Promise.all([
    findStoredDocs(db.saves, {}),
    // The games of a season are in there too, but its teams have their season to go by.
    findStoredDocs(db.engineGames, { seasonGameId: "" }),
  ]);
  const ids = new Set<string>();
  for (const { homeTeamId, awayTeamId } of saves) ids.add(homeTeamId).add(awayTeamId);
  for (const { body } of games) {
    if (body.app?.setup) ids.add(body.app.setup.homeTeam).add(body.app.setup.awayTeam);
  }
  return ids;
}

/**
 * Those of these teams that a season, a finished game or a saved game refers to. Erasing one
 * would leave results, stats or a game without a team, so they can only be hidden.
 */
export async function findTeamsWithHistory(
  db: BallgameDb,
  teamIds: readonly string[],
): Promise<Set<string>> {
  if (teamIds.length === 0) return new Set();
  const [saved, played] = await Promise.all([
    teamsOfSavedGames(db),
    Promise.all(teamIds.map((id) => hasPlayed(db, id))),
  ]);
  return new Set(teamIds.filter((id, i) => played[i] || saved.has(id)));
}
