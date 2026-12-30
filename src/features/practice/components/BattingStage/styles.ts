import { mq } from "@shared/utils/mediaQueries";
import styled, { css } from "styled-components";

/** Fills its place on the page, or the whole window. */
export const Stage = styled.section<{ $fills: boolean }>`
  position: relative;
  height: var(--stage-height, 100dvh);
  ${({ $fills }) =>
    $fills &&
    css`
      position: fixed;
      inset: 0;
      z-index: 1000;
      height: 100dvh;
    `}
  overflow: hidden;
  background: ${({ theme }) => theme.colors.bgVoid};

  /* Behind the pause screen. */
  > [hidden] {
    display: none;
  }
  color: ${({ theme }) => theme.colors.textBody};
  outline: none;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;

  > canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
`;

/** Clear of a camera cut-out at either end. */
export const EDGE = "max(12px, env(safe-area-inset-left), env(safe-area-inset-right))";

export const TopBar = styled.div`
  position: absolute;
  inset: max(10px, env(safe-area-inset-top)) ${EDGE} auto;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing.sm};
  pointer-events: none;

  > * {
    pointer-events: auto;
  }
`;

export const Tools = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing.sm};

  ${mq.phone} {
    flex-direction: column;
    align-items: flex-end;
  }
`;

export const Tool = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing.s6};
  min-width: 48px;
  min-height: 48px;
  padding: 0 ${({ theme }) => theme.spacing.s10};
  background: ${({ theme }) => theme.colors.overlayDark};
  color: ${({ theme }) => theme.colors.textBody};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.card};
  font: 600 ${({ theme }) => theme.fontSizes.label} ${({ theme }) => theme.fonts.sans};
  cursor: pointer;

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: 2px;
  }
`;

export const Tally = styled.p`
  margin: 0;
  padding: ${({ theme }) => theme.spacing.s6} ${({ theme }) => theme.spacing.md};
  background: ${({ theme }) => theme.colors.overlayDark};
  border-radius: ${({ theme }) => theme.radii.card};
  font: 700 ${({ theme }) => theme.fontSizes.bodyLg} ${({ theme }) => theme.fonts.heading};
  text-align: center;

  span {
    display: block;
    color: ${({ theme }) => theme.colors.textMuted};
    font: 500 ${({ theme }) => theme.fontSizes.sm} ${({ theme }) => theme.fonts.sans};
  }
`;

export const Controls = styled.div<{ $isLeft: boolean }>`
  position: absolute;
  inset: auto ${EDGE} max(14px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: ${({ $isLeft }) => ($isLeft ? "row-reverse" : "row")};
  align-items: flex-end;
  justify-content: space-between;
  pointer-events: none;

  > * {
    pointer-events: auto;
  }

  /* Swing keeps to its edge, also while it is the only thing here. */
  > :last-child {
    ${({ $isLeft }) => ($isLeft ? "margin-inline-end" : "margin-inline-start")}: auto;
  }
`;

/** Names the keys in one quiet line in the middle. */
export const KeyLine = styled.p`
  position: absolute;
  inset: auto 0 0;
  width: max-content;
  max-width: 50%;
  margin: 0 auto;
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
  background: ${({ theme }) => theme.colors.overlayDark};
  border-radius: ${({ theme }) => theme.radii.card};
  font: 500 ${({ theme }) => theme.fontSizes.base} ${({ theme }) => theme.fonts.sans};
  text-align: center;

  && {
    pointer-events: none;
  }
`;

export const Heights = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(56px, 1fr));
  grid-auto-rows: minmax(48px, auto);
  gap: ${({ theme }) => theme.spacing.sm};
`;

export const Choice = styled.button`
  padding: ${({ theme }) => theme.spacing.xs};
  background: color-mix(in srgb, ${({ theme }) => theme.colors.bgVoid} 55%, transparent);
  color: ${({ theme }) => theme.colors.textBody};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.card};
  font: 600 ${({ theme }) => theme.fontSizes.base} ${({ theme }) => theme.fonts.sans};
  cursor: pointer;

  &[aria-pressed="true"] {
    background: ${({ theme }) => theme.colors.accentPrimary};
    border-color: ${({ theme }) => theme.colors.accentPrimary};
    color: ${({ theme }) => theme.colors.btnPrimaryText};
  }

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: 2px;
  }
