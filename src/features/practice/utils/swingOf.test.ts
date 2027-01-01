import { milesPerHour } from "@feat/gameplay/engineAdapter/play";
import { expect, it } from "vitest";

import type { Outcome } from "./battingRound";
import { swingOf } from "./swingOf";

interface Hit {
  angle?: number;
  feet?: number;
  outcome?: string;
  result?: string;
  touched?: boolean;
  stopped?: Outcome["stopped"];
  speed?: number;
}
const told = ({ angle = 15, speed = 40, feet, outcome = "in_play", ...rest }: Hit) => {
  const { result = null, touched = true, stopped = null } = rest;
  const event = { outcome, result, recorded: { launch: { angle, speed, spray: 0 } } };
  const settled = { ...{ event, touched, stopped }, off: 0, loft: 0 } as unknown as Outcome;
  return swingOf(settled, feet === undefined ? null : { t: 3, at: [0, 0, 0], feet }, {
    faster: true,
    isLongest: false,
  });
};

it.each([
  ["miss", { outcome: "swinging_strike", touched: false }],
  ["foul", { outcome: "foul", angle: 60 }],
  ["grounder", { angle: 3.9, feet: 60 }],
  ["hit", { angle: 4, feet: 150 }],
  ["hit", { angle: 49, feet: 360 }],
  ["popUp", { angle: 50, feet: 90 }],
  ["homer", { angle: 30, feet: 410, result: "homerun" }],
  ["other", { angle: 30, feet: 149 }],
  ["hit", { angle: 12, feet: 120, speed: 44.8 }],
  ["grounder", { angle: 3, feet: 40, speed: 48 }],
  ["other", { angle: 15, stopped: "screen" }],
  ["other", { angle: 60, outcome: "foul", stopped: "cage" }],
] as const)("tells Walt of a %s: %o", (came, hit) => {
  expect(told(hit)).toEqual({
    came,
    feet: "feet" in hit ? hit.feet : null,
    mph: "touched" in hit ? null : milesPerHour("speed" in hit ? hit.speed : 40),
    faster: true,
    isLongest: false,
  });
});
