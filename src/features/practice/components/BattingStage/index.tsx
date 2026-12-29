import * as React from "react";

import LoadingPicture from "@blipit/broadcast/components/LoadingPicture";
import { useBroadcastSettings } from "@blipit/broadcast/components/settings";
import { useFullscreen } from "@blipit/broadcast/components/useFullscreen";
import { useBroadcastScene } from "@blipit/broadcast/hooks/useBroadcastScene";
import { isTouch } from "@blipit/broadcast/isTouch";
import { loadingWords } from "@blipit/broadcast/loading";
import { Laundry } from "@blipit/broadcast/renderer/scene/dirt";
import { type SavedLooks, teamLooks } from "@blipit/broadcast/renderer/scene/teamLooks";
import type { PracticeGame } from "@feat/gameplay/engineAdapter/practice";
import Icon from "@shared/components/Icon";
import { generateFreshSeed } from "@shared/utils/rng";
import { useMediaQuery } from "usehooks-ts";

import { usePracticeReport } from "../../hooks/usePracticeReport";
import { useBattingSettings, useSwappedSides } from "../../hooks/usePracticeSettings";
import { usePracticeSound } from "../../hooks/usePracticeSound";
import { BattingRound, type Outcome } from "../../utils/battingRound";
import { standsOf } from "../../utils/battingView";
import { climb, forgivingAt, ON_TIME, SLOWER, speedOf } from "../../utils/ladder";
import type { Landing } from "../../utils/landing";
import { inOneUniform } from "../../utils/matchup";
import { chooseCall, FAMILIES, familiesOf } from "../../utils/pitches";
import type { Control } from "../../utils/practiceReport";
import { boardOf, NOTHING, withLanding, withSwing } from "../../utils/tally";
import { flicked, type Height, HEIGHTS, resultWords, timingWords } from "../../utils/words"; // prettier-ignore
import {
  Choice,
  Choices,
  Controls,
  Ends,
  Feedback,
  Heights,
  Lesson,
  Mark,
  Paused,
  Said,
  Stage,
  SwingButton,
  Switches,
  Tally,
  Timing,
  Tool,
  Tools,
  TopBar,
} from "./styles";
import { useBattingPicture } from "./useBattingPicture";

interface Props {
  game: PracticeGame;
  looks: SavedLooks;
  /** Whose ballpark it is. */
  identity: string;
  onLeave: () => void;
}

const LESSON = [
  "Watch this one go by. A frame closes in on the strike zone as the ball comes.",
  "Now swing as the frame closes and lights up. Tap anywhere, or press Space.",
  "Flick up as you swing to lift the ball, or down to keep it low. On a keyboard, hold an arrow.",
];
/** Seconds early or late at either end of the bar. */
const BAR = 0.035;
const SWITCHES = [
  { key: "timing", label: "Timing help" },
  { key: "box", label: "Strike zone box" },
] as const;
const SPEED_WORDS = { slow: "Slow", medium: "Medium", fast: "Fast", real: "Real speed" } as const;

