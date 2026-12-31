import * as React from "react";

import DecisionPanel from "@feat/gameplay/components/DecisionPanel";
import type { ManagerNotificationData } from "@feat/gameplay/components/DecisionPanel/notificationHelpers";
import ManagerDecisionValuesPanel from "@feat/gameplay/components/GameControls/ManagerDecisionValuesPanel";
import ManagerModeControls from "@feat/gameplay/components/GameControls/ManagerModeControls";
import { type ContextValue, type DecisionType, GameContext } from "@feat/gameplay/context/index";
import { DEFAULT_MANAGER_DECISION_VALUES } from "@feat/gameplay/context/managerDecisionValues";
import { theme } from "@shared/theme";
import { act, fireEvent, render, within } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import { makeEngineTeams, startEngineGame } from "@test/helpers/engine";

import { DecisionDock, ManagerPanel } from ".";

vi.mock("@shared/hooks/useTeamWithRoster", () => ({ useTeamWithRoster: () => null }));
vi.mock("@feat/gameplay/utils/announce", () => ({ playDecisionChime: vi.fn() }));

type Question = Extract<
  DecisionType["kind"],
  "steal" | "bunt" | "count30" | "count02" | "ibb" | "pinch_hitter"
>;
const answers = [
  ["steal", "Skip", false],
  ["bunt", "Skip", false],
  ["count30", "Skip", false],
  ["count30", "Green light", false],
  ["count02", "Skip", false],
  ["count02", "Normal swing", false],
  ["ibb", "Skip", false],
  ["pinch_hitter", "Skip", false],
  ["pinch_hitter", "Skip", true],
  ["pinch_hitter", "Balanced", true],
  ["pinch_hitter", "Aggressive", true],
  ["pinch_hitter", "Patient", true],
  ["pinch_hitter", "Power", true],
] satisfies [Question, string, boolean][];

/** One answer per question still runs in a browser. Compare the other buttons here, with two
 * independent engine sessions at the same pitch. The dock is the part of 3D that handles the reply. */
const prepare = (kind: Question, empty: boolean) => {
  const teams = makeEngineTeams();
  for (const player of teams.playerOverrides.flatMap(Object.values)) player.speedMod = 20;
  const game = startEngineGame(1, teams);
  game.pitch();
  game.arrange((now) => {
    Object.assign(now, { inning: 1, batting: 0, outs: 0, balls: 0, strikes: 0, asked: ["met"] });
    now.bases = [null, null, null];
    const runner = { id: "A9", pitcher: "H-arm1", earned: true };
    if (kind === "steal") now.bases[0] = runner;
    if (kind === "count30") now.balls = 3;
    if (kind === "count02") now.strikes = 2;
    if (kind === "bunt" || kind === "ibb" || kind === "pinch_hitter") {
      now.inning = 8;
      now.score = [2, 3];
      now.bases[1] = runner;
      now.outs = kind === "ibb" ? 2 : kind === "bunt" ? 0 : 1;
    }
    if (empty) now.teams[0].bench = [];
  });
  const managedTeam = kind === "ibb" ? 1 : 0;
  const choices = {
    managerMode: true,
    managedTeam,
    decisionValues: {
      ...DEFAULT_MANAGER_DECISION_VALUES,
      stealMinOfferPct: 65,
      stealEnabled: kind === "steal",
      pinchHitterEnabled: kind === "pinch_hitter",
    },
  } as const;
  const state = game.pitch(choices);
  expect(state.pendingDecision?.kind).toBe(kind);
  if (state.pendingDecision?.kind === "pinch_hitter")
    expect(state.pendingDecision.candidates.length === 0).toBe(empty);
  const dispatch = vi.fn<ContextValue["dispatch"]>((action) => {
    game.send(action);
  });
  const controls: React.ComponentProps<typeof DecisionDock>["controls"] = {
    managerMode: true,
    strategy: "balanced",
    managedTeam,
    teams: state.teams,
    notifPermission: "granted",
    gameStarted: true,
    onManagerModeChange: vi.fn(),
    onStrategyChange: vi.fn(),
    onManagedTeamChange: vi.fn(),
    onRequestNotifPermission: vi.fn(),
  };
  const value: ContextValue = {
    ...state,
    dispatch,
    dispatchLog: vi.fn(),
    log: [...game.log].reverse(),
  };
  return { game, dispatch, choices, controls, value };
};

