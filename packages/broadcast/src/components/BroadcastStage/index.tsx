import * as React from "react";

import { DEFAULT_SEAT } from "@blipit/scene3d/renderer/seat/seats";
import { useFieldScreen } from "@feat/gameplay/components/Ball/LiveField";
import { useGamePlace } from "@feat/gameplay/context/gamePlace";
import type { PlayEvent } from "@feat/gameplay/context/index";
import {
  useAuthoritativeGameContext,
  useGameContext,
  usePlayEvents,
} from "@feat/gameplay/context/index";
import { usePresentationGate } from "@feat/gameplay/context/presentation";
import { currentSeedStr } from "@shared/utils/saves";
import { useMediaQuery } from "usehooks-ts";

import { isDeviceFull } from "@storage/deviceSpace";

import { playName, track } from "../../analytics/events";
import { useBroadcastAnalytics } from "../../analytics/useBroadcastAnalytics";
import { useStuckReport } from "../../analytics/useStuckReport";
import { breakdownAt } from "../../closePitch/breakdown";
import { attempt } from "../../director/attempt";
import type { Clip } from "../../director/Director";
import { Director } from "../../director/Director";
import { rememberIntroduced, wasIntroduced } from "../../director/introduced";
import { WorkerPlanner } from "../../director/planner";
import { breakdownFor, breakdownNow, hasTimeForReplays, replaysFor } from "../../director/replays";
import { floatingNotice } from "../../floating/drawFloatingFrame";
import { createFieldPicture } from "../../floating/fieldPicture";
import { useFloatingWindow } from "../../floating/useFloatingWindow";
import type { BestPlays, Highlight } from "../../highlights/bestPlays";
import { playOfTheGame as biggestOf } from "../../highlights/bestPlays";
import { buildPlayOfTheGame, buildReel } from "../../highlights/buildReel";
import { scorebugThen } from "../../highlights/describe";
import { autoQuality } from "../../hooks/pictureLevel";
import { radioMix } from "../../hooks/radioMix";
import { isExhibitionTV } from "../../hooks/rendererEligibility";
import { useAutoReplay } from "../../hooks/useAutoReplay";
import { type SceneStatus, useBroadcastLoop } from "../../hooks/useBroadcastScene";
import { useBroadcastSound } from "../../hooks/useBroadcastSound";
import { useFreshPlays } from "../../hooks/useFreshPlays";
import { useHeldBack } from "../../hooks/useHeldBack";
import { useLastingScene } from "../../hooks/useLastingScene";
import { usePitchingPlans } from "../../hooks/usePitchingPlans";
import { useStandIn } from "../../hooks/useStandIn";
import { LOADED, loadingWords } from "../../loading";
import { lockScreenText } from "../../lockScreen/lockScreenText";
import { useLockScreen } from "../../lockScreen/useLockScreen";
import { saveOffline } from "../../offline/offlineCopy";
import type { BroadcastScene } from "../../renderer/scene/BroadcastScene";
import { Laundry } from "../../renderer/scene/dirt";
import { type SavedLooks, teamLooks } from "../../renderer/scene/teamLooks";
import { isUntouched } from "../../timeline/pregame";
import Binoculars from "../Binoculars/index";
import BroadcastOverlay from "../BroadcastOverlay/index";
import { FrameCounter } from "../FrameCounter";
import { highlightsRow } from "../highlightsRow";
import LoadingPicture from "../LoadingPicture/index";
import { Strip } from "../MatchupStrip/styles";
import PoppedOut, { PoppableField } from "../PoppedOut/index";
import type { AlertControls, HighlightControls, ManagerControls, ReplayControls } from "../props";
import RadioScreen from "../RadioScreen/index";
import ReplayWipe from "../ReplayWipe/index";
import { scorebugView } from "../scorebugView";
import {
  goesOnUnseen,
  hearsShows,
  isInPark,
  settingsForPresentation,
  settingsPatchForPresentation,
  timeOfDayOf,
  useBroadcastSettings,
} from "../settings";
import { useDocumentHidden } from "../useDocumentHidden";
import { useFullscreen } from "../useFullscreen";
import { usePlaysUnseen } from "../usePlaysUnseen";
import { WebGPUAdvice } from "../WebGPUAdvice";
import { scoreboardFeed } from "./boardStats";
import { answerNoise, answerScreen } from "./crowdAnswers";
import { excitementOf } from "./excitement";
import { StageFrame } from "./styles";

