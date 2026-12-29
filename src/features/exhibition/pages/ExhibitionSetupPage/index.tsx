import * as React from "react";

import { track } from "@blipit/broadcast/analytics/events";
import AnnouncerField from "@blipit/broadcast/components/AnnouncerField";
import OfflineSection from "@blipit/broadcast/components/OfflineSection";
import {
  announcerChoice,
  type BroadcastSettings,
  presentationFor,
  settingsForPresentation,
  useBroadcastSettings,
} from "@blipit/broadcast/components/settings";
import type { GameView } from "@blipit/broadcast/components/ViewSwitcher";
import { ViewSwitcher } from "@blipit/broadcast/components/ViewSwitcher";
import VoicePackSection from "@blipit/broadcast/components/VoicePackSection";
import { allowPicture, comeBack, KEEPS_STOPPING } from "@blipit/broadcast/hooks/pageDeaths";
import { broadcastSupport } from "@blipit/broadcast/support";
import CountTip from "@feat/exhibition/components/CountTip";
import GameSpeedField from "@feat/exhibition/components/GameSpeedField";
import StarterPitcherSelector from "@feat/exhibition/components/StarterPitcherSelector";
import SaveLimitNotice from "@feat/saves/components/SaveLimitNotice";
import { RadioOption, RadioRow } from "@shared/components/Choices/styles";
import Icon from "@shared/components/Icon";
import { generateFreshSeed } from "@shared/utils/rng";
import { TIME_OF_DAY_LABELS, TIMES_OF_DAY } from "@shared/utils/timeOfDay";
import { useNavigate, useOutletContext } from "react-router";
import { useLocalStorage } from "usehooks-ts";

import type { AppShellOutletContext } from "@storage/types";

import CustomTeamMatchup from "../../components/CustomTeamMatchup";
import {
  FieldGroup,
  FieldLabel,
  Input,
  PlayBallButton,
  SectionLabel,
  SeedHint,
  TeamValidationError,
} from "../../styles";
import {
  Actions,
  BackBtn,
  CompactGroup,
  PageContainer,
  PageHeader,
  PageTitle,
  SeedRow,
  Settings,
  SetupForm,
  Utility,
} from "./styles";
import { useExhibitionSetup } from "./useExhibitionSetup";

/**
 * Full-page Exhibition Setup — the primary "New Game" entry point.
 * Custom-teams-only entry point.
 */
