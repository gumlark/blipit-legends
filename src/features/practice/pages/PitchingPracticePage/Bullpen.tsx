import * as React from "react";

import { FrameCounter } from "@blipit/broadcast/components/FrameCounter";
import LoadingPicture from "@blipit/broadcast/components/LoadingPicture";
import type { SavedLooks } from "@blipit/broadcast/renderer/scene/teamLooks";
import type { PitchKind, PlateSpot } from "@blipit/engine";
import {
  resolveEffectiveBatterSide,
  resolvePlayerHandedness,
} from "@feat/gameplay/context/handednessMatchup";
import { HeaderPanelOpen } from "@feat/gameplay/context/headerActions";
import { heightOf } from "@feat/gameplay/context/playerBody";
import type { PracticeGame } from "@feat/gameplay/engineAdapter/practice";
import Icon from "@shared/components/Icon";
import { useLocalStorage, useMediaQuery } from "usehooks-ts";

import type { TeamPlayer } from "@storage/types";

import {
  actualSpot,
  curve,
  deviation,
  duration,
  extendTrace,
  type goal,
  grade,
  matchGesture,
  release,
  request,
  samples,
  start,
} from "../../utils/drawPitch";
import { armOf } from "../../utils/picks";
import type { Control } from "../../utils/practiceReport";
import { advice, type Drill, inside, targetFor } from "./coach";
import { laneBox } from "./delivery";
import Lane from "./Lane";
import { defaults, PitchPause } from "./PitchPause";
import { Session } from "./Session";
import { Court } from "./styles";
import { useDelivery } from "./useDelivery";
import { usePitchReport } from "./usePitchReport";

interface Props {
  saved: SavedLooks;
  game: PracticeGame;
  pitcher: TeamPlayer;
  hitter?: TeamPlayer;
  leave: () => void;
}
interface Drawing {
  id: number;
  line: PlateSpot[];
}
interface Throw {
  expected?: PlateSpot[];
  quality: number;
  aim: PlateSpot;
  control: Control;
  assisted?: boolean;
  timing?: number;
  off?: PlateSpot;
  line?: PlateSpot[];
}
export interface Result extends Throw {
  requested: PlateSpot;
  command: PlateSpot;
  spot: PlateSpot;
  hit: boolean;
  kind: PitchKind;
  goal: ReturnType<typeof goal>;
}

const coordinates = ({ x, y }: PlateSpot) =>
  "(" + Math.round(x * 10) + ", " + Math.round(y * 10) + ")";
const where = ({ x, y }: PlateSpot) =>
  [
    y > 0.33 ? "high" : y < -0.33 ? "low" : "middle",
    x > 0.33 ? "right" : x < -0.33 ? "left" : "center",
  ].join(" ") +
  " " +
  coordinates({ x, y });
const limit = (n: number) => Math.max(-1.5, Math.min(n, 1.5));

