import * as React from "react";

import type { DecisionType, Strategy } from "@feat/gameplay/context/index";
import Icon from "@shared/components/Icon";

import PinchHitterDecisionButtons from "./PinchHitterDecisionButtons";
import { ActionButton, Odds, Prompt, SkipButton } from "./styles";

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
          <ActionButton onClick={() => onDispatch({ type: "bunt_attempt", payload: { strategy } })}>
            Yes, bunt!
          </ActionButton>
          <SkipButton onClick={onSkip}>Skip</SkipButton>
        </>
      );
    case "count30":
      return (
        <>
          <Prompt>Count is 3-0. Take or swing?</Prompt>
          <ActionButton
            onClick={() => onDispatch({ type: "set_one_pitch_modifier", payload: "take" })}
          >
            Take (walk odds ↑)
          </ActionButton>
          <ActionButton
            onClick={() => onDispatch({ type: "set_one_pitch_modifier", payload: "swing" })}
          >
            Swing away
          </ActionButton>
          <SkipButton onClick={onSkip}>Skip</SkipButton>
        </>
      );
    case "count02":
      return (
        <>
          <Prompt>Two strikes (0-2). Try a shorter swing for better contact?</Prompt>
          <ActionButton
            onClick={() => onDispatch({ type: "set_one_pitch_modifier", payload: "protect" })}
          >
            Short swing
          </ActionButton>
          <ActionButton
            onClick={() => onDispatch({ type: "set_one_pitch_modifier", payload: "normal" })}
          >
            Normal swing
          </ActionButton>
          <SkipButton onClick={onSkip}>Skip</SkipButton>
        </>
      );
    case "ibb":
      return (
        <>
          <Prompt>Issue an intentional walk?</Prompt>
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
          currentBatterName={pendingDecision.currentBatterName}
          currentBatterContactMod={pendingDecision.currentBatterContactMod}
          currentBatterPowerMod={pendingDecision.currentBatterPowerMod}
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
