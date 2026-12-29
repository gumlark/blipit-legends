/**
 * Why a season can't start with these teams, or null when it can.
 *
 * A season copies every roster when it starts, so a team that is gone by then would play all its
 * games with nobody on the field.
 */
export const missingTeamsReason = (teams: { exists: boolean }[]): string | null => {
  const missing = teams.filter(({ exists }) => !exists).length;
  if (missing === 0) return null;
  return missing === 1
    ? "One of the chosen teams no longer exists. Go back to Teams and choose again."
    : `${missing} of the chosen teams no longer exist. Go back to Teams and choose again.`;
};

/**
 * Why a season can't start with these teams, or null when it can: one is in it twice, or lacks
 * the nine hitters and the pitcher that every game needs.
 */
export const unfitTeamsReason = (
  teams: { id: string; name: string; canPlay: boolean }[],
): string | null => {
  const doubled = teams.find(({ id }, i) => teams.findIndex((team) => team.id === id) < i);
  if (doubled)
    return `The ${doubled.name} are in this season twice. Start a new league to choose other teams.`;
  const short = teams.filter((team) => !team.canPlay).map(({ name }) => name);
  if (short.length === 0) return null;
  return `Too few players to start: ${short.join(", ")}. A team needs nine hitters and a pitcher.`;
};
