import * as React from "react";

import type { Told } from "@blipit/broadcast/booth/practice";
import LoadingPicture from "@blipit/broadcast/components/LoadingPicture";
import { useBroadcastSettings } from "@blipit/broadcast/components/settings";
import { useFullscreen } from "@blipit/broadcast/components/useFullscreen";
import { autoQuality } from "@blipit/broadcast/hooks/pictureLevel";
import { useLastingScene } from "@blipit/broadcast/hooks/useLastingScene";
import { isTouch } from "@blipit/broadcast/isTouch";
import { loadingWords } from "@blipit/broadcast/loading";
import { Laundry } from "@blipit/broadcast/renderer/scene/dirt";
import { type SavedLooks, teamLooks } from "@blipit/broadcast/renderer/scene/teamLooks";
import { weatherParts } from "@feat/gameplay/context/ballInPlay";
import { HeaderPanelOpen } from "@feat/gameplay/context/headerActions";
import Icon from "@shared/components/Icon";
import { setGameMoment } from "@shared/utils/gameMoment";
import { mq } from "@shared/utils/mediaQueries";
import { generateFreshSeed } from "@shared/utils/rng";
import { useMediaQuery } from "usehooks-ts";

import type { PracticeGames } from "../../hooks/usePractice";
import { usePracticeReport } from "../../hooks/usePracticeReport";
import { useBattingSettings, useButtonSide } from "../../hooks/usePracticeSettings";
import { usePracticeSound } from "../../hooks/usePracticeSound";
import type { BallBasket } from "../../utils/ballBasket";
import { BattingRound, type Outcome } from "../../utils/battingRound";
import { standsOf } from "../../utils/battingView";
import { contactOf } from "../../utils/contact";
import { forgivingAt, hasClimbed, isTooHard, LEVELS, SLOWER, speedOf } from "../../utils/ladder";
import { coneSpot, type Landing } from "../../utils/landing";
import { FIRST_LESSON, lessonAfter, lessonWords } from "../../utils/lesson";
import { armOf } from "../../utils/livePitch";
import { inOneUniform } from "../../utils/matchup";
import type { Hitter } from "../../utils/picks";
import { chooseCall, familyAfter } from "../../utils/pitches";
import { type Plan, planOf, type Point } from "../../utils/plan";
import type { Control } from "../../utils/practiceReport";
import { keepProgress, type Landmark, type Progress } from "../../utils/progress";
import { swingOf } from "../../utils/swingOf";
import { boardOf, isFarthest, NOTHING, withResult, withSwing } from "../../utils/tally";
import { buntWords, distanceWords, flicked, type Height, hitWords, isPerfect, isSolid, LOFT, pitchWords, PLAN_WORDS, planNews, readAs, resultWords, SPEED_WORDS, swingWords } from "../../utils/words"; // prettier-ignore
import LevelStepper from "../LevelStepper";
import PauseMenu from "../PauseMenu";
import PitchChoice from "../PitchChoice";
import { ContactMeter, TimingMeter } from "../SwingMeters";
import Swipe, { type SwipeLine } from "../Swipe";
import NoPicture from "./NoPicture";
import {
  Choice,
  Controls,
  Feedback,
  FlickLine,
  KeyLine,
  Lesson,
  Plans,
  Rail,
  Result,
  resultHeight,
  Said,
  Stage,
  Strip,
  SwingButton,
  Tool,
  Tools,
  TopBar,
  Wide,
} from "./styles";
import { useBattingPicture } from "./useBattingPicture";

interface Props {
  games: PracticeGames;
  looks: SavedLooks;
  /** The batter's team, whose ballpark it is and whose pitchers throw. */
  hitter: Hitter;
  /** What to go on with. */
  progress: Progress | null;
  onLeave: () => void;
}