`;

/** The picture shows through. Its colors change at once: fading over 3D made pictures drop. */
export const SwingButton = styled.button<{ $isOff: boolean }>`
  width: 104px;
  height: 104px;
  background: color-mix(in srgb, ${({ theme }) => theme.colors.bgVoid} 38%, transparent);
  color: ${({ theme }) => theme.colors.brandCream};
  border: 3px solid ${({ theme }) => theme.colors.brandCream};
  border-radius: ${({ theme }) => theme.radii.full};
  box-shadow: 0 0 0 1px ${({ theme }) => theme.colors.bgVoid};
  font: 700 ${({ theme }) => theme.fontSizes.h2} ${({ theme }) => theme.fonts.heading};
  text-shadow: 0 1px 4px ${({ theme }) => theme.colors.bgVoid};
  cursor: pointer;
  touch-action: none;

  &:active {
    background: ${({ theme }) => theme.colors.btnActionBg};
  }

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: 3px;
  }

  ${({ $isOff }) =>
    $isOff &&
    css`
      /* Still there for screen readers and for whoever gets to it with Tab. */
      &:not(:focus-visible) {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
      }
    `}
`;

/** Sideways it moves to the side that the hitter leaves free, off the pitcher and the ball. */
export const Feedback = styled.div<{ $side: "left" | "right"; $isLow: boolean }>`
  position: absolute;
  /* While a hit flies, the ball is in the middle and the scoreboard above it. */
  ${({ $isLow }) => ($isLow ? "bottom: 8%" : "top: 17%")};
  left: 50%;
  width: min(320px, 62vw);
  transform: translateX(-50%);
  text-align: center;
  pointer-events: none;

  ${mq.phoneLandscape} {
    inset: 72px auto auto auto;
    ${({ $side }) => $side}: ${EDGE};
    width: 236px;
    transform: none;
  }
`;

export const Said = styled.p`
  margin: 0;
  padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.md};
  background: ${({ theme }) => theme.colors.overlayDark};
  border-radius: ${({ theme }) => theme.radii.card};
  font: 700 ${({ theme }) => theme.fontSizes.h2} ${({ theme }) => theme.fonts.heading};

  /* Still there for screen readers, which only tell what changes. */
  &:empty {
    padding: 0;
    background: none;
  }

  small {
    display: block;
    color: ${({ theme }) => theme.colors.textMuted};
    font: 500 ${({ theme }) => theme.fontSizes.base} ${({ theme }) => theme.fonts.sans};
  }
`;

/** Green in the middle is on time, the left end early and the right end late. */
export const Timing = styled.div`
  position: relative;
  height: 14px;
  margin-top: ${({ theme }) => theme.spacing.sm};
  border: 1px solid ${({ theme }) => theme.colors.brandCream};
  border-radius: ${({ theme }) => theme.radii.pill};
  background: linear-gradient(
    to right,
    ${({ theme }) => theme.colors.btnActionBg},
    ${({ theme }) => theme.colors.accentPrimary} 30%,
    ${({ theme }) => theme.colors.statusSuccess} 42% 58%,
    ${({ theme }) => theme.colors.accentPrimary} 70%,
    ${({ theme }) => theme.colors.btnActionBg}
  );
`;

export const Mark = styled.span`
  position: absolute;
  top: -6px;
  width: 6px;
  height: 24px;
  margin-left: -3px;
  background: ${({ theme }) => theme.colors.textPrimary};
  border: 1px solid ${({ theme }) => theme.colors.bgVoid};
  border-radius: ${({ theme }) => theme.radii.sm};
`;

export const Ends = styled.div`
  display: flex;
  justify-content: space-between;
  margin-top: ${({ theme }) => theme.spacing.xs};
  font: 600 ${({ theme }) => theme.fontSizes.label} ${({ theme }) => theme.fonts.sans};
  text-shadow: 0 1px 3px ${({ theme }) => theme.colors.bgVoid};
`;

export const Lesson = styled.div`
  padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.md};
  background: ${({ theme }) => theme.colors.overlayDark};
  border: 1px solid ${({ theme }) => theme.colors.accentPrimary};
  border-radius: ${({ theme }) => theme.radii.card};
  font: 500 ${({ theme }) => theme.fontSizes.bodyLg} ${({ theme }) => theme.fonts.sans};

  p {
    margin: 0 0 ${({ theme }) => theme.spacing.sm};
  }

  button {
    pointer-events: auto;
  }
`;

export const Paused = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: safe center;
  gap: ${({ theme }) => theme.spacing.md};
  padding: ${({ theme }) => theme.spacing.md};
  overflow-y: auto;
  touch-action: pan-y;
  background: ${({ theme }) => theme.colors.overlayMedDark};
  font: 700 ${({ theme }) => theme.fontSizes.h1} ${({ theme }) => theme.fonts.heading};
  text-align: center;

  small {
    display: block;
    font: ${({ theme }) => theme.fontSizes.base} ${({ theme }) => theme.fonts.sans};
  }
`;
