import * as React from "react";

import { seasonByPlayingTeam } from "@blipit/league";
import { customTeamToDisplayName } from "@feat/customTeams/adapters/customTeamAdapter";
import { saveGeneratedTeams } from "@feat/customTeams/storage/generatedTeams";
import { reportLeagueStarted } from "@feat/league/analytics/leagueReports";
import { generateSeasonTeams } from "@feat/league/autogen/generateSeasonTeams";
import { createSeason, quickStart } from "@feat/league/storage/leagueStore";
import { findPlayingTeams } from "@feat/league/storage/playingTeams";
import { storedTeamIds } from "@feat/league/storage/storedTeams";
import { missingTeamsReason } from "@feat/league/utils/missingTeams";
import {
  DEFAULT_SEASON_NAME,
  freeSeasonName,
  QUICK_START_SEASON_NAME,
  SEASON_NAME_MAX_LENGTH,
  seasonNameOr,
} from "@feat/league/utils/seasonName";
import { useShortRosters } from "@feat/leagues/hooks/useShortRosters";
import { useStoredRecords } from "@feat/leagues/hooks/useStoredRecords";
import { seasonFormatText } from "@feat/leagues/utils/seasonPresets";
import { problemText } from "@feat/space/problemText";
import { AdvancedSeed, WizardActions } from "@gumlark/blipit-components/game/Wizard/Page";
import { Steps } from "@gumlark/blipit-components/game/Wizard/Steps";
import Icon from "@shared/components/Icon";
import WorkingWindow from "@shared/components/WorkingWindow";
import { afterPaint } from "@shared/utils/afterPaint";
import { appLog } from "@shared/utils/logger";
import {
  useBeforeUnload,
  useBlocker,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router";
import { RxDatabaseProvider } from "rxdb/plugins/react";

import { type BallgameDb, getDb } from "@storage/db";
import type { SeasonRecord, TeamRecord } from "@storage/types";

import { PARITY_LABELS, parityFromSlider } from "../../wizard/parityFromSlider";
import { managedTeamId, plannedDivisions, seasonTeamsRecipe } from "../../wizard/seasonTeams";
import { validateAllSteps, validateWizardStep } from "../../wizard/validateWizardState";
import type { WizardState } from "../../wizard/wizardReducer";
import {
  clearWizardState,
  loadWizardDraft,
  makeInitialState,
  PLAYOFFS,
  saveWizardState,
  seasonFormatOf,
  stepsOf,
  wizardReducer,
} from "../../wizard/wizardReducer";
import DivisionsStep from "./DivisionsStep";
import FormatStep from "./FormatStep";
import ManagedTeamPicker from "./ManagedTeamPicker";
import SetupPage from "./SetupPage";
import {
  ActionButton,
  CheckboxRow,
  ErrorList,
  ErrorText,
  FieldGroup,
  FieldHint,
  FieldLabel,
  PlayingIn,
  RadioOption,
  RadioRow,
  RangeInput,
  SecondaryButton,
  SeedInput,
  SeedRow,
  StepContainer,
  StepTitle,
  SummaryKey,
  SummaryTable,
  SummaryValue,
} from "./styles";

// ---------------------------------------------------------------------------
// Step renderers
// ---------------------------------------------------------------------------

const ALL_RECORDS = { selector: {} };

interface OwnTeam {
  id: string;
  name: string;
  /** The league it is playing in, which keeps it out of this one until that season is over. */
  playingIn: string | null;
}

interface Step2Props {
  showSeeds: boolean;
  state: WizardState;
  dispatch: React.Dispatch<Parameters<typeof wizardReducer>[1]>;
  customTeams: OwnTeam[];
  errors: string[];
}

function Step2({
  showSeeds,
  state,
  dispatch,
  customTeams,
  errors,
}: Step2Props): React.ReactElement {
  const { teams } = seasonFormatOf(state);
  const freeCount = customTeams.filter(({ playingIn }) => playingIn === null).length;
  const parityLabel = PARITY_LABELS[parityFromSlider(state.autogenParity)];
  return (
    <StepContainer>
      <StepTitle>Team Setup</StepTitle>
      <FieldGroup>
        <div>
          <FieldLabel as="div" id="team-mode">
            Team mode
          </FieldLabel>
          <RadioRow role="radiogroup" aria-labelledby="team-mode">
            {(["allAutogen", "mixed", "handpick"] as const).map((mode) => (
              <RadioOption key={mode}>
                <input
                  type="radio"
                  name="teamMode"
                  value={mode}
                  checked={state.teamMode === mode}
                  onChange={() => dispatch({ type: "SET_TEAM_MODE", mode })}
                />
                {mode === "allAutogen" ? "All autogen" : mode === "mixed" ? "Mixed" : "Handpick"}
              </RadioOption>
            ))}
          </RadioRow>
        </div>

        {state.teamMode !== "allAutogen" && (
          <div>
            <FieldLabel>
              {state.teamMode === "handpick"
                ? `Select exactly ${teams} teams`
                : "Select teams to include (rest auto-generated)"}
            </FieldLabel>
            {state.teamMode === "mixed" && (
              <FieldHint>Handpick at least 1 team and at most {teams - 1} teams.</FieldHint>
            )}
            {customTeams.length > 0 && freeCount === 0 && (
              <FieldHint>None of your teams are free. Choose All autogen.</FieldHint>
            )}
            {state.teamMode === "handpick" && freeCount > 0 && freeCount < teams && (
              <FieldHint>
                You have {freeCount} free {freeCount === 1 ? "team" : "teams"}, and this league
                needs {teams}. Choose Mixed to fill the rest with new teams.
              </FieldHint>
            )}
            {freeCount > 0 && (
              <FieldHint>
                A team can play in only one league at a time. A league between seasons can&apos;t
                start its next one while a team of it plays here.
              </FieldHint>
            )}
            {customTeams.length === 0 ? (
              <p style={{ margin: 0, fontSize: "12px", opacity: 0.7 }}>
                No custom teams found. Switch to All autogen.
              </p>
            ) : (
              customTeams.map((team) => (
                <CheckboxRow key={team.id}>
                  <input
                    type="checkbox"
                    checked={state.selectedTeamIds.includes(team.id)}
                    disabled={team.playingIn !== null}
                    onChange={() => dispatch({ type: "TOGGLE_TEAM_SELECT", teamId: team.id })}
                  />
                  <span>
                    {team.name}
                    {team.playingIn !== null && (
                      <PlayingIn>
                        <Icon name="lock" /> Playing in {team.playingIn}
                      </PlayingIn>
                    )}
                  </span>
                </CheckboxRow>
              ))
            )}
          </div>
        )}

        {state.teamMode !== "handpick" && (
          <div>
            <FieldLabel as="div" id="autogen-theme">
              Autogen theme
            </FieldLabel>
            <RadioRow role="radiogroup" aria-labelledby="autogen-theme">
              {(["classic", "scifi", "whimsical", "mix"] as const).map((theme) => (
                <RadioOption key={theme}>
                  <input
                    type="radio"
                    name="autogenTheme"
                    checked={state.autogenTheme === theme}
                    onChange={() => dispatch({ type: "SET_AUTOGEN_THEME", theme })}
                  />
                  {theme.charAt(0).toUpperCase() + theme.slice(1)}
                </RadioOption>
              ))}
            </RadioRow>
            <div style={{ marginTop: "12px" }}>
              <FieldLabel htmlFor="team-parity">Team parity ({parityLabel})</FieldLabel>
              <SeedRow>
                <span style={{ fontSize: "12px", opacity: 0.7 }}>Lopsided</span>
                <RangeInput
                  id="team-parity"
                  type="range"
                  min={0}
                  max={100}
                  value={state.autogenParity}
                  aria-label="Team parity"
                  aria-valuetext={parityLabel}
                  onChange={(e) =>
                    dispatch({ type: "SET_AUTOGEN_PARITY", parity: Number(e.target.value) })
                  }
                />
                <span style={{ fontSize: "12px", opacity: 0.7 }}>Balanced</span>
              </SeedRow>
            </div>
          </div>
        )}
        <AdvancedSeed
          label="Master seed"
          value={state.masterSeed}
          defaultOpen={showSeeds}
          invalid={!state.masterSeed?.trim()}
          describedBy={!state.masterSeed?.trim() ? "team-validation" : undefined}
          inputId="master-seed"
          inputTestId="master-seed-input"
          onChange={(seed) => dispatch({ type: "SET_MASTER_SEED", seed })}
          onRandomize={() => dispatch({ type: "REROLL_MASTER_SEED" })}
          randomizeLabel="Re-roll master seed"
          hint="The same seed with the same teams and settings gives the same season, playoffs included. Your decisions as a manager can change it."
        >
          {state.teamMode !== "handpick" && (
            <div>
              <FieldLabel htmlFor="autogen-seed">Autogen seed</FieldLabel>
              <SeedRow>
                <SeedInput id="autogen-seed" value={state.autogenSeed} readOnly />
                <SecondaryButton
                  type="button"
                  aria-label="Re-roll autogen seed"
                  onClick={() => dispatch({ type: "REROLL_AUTOGEN_SEED" })}
                >
                  Re-roll
                </SecondaryButton>
              </SeedRow>
            </div>
          )}
        </AdvancedSeed>
      </FieldGroup>
      {errors.length > 0 && (
        <ErrorList id="team-validation" role="status" aria-live="polite">
          {errors.map((err) => (
            <ErrorText key={err}>
              <Icon name="warning" /> {err}
            </ErrorText>
          ))}
        </ErrorList>
      )}
    </StepContainer>
  );
}

/** "East League: North Division, South Division", a line for each league. */
function DivisionNames({ state }: { state: WizardState }): React.ReactElement {
  const { leagues, divisions } = plannedDivisions(state);
  return (
    <>
      {leagues.map(({ id, name }) => (
        <div key={id}>
          {name}:{" "}
          {divisions
            .filter(({ leagueId }) => leagueId === id)
            .map((division) => division.name)
            .join(", ")}
        </div>
      ))}
    </>
  );
}

interface Step6Props {
  creating: boolean;
  state: WizardState;
  dispatch: React.Dispatch<Parameters<typeof wizardReducer>[1]>;
  errors: string[];
  customTeams: OwnTeam[];
  /** What the league is called when the player leaves the name to us. */
  defaultName: string;
}

function Step6({
  creating,
  state,
  dispatch,
  errors,
  customTeams,
  defaultName,
}: Step6Props): React.ReactElement {
  const teamModeLabel =
    state.teamMode === "allAutogen"
      ? "All autogenerated"
      : state.teamMode === "mixed"
        ? `Mixed (${state.selectedTeamIds.length} handpicked)`
        : `Handpicked (${state.selectedTeamIds.length} teams)`;

  return (
    <StepContainer>
      <StepTitle>Review &amp; Create</StepTitle>
      <SummaryTable>
        <SummaryKey>Format</SummaryKey>
        <SummaryValue>{seasonFormatText(state)}</SummaryValue>
        <SummaryKey>Playoffs</SummaryKey>
        <SummaryValue>
          {seasonFormatOf(state).hasDivisions
            ? "Four teams of each league"
            : PLAYOFFS[state.playoffFormat].label}
        </SummaryValue>
        {seasonFormatOf(state).hasDivisions && (
          <>
            <SummaryKey>Divisions</SummaryKey>
            <SummaryValue>
              <DivisionNames state={state} />
            </SummaryValue>
          </>
        )}
        <SummaryKey>Teams</SummaryKey>
        <SummaryValue>{teamModeLabel}</SummaryValue>
        {state.teamMode !== "handpick" && (
          <>
            <SummaryKey>Theme</SummaryKey>
            <SummaryValue>
              {state.autogenTheme.charAt(0).toUpperCase() + state.autogenTheme.slice(1)}
            </SummaryValue>
          </>
        )}
      </SummaryTable>

      <FieldGroup>
        <div>
          <FieldLabel htmlFor="season-name">League name (optional)</FieldLabel>
          <SeedRow>
            <SeedInput
              id="season-name"
              disabled={creating}
              type="text"
              value={state.seasonName}
              maxLength={SEASON_NAME_MAX_LENGTH}
              placeholder={defaultName}
              onChange={(e) => dispatch({ type: "SET_SEASON_NAME", name: e.target.value })}
              data-testid="season-name-field"
            />
          </SeedRow>
        </div>
        <ManagedTeamPicker
          disabled={creating}
          state={state}
          dispatch={dispatch}
          ownTeams={customTeams}
        />
      </FieldGroup>

      {errors.length > 0 && (
        <ErrorList aria-live="polite" role="status">
          {errors.map((err) => (
            <ErrorText key={err}>
              <Icon name="warning" /> {err}
            </ErrorText>
          ))}
        </ErrorList>
      )}
    </StepContainer>
  );
}

// ---------------------------------------------------------------------------
// Main wizard component
// ---------------------------------------------------------------------------

const STEP_LABELS: Record<WizardState["step"], string> = {
  1: "Format",
  2: "Teams",
  3: "Divisions",
  6: "Review",
};

interface SetupProps {
  onClose: () => void;
  onRetry: () => void;
}

function SetupStatus({ onClose, onRetry, failed }: SetupProps & { failed: boolean }) {
  return (
    <SetupPage
      title="New League"
      stepKey={failed ? "error" : "loading"}
      onClose={onClose}
      testId="league-setup-wizard"
    >
      {failed ? (
        <FieldGroup>
          <ErrorText role="alert">Could not load your leagues and teams.</ErrorText>
          <ActionButton type="button" onClick={onRetry}>
            Try again
          </ActionButton>
        </FieldGroup>
      ) : (
        <p role="status">Loading…</p>
      )}
    </SetupPage>
  );
}

// Wait for both first results before pruning an old draft. A temporarily empty query must
// never clear a selected team or change the division draw.
function LeagueSetupData(props: SetupProps) {
  const teams = useStoredRecords<TeamRecord>("teams", ALL_RECORDS);
  const seasons = useStoredRecords<SeasonRecord>("seasons", ALL_RECORDS);
  const failed = teams.error !== null || seasons.error !== null;
  if (teams.loading || seasons.loading || failed) return <SetupStatus {...props} failed={failed} />;
  return (
    <LeagueSetupWizardInner
      teams={teams.records}
      seasons={seasons.records}
      onClose={props.onClose}
    />
  );
}

function LeagueSetupWizardInner({
  teams,
  seasons,
  onClose,
}: {
  teams: TeamRecord[];
  seasons: SeasonRecord[];
  onClose: () => void;
}): React.ReactElement {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const customTeams = React.useMemo((): OwnTeam[] => {
    const seasonOf = seasonByPlayingTeam(seasons);
    return teams
      .filter((team) => team.metadata?.archived !== true)
      .map((team) => ({
        id: team.id,
        name: customTeamToDisplayName(team),
        playingIn: seasonOf.get(team.id)?.name ?? null,
      }))
      .sort((a, b) => Number(a.playingIn !== null) - Number(b.playingIn !== null));
  }, [teams, seasons]);

  const [restored] = React.useState(loadWizardDraft);
  const [state, dispatch] = React.useReducer(wizardReducer, restored?.state, (draft) => {
    const initial =
      draft && searchParams.get("mode") !== "allAutogen"
        ? draft
        : wizardReducer(draft ?? makeInitialState(), { type: "SET_TEAM_MODE", mode: "allAutogen" });
    return wizardReducer(initial, {
      type: "KEEP_TEAMS",
      teamIds: customTeams.filter(({ playingIn }) => playingIn === null).map(({ id }) => id),
    });
  });

  const defaultName = freeSeasonName(
    state.teamMode === "allAutogen" ? QUICK_START_SEASON_NAME : DEFAULT_SEASON_NAME,
    seasons.map(({ name }) => name),
  );

  const [creating, setCreating] = React.useState(false);
  /** The heavy part, once nothing is left to ask. */
  const [working, setWorking] = React.useState(false);
  const [createError, setCreateError] = React.useState<{
    message: string;
    teamsChanged: boolean;
  } | null>(null);
  const errorRef = React.useRef<HTMLParagraphElement>(null);
  React.useLayoutEffect(() => {
    if (createError) errorRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [createError]);
  const { askAboutRosters, question } = useShortRosters();

  React.useEffect(() => {
    saveWizardState(state);
  }, [state]);

  // Also guard browser Back and shell links. Never replay a blocked navigation over an error
  // or the newly created season. Release synchronously before navigating on success.
  const saving = React.useRef(false);
  const blocker = useBlocker(React.useCallback(() => saving.current, []));
  React.useEffect(() => {
    if (blocker.state === "blocked") blocker.reset();
  }, [blocker]);
  useBeforeUnload(
    React.useCallback((event) => {
      if (saving.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    }, []),
  );

  const handleCreateSeason = React.useCallback(async () => {
    if (saving.current) return;
    saving.current = true;
    setCreateError(null);
    setCreating(true);
    const showWorking = () => {
      setWorking(true);
      return afterPaint();
    };
    try {
      let season;
      if (state.teamMode === "allAutogen") {
        await showWorking();
        season = await quickStart({
          masterSeed: state.masterSeed,
          seasonName: seasonNameOr(state.seasonName, defaultName),
          autogenSeed: state.autogenSeed,
          dhEnabled: true,
          playoffFormat: state.playoffFormat,
          format: { preset: state.preset, seasonLength: state.seasonLength },
          autogenOptions: {
            count: seasonFormatOf(state).teams,
            theme: state.autogenTheme,
            parity: parityFromSlider(state.autogenParity),
          },
          divisionSetup: state.divisionSetup,
          managedTeamIndex:
            state.managedTeam?.kind === "generated" ? state.managedTeam.index : null,
        });
      } else {
        // Mixed or handpick: selectedTeamIds are the user's custom teams.
        // For mixed mode, fill remaining slots with autogenerated teams.
        const db = await getDb();
        const allTeamIds = [...state.selectedTeamIds];

        // Before any team is generated, so that a refused season leaves none behind.
        const storedIds = await storedTeamIds(db, allTeamIds);
        const problem = missingTeamsReason(allTeamIds.map((id) => ({ exists: storedIds.has(id) })));
        if (problem) {
          dispatch({ type: "KEEP_TEAMS", teamIds: [...storedIds] });
          setCreateError({ message: problem, teamsChanged: true });
          return;
        }
        const { playingIds, problem: playingProblem } = await findPlayingTeams(db, allTeamIds);
        if (playingProblem) {
          const free = allTeamIds.filter((id) => !playingIds.includes(id));
          dispatch({ type: "KEEP_TEAMS", teamIds: free });
          setCreateError({ message: playingProblem, teamsChanged: true });
          return;
        }
        // Also before, so that going back to the setup leaves no team behind.
        if (!(await askAboutRosters(allTeamIds, "Create League"))) {
          return;
        }

        await showWorking();
        const recipe = seasonTeamsRecipe(state);
        if (recipe) {
          const generated = generateSeasonTeams(recipe);
          allTeamIds.push(...(await saveGeneratedTeams(db, generated, allTeamIds)));
        }

        season = await createSeason({
          name: seasonNameOr(state.seasonName, defaultName),
          masterSeed: state.masterSeed,
          preset: state.preset,
          seasonLength: state.seasonLength,
          leagues: state.leagues.map((l) => ({
            id: l.id,
            name: l.name,
            teamIds: allTeamIds,
            dhEnabled: true,
          })),
          divisionSetup: state.divisionSetup,
          userCustomTeamId: managedTeamId(state, allTeamIds),
          playoffFormat: state.playoffFormat,
        });
      }
      reportLeagueStarted(season, state.teamMode === "allAutogen" ? "generated" : "picked");
      clearWizardState();
      saving.current = false;
      navigate(`/leagues/${season.id}`, { replace: true });
    } catch (err) {
      setCreateError({
        message: problemText(err, "Failed to create the league."),
        teamsChanged: false,
      });
    } finally {
      if (saving.current) {
        saving.current = false;
        setCreating(false);
        setWorking(false);
      }
    }
  }, [state, defaultName, navigate, askAboutRosters]);

  const step6Errors = React.useMemo(
    () => (state.step === 6 ? validateAllSteps(state) : []),
    [state],
  );
  const currentStepErrors = React.useMemo(() => validateWizardStep(state), [state]);

  const changeStep = (type: "PREV_STEP" | "NEXT_STEP") => {
    if (saving.current) return;
    setCreateError(null);
    dispatch({ type });
  };

  const isFirstStep = state.step === 1;
  const isLastStep = state.step === 6;

  const steps = stepsOf(state);
  const position = steps.indexOf(state.step);
  const actions = (
    <WizardActions
      onBack={() => changeStep("PREV_STEP")}
      onNext={isLastStep ? handleCreateSeason : () => changeStep("NEXT_STEP")}
      backDisabled={isFirstStep}
      nextDisabled={
        createError?.teamsChanged || (isLastStep ? step6Errors : currentStepErrors).length > 0
      }
      busy={creating}
      nextLabel={isLastStep ? (creating ? "Creating…" : "Create League") : "Next →"}
      nextTestId={isLastStep ? "create-season-button" : "wizard-next-button"}
    />
  );

  const stepContent = (() => {
    switch (state.step) {
      case 1:
        return <FormatStep state={state} dispatch={dispatch} />;
      case 2:
        return (
          <Step2
            showSeeds={restored?.showSeeds ?? false}
            state={state}
            dispatch={dispatch}
            customTeams={customTeams}
            errors={currentStepErrors}
          />
        );
      case 3:
        return (
          <DivisionsStep
            state={state}
            dispatch={dispatch}
            ownTeams={customTeams}
            errors={currentStepErrors}
          />
        );
      case 6:
        return (
          <Step6
            creating={creating}
            state={state}
            dispatch={dispatch}
            errors={step6Errors}
            customTeams={customTeams}
            defaultName={defaultName}
          />
        );
      default:
        return null;
    }
  })();

  return (
    <>
      <SetupPage
        testId="league-setup-wizard"
        title="New League"
        stepKey={state.step}
        counter={`${position + 1} of ${steps.length}`}
        onClose={onClose}
        blocked={creating}
        actions={actions}
        steps={
          <Steps
            steps={steps.map((step) => STEP_LABELS[step])}
            position={position}
            disabled={creating}
            onBack={(index) => {
              setCreateError(null);
              dispatch({ type: "GO_TO_STEP", step: steps[index] });
            }}
          />
        }
      >
        {stepContent}
        {createError && (
          <ErrorText ref={errorRef} role="alert">
            <Icon name="warning" /> {createError.message}
          </ErrorText>
        )}
      </SetupPage>
      {question}
      {working && <WorkingWindow>Creating your league…</WorkingWindow>}
    </>
  );
}

export default function LeagueSetupWizard(): React.ReactElement {
  const navigate = useNavigate();
  const location = useLocation();
  const [db, setDb] = React.useState<BallgameDb | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  React.useEffect(() => {
    let active = true;
    getDb()
      .then((database) => {
        if (active) setDb(database);
      })
      .catch((err: unknown) => {
        if (!active) return;
        appLog.error("[LeagueSetupWizard] DB init failed:", err);
        setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const onClose = React.useCallback(() => {
    if (location.key === "default") navigate("/leagues", { replace: true });
    else navigate(-1);
  }, [location.key, navigate]);
  const onRetry = () => {
    setDb(null);
    setFailed(false);
    setAttempt((number) => number + 1);
  };

  if (!db) return <SetupStatus failed={failed} onClose={onClose} onRetry={onRetry} />;

  return (
    <RxDatabaseProvider
      database={db as unknown as Parameters<typeof RxDatabaseProvider>[0]["database"]}
    >
      <LeagueSetupData onClose={onClose} onRetry={onRetry} />
    </RxDatabaseProvider>
  );
}