const TAPS = { lift: "tap_up", level: "tap_straight", low: "tap_down" } as const;
const PLANS = ["bunt", "protect", "take"] as const;
const PLAN_KEYS: Partial<Record<string, Plan>> = { KeyB: "bunt", KeyR: "protect", KeyT: "take" };
/** Pitches until the next pitcher takes the mound. */
const TURN = 10;
const BattingStage: React.FunctionComponent<Props> = ({
  games,
  looks: saved,
  hitter,
  progress,
  onLeave,
}) => {
  const identity = hitter.team.id;
  const [settings, update] = useBattingSettings();
  const [side] = useButtonSide();
  const [touches] = React.useState(isTouch);
  /** Somebody pressed a key, so there is a keyboard, on a phone too. */
  const [hasKeys, setHasKeys] = React.useState(false);
  const [paused, setPaused] = React.useState(false);
  const [outcome, setOutcome] = React.useState<Outcome | null>(null);
  /** The pitch came in slower than in a real game. The level may be another one by now. */
  const [wasSlowed, setWasSlowed] = React.useState(false);
  /** A ball that was hit has shown what comes of it. */
  const [isShown, setShown] = React.useState(false);
  /** The next pitch is coming up, while there is still time to read what came of this one. */
  const [isBack, setBack] = React.useState(false);
  const [tally, setTally] = React.useState(progress?.tally ?? NOTHING);
  const stage = React.useRef<HTMLElement>(null);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const swipe = React.useRef<SwipeLine>(null);
  /** The swings at this level, true for a ball that was hit well. */
  const swings = React.useRef(progress?.level === settings.level ? progress.swings : []);
  /** What there is to say about the level. It goes with the next pitch. */
  const [news, setNews] = React.useState<string | null>(null);
  const [offer, setOffer] = React.useState<"later" | "now" | "over">("later");
  const held = React.useRef<Height | null>(null);
  /** The plan for the pitch on its way, and what the picture says about it. */
  const [plan, setPlan] = React.useState<Plan | null>(null);
  const [planNote, setPlanNote] = React.useState<string | null>(null);
  const [seed] = React.useState(generateFreshSeed);
  const [lessonAt, setLessonAt] = React.useState(FIRST_LESSON);
  const lesson = settings.taught
    ? null
    : lessonWords(lessonAt, { touches, flicks: settings.flicks });
  const speed = speedOf(settings.level);
  const report = usePracticeReport("batting", speed);

  const rung = `${settings.level} ${settings.climbs}`;
  const swungAt = React.useRef(rung);
  React.useEffect(() => {
    if (swungAt.current === rung) return;
    swungAt.current = rung;
    swings.current = [];
    setOffer("later");
  }, [rung]);
  const swung = (settled: Outcome, landing: Landing | null = null) => {
    const { level, climbs } = settings;
    // One thrown before the level was changed says nothing about the new one.
    const { current: was } = thrown;
    if (was.number !== round.number || was.chosen === level)
      swings.current.push(isSolid(settled.event));
    const climbed = climbs && level < LEVELS - 1 && hasClimbed(swings.current);
    const isLongest = isFarthest(tally, settled.event, landing);
    onSwung(swingOf(settled, landing, { faster: climbed, isLongest }));
    if (climbed) {
      setNews(`Level ${level + 2}! Faster pitches`);
      update({ level: level + 1 });
    } else if (level > 0 && offer === "later" && isTooHard(swings.current)) setOffer("now");
  };
  /** The player asks for it, here or in the pause menu. */
  const choose = (patch: Parameters<typeof update>[0]) => {
    if (patch.level !== undefined) report.current?.chose("level");
    if (patch.family !== undefined) report.current?.chose("pitches");
    update(patch);
  };
  const onSettled = (settled: Outcome) => {
    setWasSlowed(round.isSlowed);
    setPlanNote(null);
    const { touched, off } = settled;
    setOutcome(settled);
    setBack(false);
    setShown(!touched);
    report.current?.pitched({ swung: off !== null, touched });
    if (off === null) return;
    setTally((before) => withSwing(before, settled));
    if (!touched) swung(settled);
  };
  const latest = React.useRef({
    settings,
    onSettled,
    onShown: (_: Outcome, _landing: Landing | null) => {},
  });

  const playerLooks = React.useMemo(
    () => Object.fromEntries(Object.entries(saved).map(([id, { players }]) => [id, players])),
    [saved],
  );
  const basket = React.useRef<BallBasket | null>(null);
  React.useEffect(
    () => () => {
      basket.current?.dispose();
      basket.current = null;
    },
    [],
  );
  const [round] = React.useState(
    () =>
      new BattingRound({
        game: (number) => games(Math.floor((number - 1) / TURN), latest.current.settings.throws),
        saved: playerLooks,
        choose: (number, { kinds, pitcher }) => {
          const { family, level, taught } = latest.current.settings;
          return chooseCall({ seed, number, kinds, pitcher, family, level, easy: !taught });
        },
        slower: () => SLOWER[latest.current.settings.level]!,
        forgiving: () => forgivingAt(latest.current.settings.level),
        ballsLeft: () => basket.current?.left,
        onSettled: (settled) => latest.current.onSettled(settled),
        onShown: (shown, landing) => latest.current.onShown(shown, landing),
      }),
  );

  /** The pitch from which on a choice counts that came too late for the one on its way. */
  const [countsFrom, setCountsFrom] = React.useState(0);
  const [levelFrom, setLevelFrom] = React.useState(0);
  /** The level has a minus and a plus now, until the next swing. */
  const [isStepping, setStepping] = React.useState(false);
  const [isChoosing, setChoosing] = React.useState(false);
  const { family, level: chosen } = settings;
  const asked = React.useRef({ family, chosen });
  /** What the pitch on its way was thrown with, when somebody chose again too late for it. */
  const thrown = React.useRef({ number: -1, family, chosen });
  React.useEffect(() => {
    const { current: before } = asked;
    if (before.family === family && before.chosen === chosen) return;
    asked.current = { family, chosen };
    const isForThis = round.chooseAgain();
    const { number } = round;
    // One that came in time is what this pitch is thrown with. One that came too late never is.
    if (isForThis) thrown.current = { number, family, chosen };
    else if (thrown.current.number !== number) thrown.current = { number, ...before };
    const { current: was } = thrown;
    setCountsFrom(isForThis || was.family === family ? 0 : number + 1);
    setLevelFrom(isForThis || was.chosen === chosen ? 0 : number + 1);
  }, [round, family, chosen]);

  const [picture, setPicture] = useBroadcastSettings();
  const asksForLess = useMediaQuery("(prefers-reduced-motion: reduce)");
  const reducedMotion = asksForLess || picture.motion === "reduce";
  const [laundry] = React.useState(() => new Laundry());
  const looks = React.useMemo(
    () => inOneUniform(teamLooks(games(0, "R").view, saved)),
    [games, saved],
  );
  const { status, tryAgain, wasShown } = useLastingScene({
    onLost: () => setPaused(true),
    canvas,
    settings: React.useMemo(() => ({ ...picture, watching: "tv" as const }), [picture]),
    timeOfDay: "day",
    looks,
    identity,
    state: () => round.game.view,
    reducedMotion,
    laundry,
    shirtNumbers: Object.fromEntries(Object.entries(saved).map(([id, l]) => [id, l.numbers])),
    playerLooks,
  });
  const marks = React.useRef<Landmark[]>(progress?.marks ?? []);
  const visit = {
    ...{ seed, isBack: progress !== null, isReady: status.phase === "ready" },
    onTold: (told: Told) => report.current?.announced(told),
  };
  const sound = usePracticeSound(identity, paused, visit);
  const { onHeard, onKnocks, onSwing, onLanded, onSwung, welcomesFor } = sound;
  const onShown = (shown: Outcome, landing: Landing | null) => {
    setShown(true);
    // A bunt says nothing about the level, and is no swing to count.
    if (shown.off === null) return;
    swung(shown, landing);
    const isGone = shown.event.result === "homerun";
    // After a tap for the next pitch it may still be in the air.
    if (landing && round.time >= landing.t) onLanded({ feet: landing.feet, isGone });
    const at = landing && coneSpot(landing);
    if (at && status.phase === "ready") {
      const mark = { at, isLongest: isFarthest(tally, shown.event, landing) };
      marks.current.push(mark);
      status.scene.markPractice(mark.at, mark.isLongest);
    }
    setTally((before) => withResult(before, shown, landing));
  };
  latest.current = { settings, onSettled, onShown };
  // After every swing, since nobody is told before a phone closes the page.
  React.useEffect(() => {
    if (tally.swings === 0) return;
    const { current: hits } = marks;
    keepProgress(hitter, { tally, marks: hits, swings: swings.current, level: settings.level });
  }, [hitter, tally, settings.level]);
  const [arm, setArm] = React.useState(() => armOf(round.picture.script));
  React.useEffect(() => {
    if (status.phase !== "ready") return;
    // The screen stands the other way round for a left-hander. The cones stay where they were.
    status.scene.setUpPractice(arm);
    for (const { at, isLongest } of marks.current) status.scene.markPractice(at, isLongest);
    const { current } = basket;
    if (current?.arm === arm) status.scene.fillBasket(current.balls);
  }, [status, arm]);
  React.useEffect(() => {
    if (status.phase !== "ready") return;
    const [{ abbreviation: away }, { abbreviation: home }] = looks;
    const nothing = { inning: 1, half: 0, balls: 0, strikes: 0, outs: 0 } as const;
    status.scene.setScoreboard({ away, home, score: [0, 0], ...nothing, practice: boardOf(tally) });
  }, [status, looks, tally]);

  // The notice of a new version waits until the player pauses or leaves.
  const isBatting = status.phase === "ready" && !paused;
  React.useLayoutEffect(() => {
    if (!isBatting) return;
    setGameMoment("practice");
    return () => setGameMoment(null);
  }, [isBatting]);

  const hasButton = side !== "off";
  /** Too short for the meter above the words, and above the Swing button if there is one. */
  const isShort = useMediaQuery(
    `(orientation: portrait) and (max-height: ${hasButton ? 760 : 655}px)`,
  );
  /** Sideways the words are beside the ball and not under it. */
  const isSideways = useMediaQuery(mq.phoneLandscape.replace("@media ", ""));
  const onRead = () => {
    setOutcome(null);
    setNews(null);
  };
  const drawnAt = useBattingPicture({
    status,
    round,
    basket,
    paused,
    follows: !reducedMotion,
    covered: isSideways ? 0 : resultHeight(hasButton && !isShort),
    help: {
      box: settings.box,
      timing: settings.timing,
      isFaint: speed === "fast" || speed === "real",
    },
    onHeard,
    onKnocks,
    welcomesFor,
    onSeen: (seconds) => report.current?.watched(seconds),
    onThrower: setArm,
    onRead,
    onNext: () => {
      setBack(true);
      setPlan(null);
      setPlanNote(null);
      if (settings.taught) return;
      const next = lessonAfter(lessonAt, outcome);
      setLessonAt(next);
      if (next.step === "over") update({ taught: true });
    },
  });
  const fullscreen = useFullscreen(stage);

  const finger = React.useRef<{
    id: number;
    y: number;
    isDrawn?: true | undefined;
    /** The way of a shape that is drawn before the pitch. */
    way?: Point[];
  } | null>(null);
  /** `words` are said when no plan is meant by it, and `began` when it was begun before the throw. */
  const planIt = (wanted: Plan | null, { began = false, words = "" } = {}) => {
    if (paused || status.phase !== "ready") return;
    if (isBack && round.waiting) onRead();
    if (!round.setPlan(wanted, { began })) {
      if (wanted) setPlanNote("Too late to plan");
      return;
    }
    setPlan(wanted);
    setPlanNote(wanted ? planNews(wanted) : words || null);
  };
  /** A button or a key takes its plan back when it is pressed again. */
  const toggle = (wanted: Plan) => planIt(round.plan === wanted ? null : wanted);
  /** Says whether the bat came round. */
  const swing = (stamp: number, control: Control): boolean => {
    if (paused || status.phase !== "ready" || round.skip()) return false;
    // A tap before the next pitch comes means that it was read.
    if (isBack && round.waiting) onRead();
    const since = Math.min(0.1, Math.max(0, (stamp - drawnAt.current) / 1000));
    const tap = {
      since,
      loft: LOFT[held.current ?? (settings.flicks ? "level" : settings.height)],
      // An arrow key that comes a moment after Space still counts.
      mayFlick: settings.flicks || control === "keyboard",
    };
    if (!round.swing({ ...tap, isTouch: control === "touch" })) return false;
    if (round.plan === "bunt") return true;
    onSwing();
    setStepping(false);
    report.current?.controlled({
      control,
      side,
      swing: settings.flicks ? "flick" : TAPS[settings.height],
      meters: settings.meters ? "on" : "off",
    });
    return true;
  };
  // The header's menu covers the picture.
  const isCovered = React.useContext(HeaderPanelOpen);
  React.useEffect(() => {
    if (isCovered) setPaused(true);
  }, [isCovered]);
  // The button that was pressed is gone by now. The keyboard goes on at the picture.
  const isPlaying = isBatting && !isCovered;
  React.useEffect(() => {
    const isLost = document.activeElement === document.body || !document.activeElement;
    if (isPlaying && isLost) stage.current?.focus({ preventScroll: true });
  }, [isPlaying]);
  /** Somebody goes through the buttons with Tab, so Space presses them. */
  const usesTab = React.useRef(false);
  const hasFailed = status.phase === "failed";
  const scene = status.phase === "ready" ? status.scene : null;
  /** L and M do what a button does, too. */
  const shortcut = (code: "KeyL" | "KeyM") => {
    report.current?.chose("shortcut");
    if (code === "KeyL") {
      setStepping((was) => !was);
      // Its plus and minus are then one Tab away.
      stage.current?.querySelector<HTMLElement>('[data-testid="practice-change-level"]')?.focus();
    } else choose({ family: familyAfter(family, round.game.kinds) });
  };
  const keys = React.useRef({ swing, round, paused, setPaused, hasFailed, shortcut, toggle });
  keys.current = { swing, round, paused, setPaused, hasFailed, shortcut, toggle };
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { code, type, repeat, timeStamp, target } = event;
      // Wherever it is let go, a key is no longer held.
      if (type === "keyup") {
        if (/^Arrow(Up|Down)$/.test(code)) held.current = null;
        if (code === "Space") keys.current.round.letGo();
        return;
      }
      if (code === "Tab" || code === "Enter") usesTab.current = true;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // The header and the footer are used as anywhere else.
      const isElsewhere = target instanceof Element && target.closest("header, footer") !== null;
      if (isElsewhere || keys.current.hasFailed) return;
      // Choices in the pause screen use the arrows and Space themselves.
      if (keys.current.paused && code !== "KeyP") return;
      if (/^(Space|Arrow(Up|Down)|Key[BLMPRT])$/.test(code)) setHasKeys(true);
      if (code === "ArrowUp" || code === "ArrowDown") {
        held.current = code === "ArrowUp" ? "lift" : "low";
        if (!repeat) keys.current.round.steer(LOFT[held.current]);
        event.preventDefault();
      } else if (code === "Space" && !keys.current.paused) {
        // Reached with Tab, a button is pressed with Space as anywhere.
        const isOnButton = target instanceof HTMLButtonElement && usesTab.current;
        if (isOnButton) return;
        // Also after a click on a choice, which Enter still presses.
        event.preventDefault();
        if (!repeat) keys.current.swing(timeStamp, "keyboard");
      } else if (repeat) return;
      else if (code === "KeyL" || code === "KeyM") keys.current.shortcut(code);
      else if (code === "KeyP") keys.current.setPaused((was) => !was);
      else if (PLAN_KEYS[code]) keys.current.toggle(PLAN_KEYS[code]);
    };
    const onVisibility = () => document.hidden && keys.current.setPaused(true);
    const onBlur = () => (held.current = null);
    const onPress = () => (usesTab.current = false);
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const onPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0 || (event.target as Element).closest("[data-tool]")) return;
    // One finger swings. Another one doesn't take over its flick.
    if (finger.current) return;
    // A flick may end outside the picture.
    event.currentTarget.setPointerCapture?.(event.pointerId);
    finger.current = { id: event.pointerId, y: event.clientY };
    const hasSwung = swing(event.timeStamp, event.pointerType === "mouse" ? "mouse" : "touch");
    // Before the throw a finger draws what the batter means to do.
    if (!hasSwung && !paused && status.phase === "ready" && round.waiting) {
      finger.current.way = [{ x: event.clientX, y: event.clientY }];
      return;
    }
    // Without a swing there is nothing to draw.
    if (!hasSwung || !settings.swipe || !settings.flicks) return;
    finger.current.isDrawn = true;
    swipe.current?.start(event.clientX, event.clientY);
  };
  const onPointerMove = ({ pointerId, clientX, clientY }: React.PointerEvent) => {
    const { current } = finger;
    if (current?.id !== pointerId) return;
    if (current.way) {
      current.way.push({ x: clientX, y: clientY });
      const first = current.way[0]!;
      // A tap draws nothing, and neither does a finger that only slips.
      if (current.isDrawn) swipe.current?.move(clientX, clientY);
      else if (planOf([first, { x: clientX, y: clientY }]) !== "tap") {
        current.isDrawn = true;
        swipe.current?.start(first.x, first.y);
        for (const { x, y } of current.way.slice(1)) swipe.current?.move(x, y);
      }
      return;
    }
    // Until the crack, or until the bat has missed. The rest of the way says nothing any more.
    if (current.isDrawn && round.isSwinging) swipe.current?.move(clientX, clientY);
    else if (current.isDrawn) {
      current.isDrawn = undefined;
      swipe.current?.end();
    }
    if (settings.flicks) round.steer(flicked(current.y - clientY));
  };
  const onPointerEnd = ({ pointerId, type }: React.PointerEvent) => {
    if (finger.current?.id !== pointerId) return;
    // The phone took the finger away, for a gesture of its own.
    if (type === "pointercancel") round.steer(null);
    round.letGo();
    const { way } = finger.current;
    if (way && type !== "pointercancel") {
      const shape = planOf(way);
      // A tap takes the plan back. So does a shape that says nothing, and says that it did.
      if (shape === "tap" || shape === null)
        planIt(null, { words: shape === null ? "Not a shape for a plan" : "" });
      else planIt(shape, { began: true });
    }
    if (finger.current.isDrawn) swipe.current?.end();
    finger.current = null;
  };

  const off = outcome?.off ?? null;
  const landed = isShown && off !== null ? (tally.last?.feet ?? null) : null;
  const isHit = outcome?.touched === true;
  /** A hit is on its way, and nothing should be in front of it. */
  const isAway = isHit && !isBack;
  const isGood = off !== null && isPerfect(outcome!.event, off);
  const contact =
    isHit && settings.meters && outcome.plan !== "bunt" ? contactOf(outcome.event) : null;
  const openSide = standsOf(round.picture.script) < 0 ? "right" : "left";
  // The words go next to the meter, so the button and the meter have to share a side.
  const meterSide = isShort && hasButton ? side : openSide;
  const isWide = useMediaQuery("(min-aspect-ratio: 4/5)");
  const hasKeyboard = hasKeys || !touches;
  // On for the first swings, and for good once somebody switches it on themselves.
  const [hadKeys, setHadKeys] = React.useState(settings.keys);
  const [askedForKeys, setAskedForKeys] = React.useState(false);
  if (hadKeys !== settings.keys) {
    setHadKeys(settings.keys);
    setAskedForKeys(settings.keys);
  }
  const showsKeys =
    settings.keys && (tally.swings < 3 || askedForKeys) && !isChoosing && hasKeyboard && !isAway;
  /** The lesson says it already, and beside a Swing button there is no room on an upright phone. */
  const isLearning = tally.swings < 3 && !isChoosing;
  const showsFlicks =
    isLearning &&
    settings.keys &&
    !hasKeyboard &&
    settings.flicks &&
    settings.taught &&
    !isAway &&
    (isWide || !hasButton);
  const isHidden = paused || hasFailed;
  const { weather: conditions } = round.game.view;
  const weather = conditions && weatherParts(conditions);

  const stepper = !isAway && (
    <LevelStepper
      level={chosen}
      isOpen={isStepping}
      onOpen={setStepping}
      onChange={(level) => choose({ level })}
    />
  );
  const airWords =
    weather && `${weather.degrees}°, ${weather.wind.replace(/ blowing| to speak of/, "")}`;
  const isLevelLater = levelFrom > round.number;
  const levelWords = `Level ${chosen + 1} of ${LEVELS}: ${SPEED_WORDS[speed].toLowerCase()}${isLevelLater ? ", from the next pitch" : ""}`;
  return (
    <Stage
      ref={stage}
      $fills={fullscreen.active}
      tabIndex={-1}
      aria-label="Batting practice"
      data-testid="batting-stage"
      data-ready={status.phase === "ready"}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={canvas} aria-hidden="true" />
      {settings.swipe && <Swipe ref={swipe} />}
      <Controls hidden={isHidden} $isLeft={side === "left"}>
        {!isAway && (!outcome || isBack) && (
          <PitchChoice
            isOpen={isChoosing}
            onOpen={setChoosing}
            isWide={isWide}
            kinds={round.game.kinds}
            value={family}
            isLater={countsFrom > round.number}
            onChange={(wanted) => choose({ family: wanted })}
          />
        )}
        {showsKeys && (
          <KeyLine data-testid="practice-keys">
            Space or click: swing. Hold ↑ or ↓: up or down. B T R: bunt, take, protect. M: pitches.
            L: level. P: pause
          </KeyLine>
        )}
        {showsFlicks && (
          <FlickLine data-testid="practice-flicks">
            Tap: swing. Flick ↑ or ↓: swing up or down. Before the pitch, draw a flat line to bunt,
            a circle to take, a V to protect
          </FlickLine>
        )}
        {(!outcome || isBack) && (
          <Plans
            $isOff={side === "off"}
            $isLeft={side === "left"}
            data-tool
            role="group"
            aria-label="Plan for this pitch"
          >
            {PLANS.map((each) => (
              <Choice
                key={each}
                type="button"
                aria-pressed={plan === each}
                onClick={() => toggle(each)}
              >
                {PLAN_WORDS[each]}
              </Choice>
            ))}
          </Plans>
        )}
        <SwingButton
          type="button"
          $isOff={side === "off"}
          data-testid="swing-button"
          // Pressed by a screen reader or Enter, without a pointer.
          onClick={({ detail, timeStamp }) => detail === 0 && swing(timeStamp, "keyboard")}
        >
          Swing
        </SwingButton>
      </Controls>
      <TopBar data-tool hidden={isHidden}>
        <Tool type="button" aria-label="Players" onClick={onLeave} data-testid="practice-leave">
          <Icon name="back" size={20} /> <Wide>Players</Wide>
        </Tool>
        <Strip data-testid="practice-strip">
          {planNote && (
            <span role="status" data-testid="practice-plan">
              {planNote}
            </span>
          )}
          {!isAway && isStepping ? (
            <span>{levelWords}</span>
          ) : (
            <>
              {!isAway && airWords && <span data-testid="practice-weather">{airWords}</span>}
              {/* Sideways the park's own scoreboard is in the picture. */}
              {!isWide && tally.swings > 0 && (
                <span data-testid="practice-tally">
                  Contact {tally.touched} of {tally.swings}
                  {tally.longest > 0 && `, farthest ${tally.longest} ft`}
                </span>
              )}
            </>
          )}
        </Strip>
        <Rail>
          <Tools>
            <Tool type="button" aria-label="Pause" onClick={() => setPaused(true)}>
              <Icon name="pause" size={20} />
            </Tool>
            <Tool
              type="button"
              aria-label={fullscreen.active ? "Leave full screen" : "Full screen"}
              onClick={fullscreen.toggle}
            >
              <Icon name={fullscreen.active ? "shrink" : "expand"} size={20} />
            </Tool>
          </Tools>
          {stepper}
        </Rail>
      </TopBar>
      {contact && (
        <ContactMeter
          contact={contact}
          isGood={isGood}
          side={meterSide}
          isLifted={hasButton}
          isShort={isShort}
          hidden={isHidden}
        />
      )}
      <Feedback
        hidden={isHidden}
        $isLow={isHit}
        $isLifted={hasButton}
        $isShort={isShort && isHit}
        $side={isShort ? meterSide : openSide}
      >
        <Result $isShown={outcome !== null} $isGood={isGood}>
          <Said role="status" data-testid="practice-result">
            {outcome?.plan === "bunt" && (
              <>
                {buntWords(outcome)}
                {isShown && isHit && <small>{hitWords(outcome.event)}</small>}
              </>
            )}
            {outcome && outcome.plan !== "bunt" && off === null && (
              <>
                {outcome.plan === "take" && "You took it. "}
                {resultWords(outcome.event)}
              </>
            )}
            {outcome && off !== null && (
              <>
                {swingWords(outcome.event, off)}
                <small>
                  {[
                    outcome.plan === "protect" && "Short swing to protect",
                    readAs(outcome.loft),
                    isShown && resultWords(outcome.event, outcome.stopped),
                    landed !== null && distanceWords(outcome.event, landed),
                  ]
                    .filter(Boolean)
                    .join(". ")}
                </small>
                {isShown && <small>{hitWords(outcome.event)}</small>}
                {isShown && news && <small data-testid="practice-news">{news}</small>}
              </>
            )}
            {outcome && (
              <small data-testid="practice-pitch">{pitchWords(outcome.event, wasSlowed)}</small>
            )}
          </Said>
          {off !== null && settings.meters && <TimingMeter off={off} isGood={isGood} />}
        </Result>
        {offer === "now" && !isHit && !isStepping && (
          <Lesson data-tool data-testid="practice-offer">
            <p>Go down a level?</p>
            <Tool
              type="button"
              onClick={() => {
                setOffer("over");
                choose({ level: settings.level - 1 });
              }}
            >
              Slower pitches
            </Tool>{" "}
            <Tool type="button" onClick={() => setOffer("over")}>
              Stay here
            </Tool>
          </Lesson>
        )}
        {lesson && !outcome && !isStepping && status.phase === "ready" && (
          <Lesson data-testid="practice-lesson">
            <p>{lesson}</p>
            <Tool type="button" data-tool onClick={() => update({ taught: true })}>
              Skip the lesson
            </Tool>
          </Lesson>
        )}
      </Feedback>
      {status.phase === "loading" && !paused && (
        <LoadingPicture
          words={loadingWords(status.progress)}
          progress={status.progress}
          reducedMotion={reducedMotion}
        />
      )}
      {status.phase === "failed" && (
        <NoPicture
          cause={status.cause}
          wasShown={wasShown}
          takesFocus={!isCovered}
          onTryAgain={tryAgain}
          onLeave={onLeave}
        />
      )}
      {paused && !hasFailed && (
        <PauseMenu
          shared={{
            settings: picture,
            onChange: setPicture,
            picture: {
              autoLevel:
                scene && picture.quality === "auto" ? scene.stats().quality : autoQuality(),
              size: () => scene?.drawingSize() ?? null,
            },
          }}
          isLoading={status.phase === "loading"}
          team={hitter.team}
          settings={settings}
          update={choose}
          hasKeyboard={hasKeyboard}
          takesFocus={!isCovered}
          onResume={() => setPaused(false)}
          onLeave={onLeave}
        />
      )}
    </Stage>
  );
};

export default BattingStage;