const openDecision = (kind: Question, empty: boolean, broadcast: boolean) => {
  const { game, dispatch, choices, controls, value } = prepare(kind, empty);
  const view = render(
    <ThemeProvider theme={theme}>
      <GameContext.Provider value={value}>
        {broadcast ? (
          <DecisionDock
            controls={controls}
            countdownPaused={false}
            yields={false}
            overlayRef={React.createRef<HTMLElement>()}
          />
        ) : (
          <DecisionPanel strategy="balanced" />
        )}
      </GameContext.Provider>
    </ThemeProvider>,
  );
  return { view, game, dispatch, choices };
};
const play = (kind: Question, answer: string, empty: boolean, broadcast: boolean) => {
  const { view, game, dispatch, choices } = openDecision(kind, empty, broadcast);
  const panel = view.getByTestId("manager-decision-panel");
  const asked = panel.textContent;
  const buttons = within(panel)
    .getAllByRole("button")
    .map((button) => button.textContent);
  const first = game.log.length;
  fireEvent.click(within(panel).getByRole("button", { name: new RegExp("^" + answer, "i") }));
  view.unmount();
  const action =
    answer === "Skip"
      ? { type: "skip_decision" }
      : empty
        ? { type: "set_pinch_hitter_strategy", payload: answer.toLowerCase() }
        : { type: "set_one_pitch_modifier", payload: kind === "count30" ? "swing" : "normal" };
  expect(dispatch.mock.calls).toEqual([[action]]);
  expect(game.view().pendingDecision).toBeNull();
  if (empty && answer !== "Skip")
    expect(game.log[first]).toContain(answer.toLowerCase() + " strategy");
  const prompts: DecisionType[] = [];
  for (let n = 0; n < 100 && game.log.length < first + 8; n++) {
    const { pendingDecision } = game.pitch(choices);
    if (pendingDecision) {
      prompts.push(pendingDecision);
      game.send({ type: "skip_decision" });
    }
  }
  const lines = game.log.slice(first, first + 8);
  expect(lines).toHaveLength(8);
  return { asked, buttons, lines, prompts, decisions: game.view().decisionLog };
};

it.each(answers)("answers %s with %s in both views (empty bench %s)", (kind, answer, empty) => {
  expect(play(kind, answer, empty, true)).toEqual(play(kind, answer, empty, false));
});

it("offers the same substitution and tuning controls as Classic", () => {
  const list = (broadcast: boolean) => {
    const { value, controls } = prepare("bunt", false);
    const tuning: React.ComponentProps<typeof ManagerDecisionValuesPanel> = {
      values: DEFAULT_MANAGER_DECISION_VALUES,
      onChange: vi.fn(),
      onReset: vi.fn(),
    };
    const page = render(
      <ThemeProvider theme={theme}>
        <GameContext.Provider value={value}>
          {broadcast ? (
            <ManagerPanel manager={{ controls, tuning }} />
          ) : (
            <>
              <ManagerModeControls {...controls} />
              <ManagerDecisionValuesPanel {...tuning} />
            </>
          )}
        </GameContext.Provider>
      </ThemeProvider>,
    );
    fireEvent.click(page.getByRole("button", { name: "Substitution" }));
    fireEvent.click(page.getByTestId("manager-decision-tuning-toggle"));
    const toggle = page.getByTestId("manager-mode-toggle");
    const items = Array.from(
      page.container.querySelectorAll("input, select, button, [data-testid]"),
    );
    const result = items
      .slice(items.indexOf(toggle))
      .map((el) => [
        el.tagName,
        el.getAttribute("data-testid"),
        el.getAttribute("aria-label"),
        el.matches("button,select") ? el.textContent : "",
      ]);
    page.unmount();
    return result;
  };
  const classic = list(false);
  expect(classic.length).toBeGreaterThan(20);
  expect(list(true)).toEqual(classic);
});

it("ignores a stale steal alert and answers the current one from the broadcast dock", async () => {
  const original = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");
  const sent = vi
    .fn<
      (title: string, options: { body: string; data: ManagerNotificationData }) => Promise<void>
    >()
    .mockResolvedValue(undefined);
  const worker = Object.assign(new EventTarget(), {
    ready: Promise.resolve({ showNotification: sent }),
  });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: worker });
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  vi.stubGlobal("Notification", { permission: "granted" } satisfies Pick<
    typeof Notification,
    "permission"
  >);
  try {
    const { view, game, dispatch } = openDecision("steal", false, true);
    hidden.mockReturnValue(true);
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(sent).toHaveBeenCalledOnce();
    const { body, data } = sent.mock.calls[0][1];
    expect(body).toMatch(/Steal from 1st base\? \(\d+% success\)/);
    const tap = (pitchKey: number) =>
      worker.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "NOTIFICATION_ACTION",
            action: "steal",
            payload: data.decision,
            gameInstanceId: data.gameInstanceId,
            pitchKey,
          },
        }),
      );
    tap(data.pitchKey - 1);
    expect(dispatch).not.toHaveBeenCalled();
    expect(game.view().pendingDecision?.kind).toBe("steal");
    const first = game.log.length;
    tap(data.pitchKey);
    expect(game.view().pendingDecision).toBeNull();
    expect(dispatch).toHaveBeenCalledOnce();
    expect(game.log[first]).toMatch(/steal/i);
    view.unmount();
  } finally {
    hidden.mockRestore();
    vi.unstubAllGlobals();
    if (original) Object.defineProperty(navigator, "serviceWorker", original);
    else Reflect.deleteProperty(navigator, "serviceWorker");
  }
});
