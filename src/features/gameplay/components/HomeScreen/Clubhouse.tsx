import * as React from "react";

import { readDraft } from "@feat/customTeams/components/CustomTeamEditor/keptDraft";
import { SHOWN_IN_RECORDINGS } from "@feat/recording/masking";
import Icon from "@shared/components/Icon";

import { Club, ClubButton, ClubList } from "./styles";

type Props = {
  leagueCount: number;
  onOpenLeagues?: () => void;
  onManageTeams: () => void;
  onLoadSaves: () => void;
  /** Undefined until a first game was finished. */
  onCareerStats?: () => void;
  onStatsIntro?: () => void;
  ref?: React.Ref<HTMLElement>;
};

/**
 * Everything the player keeps. The places stay where they are when there is something in them, and
 * only the small text changes.
 */
const Clubhouse: React.FunctionComponent<Props> = ({
  leagueCount,
  onOpenLeagues,
  onManageTeams,
  onLoadSaves,
  onCareerStats,
  onStatsIntro,
  ref,
}) => {
  const titleId = React.useId();
  const places = [
    {
      name: "My Leagues",
      icon: "trophy",
      detail: leagueCount ? `${leagueCount} in play` : "Seasons & playoffs",
      open: onOpenLeagues,
      testId: "home-leagues-button",
    },
    {
      name: "Teams",
      icon: "teams",
      detail: readDraft(undefined, undefined) ? "A new team isn’t saved yet" : "Rosters & uniforms",
      open: onManageTeams,
      testId: "home-manage-teams-button",
    },
    {
      name: "Saves",
      icon: "saves",
      detail: "Load saved games",
      open: onLoadSaves,
      testId: "home-load-saves-button",
    },
    {
      name: "Career Stats",
      icon: "stats",
      detail: onCareerStats ? "Records & leaders" : "After a full game",
      open: onCareerStats ?? onStatsIntro,
      testId: onCareerStats ? "home-career-stats-button" : "home-stats-intro",
    },
  ] as const;
  return (
    <Club id="blipit-shortcuts" ref={ref} aria-labelledby={titleId} {...SHOWN_IN_RECORDINGS}>
      <h2 id={titleId}>Your clubhouse</h2>
      <ClubList>
        {places.map(({ name, icon, detail, open, testId }) => (
          <li key={name}>
            <ClubButton type="button" disabled={!open} onClick={open} data-testid={testId}>
              <Icon name={icon} size={26} />
              <span>
                <b>{name}</b> <small>{detail}</small>
              </span>
              <Icon name="open" size={16} />
            </ClubButton>
          </li>
        ))}
      </ClubList>
    </Club>
  );
};

export default Clubhouse;
