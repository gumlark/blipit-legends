import type { PlateSpot } from "@blipit/engine";

import type { Result } from "./Bullpen";

function cross({ x, y }: PlateSpot) {
  return "M" + (x - 0.15) + " " + -y + "h.3 M" + x + " " + (-y - 0.15) + "v.3";
}

export function AimCross({ aim }: { aim: PlateSpot }) {
  return <path d={cross(aim)} stroke="#fff" strokeWidth=".045" />;
}

export function PitchMarks({ last }: { last: Pick<Result, "aim" | "spot" | "hit"> }) {
  return (
    <g strokeWidth=".035">
      <line
        x1={last.aim.x}
        y1={-last.aim.y}
        x2={last.spot.x}
        y2={-last.spot.y}
        stroke="#fff"
        strokeDasharray=".05 .05"
        strokeWidth=".035"
      />
      <path d={cross(last.aim)} stroke="#7af9f5" strokeWidth=".07" />
      <path
        data-testid="pitch-crossing"
        transform={"translate(" + last.spot.x + " " + -last.spot.y + ")"}
        d="M0 -.15 L.13 0 0 .15 -.13 0 Z"
        fill={last.hit ? "#a4f7c0" : "#ffac86"}
        stroke="#182935"
        strokeWidth=".04"
      />
    </g>
  );
}
