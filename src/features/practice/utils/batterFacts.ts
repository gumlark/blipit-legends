import { throwingHand } from "@blipit/broadcast/timeline/cast";
import { parseLook, type PlayerLook } from "@blipit/league";
import { positionName } from "@feat/customTeams/components/CustomTeamEditor/playerConstants";

import type { TeamPlayer } from "@storage/types";

const BATS = { R: "Bats right", L: "Bats left", S: "Bats both ways" } as const;
const CM_PER_INCH = 2.54;

const inFeet = (cm: number): string => {
  const inches = Math.round(cm / CM_PER_INCH);
  return `${Math.floor(inches / 12)}'${inches % 12}"`;
};

interface Facts {
  /** Saved with the player. Whoever has none yet gets a body when their team is next saved. */
  look?: PlayerLook;
  /** Position and the side they bat from. */
  short: string;
  /** Position, sides and height in one line. */
  about: string;
  /** Only what makes a difference at the plate. */
  ratings: [what: string, value: number][];
}

/** What tells one batter from another. */
export const factsOf = (batter: TeamPlayer): Facts => {
  const { position, handedness, batting } = batter;
  const look = parseLook(batter.look);
  const throws =
    throwingHand(handedness, batter.role === "batter" ? batter.throwingHand : undefined) === "L"
      ? "left"
      : "right";
  const short = `${positionName(position) || position}, ${BATS[handedness].toLowerCase()}`;
  return {
    look,
    short,
    about: [short, `throws ${throws}`, ...(look ? [inFeet(look.height)] : [])].join(", "),
    ratings: batting
      ? [
          ["Contact", batting.contact],
          ["Power", batting.power],
        ]
      : [],
  };
};
