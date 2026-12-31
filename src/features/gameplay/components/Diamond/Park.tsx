import * as React from "react";

import { BASES, FIRST, RUBBER_DISTANCE, THIRD } from "@blipit/scene3d/field/geometry";
import { MOUND_CENTRE_Z, MOUND_RADIUS } from "@blipit/scene3d/field/ground";
import { DUGOUT, dugoutCentre, wallAt } from "@blipit/scene3d/renderer/ballpark/layout";
import { theme } from "@shared/theme";

import type { ParkLayout } from "./parkLayout";

const { colors } = theme;

// Same cuts as the 3D ground shader. The outer arc is measured from the rubber,
// the grass square has a three-foot margin, and the lanes run out to the clay.
const foot = 0.3048;
const radius = 95 * foot;
const foul = 2.3 * Math.SQRT2;
const corner =
  (RUBBER_DISTANCE + foul + Math.sqrt(2 * radius ** 2 - (RUBBER_DISTANCE - foul) ** 2)) / 2;
const lane = 21 * Math.SQRT1_2;
const square = FIRST[0] - 3 * foot * Math.SQRT2;
const dugouts = ([0, 1] as const).map((team) => {
  const u = dugoutCentre(team);
  const a = wallAt(u - DUGOUT.length / 2),
    b = wallAt(u + DUGOUT.length / 2);
  return `M${a.x} ${a.z} L${b.x} ${b.z}`;
});

// No player or clock updates under this layer.
export const Park = React.memo(function Park({ layout }: { layout: ParkLayout }) {
  const id = React.useId();
  const { wall, leftPole, rightPole, warningTrackWidth } = layout;
  const shape = "#" + id;
  return (
    <g strokeLinejoin="round" data-detail="stands">
      <defs>
        <polygon id={id} points={wall.join(" ")} />
        <clipPath id={id + "-inside"}>
          <use href={shape} />
        </clipPath>
        <pattern
          id={id + "-mow"}
          width="9.2"
          height="9.2"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="9.2" height="9.2" fill={colors.fieldGrass} />
          <path
            d="M0 0h9.2v4.6H0z M0 0h4.6v9.2H0z"
            fill={colors.bgInputSm}
            opacity=".13"
            fillRule="evenodd"
          />
        </pattern>
      </defs>
      <use href={shape} stroke={colors.borderCard} strokeWidth="19" />
      <use href={shape} stroke={colors.borderForm} strokeWidth="16" strokeDasharray="10 1.4" />
      <use href={shape} data-detail="fence" stroke={colors.bgInputSm} strokeWidth="7" />
      <use
        href={shape}
        data-detail="grass"
        stroke={colors.baseAway}
        strokeWidth="2"
        fill={`url(#${id}-mow)`}
      />
      <g clipPath={`url(#${id}-inside)`}>
        <use
          href={shape}
          data-detail="track"
          fill="none"
          stroke={colors.fieldDirt}
          strokeWidth={2 * warningTrackWidth}
        />
        <g fill={colors.fieldDirt} data-detail="dirt">
          <path
            d={`M${-lane} ${-lane} L${-corner} ${foul - corner} A${radius} ${radius} 0 0 1 ${corner} ${foul - corner} L${lane} ${-lane} Z`}
          />
          <path
            d={`M${THIRD} L0 0 L${FIRST}`}
            fill="none"
            stroke={colors.fieldDirt}
            strokeWidth={6.4 * foot}
          />
          <path
            d={`M0 ${FIRST[1] + square} l${square} ${-square} l${-square} ${-square} l${-square} ${square} Z`}
            fill={`url(#${id}-mow)`}
            data-detail="grass"
          />
          {BASES.map(([x, z]) => (
            <circle key={x} cx={x} cy={z} r={13 * foot} />
          ))}
          <circle r={13 * foot} />
          <circle data-detail="mound" cy={MOUND_CENTRE_Z} r={MOUND_RADIUS} />
        </g>
        <path
          d={`M${leftPole} L0 0 L${rightPole}`}
          data-detail="lines"
          stroke={colors.baseAway}
          strokeWidth=".72"
          fill="none"
        />
        <use
          href={shape}
          data-detail="fence"
          fill="none"
          stroke={colors.bgInputSm}
          strokeWidth="2"
        />
      </g>
      {dugouts.map((d) => (
        <path
          key={d}
          data-detail="dugout"
          d={d}
          stroke={colors.bgInputSm}
          strokeWidth={DUGOUT.back - DUGOUT.front}
        />
      ))}
      {[leftPole, rightPole].map(([x, z]) => (
        <circle key={x} data-detail="pole" cx={x} cy={z} r="1.5" fill={colors.accentBright} />
      ))}
    </g>
  );
});
