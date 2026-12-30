import { panelSurface } from "@blipit/broadcast/components/shared.styles";
export { RangeInput, VolumeIcon, VolumeRow } from "@gumlark/blipit-components/game/Volume/styles";
import { mq } from "@shared/utils/mediaQueries";
import styled, { css } from "styled-components";

export const Controls = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing.s10};
  align-items: center;
  padding: ${({ theme }) => theme.spacing.sm} 0;

  ${mq.mobile} {
    gap: ${({ theme }) => theme.spacing.s6};
    padding: ${({ theme }) => theme.spacing.xs} 0;
  }
`;

export const SavedNote = styled.span`
  color: ${({ theme }) => theme.colors.textMuted};
  font-size: ${({ theme }) => theme.fontSizes.sm};
`;

type ButtonVariant = "default" | "new" | "saves" | "home";

const variantStyles: Record<ButtonVariant, ReturnType<typeof css>> = {
  default: css`
    background: ${({ theme }) => theme.colors.accentPrimary};
    color: ${({ theme }) => theme.colors.btnPrimaryText};
    border: none;
  `,
  new: css`
    background: ${({ theme }) => theme.colors.btnActionBg};
    color: ${({ theme }) => theme.colors.bgVoid};
    border: none;
    font-weight: bold;
  `,
  saves: css`
    background: ${({ theme }) => theme.colors.btnPrimaryBg};
    color: ${({ theme }) => theme.colors.accentPrimary};
    border: 1px solid ${({ theme }) => theme.colors.borderAccent};
    &:hover {
      background: ${({ theme }) => theme.colors.btnPrimaryBgHover};
    }
  `,
  home: css`
    background: transparent;
    color: ${({ theme }) => theme.colors.textMuted};
    border: 1px solid ${({ theme }) => theme.colors.borderMid};
    &:hover {
      background: ${({ theme }) => theme.colors.bgDropdown};
      border-color: ${({ theme }) => theme.colors.textDimmer};
      color: ${({ theme }) => theme.colors.textDropdown};
    }
  `,
};

export const Button = styled.button<{ $variant?: ButtonVariant }>`
  padding: ${({ theme }) => theme.spacing.md} ${({ theme }) => theme.spacing.s18};
  border-radius: ${({ theme }) => theme.radii.pill};
  cursor: pointer;
  font-family: inherit;
  font-size: ${({ theme }) => theme.fontSizes.md};
  ${({ $variant = "default" }) => variantStyles[$variant]}

  ${mq.desktop} {
    font-size: ${({ theme }) => theme.fontSizes.lg};
  }

  ${mq.mobile} {
    padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.md};
    font-size: ${({ theme }) => theme.fontSizes.base};
  }
`;

// Broadcast sizes its own controls in ManagerScope. Keep Classic just as easy to tap.
const classicTouchTargets = css`
  ${mq.mobile}, (pointer: coarse) {
    button,
    select,
    input[type="range"],
    label:has(input[type="checkbox"]) {
      min-height: ${({ theme }) => theme.sizes.btnLg};
    }

    button {
      min-width: ${({ theme }) => theme.sizes.btnLg};
      max-width: 100%;
      white-space: normal;
    }
  }
`;

export const AutoPlayGroup = styled.div`
  /* A long name in a substitution menu must not push the entire row past the field. */
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
  ${classicTouchTargets}

  [data-volume-row] :is(button, input) {
    min-height: 44px;
    min-width: 44px;
  }
  [data-volume-row] input {
    width: clamp(44px, 10vw, 72px);
  }

  display: inline-flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing.sm};
  align-items: center;
  background: ${({ theme }) => theme.colors.navGroupBg};
  border-radius: ${({ theme }) => theme.radii.card};
  padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.md};

  ${mq.mobile} {
    padding: ${({ theme }) => theme.spacing.s5} ${({ theme }) => theme.spacing.sm};
    gap: ${({ theme }) => theme.spacing.s6};
  }
`;

export const ToggleLabel = styled.label`
  max-width: 100%;
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.s6};
  font-size: ${({ theme }) => theme.fontSizes.base};
  cursor: pointer;

  & input[type="checkbox"] {
    accent-color: ${({ theme }) => theme.colors.accentPrimary};
    cursor: pointer;
    width: ${({ theme }) => theme.sizes.iconSm};
    height: ${({ theme }) => theme.sizes.iconSm};
  }

  ${mq.notMobile} {
    font-size: ${({ theme }) => theme.fontSizes.md};
  }