const ExhibitionSetupPage: React.FunctionComponent = () => {
  const navigate = useNavigate();
  const { onStartGame } = useOutletContext<AppShellOutletContext>();

  const {
    managed,
    setManaged,
    swapSides,
    seedInput,
    setSeedInput,
    timeOfDay,
    setTimeOfDay,
    teamValidationError,
    isSameTeam,
    customTeams,
    couldNotReadTeams,
    customAwayId,
    setCustomAwayId,
    customHomeId,
    setCustomHomeId,
    awaySpPitchers,
    homeSpPitchers,
    awayStarterIdx,
    setAwayStarterIdx,
    homeStarterIdx,
    setHomeStarterIdx,
    awayLabel,
    homeLabel,
    handleSubmit,
  } = useExhibitionSetup(onStartGame);

  const playRef = React.useRef<HTMLButtonElement>(null);
  const errorRef = React.useRef<HTMLParagraphElement>(null);
  React.useEffect(() => {
    if (teamValidationError) errorRef.current?.focus();
  }, [teamValidationError]);

  // Then the game would open without 3D, so TV must be there to choose.
  const [without, setWithout] = React.useState(() => comeBack() === "without");
  const [storedView, setView] = useLocalStorage<GameView>("gameView", "broadcast");
  const view = without ? "classic" : storedView;
  const [broadcastProblem] = React.useState<string | null>(broadcastSupport);

  const handleViewChange = (chosen: GameView) => {
    setView(chosen);
    allowPicture();
    setWithout(false);
    track("game_view_chosen", { view: chosen, place: "setup" });
  };

  const [storedSettings, setBroadcastSettings] = useBroadcastSettings();
  const presentation = presentationFor(view, storedSettings, broadcastProblem);
  const broadcastSettings = settingsForPresentation(storedSettings, presentation);
  const updateAnnouncers = (patch: Partial<BroadcastSettings>) => {
    // A legacy field session or a WebGL fallback may still store a TV viewpoint.
    // Edit the Radio preference without replacing that TV commentary or changing views.
    if (storedSettings.watching === broadcastSettings.watching) {
      setBroadcastSettings(patch);
      return;
    }
    const { watching, announcers, commentary, muted } = storedSettings;
    // A field preference can coexist with an automatically quiet seat. Turning
    // Radio on in that case must leave the seat quiet on the next TV visit.
    const keepQuiet = patch.commentary && announcers[watching] === "off" && muted.booth;
    setBroadcastSettings({
      ...patch,
      commentary,
      announcers: { ...announcers, radio: patch.commentary ?? "off" },
      quietView: keepQuiet ? watching : undefined,
      muted: keepQuiet ? muted : patch.muted,
    });
  };

  // Derive starting-pitcher selector values once (avoids IIFE in JSX).
  const isAwayManaged = managed === "0";
  const managedSpPitchers =
    managed !== "none" ? (isAwayManaged ? awaySpPitchers : homeSpPitchers) : [];
  const managedStarterIdx = isAwayManaged ? awayStarterIdx : homeStarterIdx;
  const managedSetStarterIdx = isAwayManaged ? setAwayStarterIdx : setHomeStarterIdx;
  const managedTeamLabel = isAwayManaged ? awayLabel : homeLabel;

  return (
    <PageContainer newTab id="blipit-exhibition" data-testid="exhibition-setup-page">
      <PageHeader>
        <BackBtn
          type="button"
          onClick={() => navigate("/")}
          data-testid="new-game-back-home-button"
          aria-label="Back to Home"
        >
          ← Back to Home
        </BackBtn>
        <Utility type="button" aria-label="Go to Manage Teams" onClick={() => navigate("/teams")}>
          <Icon name="teams" size={18} /> Manage teams
        </Utility>
      </PageHeader>
      <PageTitle>
        <Icon name="ball" /> New Exhibition Game
      </PageTitle>
      <SetupForm onSubmit={handleSubmit}>
        <CustomTeamMatchup
          teams={customTeams}
          failed={couldNotReadTeams}
          awayTeamId={customAwayId}
          homeTeamId={customHomeId}
          onAwayChange={setCustomAwayId}
          onHomeChange={setCustomHomeId}
          onSwap={swapSides}
        />
        {(teamValidationError || isSameTeam) && (
          <TeamValidationError
            ref={errorRef}
            tabIndex={-1}
            role="alert"
            data-testid="team-validation-error"
          >
            <Icon name="warning" />{" "}
            {teamValidationError
              ? teamValidationError
              : "Away and home teams must be different. Choose two different teams."}
          </TeamValidationError>
        )}

        <Settings>
          <CompactGroup role="radiogroup" aria-labelledby="manager-label">
            <SectionLabel id="manager-label">Manage a team?</SectionLabel>
            <RadioRow>
              {(["none", "0", "1"] as const).map((v) => (
                <RadioOption
                  key={v}
                  title={v === "0" ? awayLabel : v === "1" ? homeLabel : undefined}
                >
                  <input
                    type="radio"
                    name="managed"
                    aria-label={
                      v === "none"
                        ? "Watch only"
                        : v === "0"
                          ? `Away (${awayLabel})`
                          : `Home (${homeLabel})`
                    }
                    value={v}
                    checked={managed === v}
                    onChange={() => setManaged(v)}
                  />
                  {v === "none" ? "Watch" : v === "0" ? "Away" : "Home"}
                </RadioOption>
              ))}
            </RadioRow>
            <SeedHint aria-live="polite" data-testid="role-hint">
              {managed === "none"
                ? "The computer manages both teams. You watch."
                : `The game asks you to decide for ${managedTeamLabel}.`}
            </SeedHint>
          </CompactGroup>

          <GameSpeedField />

          {managed !== "none" && managedSpPitchers.length > 0 && (
            <StarterPitcherSelector
              teamLabel={managedTeamLabel}
              startIdx={managedStarterIdx}
              pitchers={managedSpPitchers}
              onSelect={managedSetStarterIdx}
            />
          )}

          <CompactGroup>
            <SectionLabel>Game view</SectionLabel>
            <ViewSwitcher
              view={view}
              lastFailure={without ? KEEPS_STOPPING : null}
              onViewChange={handleViewChange}
              unavailableReason={broadcastProblem ? "WebGL 2 required." : null}
            />
          </CompactGroup>

          <CompactGroup>
            <FieldLabel htmlFor="esp-seed">Seed (optional)</FieldLabel>
            <SeedRow>
              <Input
                id="esp-seed"
                aria-describedby="esp-seed-tip"
                type="text"
                data-testid="seed-input"
                value={seedInput}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSeedInput(e.target.value)}
                placeholder="random"
                autoComplete="off"
                spellCheck={false}
              />
              <Utility
                type="button"
                aria-label="New seed"
                title="New seed"
                onClick={() => setSeedInput(generateFreshSeed().toString(36))}
              >
                <Icon name="random" size={21} />
              </Utility>
            </SeedRow>
          </CompactGroup>
        </Settings>
        <SaveLimitNotice onOpenSaves={() => navigate("/saves")} />
        <Actions>
          {customTeams.length > 2 && (
            <Utility
              type="button"
              onClick={() => {
                const away = generateFreshSeed() % customTeams.length;
                const home =
                  (away + 1 + (generateFreshSeed() % (customTeams.length - 1))) %
                  customTeams.length;
                setCustomAwayId(customTeams[away].id);
                setCustomHomeId(customTeams[home].id);
              }}
            >
              <Icon name="random" size={18} /> Random matchup
            </Utility>
          )}
          <PlayBallButton
            ref={playRef}
            id="blipit-play"
            type="submit"
            disabled={isSameTeam}
            data-testid="play-ball-button"
          >
            <Icon name="play" size={16} /> Play Ball!
          </PlayBallButton>
        </Actions>
        {/* Play Ball can't take focus while the same team is on both sides; the message then can. */}
        <CountTip onDismiss={() => (isSameTeam ? errorRef : playRef).current?.focus()} />

        <Settings>
          <FieldGroup>
            <SectionLabel>Game options</SectionLabel>
            <SeedHint id="esp-seed-tip">Replay a game with the same teams and seed.</SeedHint>
            <SeedHint>
              TV shows the 3D ballpark. Radio lets you follow the field in 2D or listen without a
              picture. Switch at any time.
            </SeedHint>
            {broadcastProblem && <SeedHint>{broadcastProblem}</SeedHint>}
            <SeedHint>
              Speed, view, time of day and announcers stay as you leave them. Teams, side and seed
              start fresh each time.
            </SeedHint>
            <SeedHint>
              Before a game, Settings at the top of the page (under More on a small screen) has the
              volume and your backup. During a game, the gear under the picture has speed, sound and
              announcers, and picture quality on TV. Camera is beside it.
            </SeedHint>
          </FieldGroup>
          <FieldGroup>
            <CompactGroup role="radiogroup" aria-labelledby="time-of-day-label">
              <SectionLabel id="time-of-day-label">Time of day</SectionLabel>
              <RadioRow>
                {TIMES_OF_DAY.map((time) => (
                  <RadioOption key={time}>
                    <input
                      type="radio"
                      name="time-of-day"
                      value={time}
                      checked={timeOfDay === time}
                      onChange={() => setTimeOfDay(time)}
                    />
                    {TIME_OF_DAY_LABELS[time]}
                  </RadioOption>
                ))}
              </RadioRow>
            </CompactGroup>
            <AnnouncerField settings={broadcastSettings} onChange={updateAnnouncers} />
            {announcerChoice(broadcastSettings) !== "off" && <VoicePackSection />}
            {presentation === "tv" && <OfflineSection />}
          </FieldGroup>
        </Settings>
      </SetupForm>
    </PageContainer>
  );
};

export default ExhibitionSetupPage;
