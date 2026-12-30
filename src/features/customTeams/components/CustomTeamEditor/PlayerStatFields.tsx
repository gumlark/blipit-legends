import * as React from "react";

import {
  DEFAULT_BATTING_STAMINA,
  DEFAULT_PITCHING_STAMINA,
} from "@feat/customTeams/storage/customTeamSanitizers";
import HelpLink from "@feat/help/components/HelpLink";
import { STATS_HELP } from "@feat/help/helpAddress";
import { estimatedFielding } from "@shared/utils/fielding";

import { Slider, StepperButton } from "./controlStyles";
import type { EditorPlayer, EditorPlayerPatch } from "./editorState";
import { hitterBudgetOf } from "./editorState";
import { HITTER_STAT_CAP, hitterStatTotal, maxFielding } from "./statBudget";
import { FieldHint, IdentityLockHint, LockedBar, StatLabel, StatRow, StatValue } from "./styles";

/** The id of the total, which stands at the top of the page. */
export const POINTS_ID = "player-points";

type Props = {
  player: EditorPlayer;
  /** Main ratings can't change after a player is saved, so they show as plain bars. */
  isExistingPlayer?: boolean;
  onChange: (patch: EditorPlayerPatch) => void;
};

const PlayerStatFields: React.FunctionComponent<Props> = ({
  player,
  isExistingPlayer = false,
  onChange,
}) => {
  const isPitcher = player.role === "pitcher";
  const asPitcher = player.role === "pitcher" ? player : null;
  const asBatter = player.role === "batter" ? player : null;

  const vel = asPitcher?.velocity ?? 0;
  const ctrl = asPitcher?.control ?? 0;
  const mov = asPitcher?.movement ?? 0;
  const hitter = asBatter && hitterBudgetOf(asBatter);

  const isEstimate = player.fielding === undefined;
  const fielding = player.fielding ?? estimatedFielding(player.id);
  const fieldingId = `fielding-${player.id}`;
  const fieldingLimit = hitter && maxFielding(hitter.stats, hitter.given);
  // Locked stats can't be fixed here, but a glove raised too far can.
  const isGloveTooGood =
    hitter !== null &&
    hitter.overCap &&
    (!isExistingPlayer || hitter.stats.fielding > hitter.given);
  const losesGivenGlove =
    hitter !== null &&
    fieldingLimit === hitter.given &&
    hitter.stats.fielding < hitter.given &&
    hitterStatTotal({ ...hitter.stats, fielding: hitter.given }) > HITTER_STAT_CAP;
  const limitId = `fielding-limit-${player.id}`;

  // Core stats are locked once a player is saved. Stamina and fielding stay editable.
  const renderRow = (
    label: string,
    val: number,
    htmlFor: string,
    toPatch: (n: number) => EditorPlayerPatch,
    locked: boolean,
  ) => {
    if (locked)
      return (
        <StatRow key={`stat-${htmlFor}`} data-testid={`locked-${label.toLowerCase()}`}>
          <StatLabel as="span">{label}</StatLabel>
          <LockedBar aria-hidden="true" $value={val} />
          <StatValue>{val}</StatValue>
        </StatRow>
      );
    const by = (amount: 1 | -1) => () =>
      onChange(toPatch(Math.max(0, Math.min(100, val + amount))));
    return (
      <StatRow key={`stat-${htmlFor}`}>
        <StatLabel htmlFor={htmlFor}>{label}</StatLabel>
        <StepperButton type="button" aria-label={`${label} down`} onClick={by(-1)}>
          −
        </StepperButton>
        <Slider
          id={htmlFor}
          type="range"
          min={0}
          max={100}
          value={val}
          aria-describedby={
            htmlFor === fieldingId && !isPitcher ? `${POINTS_ID} ${limitId}` : undefined
          }
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            onChange(toPatch(Number(e.target.value)))
          }
        />
        <StepperButton type="button" aria-label={`${label} up`} onClick={by(1)}>
          +
        </StepperButton>
        <StatValue>{val}</StatValue>
      </StatRow>
    );
  };

  const statRow = (
    label: string,
    val: number,
    htmlFor: string,
    toPatch: (n: number) => EditorPlayerPatch,
  ) => renderRow(label, val, htmlFor, toPatch, isExistingPlayer);

  const stamina =
    player.stamina ?? (isPitcher ? DEFAULT_PITCHING_STAMINA : DEFAULT_BATTING_STAMINA);
  const staminaId = `${isPitcher ? "pitching" : "batting"}-stamina-${player.id}`;
  const staminaRow = renderRow("Stamina", stamina, staminaId, (n) => ({ stamina: n }), false);
  const fieldingRow = renderRow("Fielding", fielding, fieldingId, (n) => ({ fielding: n }), false);
  const fieldingHint = (
    <FieldHint>
      {isEstimate && "Fielding is estimated for this player. Move the slider to change it. "}
      {isPitcher
        ? "Fielding uses none of a pitcher's points. A better glove covers more ground and makes fewer errors."
        : "2 points of fielding use 1. It matters most at shortstop, third and second, and not at all for a DH."}
      {isGloveTooGood && fieldingLimit !== null && (
        <strong id={limitId}> Fielding can go up to {fieldingLimit}.</strong>
      )}
      {losesGivenGlove &&
        ` They started with ${hitter.given}. Once you save a lower number, you can't go back to it.`}
    </FieldHint>
  );

  return (
    <>
      {isPitcher ? (
        <>
          {statRow("Velocity", vel, `velocity-${player.id}`, (n) => ({ velocity: n }))}
          {statRow("Control", ctrl, `control-${player.id}`, (n) => ({ control: n }))}
          {statRow("Movement", mov, `movement-${player.id}`, (n) => ({ movement: n }))}
        </>
      ) : (
        <>
          {statRow("Contact", asBatter?.contact ?? 0, `contact-${player.id}`, (n) => ({
            contact: n,
          }))}
          {statRow("Power", asBatter?.power ?? 0, `power-${player.id}`, (n) => ({ power: n }))}
          {statRow("Speed", asBatter?.speed ?? 0, `speed-${player.id}`, (n) => ({ speed: n }))}
        </>
      )}
      {fieldingRow}
      {staminaRow}
      <IdentityLockHint>
        {isExistingPlayer
          ? "Main ratings are locked. Stamina and fielding can still change."
          : "Once you save the team, main ratings are locked. Stamina and fielding can still change."}
      </IdentityLockHint>
      {fieldingHint}
      <FieldHint>
        <HelpLink href={STATS_HELP}>What each stat does</HelpLink>
      </FieldHint>
    </>
  );
};

export default PlayerStatFields;
