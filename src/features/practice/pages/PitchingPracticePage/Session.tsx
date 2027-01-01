import * as React from "react";

import type { Result } from "./Bullpen";
import { advice, correction, type Drill, drills, inside } from "./coach";
import { PitchMarks } from "./PitchMarks";

export function Session({
  throws,
  drill,
  start,
  close,
}: {
  throws: Result[];
  drill: Drill;
  start: (drill: Drill) => void;
  close: () => void;
}) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [view, setView] = React.useState(throws.length - 1);
  const selected = throws[view];
  const result = (point: Result["aim"]) =>
    selected && inside(point, selected.goal) ? "inside" : "outside";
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
              aria-label="Pitch locations from the mound. Gold marks the target, cyan cross your aim, diamond the selected crossing."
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
              {throws.map(({ spot, hit }, i) =>
                view === i ? null : (
                  <circle
                    key={i}
                    cx={spot.x}
                    cy={-spot.y}
                    r={0.08}
                    fill={hit ? "#74eaca" : "#ffa683"}
                    opacity={0.58}
                    stroke="#06182a"
                    strokeWidth=".025"
                  />
                ),
              )}
              {selected && <PitchMarks last={selected} />}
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
              <strong>{advice(selected)}</strong>
              <br />
              Aim {result(selected.aim)} ·{" "}
              {!selected.assisted && (
                <>
                  After {selected.timing === undefined ? "drawing" : "timing"}{" "}
                  {result(selected.requested)} ·{" "}
                </>
              )}
              After pitcher control {result(selected.command)} · At plate {result(selected.spot)}
              <br />
              {selected.line && "Cyan shows your trace. White shows the expected path. "}
              {inside(selected.aim, selected.goal) && correction(selected)}
              <br />
              Crossing ({selected.spot.x.toFixed(1)}, {selected.spot.y.toFixed(1)}) · Aim (
              {selected.aim.x.toFixed(1)}, {selected.aim.y.toFixed(1)})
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
    </dialog>
  );
}
