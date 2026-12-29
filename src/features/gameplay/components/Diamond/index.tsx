import * as React from "react";

import Ball from "@feat/gameplay/components/Ball";
import { ClassicPlay, useClassicPlay } from "@feat/gameplay/components/Ball/useClassicPlay";
import { EngineContext, EngineGameContext } from "@feat/gameplay/context/engine";
import { useAuthoritativeGameContext, useGameContext } from "@feat/gameplay/context/index";

import { FieldGuide } from "./FieldGuide";
import { Park } from "./Park";
import { parkLayout } from "./parkLayout";
import { describeField, Players } from "./Players";

export const Diagram = () => {
  const { event } = useClassicPlay();
  const current = useGameContext();
  const label = React.useMemo(
    () => describeField(event?.before ?? current, !!event),
    [event, current],
  );
  const engine = React.useContext(EngineContext);
  const game = React.useContext(EngineGameContext);
  const plan = React.useMemo(() => (game ? engine?.fieldPlan?.(game) : undefined), [engine, game]);
  const layout = React.useMemo(() => parkLayout(plan), [plan]);
  return (
    <FieldGuide
      state={event?.before ?? current}
      seq={event?.seq}
      playing={!!event}
      deciding={!!current.pendingDecision}
    >
      <svg
        role="img"
        focusable="false"
        aria-label={label}
        viewBox={layout.viewBox.join(" ")}
        data-field-drawing
      >
        <Park layout={layout} />
        <Players />
        <Ball />
      </svg>
    </FieldGuide>
  );
};

const Diamond = () => {
  // A restored game can replace a session before the old play is revealed.
  const game = useAuthoritativeGameContext();
  return (
    <ClassicPlay key={game.gameInstanceId ?? game.teams.join(" at ")}>
      <Diagram />
    </ClassicPlay>
  );
};

export default Diamond;
