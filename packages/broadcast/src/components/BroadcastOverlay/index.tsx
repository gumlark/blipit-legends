import * as React from "react";
import { createPortal } from "react-dom";

import PlayAnnouncer from "@feat/gameplay/components/PlayAnnouncer";
import { useGameContext } from "@feat/gameplay/context/index";
import { setFreeSpaceOpen } from "@feat/space/freeSpace";
import { useUnsaved } from "@feat/space/useUnsaved";

import type { Unsaved } from "@storage/deviceSpace";

import { usePanelReport } from "../../analytics/usePanelReport";
import { ANNOUNCERS } from "../../booth/index";
import type { Highlight } from "../../highlights/bestPlays";
import { describeHighlight, scorebugThen } from "../../highlights/describe";
import CallResult from "../CallResult";
import CameraPanel from "../CameraPanel";
import EyesBar from "../EyesBar";
import { eyesName, nextEyes } from "../eyesOptions";
import EyesPicker from "../EyesPicker";
import FinalCard from "../FinalCard";
import FreeViewBar from "../FreeViewBar";
import GraphicCard from "../GraphicCard";
import { useCareerBook } from "../graphics/useCareerBook";
import { useGraphicQueue } from "../graphics/useGraphicQueue";
import { HighlightCaption, HighlightsBar } from "../Highlights";
import Icon from "../Icon";
import { DecisionDock, ManagerPanel } from "../ManagerDock";
import MatchupStrip from "../MatchupStrip";
import MorePanel from "../MorePanel";
import PromoCard from "../PromoCard";
import type { BroadcastOverlayProps, MoreItem } from "../props";
import ReplayBar from "../ReplayBar";
import Scorebug from "../Scorebug";
import { pitchReading, scorebugView, thirdOutView } from "../scorebugView";
import SeatBar from "../SeatBar";
import SeatCall from "../SeatCall";
import SeatPicker from "../SeatPicker";
import { chooseWatching, nextCamera } from "../settings";
import type { SettingsPage } from "../SettingsPanel";
import SettingsPanel, { settingsPages } from "../SettingsPanel";
import { IconButton } from "../shared.styles";
import SponsorStrip from "../SponsorStrip";
import StationLogo from "../StationLogo";
import type { PanelName } from "../TransportBar";
import TransportBar from "../TransportBar";
import { useDocumentHidden } from "../useDocumentHidden";
import { useHasKeyboard } from "../useHasKeyboard";
import { useIdleControls } from "../useIdleControls";
import { useReadingArea } from "../useReadingArea";
import { useSheet } from "../useSheet";
import { useShortcuts } from "../useShortcuts";
import ViewActions from "../ViewActions";
import {
  BugSlot,
  Caption,
  CaptionLane,
  FieldSlot,
  FinalSlot,
  Frame,
  LowerSlot,
  Panel,
  PanelHeader,
  PromoSlot,
  ReplayTag,
  SideSlot,
  SpaceTag,
  Stage,
  TransportSlot,
} from "./styles";

const NO_EXTRAS: readonly MoreItem[] = [];

const spaceTagText = (unsaved: readonly Unsaved[]): string => {
  if (unsaved.includes("erased")) return "Saves were erased";
  return unsaved.includes("game") || unsaved.includes("open")
    ? "Game not saved: device full"
    : "Not saved: device full";
};

