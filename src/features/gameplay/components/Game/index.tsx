import * as React from "react";

import { resolveCustomIdsInString } from "@feat/customTeams/adapters/customTeamAdapter";
import type { GameEngine } from "@feat/gameplay/context/engine";
import { LEAVING, useGamePlace } from "@feat/gameplay/context/gamePlace";
import type { GameAction } from "@feat/gameplay/context/index";
import { GameProviderWrapper } from "@feat/gameplay/context/index";
import { cancelAnnouncements } from "@feat/gameplay/utils/announce";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { appLog } from "@shared/utils/logger";
import { RxDatabaseProvider } from "rxdb/plugins/react";

import type { BallgameDb } from "@storage/db";
import { getDb } from "@storage/db";
import type { ExhibitionGameSetup } from "@storage/types";
import type { SaveRecord } from "@storage/types";

import GameInner from "./GameInner";
import NoticeFooter from "./NoticeFooter";
import { LoadingScreen } from "./styles";

type Props = {
  onBackToHome?: () => void;
  /** Called when the in-game New Game button is clicked; navigates to /exhibition/new. */
  onNewGame?: () => void;
  /** Called the first time a real game session starts or a save is loaded. */
  onGameSessionStarted?: () => void;
  /** Setup from /exhibition/new; consumed by GameInner to auto-start a game. */
  pendingGameSetup?: ExhibitionGameSetup | null;
  /** Called after pendingGameSetup is consumed so GamePage can clear it. */
  onConsumeGameSetup?: () => void;
  /** Save loaded from /saves page; consumed by GameInner to restore game state. */
  pendingLoadSave?: SaveRecord | null;
  /** Called after pendingLoadSave is consumed so GamePage can clear it. */
  onConsumePendingLoad?: () => void;
  /** Called when the career stats commit state changes (saving/done). */
  onSavingStateChange?: (saving: boolean) => void;
  /** Called when the game reaches FINAL so AppShell can clear hasActiveSession. */
  onGameOver?: () => void;
};

// A roster the engine cannot start must never lead to the app-wide reset option.
class StartFailed extends Error {}

class OpeningBoundary extends React.Component<
  React.PropsWithChildren<{ failure: React.ReactNode }>,
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(error: unknown) {
    if (!(error instanceof StartFailed)) throw error;
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.failure : this.props.children;
  }
}

const Game: React.FunctionComponent<Props> = ({
  onBackToHome,
  onNewGame,
  onGameSessionStarted,
  pendingGameSetup,
  onConsumeGameSetup,
  pendingLoadSave,
  onConsumePendingLoad,
  onSavingStateChange,
  onGameOver,
}) => {
  const { leadsTo, seasonGameId } = useGamePlace();
  const actionBufferRef = React.useRef<GameAction[]>([]);
  const [db, setDb] = React.useState<BallgameDb | null>(null);

  // Snapshot the opening teams before the route consumes its pending setup.
  const opening = pendingGameSetup?.playerOverrides;
  const initialRosters = React.useRef(
    opening
      ? ([opening.away, opening.home] as const)
      : pendingLoadSave?.stateSnapshot?.state.playerOverrides,
  );
  // Do not dispatch a game action until collision detection is ready.
  const [gameEngine, setGameEngine] = React.useState<GameEngine | undefined>(undefined);
  const [unavailable, setUnavailable] = React.useState(false);
  // A bare /game may have nothing to resume. Let the existing save lookup tell us.
  // Keep the loader active after a setup has been consumed so roster preparation can finish.
  const hasSetup = Boolean(pendingGameSetup || pendingLoadSave || seasonGameId);
  const [resuming, requestEngine] = React.useReducer(() => true, false);
  const needsEngine = hasSetup || resuming || gameEngine !== undefined;
  React.useEffect(() => {
    if (!needsEngine) return;
    let live = true;
    let close: (() => void) | undefined;
    void import("@feat/gameplay/engineAdapter")
      .then((adapter) => {
        const rosters = initialRosters.current;
        return adapter.loadGameEngine({
          ...(rosters && { rosters: [rosters[0], rosters[1]] }),
          active: () => live,
        });
      })
      .then((engine) => {
        if (!live) return engine?.close?.();
        close = engine?.close;
        if (!engine?.requiresPhysics) throw new Error("Game physics is unavailable");
        setGameEngine({
          ...engine,
          start(state, seed) {
            try {
              return engine.start(state, seed);
            } catch (cause) {
              throw new StartFailed("The game could not start", { cause });
            }
          },
        });
      })
      .catch((err: unknown) => {
        if (!live) return;
        appLog.error("Game physics could not start", err);
        setUnavailable(true);
      });
    return () => {
      live = false;
      close?.();
    };
  }, [needsEngine]);

  // Cancel any in-flight TTS when the game page unmounts (e.g. user navigates away).
  React.useEffect(() => {
    return () => {
      cancelAnnouncements();
    };
  }, []);

  // Load custom teams to build the per-call TTS preprocessor that resolves
  // `ct_*` fragments to human-readable names before speech.
  const { teams: customTeams } = useCustomTeams({ includeHidden: true });
  const announcePreprocessor = React.useCallback(
    (msg: string) => resolveCustomIdsInString(msg, customTeams),
    [customTeams],
  );

  React.useEffect(() => {
    getDb()
      .then(setDb)
      .catch((err: unknown) => {
        appLog.error("DB init failed:", err);
        setUnavailable(true);
      });
  }, []);

  const onDispatch = React.useCallback((action: GameAction) => {
    actionBufferRef.current.push(action);
  }, []);

  const failure = (
    <>
      <LoadingScreen>
        <span role="alert">The game couldn’t start. Your progress is unchanged.</span>
        <button type="button" onClick={() => window.location.reload()}>
          Retry
        </button>
        {onBackToHome && (
          <button type="button" onClick={onBackToHome}>
            {leadsTo === "home" ? "Back to Home" : LEAVING[leadsTo].afterGame}
          </button>
        )}
      </LoadingScreen>
      <NoticeFooter />
    </>
  );
  if (unavailable) return failure;
  if (!db || (hasSetup && !gameEngine)) return <LoadingScreen>Loading game…</LoadingScreen>;

  return (
    <OpeningBoundary failure={failure}>
      <RxDatabaseProvider
        // BallgameDb is a typed RxDatabase subtype that is structurally compatible
        // with RxDatabaseProvider's expected database prop at runtime. The cast is
        // necessary because RxDB's React types use opaque generics that don't
        // align with our concrete BallgameDb type without explicit coercion.
        database={db as unknown as Parameters<typeof RxDatabaseProvider>[0]["database"]}
      >
        <GameProviderWrapper
          onDispatch={onDispatch}
          announcePreprocessor={announcePreprocessor}
          gameEngine={gameEngine}
        >
          <GameInner
            requestEngine={gameEngine ? undefined : requestEngine}
            actionBufferRef={actionBufferRef}
            onBackToHome={onBackToHome}
            onNewGame={onNewGame}
            onGameSessionStarted={onGameSessionStarted}
            pendingGameSetup={pendingGameSetup}
            onConsumeGameSetup={onConsumeGameSetup}
            pendingLoadSave={pendingLoadSave}
            onConsumePendingLoad={onConsumePendingLoad}
            onSavingStateChange={onSavingStateChange}
            onGameOver={onGameOver}
          />
        </GameProviderWrapper>
      </RxDatabaseProvider>
    </OpeningBoundary>
  );
};

export default Game;