`;

export const BatterUpButton = styled(Button)`
  font-size: ${({ theme }) => theme.fontSizes.dialogTitle};
  padding: ${({ theme }) => theme.spacing.lg} ${({ theme }) => theme.spacing.s28};
  font-weight: bold;

  ${mq.desktop} {
    font-size: ${({ theme }) => theme.fontSizes.f20};
    padding: ${({ theme }) => theme.spacing.s18} ${({ theme }) => theme.spacing.xxxl};
  }
`;

export const HelpButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) => theme.colors.helpButtonBg};
  color: ${({ theme }) => theme.colors.textLink};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: 50%;
  width: ${({ theme }) => theme.sizes.icon};
  height: ${({ theme }) => theme.sizes.icon};
  font-size: ${({ theme }) => theme.fontSizes.lg};
  font-family: inherit;
  cursor: pointer;
  line-height: 1;
  padding: 0;
  flex-shrink: 0;
  position: relative;

  &::before {
    content: "";
    position: absolute;
    inset: -5px;

    ${mq.mobile} {
      inset: -3px;
    }
  }

  &:hover {
    background: ${({ theme }) => theme.colors.helpButtonBgHover};
    color: ${({ theme }) => theme.colors.textPrimary};
  }
`;

export const Select = styled.select`
  min-width: 0;
  background: ${({ theme }) => theme.colors.bgInputSm};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  color: ${({ theme }) => theme.colors.textPrimary};
  border-radius: ${({ theme }) => theme.radii.lg};
  padding: ${({ theme }) => theme.spacing.s3} ${({ theme }) => theme.spacing.s6};
  cursor: pointer;
  font-size: ${({ theme }) => theme.fontSizes.base};
  font-family: inherit;
`;

export const ClassicStrip = styled.div`
  min-width: 0;
  max-width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.s6};

  ${mq.mobile} {
    order: -1;
    width: 100%;
  }

  [data-testid="view-switcher"] {
    min-width: 0;
    fieldset {
      min-width: 0;
      flex-wrap: wrap;
    }
  }
`;

export const ClassicBar = styled.div`
  ${panelSurface}
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  max-width: 100%;
  border-radius: ${({ theme }) => theme.radii.lg};

  .blipit-quick {
    min-width: 0;
  }

  ${mq.mobile} {
    width: 100%;
    justify-content: space-between;
    .blipit-quick {
      flex: 1 1 148px;
    }
  }

  @media (max-width: 450px) {
    /* Keep the speed on the first row, above any wrapped 3D notice. */
    .blipit-quick {
      flex-basis: calc(100% - 3 * ${({ theme }) => theme.sizes.btnLg});
    }
    button[aria-expanded] {
      flex: 1;
    }
  }
`;

export const ManagerLabel = styled.span`
  padding: 0 ${({ theme }) => theme.spacing.xs};
  font-size: ${({ theme }) => theme.fontSizes.md};
  font-weight: 700;
  white-space: nowrap;
`;

export const CaptionSwitch = styled.label`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.s6};
  min-height: ${({ theme }) => theme.sizes.btnLg};
  cursor: pointer;
  input {
    accent-color: ${({ theme }) => theme.colors.accentBright};
  }
`;

export const SpeedRow = styled.label`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing.xs};
  padding-inline: ${({ theme }) => theme.spacing.xs};
  font-size: ${({ theme }) => theme.fontSizes.base};
  cursor: pointer;

  select {
    padding-inline: ${({ theme }) => theme.spacing.xs};
  }
`;

// ── Manager mode controls ─────────────────────────────────────────────────────

export const NotifBadge = styled.span<{ $ok: boolean }>`
  font-size: ${({ theme }) => theme.fontSizes.sm};
  color: ${({ $ok, theme }) => ($ok ? theme.colors.statusSuccess : theme.colors.statusWarn)};
  cursor: ${({ $ok }) => ($ok ? "default" : "pointer")};
  white-space: nowrap;
`;

export const SubButton = styled.button`
  background: transparent;
  color: ${({ theme }) => theme.colors.textSecondaryLink};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.md};
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.s10};
  font-size: ${({ theme }) => theme.fontSizes.label};
  font-family: inherit;
  cursor: pointer;
  min-height: ${({ theme }) => theme.sizes.inputSm};
  flex-shrink: 0;

  &:hover {
    background: ${({ theme }) => theme.colors.bgSurface};
    border-color: ${({ theme }) => theme.colors.textSecondaryLink};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: 2px;
  }
`;

export const DecisionTuningToggle = styled.button`
  background: transparent;
  color: ${({ theme }) => theme.colors.textSecondaryLink};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.md};
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.s10};
  font-size: ${({ theme }) => theme.fontSizes.label};
  font-family: inherit;
  cursor: pointer;
  min-height: ${({ theme }) => theme.sizes.inputSm};
  white-space: nowrap;

  &:hover {
    background: ${({ theme }) => theme.colors.bgSurface};
    border-color: ${({ theme }) => theme.colors.textSecondaryLink};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: 2px;
  }
`;