export default function Bullpen({ saved, game, pitcher, hitter, leave }: Props) {
  const prefersLess = useMediaQuery("(prefers-reduced-motion: reduce)");
  const batterId = game.view.lineupOrder[0][0]!;
  const height = heightOf(game.view, 0, batterId);
  const [open, show] = React.useState(false);
  const [paused, pause] = React.useState(false);
  const covered = React.useContext(HeaderPanelOpen);
  const stopped = paused || open || covered;
  const picture = useDelivery({
    paused: stopped,
    game,
    height,
    saved,
    hitter: !!hitter,
    reduce: prefersLess,
  });
  const reduce = picture.reducedMotion;
  const ready = !stopped && picture.phase === "ready";
  const [options, update] = React.useState(defaults);
  const { tap, left, auto } = options;
  const [taught, teach] = useLocalStorage("pitchingLessonDone", false);
  const [count, setCount] = React.useState(0);
  const [aims, setAims] = React.useState(0);
  const [hits, setHits] = React.useState(0);
  const [kind, setKind] = React.useState(game.kinds[0]!);
  const [drill, setDrill] = React.useState<Drill>("Free pitching");
  const [chart, setChart] = React.useState<Result[]>([]);
  const [keys, keyboard] = React.useState(false);
  const [previous, setPrevious] = React.useState<number>();
  const [freeCount, setFreeCount] = React.useState(0);
  const last = chart.at(-1);
  const turn = chart.length;
  const attempts = drill === "Free pitching" ? freeCount : turn;
  const complete = drill !== "Free pitching" && turn === 5;
  const cancelMotion = picture.cancel;
  const cue = picture.cue;
  const [trace, draw] = React.useState<PlateSpot[]>([]);
  const [aim, setAim] = React.useState({ x: 0, y: 0 });
  const [error, setError] = React.useState("");
  const [held, hold] = React.useState<number | null>(null);
  const [progress, move] = React.useState(0);
  const pad = React.useRef<SVGSVGElement>(null);
  const pen = React.useRef<Drawing | null>(null);
  const cancel = React.useCallback(() => {
    cancelMotion();
    pen.current = null;
    hold(null);
    draw([]);
    move(0);
  }, [cancelMotion]);
  const report = usePitchReport(
    cancel,
    !stopped && picture.phase !== "loading" && picture.phase !== "failed",
  );
  React.useEffect(() => {
    if (covered) pause(true);
    const hide = () => {
      if (document.hidden) pause(true);
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [covered]);
  function resume() {
    pause(false);
  }
  React.useLayoutEffect(() => {
    if (!stopped) pad.current?.focus();
  }, [stopped]);
  function change(patch: Partial<typeof defaults>) {
    update((prev) => ({ ...prev, ...patch }));
    keyboard(false);
  }

  React.useEffect(() => {
    if (!ready) cancel();
    else if (document.activeElement === document.body && !open) pad.current?.focus();
  }, [ready, open, cancel]);
  React.useEffect(() => {
    if (held === null) return;
    let frame = 0;
    const sound = window.setTimeout(() => cue(), duration - 110);
    function tick() {
      const t = Math.min(2, (performance.now() - held!) / duration);
      move(t);
      if (t < 2) frame = requestAnimationFrame(tick);
    }
    tick();
    return () => {
      clearTimeout(sound);
      cancelAnimationFrame(frame);
    };
  }, [held, cue]);
  const arm = armOf(pitcher);
  const batsLeft = hitter
    ? resolveEffectiveBatterSide(
        resolvePlayerHandedness(game.view.handednessByTeam[0][batterId], batterId),
        arm,
      ) === "L"
    : false;
  const target = targetFor({ drill, hits, turn: complete ? 0 : turn, left: batsLeft });
  function restart(next: Drill) {
    setPrevious(next === drill && complete ? hits : undefined);
    setFreeCount(0);
    setHits(0);
    setAims(0);
    setChart([]);
    setDrill(next);
    show(false);
    setError("");
    setAim({ x: 0, y: 0 });
    pad.current?.focus();
  }
  function close() {
    if (complete) restart(drill);
    else {
      show(false);
      pad.current?.focus();
    }
  }
  const guide = (at: PlateSpot) => curve({ kind, left: arm === "L", at });
  function pitch(input: Throw, selected = kind) {
    if (!ready || open || complete) {
      cancel();
      return;
    }
    pen.current = null;
    draw([]);
    hold(null);
    move(0);
    const { aim, quality, control } = input;

    const number = count + 1;
    try {
      const requested = request({ aim, quality, off: input.off ?? { x: 0, y: 0 } });
      // From the mound, first base is on the left. Keep screen coordinates in the UI.
      const delivery = game.pitch(number, {
        kind: selected,
        target: { ...requested, x: -requested.x },
      });
      const command = { x: -delivery.flight.spot.x, y: delivery.flight.spot.y };
      const spot = actualSpot(delivery.flight, height);
      const hit = inside(spot, target);
      picture.play(delivery, () => {
        setChart((before) => [
          ...before.slice(-19),
          { ...input, kind: selected, requested, command, spot, goal: target, hit },
        ]);
        if (drill !== "Free pitching" && turn === 4) show(true);
        if (drill === "Free pitching") setFreeCount((n) => n + 1);
        setCount(number);
        if (inside(aim, target)) setAims((n) => n + 1);
        if (hit) setHits(hits + 1);
        if (!taught && number >= 3) teach(true);
        report.current?.drew(control, left ? "left" : "right");
        report.current?.pitched({ swung: false, touched: false });
      });
      setError("");
    } catch {
      cancel();
      setError("Couldn’t throw that pitch. Try again or leave the bullpen.");
    }
  }
  function choose(k: PitchKind) {
    cancel();
    setKind(k);
    update((prev) => ({ ...prev, auto: false }));
    pad.current?.focus();
  }
  function key(e: React.KeyboardEvent) {
    if (!ready || e.altKey || e.ctrlKey || e.metaKey) return;
    if (pen.current) {
      if (e.key === "Escape") {
        e.preventDefault();
        cancel();
      }
      return;
    }
    if (e.key === "Tab") return;
    keyboard(true);
    if (e.key === "0") {
      cancel();
      change({ auto: true, tap: false });
      return;
    }
    const k = game.kinds[Number(e.key) - 1];
    if (k) {
      choose(k);
      return;
    }
    if (
      !["ArrowUp", "ArrowDown", "ArrowRight", "ArrowLeft", " ", "Escape", "Enter"].includes(e.key)
    )
      return;
    if (e.key === "Escape" && held === null) return;
    e.preventDefault();
    if (e.key === "Escape") {
      cancel();
      return;
    }
    if (held !== null) return;
    if (e.key === " ") {
      if (!e.repeat) {
        picture.set();
        hold(performance.now());
        setError("");
      }
      return;
    }
    if (e.key === "Enter") {
      if (!e.repeat) pitch({ aim, control: "keyboard", quality: 100, assisted: true });
      return;
    }
    const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
    const dy = Number(e.key === "ArrowUp") - Number(e.key === "ArrowDown");
    setAim({ x: limit(aim.x + dx * 0.1), y: limit(aim.y + dy * 0.1) });
  }
  function point(e: React.PointerEvent<SVGSVGElement>) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      e.currentTarget.getScreenCTM()!.inverse(),
    );
    return {
      x: Math.min(2, Math.max(-2, p.x / picture.ratio)),
      y: Math.min(2, Math.max(-3.8, -p.y)),
    };
  }
  function begin(e: React.PointerEvent<SVGSVGElement>) {
    if (!ready || e.button !== 0 || pen.current || held !== null) return;
    keyboard(false);
    picture.set();
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    pen.current = { id: e.pointerId, line: [point(e)] };
    draw(pen.current.line);
    setError("");
  }
  function finish(e: React.PointerEvent<SVGSVGElement>) {
    if (!ready || pen.current?.id !== e.pointerId) return;
    const at = point(e);
    const line = [...pen.current.line, at];
    const first = line[0]!;
    if (tap && at.y >= -1.5) {
      setAim(at);
      pitch({
        aim: at,
        quality: 100,
        control: e.pointerType === "mouse" ? "mouse" : "touch",
        assisted: true,
      });
      return;
    }
    if (Math.hypot(first.x - start.x, first.y - start.y) > 0.8 || at.y < -1.8) {
      cancel();
      setError("Start at the baseball below the zone. Draw up and lift to aim.");
      return;
    }
    const selected = auto ? matchGesture(line, game.kinds, arm === "L") : kind;
    const shape = curve({ kind: selected, left: arm === "L", at });
    pitch(
      {
        aim: at,
        line,
        control: e.pointerType === "mouse" ? "mouse" : "touch",
        quality: grade(line, shape),
        expected: samples(shape),
        off: deviation(line, shape),
      },
      selected,
    );
  }
  const lesson = !taught && count < 3;
  const t = Math.min(1, progress);
  const timing = progress < 0.9 ? "Hold" : progress <= 1.1 ? "Release" : "Late";
  const tip = keys
    ? held !== null
      ? timing
      : !inside(aim, target)
        ? options.target && options.aim
          ? "Move the cross into the ring with arrows"
          : "Aim with arrows, then hold Space"
        : "Hold Space until the click or Release"
    : !options.target
      ? tap
        ? "Tap where the pitch should cross"
        : "Draw from the ball toward the catcher"
      : tap
        ? "Tap the ring to pitch"
        : count === 0
          ? "Draw from the ball to the ring. Even perfect aim can miss."
          : count === 1
            ? options.feedback
              ? "Cross = aim · Diamond = finish"
              : "Lift where you want the pitch to cross"
            : auto || !options.guide
              ? "Bend your line to try another pitch"
              : "Follow the dotted bend to the ring";
  const flying = picture.phase === "windup" || picture.phase === "flight";
  return (
    <>
      <Court
        data-practice-page
        $left={left}
        onKeyDown={(e) => {
          if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || stopped)
            return;
          if (e.code === "KeyP" || e.key === "p" || e.key === "Escape") {
            e.preventDefault();
            cancel();
            pause(true);
          }
        }}
      >
        <div>
          <canvas ref={picture.canvas} aria-hidden="true" />
          {picture.phase === "loading" && (
            <LoadingPicture
              words="Getting the bullpen ready"
              progress={picture.progress}
              reducedMotion={reduce}
            />
          )}
          {picture.phase === "failed" && (
            <div role="alert">
              Couldn’t show the 3D bullpen.{" "}
              <button type="button" onClick={picture.again}>
                Try again
              </button>
            </div>
          )}
          <svg
            ref={pad}
            viewBox={laneBox}
            aria-disabled={!ready}
            data-phase={picture.phase}
            role="application"
            aria-label="Draw a pitch"
            aria-describedby="pitch-help"
            tabIndex={0}
            aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Space Enter Escape P 0"
            onPointerDown={begin}
            onPointerMove={(e) => {
              const current = pen.current;
              if (current?.id === e.pointerId) {
                current.line = extendTrace(current.line, point(e));
                draw(current.line);
              }
            }}
            onPointerUp={finish}
            onPointerCancel={(e) => {
              if (pen.current?.id === e.pointerId) cancel();
            }}
            onLostPointerCapture={(e) => {
              if (pen.current?.id === e.pointerId) cancel();
            }}
            onBlur={cancel}
            onKeyDown={key}
            onKeyUp={(e) => {
              if (ready && e.key === " " && held !== null) {
                e.preventDefault();
                const elapsed = performance.now() - held;
                pitch({
                  aim,
                  quality: release(elapsed),
                  timing: elapsed - duration,
                  off: { x: 0, y: duration - elapsed },
                  control: "keyboard",
                });
              }
            }}
          >
            {(ready || flying) && (
              <g transform={"scale(" + picture.ratio + " 1)"}>
                <Lane
                  ratio={picture.ratio}
                  flying={!ready}
                  aim={aim}
                  goal={target}
                  showAim={keys && options.aim}
                  zone={options.zone}
                  target={options.target}
                  last={!options.feedback || trace.length || held !== null ? undefined : last}
                  line={options.guide ? trace : []}
                  guide={
                    !options.guide || ((auto || tap) && !keys)
                      ? []
                      : samples(guide(keys ? aim : target))
                  }
                  dot={held === null || reduce ? start : guide(aim)(t)}
                />
              </g>
            )}
          </svg>
        </div>

        <section aria-label="Bullpen controls">
          <header>
            <button type="button" aria-label="Players" data-testid="practice-leave" onClick={leave}>
              <Icon name="back" size={20} />
            </button>
            <div className={options.coach ? undefined : "sr"}>
              <h1>
                {auto && !keys ? "Free draw" : kind} · {pitcher.name}
              </h1>
              {hitter && <p>In the box · {hitter.name}</p>}
              <p>
                Aim {aims}/{attempts} · Target hits {hits}/{attempts}
              </p>
              {drill !== "Free pitching" && (
                <p>
                  {drill}
                  {" · Throw " + Math.min(5, turn + 1) + "/5"}
                  {previous !== undefined && " · Last " + previous + "/5"}
                </p>
              )}
            </div>
            <button
              type="button"
              aria-keyshortcuts="P"
              onClick={() => {
                cancel();
                pause(true);
              }}
            >
              Pause
            </button>
            {picture.counter && !stopped && <FrameCounter {...picture.counter} />}
          </header>
          <div className={options.coach || error ? "coach" : "sr"}>
            <output aria-live="polite">
              {flying
                ? "Pitch on the way…"
                : error ||
                  (held !== null ? (
                    timing
                  ) : last ? (
                    <>
                      <strong data-accurate={inside(last.aim, last.goal)}>
                        {options.feedback && (
                          <span aria-hidden="true" className="aim-symbol">
                            +{" "}
                          </span>
                        )}
                        {inside(last.aim, last.goal) ? "Good aim" : "Aim outside"}
                      </strong>{" "}
                      ·{" "}
                      {last.assisted
                        ? "Assisted"
                        : (last.control === "keyboard" ? "Timing " : "Shape ") + last.quality + "%"}
                      <br />
                      {options.feedback && (
                        <span
                          aria-hidden="true"
                          className={last.hit ? "hit-symbol" : "miss-symbol"}
                        >
                          ◆{" "}
                        </span>
                      )}
                      {last.kind} · {advice(last)}
                      <span className="sr">
                        {" "}
                        {hits} of {attempts} pitches inside. Target {where(last.goal)} · Aim{" "}
                        {where(last.aim)} · Actual {where(last.spot)}
                      </span>
                    </>
                  ) : (
                    tip
                  ))}
            </output>
            {options.coach && lesson && !flying && (
              <p aria-live="polite">
                Pitch {count + 1} of 3 {last && held === null && " · " + tip}{" "}
                <button
                  type="button"
                  onClick={() => {
                    teach(true);
                    pad.current?.focus();
                  }}
                >
                  Skip lesson
                </button>
              </p>
            )}
          </div>
          {options.buttons && (
            <nav aria-label="Repertoire">
              {game.kinds.map((k, i) => (
                <button
                  type="button"
                  key={k}
                  disabled={!ready}
                  aria-pressed={!auto && kind === k}
                  onClick={() => choose(k)}
                >
                  {i + 1} {k}
                </button>
              ))}
            </nav>
          )}
          <p className="sr" id="pitch-help">
            Tap the zone in tap mode or draw from the ball to the ring. Keys 1–{game.kinds.length}{" "}
            select. Arrows aim. Hold Space and release at the click, or Enter for an untimed throw.
            P pauses. Zero restores free drawing.{" "}
            {game.kinds.map((pitch, i) => String(i + 1) + " " + pitch).join(", ")}.
          </p>
          <p className="sr" aria-live="polite">
            {auto ? "Free drawing. Keyboard pitch " + kind : "Selected " + kind} · Next target{" "}
            {where(target)} · Aim {where(aim)}
          </p>
        </section>
        {open && <Session throws={chart} drill={drill} start={restart} close={close} />}
      </Court>
      {paused && !covered && !open && (
        <PitchPause
          options={options}
          update={change}
          kind={kind}
          kinds={game.kinds}
          arm={arm}
          choose={setKind}
          picture={picture.picture}
          resume={resume}
          leave={leave}
          busy={picture.pending}
          chart={() => {
            pause(false);
            show(true);
          }}
        />
      )}
    </>
  );
}
