import type { PlateSpot } from "@blipit/engine";

import type { TeamPlayer } from "@storage/types";

import type { Result } from "./Bullpen";
interface Props {
  goal: PlateSpot & { radius: number };
  aim: PlateSpot;
  dot: PlateSpot;
  guide: PlateSpot[];
  line: PlateSpot[];
  last?: Result;
  hitter?: TeamPlayer;
}
const points = (line: PlateSpot[]) => line.map((p) => p.x + "," + -p.y).join(" ");
function cross({ x, y }: PlateSpot) {
  return "M" + (x - 0.15) + " " + -y + "h.3 M" + x + " " + (-y - 0.15) + "v.3";
}
/** Looking toward the plate from the rubber. Screen coordinates grow toward the right and up. */
export default function Lane({ goal, aim, dot, guide, line, last, hitter }: Props) {
  return (
    <g aria-hidden="true" strokeWidth=".035">
      <rect x="-2.55" y="-1.9" width="5.1" height="3.5" fill="#143944" />
      <path
        d="M-2.5 -1.65H2.5 M-2.5 1.32H2.5 M-2.38 -1.65V1.32 M2.38 -1.65V1.32"
        stroke="#57888a"
        strokeWidth=".09"
      />
      <path d="M-1 1.48 H1 L2.55 3.9 H-2.55Z" fill="#8b5132" />
      <path d="M-1.02 1.68 L-2.2 3.9 M1.02 1.68 L2.2 3.9" stroke="#d39357" strokeWidth=".025" />
      <path d="M-.75 1.48 H.75 V1.31 L0 1.15 L-.75 1.31Z" fill="#fff4d5" />
      {hitter && (
        <g transform={hitter.handedness === "L" ? "scale(-1 1)" : undefined}>
          <path
            d="M1.44 1.4L1.53 .7L1.84 .13L2.09 .69L2.18 1.4"
            fill="none"
            stroke="#b6c5cb"
            strokeWidth=".25"
          />
          <path d="M1.3 1.35h.26v.19h-.46v-.08z M2.05 1.35h.24v.19h-.43v-.08z" fill="#182432" />
          <path d="M1.6 .22 L1.48 -.76 Q1.75 -1 2.03 -.75 L2.08 .22Z" fill="#4986b6" />
          <path d="M1.6 .14L2.08 .14" stroke="#142434" strokeWidth=".08" />
          <path
            d="M1.62 -.8L1.46 -.5L1.68 -.61"
            fill="none"
            stroke="#d79c69"
            strokeWidth=".13"
            strokeLinejoin="round"
          />
          <circle cx="1.7" cy="-1.1" r=".26" fill="#efbe8b" />
          <path d="M1.35 -1.16H1.99 Q1.92 -1.66 1.46 -1.3Z" fill="#69b6e2" />
          <circle cx="1.57" cy="-1.07" r=".025" fill="#142734" />
          <path d="M1.83 -1.15v.15" stroke="#69b6e2" strokeWidth=".1" />
          <path d="M1.5 -.36L2.27 -1.51" stroke="#fec988" strokeWidth=".09" strokeLinecap="round" />
          <path
            d="M1.94 -.68L1.81 -.32L1.56 -.48"
            stroke="#ffe0b6"
            strokeWidth=".16"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      )}
      <rect x="-1" y="-1" width="2" height="2" stroke="white" fill="#09232c" fillOpacity=".72" />
      <path d="M-.33 -1v2 M.33 -1v2 M-1 -.33h2 M-1 .33h2" stroke="#547376" strokeWidth=".018" />
      {last?.hit && (
        <circle
          cx={last.goal.x}
          cy={-last.goal.y}
          r={last.goal.radius}
          fill="none"
          stroke="white"
          strokeDasharray=".08 .07"
        />
      )}
      <circle
        cx={goal.x}
        cy={-goal.y}
        r={goal.radius}
        stroke="#ffcb56"
        fill="#ffcb56"
        fillOpacity=".18"
        strokeWidth=".06"
      />
      <polyline
        points={points(guide)}
        fill="none"
        stroke="white"
        strokeDasharray=".065 .085"
        strokeWidth=".05"
      />
      <polyline
        points={points(line.length ? line : (last?.line ?? []))}
        stroke="#7af9f5"
        strokeWidth=".055"
        fill="none"
      />
      <path d={cross(aim)} stroke="#fff" strokeWidth=".045" />
      {last && (
        <>
          <path d={cross(last.aim)} stroke="#7af9f5" strokeWidth=".07" />
          <circle cx={last.spot.x} cy={-last.spot.y} r=".094" fill="#fff" stroke="#182935" />
        </>
      )}
      <circle cx={dot.x} cy={-dot.y} r=".21" fill="#fff" stroke="#102e35" />
      <path
        transform={"translate(" + dot.x + " " + -dot.y + ")"}
        d="M-.14 -.14 Q0 0 -.14 .14 M.14 -.14 Q0 0 .14 .14"
        stroke="#ad352a"
        fill="none"
      />
    </g>
  );
}
