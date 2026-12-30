import * as React from "react";

import { useGameContext } from "@feat/gameplay/context/index";
import type { GameUmpires } from "@feat/gameplay/umpires/types";

import { CrewFold, List, Person, Spot } from "./styles";

const SPOTS: { spot: keyof GameUmpires; label: string }[] = [
  { spot: "plate", label: "Plate" },
  { spot: "first", label: "First" },
  { spot: "second", label: "Second" },
  { spot: "third", label: "Third" },
];

/**
 * Who is umpiring this game. Shows names only: `missRate` and `zone` don't affect play yet,
 * so describing them would mislead. Renders nothing for games saved before umpires existed.
 */
const UmpireCrew: React.FunctionComponent = () => {
  const { umpires } = useGameContext();
  if (!umpires) return null;

  return (
    <CrewFold label="Umpires" data-testid="umpire-crew">
      <List>
        {SPOTS.map(({ spot, label }) => (
          <React.Fragment key={spot}>
            <Spot>{label}</Spot>
            <Person data-testid={`${spot}-umpire`}>{umpires[spot].name}</Person>
          </React.Fragment>
        ))}
      </List>
    </CrewFold>
  );
};

export default UmpireCrew;