export const DecisionTuningBackdrop = styled.div`
  /* When rendered as a button via the styled-components 'as' prop, reset
     native button styles so the visual remains a plain backdrop. */
  appearance: none;
  border: 0;
  padding: 0;
  margin: 0;
  font: inherit;
  color: inherit;

  ${mq.mobile} {
    position: fixed;
    inset: 0;
    z-index: 200;
    background: rgba(0, 0, 0, 0.4);
    cursor: pointer;
  }

  ${mq.notMobile} {
    display: none;
  }
`;

export const DecisionTuningPanel = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.sm};
  background: ${({ theme }) => theme.colors.navGroupBg};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.card};
  padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.md};
  min-width: 260px;
  max-width: 340px;

  ${mq.mobile} {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 201;
    background: ${({ theme }) => theme.colors.bgSurface};
    min-width: 0;
    max-width: 100%;
    max-height: 75dvh;
    overflow-y: auto;
    border-radius: 12px 12px 0 0;
    padding: ${({ theme }) => theme.spacing.md} ${({ theme }) => theme.spacing.md} 0;
  }
`;

export const DecisionPanelTitleRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing.xs};
  border-bottom: 1px solid ${({ theme }) => theme.colors.borderForm};
  padding-bottom: ${({ theme }) => theme.spacing.xs};
`;

export const DecisionPanelTitle = styled.div`
  font-size: ${({ theme }) => theme.fontSizes.base};
  font-weight: bold;
  color: ${({ theme }) => theme.colors.textPrimary};
`;

export const DecisionPanelClose = styled.button`
  background: transparent;
  border: 1px solid transparent;
  color: ${({ theme }) => theme.colors.textSecondaryLink};
  font-size: ${({ theme }) => theme.fontSizes.base};
  line-height: 1;
  cursor: pointer;
  padding: 0;
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: ${({ theme }) => theme.radii.sm};
  flex-shrink: 0;
  position: relative;

  &::before {
    content: "";
    position: absolute;
    inset: -8px;
  }

  &:hover {
    background: ${({ theme }) => theme.colors.bgSurface};
    border-color: ${({ theme }) => theme.colors.borderForm};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: 2px;
  }
`;

export const DecisionPanelSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.xs};
`;

export const AnswerTimes = styled.fieldset`
  display: flex;
  flex-wrap: wrap;
  column-gap: ${({ theme }) => theme.spacing.lg};
  margin: 0;
  padding: 0;
  border: 0;
  font-size: ${({ theme }) => theme.fontSizes.label};
  color: ${({ theme }) => theme.colors.textBodyAlt};

  legend {
    padding: 0;
  }

  label {
    display: flex;
    align-items: center;
    gap: ${({ theme }) => theme.spacing.s6};
    min-height: ${({ theme }) => theme.sizes.btnLg};
    cursor: pointer;
  }

  input {
    accent-color: ${({ theme }) => theme.colors.accentPrimary};
    width: ${({ theme }) => theme.sizes.iconSm};
    height: ${({ theme }) => theme.sizes.iconSm};
    margin: 0;
    cursor: pointer;
  }
`;

export const DecisionRow = styled.div<{ $disabled?: boolean }>`
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.s6};
  opacity: ${({ $disabled }) => ($disabled ? 0.45 : 1)};

  input[type="range"] {
    accent-color: ${({ theme }) => theme.colors.accentPrimary};
    cursor: pointer;
    width: 80px;

    ${mq.mobile} {
      width: 60px;
    }

    &:disabled {
      cursor: not-allowed;
    }
  }
`;

export const DecisionRowLabel = styled.label`
  font-size: ${({ theme }) => theme.fontSizes.label};
  color: ${({ theme }) => theme.colors.textBodyAlt};
  cursor: default;
  user-select: none;

  span {
    color: ${({ theme }) => theme.colors.textMuted};
    cursor: help;
    font-size: ${({ theme }) => theme.fontSizes.sm};
  }
`;

export const DecisionRowValue = styled.span`
  font-size: ${({ theme }) => theme.fontSizes.label};
  color: ${({ theme }) => theme.colors.textBodyAlt};
  min-width: 52px;
  text-align: right;
  user-select: none;

  ${mq.mobile} {
    min-width: 40px;
  }
