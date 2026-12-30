import * as React from "react";

import { CustomTeamStore } from "@feat/customTeams/storage/customTeamStore";

/**
 * Tells of each of these teams whether it has played, so that it can only be hidden. Undefined for
 * a team until that is known. Asks again whenever `list`, which they are from, is read again.
 */
export const useTeamsWithHistory = (
  teams: readonly { id: string }[],
  list: readonly unknown[],
): ((teamId: string) => boolean | undefined) => {
  const [answers, setAnswers] = React.useState<Readonly<Record<string, boolean>>>({});
  const ids = teams.map(({ id }) => id).join(" ");
  React.useEffect(() => {
    if (!ids) return;
    let isCurrent = true;
    const asked = ids.split(" ");
    CustomTeamStore.listTeamsWithHistory(asked)
      // Without an answer, hiding is what can be undone.
      .catch(() => new Set(asked))
      .then((found) => {
        if (!isCurrent) return;
        setAnswers((old) => ({
          ...old,
          ...Object.fromEntries(asked.map((id) => [id, found.has(id)])),
        }));
      });
    return () => {
      isCurrent = false;
    };
  }, [ids, list]);
  return (teamId) => answers[teamId];
};
