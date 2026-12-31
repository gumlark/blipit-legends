import * as React from "react";

import { Director } from "@blipit/broadcast/classic";
import { leadOff } from "@blipit/broadcast/timeline/stage";
import { openSaved } from "@blipit/engine";
import { useFieldScreen } from "@feat/gameplay/components/Ball/LiveField";
import { bags } from "@feat/gameplay/components/Diamond/markers";
import { throwPitch } from "@feat/gameplay/context/engine";
import { GameContext, type State } from "@feat/gameplay/context/index";
import { theme } from "@shared/theme";
import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it } from "vitest";

import { WATCHING } from "@test/helpers/engine";
import { makeContextValue } from "@test/testHelpers";

import inning8 from "../../../../e2e/fixtures/pr-regression-inning8-save.json";
import { carryOver } from "./carryOver";
import { gameEngine } from "./session";
import type { Session } from "./sessionType";

it("distinguishes the restored runners' live leads from their settled Radio markers", () => {
  const { id, seed, stateSnapshot } = inning8.header;
  const old = stateSnapshot.state as unknown as State;
  const { game, view } = carryOver(old, id, parseInt(seed, 36) >>> 0)!;
  const opened = openSaved(game);
  if (!opened.ok) throw new Error(`Could not restore the eighth inning: ${opened.why}`);
  const session: Session = { running: opened.running, view, closed: [], notes: [] };
  expect(view.baseRunnerIds).toEqual(old.baseRunnerIds);
  const { events } = gameEngine.act(session, throwPitch(WATCHING));
  const director = new Director("realistic");
  director.enqueue(events.map((event, i) => ({ ...event, seq: i + 1 })));
  director.setPaused(true);

  const Field = ({ reduced }: { reduced: boolean }) => {
    const { field } = useFieldScreen(director, true, reduced, "realistic");
    return (
      <ThemeProvider theme={theme}>
        <GameContext.Provider value={makeContextValue(view)}>{field}</GameContext.Provider>
      </ThemeProvider>
    );
  };
  const { rerender } = render(<Field reduced={false} />);
  const runner = (base: number) => {
    const player = old.baseRunnerIds[base];
    const selector = `[data-marker="runner"][data-player-id="${player}"]`;
    return screen.getByTestId("field-view").querySelector(selector)!;
  };
  for (const base of [0, 1] as const) {
    const marker = runner(base);
    const [x, z] = leadOff(base).at;
    expect(marker).toBeVisible();
    expect(marker).not.toHaveAttribute("data-on-base");
    expect(Number(marker.getAttribute("data-x"))).toBeCloseTo(x);
    expect(Number(marker.getAttribute("data-z"))).toBeCloseTo(z);
  }

  rerender(<Field reduced />);
  const name = /Yogi Turner on first, Carlos Jones on second/;
  expect(screen.getByRole("img", { name })).toBeVisible();
  for (const [i, base] of ["first", "second"].entries()) {
    const marker = runner(i);
    expect(marker).toHaveAttribute("data-on-base", base);
    expect(marker).toHaveAttribute("data-x", String(bags[i][0]));
    expect(marker).toHaveAttribute("data-z", String(bags[i][1]));
  }
});