export interface BroadcastStageProps {
  /** Overhead projection of this stage's timeline, including manual replays. */
  showField?: boolean;
  viewDock?: React.Ref<HTMLDivElement>;
  savedLooks: SavedLooks;
  manager: ManagerControls;
  alerts: AlertControls;
  /** The announcement master follows Radio with or without the field. */
  announcementMaster?: number;
  onToggleAnnouncementMute?: () => void;
  onToggleMusicMute?: () => void;
  /** Scale the stadium music mix without overwriting its channel fader or mute. */
  musicMaster?: number;
  paused: boolean;
  /** Paused only because the menu is open. */
  behindMenu?: boolean;
  onPausedChange: (paused: boolean) => void;
  /** Whether the game should go on while its page is hidden, as radio does. */
  onPlaysUnseenChange: (playsUnseen: boolean) => void;
  onNewGame?: () => void;
  isCommitting: boolean;
  /** Best plays so far, including any not shown yet; only for use once the game is over. */
  bestPlays: BestPlays;
  /** 3D cannot run here; the host goes back to Classic and says why. */
  /** `needsUpdate`: only a new version of the app can bring 3D back. */
  onUnavailable: (reason: string, needsUpdate?: boolean) => void;
  /** Why only radio works on this device, in words for the viewer. Null when 3D does too. */
  pictureProblem?: string | null;
}