`;

export const DecisionToggleRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing.s6};

  label {
    font-size: ${({ theme }) => theme.fontSizes.label};
    color: ${({ theme }) => theme.colors.textBodyAlt};
    cursor: pointer;
    user-select: none;

    span {
      color: ${({ theme }) => theme.colors.textMuted};
      cursor: help;
      font-size: ${({ theme }) => theme.fontSizes.sm};
    }
  }

  input[type="checkbox"] {
    accent-color: ${({ theme }) => theme.colors.accentPrimary};
    cursor: pointer;
    width: ${({ theme }) => theme.sizes.iconSm};
    height: ${({ theme }) => theme.sizes.iconSm};
    flex-shrink: 0;
  }
`;

export const DecisionResetButton = styled.button`
  align-self: flex-start;
  background: transparent;
  color: ${({ theme }) => theme.colors.textMuted};
  border: 1px solid ${({ theme }) => theme.colors.borderMid};
  border-radius: ${({ theme }) => theme.radii.md};
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
  font-size: ${({ theme }) => theme.fontSizes.sm};
  font-family: inherit;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.colors.bgSurface};
    color: ${({ theme }) => theme.colors.textPrimary};
    border-color: ${({ theme }) => theme.colors.borderAccent};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: 2px;
  }
`;

/**
 * Footer at the bottom of the Decision Tuning panel.
 * On mobile, adds `env(safe-area-inset-bottom)` padding so the reset button
 * sits above the home-indicator bar on notched / swipe-gesture iPhones and
 * Android devices.
 */
export const DecisionPanelFooter = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.xs};
  padding-top: ${({ theme }) => theme.spacing.xs};

  ${mq.mobile} {
    padding-bottom: calc(${({ theme }) => theme.spacing.md} + env(safe-area-inset-bottom, 0px));
  }
`;

/**
 * Inline confirmation row shown when the user clicks "Reset to defaults".
 * Renders the question + Yes/No buttons horizontally.
 */
export const DecisionResetConfirmRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.xs};
  flex-wrap: wrap;

  span {
    font-size: ${({ theme }) => theme.fontSizes.sm};
    color: ${({ theme }) => theme.colors.textMuted};
    flex: 1 1 100%;
  }

  button {
    background: transparent;
    border: 1px solid ${({ theme }) => theme.colors.borderMid};
    border-radius: ${({ theme }) => theme.radii.md};
    padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
    font-size: ${({ theme }) => theme.fontSizes.sm};
    font-family: inherit;
    cursor: pointer;
    color: ${({ theme }) => theme.colors.textMuted};

    &:first-of-type {
      color: ${({ theme }) => theme.colors.statusWarn};
      border-color: ${({ theme }) => theme.colors.statusWarn};
    }

    &:hover {
      background: ${({ theme }) => theme.colors.bgSurface};
    }

    &:focus-visible {
      outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
      outline-offset: 2px;
    }
  }
`;

const overStats = css`
  position: fixed;
  bottom: 0;
  left: 0;
  z-index: 11;
  width: 100%;
  max-height: 100dvh;
  padding-bottom: env(safe-area-inset-bottom);
  overflow-y: auto;
  /* The panel's own color is slightly see-through, and here there is a table behind it. */
  background: ${({ theme }) => theme.colors.bgVoid};

  && > * {
    margin-top: 0;
  }
`;

const scrollRoom = css`
  /* The fixed question can be much taller than the stats. A focused control needs
     one clear 44px row and room for its outline below the header. */
  main:has(& [data-testid="manager-decision-panel"]) {
    scroll-padding-bottom: calc(100% - 64px);
  }

  position: relative;
  flex: none;

  /* Taken out of the layout, so the field keeps its size when a decision comes up. */
  &::after {
    content: "";
    position: absolute;
    top: 0;
    width: 1px;
    height: 40dvh;
    pointer-events: none;
  }
  &:has([data-testid="manager-decision-panel"])::after {
    height: 90dvh;
  }
`;

/** Lies over the stats at the bottom of a phone, so that every button is in reach at once. */
export const DecisionSheet = styled.div`
  ${classicTouchTargets}

  ${mq.mobile} {
    ${overStats}
  }
  ${mq.phoneLandscape} {
    ${overStats}

    /* Leave a full control row above even the detailed pinch-hitter prompt. */
    && > * {
      padding-block: ${({ theme }) => theme.spacing.s6};
      row-gap: ${({ theme }) => theme.spacing.xs};
    }
  }
`;

/**
 * Where the manager's decision shows. On a phone it also makes the page scroll far enough for the
 * controls above it, the Substitution panel included, to clear whatever covers the bottom.
 */
export const DecisionArea = styled.div`
  ${mq.mobile} {
    ${scrollRoom}
  }
  ${mq.phoneLandscape} {
    ${scrollRoom}
  }
`;
