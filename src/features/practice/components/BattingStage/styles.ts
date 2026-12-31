import { BoothCaption } from "@blipit/broadcast/components/shared.styles";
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

/** Told to screen readers. It stands beside its button, inside one many of them stay silent. */
export const Told = styled.div.attrs({ role: "status" })`
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
`;

/** What there is to know, in the middle. Presses go through it, to a swing. */
export const Strip = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 1;
  min-width: 0;
  margin: 0;

  && {
    pointer-events: none;
  }

  > span {
    padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
    background: ${({ theme }) => theme.colors.overlayDark};
    border-radius: ${({ theme }) => theme.radii.card};
    font: 500 ${({ theme }) => theme.fontSizes.sm} ${({ theme }) => theme.fonts.sans};
    text-align: center;
  }

  > span + span {
    margin-top: ${({ theme }) => theme.spacing.xs};
  }
`;

/** Everything to press, at the right edge. */
export const Rail = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: ${({ theme }) => theme.spacing.sm};
`;

/** Words that a phone has no room for. */
export const Wide = styled.span`
  ${mq.phone} {
    display: none;
  }
  ${mq.phoneLandscape} {
    display: none;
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

/** What a finger can do, beside the choice of pitches. */
export const FlickLine = styled.p`
  max-width: 200px;
  margin: 0;
  margin-inline: auto;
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
  background: ${({ theme }) => theme.colors.overlayDark};
  color: ${({ theme }) => theme.colors.textBody};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.card};
  font: 600 ${({ theme }) => theme.fontSizes.base} ${({ theme }) => theme.fonts.sans};
  cursor: pointer;

  &[aria-pressed="true"] {
    border-color: ${({ theme }) => theme.colors.accentPrimary};
    color: ${({ theme }) => theme.colors.accentBright};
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

/**
 * Pixels at the bottom of the picture that belong to the words about a hit. They start at its top
 * and grow down, so that nothing moves when the rest is known. The Swing button stays free.
 */
export const resultHeight = (isLifted: boolean): number => (isLifted ? 324 : 224);

/** Sideways it moves to the side that the hitter leaves free, off the pitcher and the ball. */
export const Feedback = styled.div<{
  $side: "left" | "right";
  $isLow: boolean;
  $isLifted: boolean;
  $isShort: boolean;
}>`
  position: absolute;
  /* While a hit flies, the ball is in the middle and the scoreboard above it. */
  top: ${({ $isLow, $isLifted }) => ($isLow ? `calc(100% - ${resultHeight($isLifted)}px)` : "17%")};
  left: 50%;
  width: min(320px, calc(100% - 136px));
  transform: translateX(-50%);
  text-align: center;
  pointer-events: none;

  /* Next to the meter and the button, which are on the other side. */
  ${({ $isShort, $side }) =>
    $isShort &&
    css`
      top: calc(100% - ${resultHeight(false)}px);
      left: auto;
      ${$side === "right" ? "left" : "right"}: ${EDGE};
      width: calc(100% - 2 * ${EDGE} - 114px);
      transform: none;
    `}

  ${mq.phoneLandscape} {
    inset: 72px auto auto auto;
    ${({ $side }) => $side}: ${({ $side }) => ($side === "right" ? `calc(${EDGE} + 56px)` : EDGE)};
    width: 236px;
    transform: none;
  }
`;

/** What Walt says: below the plate, or in the strip while the words about a hit are there. */
export const Call = styled(BoothCaption)<{ $isHigh: boolean; $button: "off" | "left" | "right" }>`
  position: absolute;
  /* Above the choice of pitches. */
  bottom: calc(max(14px, env(safe-area-inset-bottom)) + 56px);
  inset-inline: ${EDGE};
  width: fit-content;
  margin-inline: auto;
  text-align: center;
  text-wrap: balance;
  pointer-events: none;

  ${({ $button }) =>
    $button !== "off" &&
    css`
      /* The Swing button is 104 pixels wide. */
      ${$button}: calc(${EDGE} + 112px);
    `}

  ${mq.phoneLandscape} {
    bottom: max(14px, env(safe-area-inset-bottom));
    inset-inline: calc(${EDGE} + 112px);
  }

  ${({ $isHigh, theme }) =>
    $isHigh &&
    css`
      position: static;

      &:not(:first-child) {
        margin-top: ${theme.spacing.s6};
      }
    `}
`;

/** Green, with a line around it, only when everything about the swing was good. */
export const good = css`
  outline: 3px solid ${({ theme }) => theme.colors.statusSuccess};
`;

/** The words and the bar on one dark ground. There is none while there is nothing to say. */
export const Result = styled.div<{ $isShown: boolean; $isGood: boolean }>`
  ${({ $isShown }) =>
    $isShown &&
    css`
      padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.md};
      background: ${({ theme }) => theme.colors.overlayDark};
      border-radius: ${({ theme }) => theme.radii.card};
    `}
  ${({ $isGood }) => $isGood && good}
`;

/** Always there for screen readers, which only tell what changes. */
export const Said = styled.p`
  margin: 0;
  font: 700 ${({ theme }) => theme.fontSizes.h2} ${({ theme }) => theme.fonts.heading};
  text-wrap: balance;

  small {
    display: block;
    color: ${({ theme }) => theme.colors.textMuted};
    font: 500 ${({ theme }) => theme.fontSizes.base} ${({ theme }) => theme.fonts.sans};
  }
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
