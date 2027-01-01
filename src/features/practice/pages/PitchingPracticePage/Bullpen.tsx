import * as React from "react";

import LoadingPicture from "@blipit/broadcast/components/LoadingPicture";
import type { SavedLooks } from "@blipit/broadcast/renderer/scene/teamLooks";
import type { PitchKind, PlateSpot } from "@blipit/engine";
import { heightOf } from "@feat/gameplay/context/playerBody";
import type { PracticeGame } from "@feat/gameplay/engineAdapter/practice";
import { useLocalStorage, useMediaQuery } from "usehooks-ts";

import type { TeamPlayer } from "@storage/types";

import {
  actualSpot,
  curve,
  duration,
  extendTrace,
  goal,
  grade,
  release,
  request,
  samples,
  start,
} from "../../utils/drawPitch";
import { armOf } from "../../utils/picks";
import type { Control } from "../../utils/practiceReport";
import Lane from "./Lane";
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
  quality: number;
  aim: PlateSpot;
  control: Control;
  assisted?: boolean;
  line?: PlateSpot[];
}
export interface Result extends Throw {
  spot: PlateSpot;
  hit: boolean;
  kind: PitchKind;
  goal: ReturnType<typeof goal>;
}
const lessons = [
  "Pick a pitch and draw up from the ball.",
  "Lift at the ring. The dot shows where the pitch went.",
  "Try another pitch. Follow its bend and finish inside the ring.",
];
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
  const height = heightOf(game.view, 0, game.view.lineupOrder[0][0]!);
  const picture = useDelivery({ game, height, saved, hitter: !!hitter, reduce: prefersLess });
  const reduce = picture.reducedMotion;
  const ready = picture.phase === "ready";
  const [left, setLeft] = React.useState(false);
  const [tap, setTap] = React.useState(false);
  const [taught, teach] = useLocalStorage("pitchingLessonDone", false);
  const [count, setCount] = React.useState(0);
  const [hits, setHits] = React.useState(0);
  const [kind, setKind] = React.useState(game.kinds[0]!);
  const [last, setLast] = React.useState<Result>();
  const [trace, draw] = React.useState<PlateSpot[]>([]);
  const [aim, setAim] = React.useState({ x: 0, y: 0 });
  const [error, setError] = React.useState("");
  const [held, hold] = React.useState<number | null>(null);
  const [progress, move] = React.useState(0);
  const pad = React.useRef<SVGSVGElement>(null);
  const pen = React.useRef<Drawing | null>(null);
  const cancel = React.useCallback(() => {
    pen.current = null;
    hold(null);
    draw([]);
    move(0);
  }, []);
  const controls = React.useRef<HTMLElement>(null);
  const report = usePitchReport(cancel);
  React.useEffect(() => {
    if (ready && !controls.current?.contains(document.activeElement)) pad.current?.focus();
  }, [ready]);
  React.useEffect(() => {
    if (held === null) return;
    let frame = 0;
    function tick() {
      const t = Math.min(2, (performance.now() - held!) / duration);
      move(t);
      if (t < 2) frame = requestAnimationFrame(tick);
    }
    tick();
    return () => cancelAnimationFrame(frame);
  }, [held]);
  const target = goal(hits);
  const arm = armOf(pitcher);
  const guide = (at: PlateSpot) => curve({ kind, left: arm === "L", at });
  function pitch(input: Throw) {
    cancel();
    const { aim, quality, control } = input;
    if (controls.current) controls.current.scrollTop = 0;
    const number = count + 1;
    try {
      const requested = request({ aim, quality, number });
      // From the mound, first base is on the left. Keep screen coordinates in the UI.
      const delivery = game.pitch(number, {
        kind,
        target: { ...requested, x: -requested.x },
      });
      const spot = actualSpot(delivery.flight, height);
      const hit = Math.hypot(spot.x - target.x, spot.y - target.y) <= target.radius;
      picture.play(delivery, () => {
        setLast({ ...input, kind, spot, goal: target, hit });
        setCount(number);
        if (hit) setHits(hits + 1);
        if (!taught && number >= 3) teach(true);
      });
      report.current?.drew(control, left ? "left" : "right");
      report.current?.pitched({ swung: false, touched: false });
      setError("");
    } catch {
      setError("Couldn’t throw that pitch. Try again or leave the bullpen.");
    }
  }
  function choose(k: PitchKind) {
    cancel();
    setKind(k);
    pad.current?.focus();
  }
  function key(e: React.KeyboardEvent) {
    if (!ready || e.altKey || e.ctrlKey || e.metaKey) return;
    if (pen.current) {
      if (e.key === "Escape") cancel();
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
    e.preventDefault();
    if (e.key === "Escape") {
      cancel();
      return;
    }
    if (held !== null) return;
    if (e.key === " ") {
      if (!e.repeat) {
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
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    pen.current = { id: e.pointerId, line: [point(e)] };
    draw(pen.current.line);
    setError("");
  }
  function finish(e: React.PointerEvent<SVGSVGElement>) {
    if (pen.current?.id !== e.pointerId) return;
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
      setError("Start at the ball and draw up into the zone.");
      return;
    }
    pitch({
      aim: at,
      line,
      control: e.pointerType === "mouse" ? "mouse" : "touch",
      quality: grade(line, guide(at)),
    });
  }
  const lesson = !taught && count < 3;
  const t = 1 - Math.abs(1 - progress);
  return (
    <Court data-practice-page $left={left}>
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
          viewBox="-3 -5 6 9"
          aria-disabled={!ready}
          data-phase={picture.phase}
          role="application"
          aria-label="Draw a pitch"
          aria-describedby="pitch-help"
          tabIndex={0}
          aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Space Enter Escape"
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
            if (e.key === " " && held !== null) {
              e.preventDefault();
              pitch({ aim, quality: release(performance.now() - held), control: "keyboard" });
            }
          }}
        >
          {(ready || picture.phase === "flight") && (
            <g transform={"scale(" + picture.ratio + " 1)"}>
              <Lane
                flying={!ready}
                aim={aim}
                goal={target}
                last={trace.length || held !== null ? undefined : last}
                line={trace}
                guide={samples(guide(held === null ? target : aim))}
                dot={held === null || reduce ? start : guide(aim)(t)}
              />
            </g>
          )}
        </svg>
      </div>
      <section ref={controls} aria-label="Bullpen controls">
        <header>
          <div>
            <h1>Bullpen · {pitcher.name}</h1>
            {hitter && <p>In the box · {hitter.name}</p>}
          </div>
          <button type="button" onClick={leave}>
            Leave bullpen
          </button>
        </header>
        <nav aria-label="Repertoire">
          {game.kinds.map((k, i) => (
            <button
              type="button"
              key={k}
              disabled={!ready}
              aria-pressed={kind === k}
              onClick={() => choose(k)}
            >
              {i + 1} {k}
            </button>
          ))}
        </nav>
        {reduce && held !== null && (
          <strong>{progress < 0.9 ? "Hold" : progress <= 1.1 ? "Release" : "Late"}</strong>
        )}
        <output aria-live="polite">
          {picture.phase === "windup" || picture.phase === "flight"
            ? "Pitch on the way…"
            : error ||
              (last ? (
                <>
                  {last.hit ? "Target hit" : "Miss"} · {last.kind} ·{" "}
                  {last.assisted
                    ? "Assisted"
                    : (last.control === "keyboard" ? "Timing " : "Shape ") + last.quality + "%"}
                  <br />
                  Target {where(last.goal)} · Aim {where(last.aim)} (+) · Actual {where(last.spot)}{" "}
                  (●)
                  <br />
                  {hits} / {count} on target
                </>
              ) : (
                "Follow the dotted line to the gold ring."
              ))}
        </output>
        {lesson && (
          <p aria-live="polite">
            Pitch {count + 1} of 3 · {lessons[count]}{" "}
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
        <p id="pitch-help">
          {tap ? "Tap the zone to throw." : "Draw from the ball to the ring."} Keys 1–
          {game.kinds.length} pick a pitch. Arrows aim. Hold Space and release{" "}
          {reduce ? "when Release appears" : "at the cross"}, or press Enter for an untimed throw.
        </p>
        <p aria-live="polite">
          Selected {kind} · Next target {where(target)} · Aim {where(aim)}
        </p>
        <nav aria-label="Practice options">
          <button
            type="button"
            aria-pressed={tap}
            onClick={() => {
              setTap(!tap);
              pad.current?.focus();
            }}
          >
            Tap to throw
          </button>
          <button type="button" onClick={() => setLeft(!left)}>
            Controls on {left ? "right" : "left"}
          </button>
        </nav>
      </section>
    </Court>
  );
}
