import * as React from "react";

import StrategyChoices from "@feat/gameplay/components/StrategyPicker/StrategyChoices";
import type { PinchHitterCandidate } from "@feat/gameplay/context/index";

import { ActionButton, CandidateSelect, Odds, Prompt, SkipButton } from "./styles";

type Props = {
  candidates: PinchHitterCandidate[];
  teamIdx: 0 | 1;
  lineupIdx: number;
  pitcherHandedness?: "R" | "L";
  currentBatterName?: string;
  currentBatterContactMod?: number;
  currentBatterPowerMod?: number;
  currentBatterMatchupDeltaPct?: number;
  currentBatterPlateAppearances?: number;
  currentBatterFatigueContactPenalty?: number;
  currentBatterFatiguePowerPenalty?: number;
  onSkip: () => void;
  onDispatch: (action: { type: string; payload?: unknown }) => void;
};

const signed = (value: number) => `${value >= 0 ? "+" : ""}${value}`;

type Hitter = {
  contact?: number;
  power?: number;
  matchup?: number;
  timesUp?: number;
  lostContact?: number;
  lostPower?: number;
};

/** Such as "contact +3, power -2, matchup -5%, 4 times up, tired (contact -1)". */
const describeHitter = (hitter: Hitter): string => {
  const { contact, power, matchup, timesUp = 0, lostContact = 0, lostPower = 0 } = hitter;
  const lost = [
    ...(lostContact > 0 ? [`contact -${lostContact}`] : []),
    ...(lostPower > 0 ? [`power -${lostPower}`] : []),
  ];
  return [
    ...(contact === undefined ? [] : [`contact ${signed(contact)}`]),
    ...(power === undefined ? [] : [`power ${signed(power)}`]),
    ...(matchup === undefined ? [] : [`matchup ${signed(matchup)}%`]),
    ...(timesUp > 0 ? [`${timesUp} ${timesUp === 1 ? "time" : "times"} up`] : []),
    ...(lost.length > 0 ? [`tired (${lost.join(", ")})`] : []),
  ].join(", ");
};

const describeCandidate = (c: PinchHitterCandidate): string =>
  describeHitter({
    contact: c.effectiveContactMod ?? c.contactMod,
    power: c.effectivePowerMod ?? c.powerMod,
    matchup: c.matchupDeltaPct,
    timesUp: c.plateAppearances,
    lostContact: c.fatigueContactPenalty,
    lostPower: c.fatiguePowerPenalty,
  });

const PinchHitterDecisionButtons: React.FunctionComponent<Props> = ({
  candidates,
  teamIdx,
  lineupIdx,
  pitcherHandedness,
  currentBatterName,
  currentBatterContactMod,
  currentBatterPowerMod,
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

  const batter = describeHitter({
    contact: currentBatterContactMod,
    power: currentBatterPowerMod,
    matchup: currentBatterMatchupDeltaPct,
    timesUp: currentBatterPlateAppearances,
    lostContact: currentBatterFatigueContactPenalty,
    lostPower: currentBatterFatiguePowerPenalty,
  });

  return (
    <>
      <Prompt>
        Send up a pinch hitter
        {pitcherHandedness && ` against a ${pitcherHandedness === "R" ? "right" : "left"}-hander`}:
      </Prompt>
      {batter && (
        <Odds>
          Batting now{currentBatterName && `, ${currentBatterName}`}: {batter}
        </Odds>
      )}
      {/* A narrow list shows only the start of the chosen line. */}
      <Odds>Your pick: {describeCandidate(selected)}</Odds>
      <CandidateSelect
        value={selectedCandidateId}
        onChange={(e) => setSelectedCandidateId(e.target.value)}
        aria-label="Select pinch hitter"
        data-testid="pinch-hitter-select"
      >
        {candidates.map((c) => (
          <option key={c.id} value={c.id}>
            {`${c.name}${c.position ? ` (${c.position})` : ""}: ${describeCandidate(c)}`}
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
