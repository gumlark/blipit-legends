import * as React from "react";

import Ball from "@feat/gameplay/components/Ball";
import { ClassicPlay, useClassicPlay } from "@feat/gameplay/components/Ball/useClassicPlay";
import { EngineContext, EngineGameContext } from "@feat/gameplay/context/engine";
import { useGameContext } from "@feat/gameplay/context/index";

import { Park } from "./Park";
import { parkLayout } from "./parkLayout";
import { describeField, Players } from "./Players";
import { FieldWrapper } from "./styles";

const Diagram = () => {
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
    <svg role="img" focusable="false" aria-label={label} viewBox={layout.viewBox.join(" ")}>
      <Park layout={layout} />

      <Players />
      <Ball />
    </svg>
  );
};

const Diamond = () => (
  <FieldWrapper data-testid="field-view">
    <ClassicPlay>
      <Diagram />
    </ClassicPlay>
  </FieldWrapper>
);

export default Diamond;
