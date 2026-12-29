import * as React from "react";

import type { DecisionType, Strategy } from "@feat/gameplay/context/index";
import Icon from "@shared/components/Icon";

import DescribedChoices, { type DescribedChoice } from "./DescribedChoices";
import PinchHitterDecisionButtons from "./PinchHitterDecisionButtons";
import { ActionButton, Odds, Prompt, SkipButton } from "./styles";

const THREE_BALLS: readonly DescribedChoice<"take" | "swing">[] = [
  {
    value: "take",
    name: "Take the pitch",
    effect: "He won't swing. One more ball and he walks to first base.",
  },
  {
    value: "swing",
    name: "Green light",
    effect: "He may swing, but only if he likes the pitch.",
  },
];

const TWO_STRIKES: readonly DescribedChoice<"protect" | "normal">[] = [
  {
    value: "protect",
    name: "Short swing",
    effect: "It's easier to hit the ball, but not as far.",
  },
  { value: "normal", name: "Normal swing", effect: "He swings the way he always does." },
];

type Props = {
  pendingDecision: DecisionType;
  strategy: Strategy;
  onSkip: () => void;
  onDispatch: (action: { type: string; payload?: unknown }) => void;
};

const DecisionButtons: React.FunctionComponent<Props> = ({
  pendingDecision,
  strategy,
  onSkip,
  onDispatch,
}) => {
  switch (pendingDecision.kind) {
    case "steal": {
      const { base, successPct } = pendingDecision;
      return (
        <>
          <Prompt>Steal attempt from {base === 0 ? "1st" : "2nd"} base?</Prompt>
          <Odds>Est. success: {successPct}%</Odds>
          <ActionButton
            onClick={() => onDispatch({ type: "steal_attempt", payload: { base, successPct } })}
          >
            Yes, steal!
          </ActionButton>
          <SkipButton onClick={onSkip}>Skip</SkipButton>
        </>
      );
    }
    case "bunt":
      return (
        <>
          <Prompt>Sacrifice bunt?</Prompt>
          <Odds>He taps the ball softly. He is usually out, but the runners move up a base.</Odds>
          <ActionButton onClick={() => onDispatch({ type: "bunt_attempt", payload: { strategy } })}>
            Yes, bunt!
          </ActionButton>
          <SkipButton onClick={onSkip}>Skip</SkipButton>
        </>
      );
    case "count30":
      return (
        <>
          <Prompt>Three balls, no strikes (3-0). What should the batter do?</Prompt>
          <SkipButton onClick={onSkip}>Skip</SkipButton>
          <DescribedChoices
            label="Sign for the batter"
            choices={THREE_BALLS}
            onChoose={(payload) => onDispatch({ type: "set_one_pitch_modifier", payload })}
          />
        </>
      );
    case "count02":
      return (
        <>
          <Prompt>Two strikes (0-2). Try a shorter swing for better contact?</Prompt>
          <SkipButton onClick={onSkip}>Skip</SkipButton>
          <DescribedChoices
            label="Sign for the batter"
            choices={TWO_STRIKES}
            onChoose={(payload) => onDispatch({ type: "set_one_pitch_modifier", payload })}
          />
        </>
      );
    case "ibb":
      return (
        <>
          <Prompt>Issue an intentional walk?</Prompt>
          <Odds>The batter goes to first base without a pitch.</Odds>
          <ActionButton onClick={() => onDispatch({ type: "intentional_walk" })}>
            Yes, walk them
          </ActionButton>
          <SkipButton onClick={onSkip}>Skip</SkipButton>
        </>
      );
    case "ibb_or_steal": {
      const { base, successPct } = pendingDecision;
      return (
        <>
          <Prompt>Intentional walk or steal?</Prompt>
          <Odds>Steal success: {successPct}%</Odds>
          <ActionButton onClick={() => onDispatch({ type: "intentional_walk" })}>
            <Icon name="walk" /> Intentional Walk
          </ActionButton>
          <ActionButton
            onClick={() => onDispatch({ type: "steal_attempt", payload: { base, successPct } })}
          >
            <Icon name="steal" /> Steal! ({successPct}%)
          </ActionButton>
          <SkipButton onClick={onSkip}>
            <Icon name="skip" /> Skip
          </SkipButton>
        </>
      );
    }
    case "pinch_hitter":
      return (
        <PinchHitterDecisionButtons
          key={`${pendingDecision.teamIdx}-${pendingDecision.lineupIdx}`}
          candidates={pendingDecision.candidates}
          teamIdx={pendingDecision.teamIdx}
          lineupIdx={pendingDecision.lineupIdx}
          pitcherHandedness={pendingDecision.pitcherHandedness}
          currentBatterMatchupDeltaPct={pendingDecision.currentBatterMatchupDeltaPct}
          currentBatterPlateAppearances={pendingDecision.currentBatterPlateAppearances}
          currentBatterFatigueContactPenalty={pendingDecision.currentBatterFatigueContactPenalty}
          currentBatterFatiguePowerPenalty={pendingDecision.currentBatterFatiguePowerPenalty}
          onSkip={onSkip}
          onDispatch={onDispatch}
        />
      );
    default:
      return null;
  }
};

export default DecisionButtons;
