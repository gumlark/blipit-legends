import * as React from "react";

import { useStoredRecords } from "@feat/leagues/hooks/useStoredRecords";
import CouldNotRead from "@shared/components/CouldNotRead";
import { BackBtn, PageContainer, PageHeader } from "@shared/components/PageLayout/styles";
import { appLog } from "@shared/utils/logger";
import { useNavigate, useParams } from "react-router";
import { RxDatabaseProvider } from "rxdb/plugins/react";

import type { BallgameDb } from "@storage/db";
import { getDb } from "@storage/db";
import type { SeasonRecord, SeasonTeamRecord } from "@storage/types";

export interface SeasonContextValue {
  season: SeasonRecord | null;
  seasonTeams: SeasonTeamRecord[];
  loading: boolean;
}

const SeasonContext = React.createContext<SeasonContextValue | null>(null);

/** In the place of the whole page, which has nothing to show without its season. */
const CouldNotReadSeason: React.FunctionComponent = () => {
  const navigate = useNavigate();
  return (
    <PageContainer data-testid="season-unread">
      <PageHeader>
        <BackBtn type="button" onClick={() => navigate("/leagues")} aria-label="Back to leagues">
          ← Leagues
        </BackBtn>
      </PageHeader>
      <CouldNotRead what="This season" />
    </PageContainer>
  );
};

const SeasonContextInner: React.FunctionComponent<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { seasonId } = useParams<{ seasonId: string }>();

  const seasonQuery = React.useMemo(() => ({ selector: { id: seasonId ?? "" } }), [seasonId]);

  const seasonTeamsQuery = React.useMemo(
    () => ({ selector: { seasonId: seasonId ?? "" } }),
    [seasonId],
  );

  const {
    records: seasons,
    loading: seasonLoading,
    error: seasonError,
  } = useStoredRecords<SeasonRecord>("seasons", seasonQuery);
  const {
    records: seasonTeams,
    loading: teamsLoading,
    error: teamsError,
  } = useStoredRecords<SeasonTeamRecord>("seasonTeams", seasonTeamsQuery);
  const season = seasons[0] ?? null;

  const value = React.useMemo<SeasonContextValue>(
    () => ({
      season,
      seasonTeams,
      loading: seasonLoading || teamsLoading,
    }),
    [season, seasonTeams, seasonLoading, teamsLoading],
  );

  if (seasonError !== null || teamsError !== null) return <CouldNotReadSeason />;
  return <SeasonContext.Provider value={value}>{children}</SeasonContext.Provider>;
};

export const SeasonContextProvider: React.FunctionComponent<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [db, setDb] = React.useState<BallgameDb | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    getDb()
      .then(setDb)
      .catch((err: unknown) => {
        appLog.error("[SeasonContext] DB init failed:", err);
        setFailed(true);
      });
  }, []);

  if (failed) return <CouldNotReadSeason />;
  if (!db)
    return (
      <div role="status" aria-live="polite" aria-label="Loading season data">
        <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden" }}>
          Loading…
        </span>
      </div>
    );

  return (
    <RxDatabaseProvider
      database={db as unknown as Parameters<typeof RxDatabaseProvider>[0]["database"]}
    >
      <SeasonContextInner>{children}</SeasonContextInner>
    </RxDatabaseProvider>
  );
};

export const useSeasonContext = (): SeasonContextValue => {
  const ctx = React.useContext(SeasonContext);
  if (ctx === null) {
    throw new Error("useSeasonContext must be used within a SeasonContextProvider");
  }
  return ctx;
};
