import * as React from "react";

import StrategyChoices from "@feat/gameplay/components/StrategyPicker/StrategyChoices";
import type { PinchHitterCandidate } from "@feat/gameplay/context/index";

import { ActionButton, CandidateSelect, Odds, Prompt, SkipButton } from "./styles";

type Props = {
  candidates: PinchHitterCandidate[];
  teamIdx: 0 | 1;
  lineupIdx: number;
  pitcherHandedness?: "R" | "L";
  currentBatterMatchupDeltaPct?: number;
  currentBatterPlateAppearances?: number;
  currentBatterFatigueContactPenalty?: number;
  currentBatterFatiguePowerPenalty?: number;
  onSkip: () => void;
  onDispatch: (action: { type: string; payload?: unknown }) => void;
};

const signed = (value: number) => `${value >= 0 ? "+" : ""}${value}`;

const candidateLabel = (c: PinchHitterCandidate): string => {
  const contact = signed(c.effectiveContactMod ?? c.contactMod);
  const power = signed(c.effectivePowerMod ?? c.powerMod);
  return `${c.name}${c.position ? ` (${c.position})` : ""}: contact ${contact}, power ${power}`;
};

type HitterToday = {
  matchup?: number;
  timesUp?: number;
  lostContact?: number;
  lostPower?: number;
};

/** Such as "matchup +8%, 2 times up, tired (contact -1)". */
const hitterToday = ({ matchup, timesUp = 0, lostContact = 0, lostPower = 0 }: HitterToday) => {
  const lost = [
    ...(lostContact > 0 ? [`contact -${lostContact}`] : []),
    ...(lostPower > 0 ? [`power -${lostPower}`] : []),
  ];
  return [
    ...(matchup === undefined ? [] : [`matchup ${signed(matchup)}%`]),
    timesUp === 0 ? "hasn't batted yet" : `${timesUp} ${timesUp === 1 ? "time" : "times"} up`,
    ...(lost.length > 0 ? [`tired (${lost.join(", ")})`] : []),
  ].join(", ");
};

const PinchHitterDecisionButtons: React.FunctionComponent<Props> = ({
  candidates,
  teamIdx,
  lineupIdx,
  pitcherHandedness,
  currentBatterMatchupDeltaPct,
  currentBatterPlateAppearances,
  currentBatterFatigueContactPenalty,
  currentBatterFatiguePowerPenalty,
  onSkip,
  onDispatch,
}) => {
  const [selectedCandidateId, setSelectedCandidateId] = React.useState<string>(() =>
    candidates.length > 0 ? candidates[0].id : "",
  );

  React.useEffect(() => {
    // Keep the user's pick when a substitution elsewhere only shortens the list.
    setSelectedCandidateId((prev) =>
      candidates.some((c) => c.id === prev) ? prev : (candidates[0]?.id ?? ""),
    );
  }, [candidates, teamIdx, lineupIdx]);

  if (candidates.length === 0) {
    return (
      <>
        <Prompt>Nobody is left on the bench. Pick a batting style:</Prompt>
        <SkipButton onClick={onSkip}>Skip</SkipButton>
        <StrategyChoices
          label="Batting style"
          onChoose={(payload) => onDispatch({ type: "set_pinch_hitter_strategy", payload })}
        />
      </>
    );
  }

  const handleConfirm = () => {
    if (!selectedCandidateId) return;
    onDispatch({
      type: "make_substitution",
      payload: { teamIdx, kind: "batter", lineupIdx, benchPlayerId: selectedCandidateId },
    });
    onDispatch({ type: "set_pinch_hitter_strategy", payload: "contact" });
  };

  const selected = candidates.find((c) => c.id === selectedCandidateId) ?? candidates[0];

  return (
    <>
      <Prompt>
        Send up a pinch hitter
        {pitcherHandedness && ` against a ${pitcherHandedness === "R" ? "right" : "left"}-hander`}:
      </Prompt>
      <Odds>
        Batting now:{" "}
        {hitterToday({
          matchup: currentBatterMatchupDeltaPct,
          timesUp: currentBatterPlateAppearances,
          lostContact: currentBatterFatigueContactPenalty,
          lostPower: currentBatterFatiguePowerPenalty,
        })}
      </Odds>
      <Odds>
        Your pick:{" "}
        {hitterToday({
          matchup: selected.matchupDeltaPct,
          timesUp: selected.plateAppearances,
          lostContact: selected.fatigueContactPenalty,
          lostPower: selected.fatiguePowerPenalty,
        })}
      </Odds>
      <CandidateSelect
        value={selectedCandidateId}
        onChange={(e) => setSelectedCandidateId(e.target.value)}
        aria-label="Select pinch hitter"
        data-testid="pinch-hitter-select"
      >
        {candidates.map((c) => (
          <option key={c.id} value={c.id}>
            {candidateLabel(c)}
          </option>
        ))}
      </CandidateSelect>
      <ActionButton onClick={handleConfirm} disabled={!selectedCandidateId}>
        Send up pinch hitter
      </ActionButton>
      <SkipButton onClick={onSkip}>Skip</SkipButton>
    </>
  );
};

export default PinchHitterDecisionButtons;