const REPLAY_REFRESH_MS = 100;
const SAVE_DELAY_MS = 10_000;
const SOUND_ONLY: SceneStatus = { phase: "sound" };
/** The viewer asked their browser to use less data. */
const saverMode = (): boolean =>
  (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

const BroadcastStage: React.FunctionComponent<BroadcastStageProps> = ({
  showField = false,
  viewDock,
  savedLooks,
  manager,
  alerts,
  announcementMaster = 1,
  onToggleAnnouncementMute,
  onToggleMusicMute,
  musicMaster = 1,
  paused,
  behindMenu,
  onPausedChange,
  onPlaysUnseenChange,
  onNewGame,
  isCommitting,
  bestPlays,
  onUnavailable,
  pictureProblem = null,
}) => {
  const live = useAuthoritativeGameContext();
  const shown = useGameContext();
  const events = usePlayEvents();
  const gate = usePresentationGate();
  const [saved, setSettings] = useBroadcastSettings();
  const settings = React.useMemo(
    () => (showField ? settingsForPresentation(saved, "field") : saved),
    [saved, showField],
  );
  const onSettingsChange = React.useCallback(
    (patch: Partial<typeof saved>) =>
      setSettings(showField ? settingsPatchForPresentation(saved, "field", patch) : patch),
    [saved, setSettings, showField],
  );
  const deviceReducesMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const reducedMotion = deviceReducesMotion || settings.motion === "reduce";
  const stageRef = React.useRef<HTMLElement>(null);
  const returnToSettings = React.useRef(false);
  const { leadsTo, seasonGameId } = useGamePlace();
  const exhibitionTV = isExhibitionTV(settings.watching, leadsTo, seasonGameId);
  const [matchupDock, setMatchupDock] = React.useState<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const fullscreen = useFullscreen(stageRef);

  const liveRef = React.useRef(live);
  liveRef.current = live;
  const currentState = React.useCallback(() => liveRef.current, []);
  const identity = live.teams[1];
  const sceneRef = React.useRef<BroadcastScene | null>(null);
  const mix = React.useMemo(
    () => radioMix(settings, announcementMaster, musicMaster),
    [settings, announcementMaster, musicMaster],
  );
  const sound = useBroadcastSound({
    identity,
    game: live.teams.join(" at "),
    settings: mix,
    musicMaster,
    paused,
    behindMenu,
    reducedMotion,
    state: currentState,
    onMusic: (music) => sceneRef.current?.keepTime(music),
  });

  const soundRef = React.useRef(sound);
  soundRef.current = sound;
  // Spectators have no manager controls, and their game starts by itself.
  const startedRef = React.useRef(true);
  startedRef.current = manager.controls?.gameStarted ?? true;
  const [laundry] = React.useState(() => new Laundry());
  const deciding = live.pendingDecision !== null;
  const replayOptions = React.useRef({ pacing: settings.pacing, enabled: false, deciding });
  const playerLooks = Object.fromEntries(
    Object.entries(savedLooks).map(([id, { players }]) => [id, players]),
  );
  const biggestPlay = React.useRef<(last: PlayEvent) => Clip[]>(() => []);
  biggestPlay.current = (last) => buildPlayOfTheGame(bestPlays, last, { saved: playerLooks });
  const [director] = React.useState(() => {
    const seq = events[events.length - 1]?.seq ?? 0;
    const created = new Director(
      settings.pacing,
      {
        drawsPlayers: () => sceneRef.current !== null,
        onScript: (script) => {
          // One of them failing is no reason for the others to miss it.
          attempt("the uniforms", () => laundry.watch(script));
          soundRef.current.onScript(script, breakdownFor(script, replayOptions.current));
        },
        onCue: (cue, script, late, rate) => {
          attempt("the sound", () => soundRef.current.onCue(cue, script, late, rate));
          if (cue.kind === "crowd")
            sceneRef.current?.react(cue.reaction, cue.intensity, cue.favors);
        },
        onTalk: (beat, script) => soundRef.current.onTalk(beat, script),
        cutAway: (script) =>
          breakdownFor(script, replayOptions.current) ? breakdownAt(script) : null,
        onCutAway: (script) => breakdownNow(script, replayOptions.current),
        onRevised: (script, time) => soundRef.current.onRevised(script, time),
        mayIntroduce: (state) => startedRef.current && !wasIntroduced(state),
        readsLineups: (state) => soundRef.current.readsLineups(state),
        onOver: (script) =>
          replaysFor(script, replayOptions.current, (last) => biggestPlay.current(last)),
        onFlush: () => soundRef.current.onFlush(),
      },
      seq,
    );
    created.setSavedLooks(playerLooks);
    created.setFromStands(isInPark(settings.watching));
    const { inning, atBat: battingTeam } = live;
    created.standBy({ kind: "session", seq, before: live, after: live, inning, battingTeam });
    return created;
  });
  const show = React.useSyncExternalStore(director.subscribe, director.snapshot);
  const introducing = show.pregame !== null;
  const wasIntroducing = React.useRef(false);
  React.useEffect(() => {
    if (wasIntroducing.current && !introducing) rememberIntroduced(liveRef.current);
    wasIntroducing.current = introducing;
  }, [introducing]);

  const looks = teamLooks(live, savedLooks);
  const timeOfDay = timeOfDayOf(live, settings);
  const { status, isAway, wasShown } = useLastingScene({
    canvas: canvasRef,
    settings,
    timeOfDay,
    looks,
    identity,
    state: currentState,
    reducedMotion,
    laundry,
    shirtNumbers: Object.fromEntries(
      Object.entries(savedLooks).map(([id, { numbers }]) => [id, numbers]),
    ),
    playerLooks,
  });
  const drawingScene =
    settings.watching !== "radio" && status.phase === "ready" ? status.scene : null;
  sceneRef.current = drawingScene;
  React.useLayoutEffect(() => {
    if (drawingScene) director.prepareForTV();
  }, [director, drawingScene]);
  // A new scene's canvas is black until the game has been drawn on it.
  // Not the scene itself, which would keep all of it in memory after a switch to Radio.
  const [pictured, setPictured] = React.useState(false);
  if (pictured && status.phase !== "ready") setPictured(false);
  const loaded = status.phase === "loading" ? status.progress : LOADED.drawn;
  const livePicture = status.phase === "ready" && status.live !== false;
  const covered =
    status.phase === "loading" || (status.phase === "ready" && (!livePicture || !pictured));

  React.useEffect(() => {
    if (covered || !returnToSettings.current) return;
    returnToSettings.current = false;
    if (document.activeElement !== document.body) return;
    const button = stageRef.current?.querySelector<HTMLButtonElement>(
      'button[aria-label="Broadcast settings"]',
    );
    (button ?? stageRef.current)?.focus({ preventScroll: true });
  }, [covered]);

  // The simulator may only continue once there is a picture to show it in, or the radio is on.
  const onRadio = status.phase === "sound";
  const audioOnly = onRadio && !showField;
  const { field, onFieldFrame } = useFieldScreen(
    director,
    showField,
    reducedMotion,
    settings.pacing,
  );
  const byEar = goesOnUnseen(mix, sound.voice);
  const silentAfterGame = shown.gameOver && !show.unfolding && !sound.caption;
  const playsUnseen = usePlaysUnseen(byEar, silentAfterGame);
  // Phones take the picture away in the background. Whoever listens there hears the game go on.
  const isHeardOnly = isAway && wasShown && playsUnseen;
  const ready = livePicture || onRadio || isHeardOnly;
  // Close to 3 MB of voices and shouts would share the connection with the picture.
  const picturing = !isHeardOnly && status.phase === "loading" && status.progress < LOADED.files;
  React.useEffect(() => sound.audio()?.holdClips(picturing), [sound, picturing]);
  const park = JSON.stringify([identity, looks]);
  const introduce = React.useCallback(() => {
    const { current: state } = liveRef;
    const { inning, atBat: battingTeam } = state;
    const seq = director.snapshot().revealedSeq;
    director.introduce({ kind: "session", seq, before: state, after: state, inning, battingTeam });
  }, [director]);
  const { whenReady } = sound;
  useHeldBack({ gate, source: director, park, ready, whenReady, onOpen: introduce });

  // From now on 3D should work without a connection too. The game's own loading comes first.
  React.useEffect(() => {
    if (!ready || onRadio || saverMode()) return;
    const save = () => {
      // The game itself needs what little space there is.
      if (!isDeviceFull()) void saveOffline();
    };
    const timer = window.setTimeout(save, SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [ready, onRadio]);

  // Lets local tooling step the clock and film chosen moments; absent from production builds.
  React.useEffect(() => {
    if (!import.meta.env.DEV || status.phase !== "ready") return;
    Object.assign(window, { broadcastDebug: { director, scene: status.scene } });
  }, [director, status]);

  // The next play is worked out beside the page, so that the picture never stands still for it.
  const isDrawn = livePicture || onRadio;
  React.useEffect(() => {
    if (!isDrawn) return;
    const planner = new WorkerPlanner();
    const players = (liveRef.current.playerOverrides ?? []).flatMap((team) => Object.values(team));
    planner.start(players.flatMap(({ physical }) => physical ?? []));
    director.setPlanner(planner);
    return () => {
      director.setPlanner(null);
      planner.close();
    };
  }, [isDrawn, director]);

  const { watching } = settings;
  const { section, row, place } = settings.seat ?? DEFAULT_SEAT;
  const seated = status.phase === "ready" && watching === "seat";
  React.useEffect(() => {
    if (status.phase === "ready")
      status.scene.seat.sit(watching === "seat" ? { section, row, place } : null);
    // By value: any other setting makes a new, equal seat, and must not reset the view.
  }, [status, watching, section, row, place]);

  const inside = status.phase === "ready" && watching === "eyes";
  // By value, like the seat.
  const standIn = useStandIn(shown, events, settings.eyes);
  const eyes = JSON.stringify(standIn);
  React.useEffect(() => {
    if (status.phase === "ready")
      status.scene.eyes.choose(watching === "eyes" ? JSON.parse(eyes) : null);
  }, [status, watching, eyes]);

  useFreshPlays(events, (fresh) => director.enqueue(fresh));

  React.useEffect(() => director.setPacing(settings.pacing), [director, settings.pacing]);
  React.useEffect(() => director.setFromStands(isInPark(watching)), [director, watching]);
  React.useEffect(() => director.setPaused(paused), [director, paused]);
  const plans = usePitchingPlans(live.teams, manager.tuning.values.aiPitchingChangeAggressiveness);
  React.useEffect(() => director.setPlans(plans), [director, plans]);

  React.useEffect(() => {
    if (status.phase === "failed") onUnavailable(status.reason, status.needsUpdate);
  }, [status, onUnavailable]);

  const reel = show.clip?.kind === "highlights" ? show.clip : null;
  const playOfTheGame = show.clip?.playOfTheGame ? show.clip : null;
  /** A play from earlier in the game, shown with the score as it stood at the time. */
  const earlier = reel ?? playOfTheGame;
  const past = earlier && scorebugThen(earlier.script.event as Highlight, earlier.revealed);
  const onScreen = earlier ? earlier.script.event[earlier.revealed ? "after" : "before"] : shown;
  React.useEffect(() => {
    onPlaysUnseenChange(playsUnseen);
    return () => onPlaysUnseenChange(false);
  }, [playsUnseen, onPlaysUnseenChange]);

  const managing = manager.controls?.managerMode === true && !shown.gameOver;
  const view = scorebugView(shown);
  const decision = managing ? shown.pendingDecision : null;
  // Announcers or not, whoever leaves takes the picture along where the browser can do that.
  const floatsOnLeaving = !audioOnly && !shown.gameOver;
  const floatingInfo = {
    view: past ?? view,
    teams: looks,
    decision,
    paused,
    replaying: show.replaying,
  };
  const floating = useFloatingWindow({
    host: stageRef,
    info: floatingInfo,
    opensItself: floatsOnLeaving,
  });
  const hidden = useDocumentHidden();
  const unseen = hidden && !floating.active;
  useLockScreen({
    playsUnseen,
    floating: floating.active,
    // From the choice itself: the picture only follows it a moment later. A game that waits out
    // of sight, such as behind another app, is not playing anything until the viewer is back.
    floatsOnLeaving:
      floating.canOpenItself &&
      !shown.gameOver &&
      !(unseen && paused) &&
      (settings.watching !== "radio" || showField),
    paused,
    onPausedChange,
    text: lockScreenText(view, shown.teamLabels ?? shown.teams, looks, decision),
  });

  // Both Radio displays lack a 3D camera. The overhead field can still replay.
  const { active: isFloating, toggle: toggleFloating } = floating;
  const { audio } = sound;
  React.useEffect(() => {
    if (!onRadio) return;
    if (audioOnly) director.endReplay();
    audio()?.setListener(null);
  }, [onRadio, audioOnly, director, audio]);
  React.useEffect(() => {
    if (audioOnly && isFloating) toggleFloating();
  }, [audioOnly, isFloating, toggleFloating]);
  // The button that was pressed goes away with the panel it is on.
  const broughtBack = React.useRef(false);
  const bringBack = React.useCallback(() => {
    broughtBack.current = true;
    toggleFloating();
  }, [toggleFloating]);
  React.useEffect(() => {
    if (isFloating || !broughtBack.current) return;
    broughtBack.current = false;
    stageRef.current?.querySelector<HTMLElement>("[data-pop-out]")?.focus({ preventScroll: true });
  }, [isFloating]);
  const [fieldPicture] = React.useState(createFieldPicture);
  const last = events[events.length - 1];
  const countFrame = useBroadcastAnalytics({
    exhibitionTV,
    settings,
    timeOfDay,
    status,
    isAway,
    fullScreen: fullscreen.active,
    popOut: floating.active,
    paused,
    managing: manager.controls?.managerMode === true,
    gameOver: shown.gameOver,
    // A finished game loaded from a save was not watched here.
    finalPlay: shown.gameOver && last && "endsGame" in last && last.endsGame ? last.seq : null,
  });
  useStuckReport({
    show,
    last,
    started: startedRef.current,
    popOut: floating.active,
    waitingForSomeone:
      !ready ||
      paused ||
      (live.gameOver && show.settled) ||
      !!live.pendingDecision ||
      gate?.held === true,
  });
  const reportMoment = (moment: "skip" | "replay") => {
    const script = director.frame()?.script;
    if (script) track("broadcast_moment", { moment, play: playName(script.event) });
  };

  replayOptions.current = {
    pacing: settings.pacing,
    // Someone who picked their own camera or seat keeps it, and a page nobody sees must not wait for one.
    enabled: watching === "tv" && settings.replays && settings.camera === "auto" && !unseen,
    deciding,
  };
  /** The winners are still celebrating, and the play of the game comes next. */
  const expectsPlayOfTheGame =
    shown.gameOver &&
    show.unfolding &&
    replayOptions.current.enabled &&
    hasTimeForReplays(settings.pacing) &&
    biggestOf(bestPlays, last) !== null;
  const { autoReplay, skip } = useAutoReplay({
    director,
    show,
    stage: stageRef,
    wanted: replayOptions.current.enabled && !deciding,
    onSkip: () => reportMoment("skip"),
  });

  // While the floating window has the picture, draw no more than it shows.
  const { size: floatingSize } = floating;
  React.useEffect(() => {
    const element = stageRef.current;
    if (!element || status.phase !== "ready") return;
    const small = isFloating ? floatingSize() : null;
    const fit = () => {
      if (status.signal?.aborted) return;
      try {
        status.scene.resize(
          small?.width ?? element.clientWidth,
          small?.height ?? element.clientHeight,
        );
      } catch (error) {
        if (!status.recover) throw error;
        status.recover(error);
      }
    };
    fit();
    if (small || status.signal?.aborted) return;
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [status, isFloating, floatingSize]);

  const { weather } = onScreen;
  React.useEffect(() => {
    if (status.phase === "ready") status.scene.setWeather(weather ?? null);
  }, [status, weather]);
  const commercialLine = sound.commercialLine(onScreen);
  const showsHeard = hearsShows(mix);
  React.useEffect(() => {
    sound.audio()?.setExcitement(excitementOf(onScreen));
    if (status.phase !== "ready") return;
    const { scene } = status;
    // Each highlight is a moment of its own, not the next thing that happened.
    const moment = earlier?.script.event.seq;
    const about = {
      game: currentSeedStr(),
      pacing: settings.pacing,
      moment,
      commercialLine,
      // From the first sight of the park, before anybody speaks, until the introductions are over.
      opening: moment === undefined && isUntouched(onScreen) && !wasIntroduced(onScreen),
    };
    const wantsNoise = scene.setScoreboard(scoreboardFeed(onScreen, looks, about));
    // Nobody needs help in a game that is over.
    if (wantsNoise && onScreen === shown)
      answerNoise(scene, sound.audio(), {
        // A new hitter walks up to a song, which would cut a fanfare short.
        rally: onScreen.atBat === 1 && onScreen.balls + onScreen.strikes > 0,
        unhurried: settings.pacing === "realistic",
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, shown, onScreen, commercialLine, settings.pacing, introducing]);

  React.useEffect(() => {
    if (status.phase !== "ready") return;
    const { scene } = status;
    scene.hearScreen((call, seconds) => {
      // Slow motion of the last play is no place for a roar.
      if (director.snapshot().clip) return;
      answerScreen(scene, showsHeard ? audio() : null, { call, seconds });
    });
    return () => scene.hearScreen(null);
  }, [status, director, showsHeard, audio]);

  const [clip, setClip] = React.useState<{ position: number; rate: number } | null>(null);
  const refreshed = React.useRef(0);
  const syncReplay = () => {
    const replay = director.snapshot().clip?.kind === "manual" ? director.replay() : null;
    const now = performance.now();
    if (!replay || now - refreshed.current < REPLAY_REFRESH_MS) return;
    refreshed.current = now;
    const position = (replay.time - replay.from) / (replay.to - replay.from);
    setClip({ position, rate: replay.rate });
  };
  useBroadcastLoop({
    director,
    status: isHeardOnly ? SOUND_ONLY : status,
    camera: settings.camera,
    floating: floating.active,
    playsUnseen,
    onFieldFrame: showField
      ? () => {
          onFieldFrame?.();
          syncReplay();
          const window = floating.due() ? floatingSize() : null;
          if (!window) return;
          const drawing = stageRef.current?.querySelector<SVGSVGElement>("[data-field-drawing]");
          floating.paint(fieldPicture.draw(drawing, window, floatingNotice(floatingInfo) !== null));
        }
      : undefined,
    onFirstPicture: () => setPictured(true),
    onFrame: (scene) => {
      countFrame();
      if (status.phase === "ready") floating.paint(status.canvas);
      const { position } = scene.camera;
      const forward = scene.camera.getWorldDirection(position.clone());
      sound.audio()?.setListener({
        position: [position.x, position.y, position.z],
        forward: [forward.x, forward.y, forward.z],
      });
      syncReplay();
    },
  });

  const highlights: HighlightControls | null = reel && {
    clip: reel,
    partial: bestPlays.partial,
    onNext: () => director.skipClip(1),
    onPrevious: () => director.skipClip(-1),
    onExit: () => director.endReplay(),
  };
  const allOver = shown.gameOver && !show.unfolding;
  const canWatchHighlights = allOver && !onRadio && bestPlays.plays.length > 0;
  const playHighlights = () => {
    // A game skipped to its end while paused would leave the stadium silent.
    onPausedChange(false);
    director.playClips(
      buildReel(bestPlays.plays, {
        fromStands: isInPark(watching),
        saved: playerLooks,
      }),
      "highlights",
    );
  };
  const watchHighlights = canWatchHighlights ? playHighlights : null;
  const replay: ReplayControls | null =
    show.replaying && !autoReplay && !reel
      ? {
          position: clip?.position ?? 0,
          rate: clip?.rate ?? 0.5,
          onSeek: (position) => director.seekReplay(position),
          onRateChange: (rate) => director.setReplayRate(rate),
          onExit: () => director.endReplay(),
        }
      : null;

  return (
    <>
      <StageFrame
        ref={stageRef}
        tabIndex={-1}
        onChangeCapture={(event) => {
          const field = event.target;
          if (field instanceof HTMLSelectElement && field.hasAttribute("data-renderer-choice"))
            returnToSettings.current =
              field === document.activeElement &&
              status.phase === "ready" &&
              exhibitionTV &&
              field.value !== (status.renderer ?? "webgl");
        }}
        $fills={fullscreen.fillsViewport}
        $radio={onRadio}
        aria-label={onRadio ? "Radio broadcast" : "3D broadcast"}
        data-testid="broadcast-stage"
        data-ready={ready}
        data-picture={status.phase === "ready" && !covered ? "live" : undefined}
      >
        <canvas ref={canvasRef} hidden />
        {status.phase === "ready" && status.pacing && !covered && !isFloating && !audioOnly && (
          <WebGPUAdvice pacing={status.pacing} stage={stageRef} />
        )}
        {covered && (
          <LoadingPicture
            words={loadingWords(loaded)}
            progress={loaded}
            reducedMotion={reducedMotion}
          />
        )}
        {audioOnly && (
          <RadioScreen
            caption={sound.caption}
            state={shown.gameOver ? "over" : paused ? "paused" : "live"}
            tooFast={settings.pacing === "instant"}
            larger={settings.captionSize === "larger"}
            reducedMotion={reducedMotion}
            game={shown.teamLabels ?? shown.teams}
            pregame={introducing}
          />
        )}
        {status.phase === "ready" && isFloating && (
          <PoppedOut onBringBack={bringBack} quiet={decision !== null} />
        )}
        {status.phase === "ready" && !reducedMotion && !isFloating && <ReplayWipe show={show} />}
        {status.phase === "ready" && seated && !isFloating && (
          <Binoculars view={status.scene.seat} />
        )}
        {ready && (
          <BroadcastOverlay
            matchupDock={matchupDock}
            viewDock={viewDock}
            field={
              field && (
                <PoppableField away={isFloating} onBringBack={bringBack}>
                  {field}
                </PoppableField>
              )
            }
            teams={looks}
            revealed={show.revealed}
            thrown={show.thrown}
            settings={settings}
            onSettingsChange={onSettingsChange}
            radioMutes={
              watching === "radio"
                ? {
                    announcements: announcementMaster === 0 ? onToggleAnnouncementMute : undefined,
                    music: musicMaster === 0 ? onToggleMusicMute : undefined,
                  }
                : undefined
            }
            playback={{
              paused,
              onPausedChange,
              onSkip: show.canSkip || autoReplay ? skip : null,
              onReplay:
                show.canReplay && !audioOnly
                  ? () => {
                      director.startReplay();
                      reportMoment("replay");
                    }
                  : null,
              pregame: show.pregame,
              unfolding: show.unfolding,
            }}
            replay={replay}
            highlights={highlights}
            onWatchHighlights={watchHighlights}
            more={[
              highlightsRow({
                gameOver: allOver,
                onRadio,
                partial: bestPlays.partial,
                onWatch: watchHighlights,
              }),
            ]}
            autoReplay={autoReplay}
            playOfTheGame={playOfTheGame}
            expectsPlayOfTheGame={expectsPlayOfTheGame}
            replayComing={show.replayComing}
            fullscreen={{ active: fullscreen.active, onToggle: fullscreen.toggle }}
            floating={
              floating.supported && !audioOnly
                ? { active: floating.active, failed: floating.failed, onToggle: floating.toggle }
                : null
            }
            picture={
              status.phase === "ready"
                ? {
                    // What was learned during this game counts for the next picture.
                    autoLevel:
                      settings.quality === "auto" ? status.scene.stats().quality : autoQuality(),
                    size: () => status.scene.drawingSize(),
                    frameCounter: settings.showFps &&
                      !covered &&
                      !isFloating &&
                      status.frameRate &&
                      status.renderer && (
                        <FrameCounter rate={status.frameRate} renderer={status.renderer} />
                      ),
                    onResetView: () => status.scene.resetFreeView(),
                  }
                : null
            }
            seat={
              seated
                ? {
                    onCover: status.scene.seat.setCovered,
                    onLook: (at) => status.scene.seat.look(at),
                    attention: status.scene.seat.attention,
                    subscribe: status.scene.seat.subscribe,
                  }
                : null
            }
            eyes={
              inside
                ? {
                    onCover: (covered) => status.scene.eyes.setCovered(covered),
                    choice: standIn,
                    onAttempt: status.scene.eyes.onAttempt,
                  }
                : null
            }
            pictureProblem={pictureProblem}
            alerts={alerts}
            voice={{ kind: sound.voice, reason: sound.voiceReason }}
            manager={manager}
            caption={sound.caption}
            reducedMotion={reducedMotion}
            onNewGame={onNewGame}
            isCommitting={isCommitting}
          />
        )}
      </StageFrame>
      {ready && !shown.gameOver && <Strip ref={setMatchupDock} data-testid="broadcast-matchup" />}
    </>
  );
};

export default BroadcastStage;
