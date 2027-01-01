import * as React from "react";

import type { Result } from "./Bullpen";
import { advice, type Drill, drills } from "./coach";

export function Session({
  throws,
  drill,
  start,
  close,
  left,
  swap,
  tap,
  toggle,
}: {
  throws: Result[];
  drill: Drill;
  start: (drill: Drill) => void;
  close: () => void;
  left: boolean;
  swap: () => void;
  tap: boolean;
  toggle: () => void;
}) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [view, setView] = React.useState(throws.length - 1);
  const selected = throws[view];
  React.useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const finished = drill !== "Free pitching" && throws.length === 5;
  return (
    <dialog ref={dialog} aria-label="Pitch chart and drills" onCancel={close}>
      <header>
        <h2>{finished ? "Set complete" : drill}</h2>
        <button type="button" onClick={close}>
          Back to mound
        </button>
      </header>
      {throws.length > 0 && (
        <>
          <p>
            {throws.filter((p) => p.hit).length} of {throws.length} on target
            {drill === "Free pitching" ? " · Latest pitches" : ""}
          </p>
          <div className="chart">
            <svg
              viewBox="-2.8 -1.95 5.6 5.6"
              role="img"
              aria-label="Pitch locations from the mound. Gold ring marks the selected target."
            >
              <rect
                x="-1"
                y="-1"
                width="2"
                height="2"
                fill="#243e55"
                stroke="white"
                strokeWidth=".03"
              />
              {selected && (
                <circle
                  cx={selected.goal.x}
                  cy={-selected.goal.y}
                  r={selected.goal.radius}
                  stroke="#ffcb56"
                  strokeWidth=".055"
                  fill="none"
                />
              )}
              {selected?.line && (
                <>
                  <polyline
                    fill="none"
                    stroke="white"
                    strokeDasharray=".08 .08"
                    strokeWidth=".04"
                    points={selected.expected?.map((p) => p.x + "," + -p.y).join(" ")}
                  />
                  <polyline
                    fill="none"
                    stroke="#7af9f5"
                    strokeWidth=".035"
                    points={selected.line.map((p) => p.x + "," + -p.y).join(" ")}
                  />
                </>
              )}
              {throws.map(({ spot, hit }, i) => (
                <circle
                  key={i}
                  cx={spot.x}
                  cy={-spot.y}
                  r={view === i ? 0.14 : 0.08}
                  fill={hit ? "#74eaca" : "#ffa683"}
                  opacity={view === i ? 1 : 0.58}
                  stroke="#06182a"
                  strokeWidth=".025"
                />
              ))}
            </svg>
            <div>
              {throws.map((pick, i) => (
                <button type="button" key={i} aria-pressed={view === i} onClick={() => setView(i)}>
                  {i + 1} · {pick.kind} · {pick.hit ? "Hit" : "Miss"}
                </button>
              ))}
            </div>
          </div>
          {selected && (
            <p>
              {selected.line && "Cyan shows your trace. White shows the expected path. "}
              {advice(selected)} · Crossing ({selected.spot.x.toFixed(1)},{" "}
              {selected.spot.y.toFixed(1)}) · Aim ({selected.aim.x.toFixed(1)},{" "}
              {selected.aim.y.toFixed(1)})
            </p>
          )}
        </>
      )}
      <h3>Choose a drill</h3>
      <p>
        Five pitches per set. Keep the same matchup and try to beat your last set. Free pitching
        continues until you leave.
      </p>
      <nav aria-label="Start a new set">
        {drills.map((d) => (
          <button type="button" key={d} onClick={() => start(d)}>
            {d === drill ? "Restart · " : ""}
            {d}
          </button>
        ))}
      </nav>
      <h3>How to pitch</h3>
      <p>
        Draw from the baseball along the dotted path. Lift at the ring. The white dot marks the
        crossing. The cyan line shows your gesture.
      </p>
      <p>
        Number keys select pitches. Arrows aim. Release Space at the click or the Release cue. Use
        Enter for an untimed throw. Escape cancels the windup.
      </p>
      <nav aria-label="Practice options">
        <button type="button" aria-pressed={tap} onClick={toggle}>
          Tap to throw
        </button>
        <button type="button" onClick={swap}>
          Controls on {left ? "right" : "left"}
        </button>
      </nav>
    </dialog>
  );
}