/** Everything drawn over the 3D view. All essential information is ordinary, readable DOM. */
const BroadcastOverlay: React.FunctionComponent<BroadcastOverlayProps> = ({
  field,
  matchupDock,
  viewDock,
  teams,
  revealed,
  thrown,
  settings,
  onSettingsChange,
  playback,
  replay,
  autoReplay = false,
  playOfTheGame = null,
  expectsPlayOfTheGame = false,
  highlights,
  onWatchHighlights,
  replayComing = false,
  fullscreen,
  floating,
  picture,
  seat = null,
  eyes = null,
  pictureProblem = null,
  alerts,
  radioMutes,
  voice,
  manager,
  more = NO_EXTRAS,
  caption,
  reducedMotion,
  onNewGame,
  isCommitting = false,
}) => {
  const state = useGameContext();
  const unsaved = useUnsaved();
  const overlayRef = React.useRef<HTMLDivElement>(null);
  const [panel, setPanel] = React.useState<PanelName | null>(null);
  const [hiddenFinal, setHiddenFinal] = React.useState<string | null>(null);
  const pageHidden = useDocumentHidden();

  const replaying = replay !== null || highlights !== null;
  const { controls } = manager;
  const managing = controls !== null && controls.managerMode && !state.gameOver;
  const deciding = managing && state.pendingDecision !== null;
  const graphic = useGraphicQueue({
    state,
    careers: useCareerBook(state),
    revealed,
    pacing: settings.pacing,
    held: playback.paused || replaying || autoReplay,
    unfolding: playback.unfolding,
    pregame: playback.pregame,
    underway: playback.onSkip !== null,
    deciding,
  });

  const playOnAir = graphic?.kind === "play" || graphic?.kind === "homerun";
  const thirdOut = playOnAir && revealed ? thirdOutView(revealed) : null;
  const heldPlay = thirdOut ? revealed : null;
  const liveView = thirdOut ?? scorebugView(state);
  const earlier = highlights?.clip ?? playOfTheGame;
  const view = earlier
    ? scorebugThen(earlier.script.event as Highlight, earlier.revealed)
    : liveView;

  // A game restarted from the final card gets its own final card.
  const gameKey = `${state.gameInstanceId ?? ""}-${revealed?.seq ?? 0}`;
  const showFinal =
    state.gameOver &&
    !graphic &&
    !replaying &&
    !autoReplay &&
    !replayComing &&
    !expectsPlayOfTheGame &&
    hiddenFinal !== gameKey;
  /** On an upright phone these stand at the bottom of the window, below most of the picture. */
  const asSheet = panel === "settings" || panel === "camera";

  const hasKeyboard = useHasKeyboard();
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const openerRef = React.useRef<Element | null>(null);
  const panelRef = React.useRef<HTMLElement>(null);
  const isSheet = useSheet(panelRef, overlayRef, asSheet);
  const fieldCovered = deciding || (panel !== null && !isSheet) || showFinal;
  usePanelReport(asSheet ? panel : null, settings);
  /** The second page of the settings that is open. */
  const [page, setPage] = React.useState<SettingsPage | null>(null);
  const backRef = React.useRef<HTMLButtonElement>(null);
  const lastPage = React.useRef(page);
  React.useLayoutEffect(() => {
    const left = lastPage.current;
    lastPage.current = page;
    // What was pressed is gone, so focus goes to the way back, or back to the row it came from.
    if (page) backRef.current?.focus({ preventScroll: true });
    else if (left)
      panelRef.current
        ?.querySelector<HTMLElement>(`[data-page="${left}"]`)
        ?.focus({ preventScroll: true });
    if (page && panelRef.current) panelRef.current.scrollTop = 0;
  }, [page]);
  // Opened while this decision waits, so on small stages the panel goes in front of it.
  // Known by its pitch: a substitution changes the decision's candidates, not which one it is.
  const decisionKey = `${state.pitchKey}-${state.pendingDecision?.kind}`;
  const [openedOver, setOpenedOver] = React.useState<string | null>(null);
  const inFront = panel !== null && (!deciding || openedOver === decisionKey);
  const togglePanel = (name: PanelName) => {
    const covered =
      panelRef.current !== null && getComputedStyle(panelRef.current).display === "none";
    const opening = panel === null || covered;
    if (opening) {
      openerRef.current = document.activeElement;
      setOpenings((count) => count + 1);
      lastPage.current = null;
      setPage(null);
    }
    setPanel(panel === name && !covered ? null : name);
    setOpenedOver(deciding ? decisionKey : null);
  };
  // On upright phones the panel covers the button that opened it, so focus goes along.
  const [openings, setOpenings] = React.useState(0);
  React.useEffect(() => {
    if (openings > 0) closeRef.current?.focus({ preventScroll: true });
  }, [openings]);
  const transportRef = React.useRef<HTMLDivElement>(null);
  // Only a focused Live button asks for the keyboard back. The director can also
  // end a replay on its own, or the viewer may have moved on before the swap.
  const returnToReplay = React.useRef(false);
  const leaveReplay = () => {
    const bar = transportRef.current;
    const live = bar?.querySelector('[data-testid="replay-bar"] button');
    returnToReplay.current = !!live && live === live.ownerDocument.activeElement;
    replay?.onExit();
  };
  const manualReplay = replay !== null;
  React.useLayoutEffect(() => {
    if (manualReplay || !returnToReplay.current) return;
    returnToReplay.current = false;
    const bar = transportRef.current;
    if (!bar || bar.ownerDocument.activeElement !== bar.ownerDocument.body) return;
    const button = bar.querySelector<HTMLButtonElement>(
      'button[aria-label="Replay the last play"]',
    );
    const back =
      button && !button.disabled
        ? button
        : bar.querySelector<HTMLButtonElement>('[data-testid="more-button"]');
    back?.focus({ preventScroll: true });
  }, [manualReplay]);

  const afterSubstitution = () => {
    // Paused, several changes in a row are likely. Otherwise the game goes on, with the decision
    // that waits in front.
    if (playback.paused) return;
    setOpenedOver(null);
    // On upright phones the panel would hide the new player, and the card that names them.
    const bar = transportRef.current;
    if (bar && getComputedStyle(bar).display === "none") setPanel(null);
  };
  const open = panel !== null;
  React.useEffect(() => {
    if (!open && openerRef.current instanceof HTMLElement)
      openerRef.current.focus({ preventScroll: true });
  }, [open]);

  // The bar with the focus in it goes away at the end.
  const watchingHighlights = highlights !== null;
  React.useEffect(() => {
    if (!watchingHighlights) return;
    const overlay = overlayRef.current;
    return () => {
      const back =
        overlay?.querySelector<HTMLElement>('[data-testid="watch-highlights"]') ??
        overlay?.querySelector<HTMLElement>('[data-testid="more-button"]');
      if (document.activeElement === document.body) back?.focus({ preventScroll: true });
    };
  }, [watchingHighlights]);

  // A new view from inside the park has to be in sight while it is being chosen.
  const inPark = seat ?? eyes;
  const inParkRef = React.useRef(inPark);
  inParkRef.current = inPark;
  const choosingView = (panel === "seat" && seat !== null) || (panel === "eyes" && eyes !== null);
  React.useEffect(() => {
    if (!choosingView) return;
    inParkRef.current?.onCover(true);
    return () => inParkRef.current?.onCover(false);
  }, [choosingView]);

  const onRadio = settings.watching === "radio";
  useShortcuts(settings.shortcuts, {
    k: state.gameOver ? null : () => playback.onPausedChange(!playback.paused),
    n: highlights ? highlights.onNext : playback.onSkip,
    r: highlights || (onRadio && !field) ? null : replay ? replay.onExit : playback.onReplay,
    c: highlights
      ? null
      : settings.watching === "tv"
        ? () => onSettingsChange({ camera: nextCamera(settings.camera) })
        : eyes
          ? () => onSettingsChange({ eyes: nextEyes(state, eyes.choice) })
          : seat && (() => seat.onLook(seat.attention() === "play" ? "screen" : "play")),
    f: fullscreen.onToggle,
    escape:
      panel === "settings" && page
        ? () => setPage(null)
        : panel
          ? () => setPanel(null)
          : (highlights?.onExit ?? null),
  });

  const { idle: controlsIdle, dismissed } = useIdleControls(overlayRef, {
    held:
      playback.paused ||
      replay !== null ||
      // The way past the introductions stays in sight as long as they last.
      playback.pregame !== null ||
      (state.gameOver && highlights === null && playOfTheGame === null),
    locked: deciding || panel !== null || onRadio,
    tapEndsReplay: autoReplay || replayComing,
  });

  // Free view has its own buttons in the logo's corner.
  const cornerTaken =
    deciding || panel !== null || showFinal || (settings.camera === "free" && !controlsIdle);
  const hasLogo = settings.watching === "tv" && picture !== null && !cornerTaken;

  /** Only over a live television picture, and never over a decision, a panel or the final card. */
  const hasPromos =
    settings.watching === "tv" &&
    picture !== null &&
    !(deciding || panel !== null || showFinal || replaying || autoReplay);

  /** From the camera menu straight on to where from. */
  const goOnTo = (name: PanelName) => {
    setPanel(name);
    // The list with the focus in it goes away.
    setOpenings((count) => count + 1);
  };
  const titles: Record<PanelName, string> = {
    settings: page ? settingsPages(hasKeyboard)[page] : "Settings",
    camera: "Camera",
    seat: "Seat map",
    eyes: "Whose eyes",
    manager: controls ? "Manager" : "Simulation",
    more: "More",
  };
  const panelTitle = panel ? titles[panel] : "";
  // The site has settings of its own, and a second page closes the whole panel.
  const panelName = panel === "settings" ? "broadcast settings" : panelTitle.toLowerCase();

  const speaking = settings.captions && caption && !floating?.failed;
  const callRef = useReadingArea<HTMLParagraphElement>(
    speaking && (field || !onRadio)
      ? `${settings.captionSize}:${caption.speaker}:${caption.text}`
      : null,
  );
  const call = speaking && (
    <Caption
      ref={callRef}
      $larger={settings.captionSize === "larger"}
      data-testid={field ? "classic-caption" : "broadcast-caption"}
    >
      <strong>{ANNOUNCERS[caption.speaker].first}</strong>
      {caption.text}
    </Caption>
  );

  return (
    <Stage ref={overlayRef} data-testid="broadcast-overlay">
      <PlayAnnouncer />
      {matchupDock &&
        !state.gameOver &&
        createPortal(
          <MatchupStrip
            view={liveView}
            lineup={heldPlay?.before ?? state}
            totals={heldPlay?.after ?? state}
          />,
          matchupDock,
        )}
      {hasLogo && <StationLogo cornerFree={controlsIdle || replaying} />}
      <Frame $busy={deciding || panel !== null}>
        <BugSlot>
          <Scorebug
            field={!!field}
            covered={fieldCovered}
            view={view}
            teams={teams}
            teamNames={state.teamLabels}
            pitch={pitchReading(thrown)}
          />
          {managing && !highlights && <CallResult />}
          {autoReplay && <ReplayTag data-testid="replay-tag">Replay</ReplayTag>}
          {highlights && (
            <ReplayTag data-testid="highlights-tag">
              {highlights.partial ? "Highlights since you came back" : "Highlights"}
            </ReplayTag>
          )}
          {/* The note about it is above the picture, out of sight in full screen. */}
          {fullscreen.active && unsaved.length > 0 && (
            <SpaceTag type="button" onClick={() => setFreeSpaceOpen(true)}>
              <Icon name="warning" /> {spaceTagText(unsaved)}
            </SpaceTag>
          )}
        </BugSlot>
        {field && (
          <FieldSlot $covered={fieldCovered} inert={fieldCovered}>
            {field}
          </FieldSlot>
        )}
        <LowerSlot
          $covered={deciding || panel !== null}
          $clear={controlsIdle && !settings.captions}
        >
          {inPark && graphic && !replaying && <SeatCall graphic={graphic} />}
          {/* Television puts cards on the picture; inside the park there is only the park. */}
          {graphic && !field && !replaying && !autoReplay && !inPark && (
            <GraphicCard graphic={graphic} teams={teams} reducedMotion={reducedMotion} />
          )}
          {highlights && (
            <HighlightCaption
              text={describeHighlight(
                highlights.clip.script.event as Highlight,
                highlights.clip.revealed,
              )}
            />
          )}
          {playOfTheGame && (
            <SponsorStrip
              play={describeHighlight(
                playOfTheGame.script.event as Highlight,
                playOfTheGame.revealed,
              )}
            />
          )}
        </LowerSlot>
        {hasPromos && (
          <PromoSlot $clear={controlsIdle && !settings.captions}>
            <PromoCard caption={caption} paused={playback.paused} reducedMotion={reducedMotion} />
          </PromoSlot>
        )}
        {showFinal && (
          <FinalSlot>
            <FinalCard
              onNewGame={onNewGame}
              isCommitting={isCommitting}
              onWatchHighlights={onWatchHighlights}
              onHide={() => setHiddenFinal(gameKey)}
            />
          </FinalSlot>
        )}
        <SideSlot>
          {managing && (
            <DecisionDock
              controls={controls}
              countdownPaused={playback.paused || replaying || pageHidden}
              yields={inFront}
              overlayRef={overlayRef}
            />
          )}
          {panel && (
            <Panel
              ref={panelRef}
              popover={isSheet ? "manual" : undefined}
              $yields={!inFront}
              $low={choosingView}
              aria-label={panelTitle}
            >
              <PanelHeader $stays={asSheet}>
                {panel === "settings" && page && (
                  <IconButton
                    ref={backRef}
                    type="button"
                    data-back
                    onClick={() => setPage(null)}
                    aria-label="Back to all settings"
                  >
                    <Icon name="back" />
                  </IconButton>
                )}
                <h2>{panelTitle}</h2>
                <IconButton
                  ref={closeRef}
                  type="button"
                  onClick={() => setPanel(null)}
                  aria-label={`Close ${panelName}`}
                >
                  <Icon name="close" />
                </IconButton>
              </PanelHeader>
              {panel === "more" && (
                <>
                  {fullscreen.active && viewDock && <div ref={viewDock} />}
                  <MorePanel items={more} onClose={() => setPanel(null)} />
                </>
              )}
              {panel === "seat" && (
                <SeatPicker
                  seat={settings.seat}
                  onChoose={(chosen) => onSettingsChange({ seat: chosen })}
                />
              )}
              {panel === "eyes" && (
                <EyesPicker
                  state={state}
                  eyes={eyes?.choice ?? settings.eyes}
                  onChoose={(chosen) => onSettingsChange({ eyes: chosen })}
                />
              )}
              {panel === "settings" && (
                <SettingsPanel
                  field={!!field}
                  settings={settings}
                  onChange={onSettingsChange}
                  picture={picture}
                  alerts={alerts}
                  radioMutes={radioMutes}
                  voice={voice}
                  hasKeyboard={hasKeyboard}
                  page={page}
                  onPage={setPage}
                />
              )}
              {panel === "camera" && (
                <CameraPanel settings={settings} onChange={onSettingsChange} onPick={goOnTo} />
              )}
              {panel === "manager" && (
                <ManagerPanel manager={manager} onSubstituted={afterSubstitution} />
              )}
            </Panel>
          )}
        </SideSlot>
        {field ? (
          <CaptionLane data-testid="field-caption-space" $busy={deciding || inFront}>
            {call}
          </CaptionLane>
        ) : (
          !onRadio && call
        )}
        {floating?.failed && (
          <Caption role="alert">This browser could not open the floating window.</Caption>
        )}
        <TransportSlot
          ref={transportRef}
          onFocusCapture={() => {
            returnToReplay.current = false;
          }}
          $idle={controlsIdle}
          $covered={inFront}
          data-idle={controlsIdle}
        >
          {replay ? (
            <ReplayBar replay={{ ...replay, onExit: leaveReplay }} />
          ) : highlights ? (
            <HighlightsBar highlights={highlights} />
          ) : (
            <TransportBar
              field={!!field}
              playback={playback}
              settings={settings}
              onSettingsChange={onSettingsChange}
              hasPicture={pictureProblem === null}
              canManage={controls !== null}
              gameOver={state.gameOver}
              openPanel={panel}
              onTogglePanel={togglePanel}
            />
          )}
          {!replaying && (
            <ViewActions
              fullscreen={fullscreen}
              floating={floating}
              panelOpen={deciding || panel !== null}
              onField={!!field}
            />
          )}
          {settings.watching === "tv" &&
            picture &&
            settings.camera === "free" &&
            !deciding &&
            panel === null && (
              <FreeViewBar
                onReset={picture.onResetView}
                onLeave={() => onSettingsChange({ camera: "auto" })}
              />
            )}
        </TransportSlot>
        {seat && !replaying && !deciding && panel === null && (
          <SeatBar
            seat={seat}
            idle={controlsIdle}
            dismissed={dismissed}
            onChangeSeat={() => togglePanel("seat")}
          />
        )}
        {eyes && !replaying && !deciding && panel === null && (
          <EyesBar
            who={eyesName(state, eyes.choice)}
            eyes={eyes}
            idle={controlsIdle}
            dismissed={dismissed}
            onChangePerson={() => togglePanel("eyes")}
            onTakeSeat={() => {
              onSettingsChange(chooseWatching(settings, "seat"));
              goOnTo("seat");
            }}
          />
        )}
      </Frame>
    </Stage>
  );
};

export default BroadcastOverlay;
