import type { PlateSpot } from "@blipit/engine";

import baseball from "./baseball.webp?inline";
import type { Result } from "./Bullpen";
import { AimCross, PitchMarks } from "./PitchMarks";

interface Props {
  ratio: number;
  goal: PlateSpot & { radius: number };
  aim: PlateSpot;
  dot: PlateSpot;
  guide: PlateSpot[];
  line: PlateSpot[];
  last?: Result;
  flying?: boolean;
  zone?: boolean;
  target?: boolean;
  showAim?: boolean;
}
// One still from scene3d baseballShape() and baseballMaterial(), shared by every frame.
const radius = 0.29;
const points = (line: PlateSpot[]) => line.map((p) => p.x + "," + -p.y).join(" ");
/** Looking toward the plate from the rubber. Screen coordinates grow toward the right and up. */
export default function Lane({
  ratio,
  goal,
  aim,
  dot,
  guide,
  line,
  last,
  flying,
  zone = true,
  target = true,
  showAim = true,
}: Props) {
  return (
    <g aria-hidden="true" strokeWidth=".035">
      {zone && (
        <>
          <rect x="-1" y="-1" width="2" height="2" stroke="white" fill="#09232c" fillOpacity=".2" />
          <path d="M-.33 -1v2 M.33 -1v2 M-1 -.33h2 M-1 .33h2" stroke="#547376" strokeWidth=".018" />
        </>
      )}
      {target && !flying && last?.hit && (
        <circle
          cx={last.goal.x}
          cy={-last.goal.y}
          r={last.goal.radius}
          fill="none"
          stroke="white"
          strokeDasharray=".08 .07"
        />
      )}
      {target && (
        <circle
          cx={goal.x}
          cy={-goal.y}
          r={goal.radius}
          stroke="#ffcb56"
          fill="#ffcb56"
          fillOpacity=".18"
          strokeWidth=".06"
        />
      )}
      {!flying && (
        <>
          <polyline
            points={points(guide)}
            fill="none"
            stroke="white"
            strokeDasharray=".065 .085"
            strokeWidth=".05"
          />
          <polyline points={points(line)} stroke="#7af9f5" strokeWidth=".055" fill="none" />
          {showAim && <AimCross aim={aim} />}
          {last && <PitchMarks last={last} />}
          {/* Scoring uses zone coordinates. The ball and stitches keep their own proportions. */}
          <g transform={`translate(${dot.x} 0) scale(${1 / ratio} 1)`}>
            <circle
              data-testid="pitch-start"
              cx={0}
              cy={-dot.y}
              r={radius}
              fill="#102e35"
              stroke="#102e35"
            />
            <image
              href={baseball}
              x={-radius}
              y={-dot.y - radius}
              width={2 * radius}
              height={2 * radius}
              pointerEvents="none"
            />
          </g>
        </>
      )}
    </g>
  );
}