const BattingStage: React.FunctionComponent<Props> = ({
  game,
  looks: saved,
  identity,
  onLeave,
}) => {
  const [settings, update] = useBattingSettings();
  const [swapped, swap] = useSwappedSides();
  const [paused, setPaused] = React.useState(false);
  const [height, setHeight] = React.useState<Height>("level");
  const [outcome, setOutcome] = React.useState<Outcome | null>(null);
  const [tally, setTally] = React.useState(NOTHING);
  const [thrown, setThrown] = React.useState(1);
  const stage = React.useRef<HTMLElement>(null);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const run = React.useRef(0);
  const held = React.useRef<Height | null>(null);
  const [seed] = React.useState(generateFreshSeed);
  const lesson = settings.taught ? null : (LESSON[thrown - 1] ?? null);
  const speed = speedOf(settings.level);
  const report = usePracticeReport("batting", speed);

  const onSettled = (settled: Outcome) => {
    const { touched, off } = settled;
    setOutcome(settled);
    report.current?.pitched({ swung: off !== null, touched });
    if (off === null) return;
    setTally((before) => withSwing(before, settled));
    // Right on time and still a miss: nothing to practice slower for.
    if (!touched && Math.abs(off) <= ON_TIME) return;
    const next = climb({ level: settings.level, run: run.current }, touched);
    run.current = next.run;
    if (next.level !== settings.level) update({ level: next.level });
  };
  const latest = React.useRef({ settings, onSettled, onLanded: (_: Landing) => {} });

  const playerLooks = React.useMemo(
    () => Object.fromEntries(Object.entries(saved).map(([id, { players }]) => [id, players])),
    [saved],
  );
  const [round] = React.useState(
    () =>
      new BattingRound({
        game,
        saved: playerLooks,
        choose: (number) => {
          const { family, level, taught } = latest.current.settings;
          const easy = !taught && number <= LESSON.length;
          return chooseCall({ seed, number, kinds: game.kinds, family, level, easy });
        },
        slower: () => SLOWER[latest.current.settings.level]!,
        forgiving: () => forgivingAt(latest.current.settings.level),
        onSettled: (settled) => latest.current.onSettled(settled),
        onLanded: (landing) => latest.current.onLanded(landing),
      }),
  );

  const [picture] = useBroadcastSettings();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [laundry] = React.useState(() => new Laundry());
  const looks = React.useMemo(() => inOneUniform(teamLooks(game.view, saved)), [game, saved]);
  const status = useBroadcastScene({
    canvas,
    settings: React.useMemo(() => ({ ...picture, watching: "tv" as const }), [picture]),
    timeOfDay: "day",
    looks,
    identity,
    state: () => game.view,
    reducedMotion,
    laundry,
    shirtNumbers: Object.fromEntries(Object.entries(saved).map(([id, l]) => [id, l.numbers])),
    playerLooks,
  });
  const onLanded = (landing: Landing) => {
    if (status.phase === "ready")
      status.scene.markPractice(landing.at, landing.feet > tally.longest);
    setTally((before) => withLanding(before, landing));
  };
  latest.current = { settings, onSettled, onLanded };
  React.useEffect(() => {
    if (status.phase !== "ready") return;
    const pitcher = round.picture.script.actors.find(({ role }) => role === "P");
    status.scene.setUpPractice(pitcher?.throws ?? "R");
  }, [status, round]);
  React.useEffect(() => {
    if (status.phase !== "ready") return;
    const [{ abbreviation: away }, { abbreviation: home }] = looks;
    const nothing = { inning: 1, half: 0, balls: 0, strikes: 0, outs: 0 } as const;
    status.scene.setScoreboard({ away, home, score: [0, 0], ...nothing, practice: boardOf(tally) });
  }, [status, looks, tally]);

  const onHeard = usePracticeSound(identity, paused);
  const drawnAt = useBattingPicture({
    status,
    round,
    paused,
    follows: !reducedMotion,
    help: {
      box: settings.box,
      timing: settings.timing,
      isFaint: speed === "fast" || speed === "real",
    },
    onHeard,
    onSeen: (seconds) => report.current?.watched(seconds),
    onNext: () => {
      setOutcome(null);
      setThrown(round.number);
      if (!settings.taught && round.number > LESSON.length) update({ taught: true });
    },
  });
  const fullscreen = useFullscreen(stage);

  const finger = React.useRef<{ id: number; y: number } | null>(null);
  const swing = (stamp: number, control: Control) => {
    if (paused || status.phase !== "ready" || round.skip()) return;
    const since = Math.min(0.1, Math.max(0, (stamp - drawnAt.current) / 1000));
    const tap = { since, height: held.current ?? height, mayFlick: control !== "keyboard" };
    if (round.swing({ ...tap, isTouch: control === "touch" }))
      report.current?.controlled(control, swapped ? "left" : "right");
  };
  const keys = React.useRef({ swing, paused, setPaused });
  keys.current = { swing, paused, setPaused };
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { code, type, repeat, timeStamp } = event;
      if (code === "ArrowUp" || code === "ArrowDown") {
        held.current = type === "keyup" ? null : code === "ArrowUp" ? "lift" : "low";
        event.preventDefault();
      } else if (type === "keyup" || repeat) return;
      else if (code === "Space" && !keys.current.paused) {
        // Also after a click on a choice, which Enter still presses.
        event.preventDefault();
        keys.current.swing(timeStamp, "keyboard");
      } else if (code === "KeyP") keys.current.setPaused((was) => !was);
    };
    const onVisibility = () => document.hidden && keys.current.setPaused(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const onPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0 || (event.target as Element).closest("[data-tool]")) return;
    finger.current = { id: event.pointerId, y: event.clientY };
    swing(event.timeStamp, event.pointerType === "mouse" ? "mouse" : "touch");
  };
  const onPointerMove = ({ pointerId, clientY }: React.PointerEvent) => {
    if (finger.current?.id !== pointerId) return;
    const way = flicked(finger.current.y - clientY);
    if (!way) return;
    round.steer(way);
    finger.current = null;
  };
  const onPointerEnd = ({ pointerId }: React.PointerEvent) => {
    if (finger.current?.id !== pointerId) return;
    round.steer(null);
    finger.current = null;
  };

  const off = outcome?.off ?? null;
  const landed = outcome && off !== null ? (tally.last?.feet ?? null) : null;
  const [touches] = React.useState(isTouch);
  // A finger flicks. This is the way for everybody else, and on a phone it waits behind the pause.
  const heights = (
    <Heights role="group" aria-label="Your swing">
      {HEIGHTS.map(({ value, label }) => (
        <Choice
          key={value}
          type="button"
          aria-pressed={value === height}
          onClick={() => setHeight(value)}
        >
          {label}
        </Choice>
      ))}
    </Heights>
  );
  const families = familiesOf(game.kinds);
  const family = families.includes(settings.family) ? settings.family : "mix";

  if (status.phase === "failed")
    return (
      <Stage ref={stage} aria-label="Batting practice">
        <Paused role="alert">
          <span>Batting practice needs the 3D picture. {status.reason}</span>
          <Tool type="button" onClick={onLeave}>
            Back
          </Tool>
        </Paused>
      </Stage>
    );

  return (
    <Stage
      ref={stage}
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
      <Controls $swapped={swapped}>
        <Choices data-tool role="group" aria-label="Choices for batting">
          {FAMILIES.filter(({ value }) => families.includes(value)).map(({ value, label }) => (
            <Choice
              key={value}
              type="button"
              aria-pressed={value === family}
              onClick={() => update({ family: value })}
            >
              {label}
            </Choice>
          ))}
          {!touches && heights}
        </Choices>
        <SwingButton
          type="button"
          data-testid="swing-button"
          // Pressed by a screen reader or Enter, without a pointer.
          onClick={({ detail, timeStamp }) => detail === 0 && swing(timeStamp, "keyboard")}
        >
          Swing
        </SwingButton>
      </Controls>
      <TopBar data-tool>
        <Tool type="button" onClick={onLeave} data-testid="practice-leave">
          <Icon name="back" size={20} /> Players
        </Tool>
        <Tally data-testid="practice-tally">
          {tally.touched} of {tally.swings} hit
          {tally.longest > 0 && <span>Longest {tally.longest} ft</span>}
          <span>{SPEED_WORDS[speed]}</span>
        </Tally>
        <Tools>
          <Tool type="button" onClick={swap} data-testid="swap-sides">
            <Icon name="swap" size={20} /> Swap sides
          </Tool>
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
      </TopBar>
      <Feedback $side={standsOf(round.picture.script) < 0 ? "right" : "left"}>
        <Said role="status" data-testid="practice-result">
          {outcome && off === null && resultWords(outcome.event)}
          {outcome && off !== null && (
            <>
              {landed === null ? timingWords(off) : `${landed} feet`}
              <small>
                {resultWords(outcome.event, outcome.stopped)}
                {tally.last?.mph && !outcome.stopped && `, ${tally.last.mph} mph off the bat`}
              </small>
            </>
          )}
        </Said>
        {off !== null && (
          <>
            <Timing aria-hidden="true">
              <Mark style={{ left: `${50 + 50 * Math.max(-1, Math.min(1, off / BAR))}%` }} />
            </Timing>
            <Ends aria-hidden="true">
              <span>Early</span>
              <span>Late</span>
            </Ends>
          </>
        )}
        {lesson && !outcome && status.phase === "ready" && (
          <Lesson data-testid="practice-lesson">
            <p>{lesson}</p>
            <Tool type="button" data-tool onClick={() => update({ taught: true })}>
              Skip the lesson
            </Tool>
          </Lesson>
        )}
      </Feedback>
      {status.phase === "loading" && (
        <LoadingPicture
          words={loadingWords(status.progress)}
          progress={status.progress}
          reducedMotion={reducedMotion}
        />
      )}
      {paused && (
        <Paused data-tool>
          Paused
          <Tool type="button" autoFocus onClick={() => setPaused(false)}>
            <Icon name="play" size={20} /> Go on
          </Tool>
          {touches && heights}
          <Switches role="group" aria-label="Help for the hitter">
            {SWITCHES.map(({ key, label }) => (
              <Tool
                key={key}
                type="button"
                role="switch"
                aria-checked={settings[key]}
                onClick={() => update({ [key]: !settings[key] })}
              >
                {label}: {settings[key] ? "on" : "off"}
              </Tool>
            ))}
          </Switches>
          <Tool type="button" onClick={onLeave}>
            Choose other players
          </Tool>
        </Paused>
      )}
    </Stage>
  );
};

export default BattingStage;
