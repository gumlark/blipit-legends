import styled, { css } from "styled-components";

import { cq, STAGE_CONTAINER } from "../containerQueries";
import { BoothCaption, focusRing, panelSurface } from "../shared.styles";

/** Covers the stage without taking its pointer events, so the camera stays draggable. */
export const Stage = styled.div`
  position: absolute;
  inset: 0;
  container: ${STAGE_CONTAINER} / size;
  pointer-events: none;
  font-family: ${({ theme }) => theme.fonts.sans};
  color: ${({ theme }) => theme.colors.textPrimary};
  text-align: left;
`;

export const Frame = styled.div<{ $busy: boolean }>`
  display: grid;
  grid-template:
    "bug side" auto
    "lower side" minmax(0, 1fr)
    "caption caption" auto
    "transport transport" auto / minmax(0, 1fr) auto;
  gap: ${({ theme }) => theme.spacing.sm};
  height: 100%;
  box-sizing: border-box;
  padding: max(${({ theme }) => theme.spacing.md}, env(safe-area-inset-top))
    max(${({ theme }) => theme.spacing.md}, env(safe-area-inset-right))
    max(${({ theme }) => theme.spacing.md}, env(safe-area-inset-bottom))
    max(${({ theme }) => theme.spacing.md}, env(safe-area-inset-left));

  /* Too short to stack: an open panel gets the full height, and the controls make room. */
  ${cq.short} {
    grid-template:
      "bug side" auto
      "lower side" minmax(0, 1fr)
      "caption ${({ $busy }) => ($busy ? "side" : "caption")}" auto
      "transport ${({ $busy }) => ($busy ? "side" : "transport")}" auto / minmax(0, 1fr) auto;

    [data-testid="broadcast-transport"] span,
    [data-testid="broadcast-view-actions"] span {
      ${({ $busy }) => $busy && "display: none;"}
    }
  }
  ${cq.squat} {
    /* With the browser bars, captions and controls up, put the card beside the score. */
    ${({ $busy }) =>
      !$busy &&
      css`
        grid-template:
          "bug lower side" minmax(0, 1fr)
          "caption caption caption" auto
          "transport transport transport" auto / auto minmax(0, 1fr) auto;
      `}
    gap: ${({ theme }) => theme.spacing.xs};
    padding-top: max(${({ theme }) => theme.spacing.s6}, env(safe-area-inset-top));
    padding-bottom: max(${({ theme }) => theme.spacing.s6}, env(safe-area-inset-bottom));
  }
  ${cq.phone} {
    [data-testid="bug-pitch"] {
      ${({ $busy }) => $busy && "display: none;"}
    }
  }
  ${cq.narrow} {
    grid-template:
      "bug" auto
      "lower" minmax(0, 1fr)
      "caption" auto
      "transport" auto / minmax(0, 1fr);
    padding: max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-top))
      max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-right))
      max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-bottom))
      max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-left));
  }
`;

export const FieldSlot = styled.div<{ $covered: boolean }>`
  grid-area: lower;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
  pointer-events: auto;
  /* Leave the score and the fullscreen control clear. Allow room for
     player details at the right of the park before centering it. */
  ${cq.besideScore} {
    ${({ $covered }) =>
      !$covered &&
      css`
        --score-room: calc(312px + ${({ theme }) => theme.spacing.sm});
        grid-row: bug-start / lower-end;
        grid-column: 1 / -1;
        margin-inline-start: var(--score-room);
        margin-inline-end: clamp(
          58px,
          100cqw - var(--score-room) - 100cqh - 230px,
          var(--score-room)
        );
        ${cq.phone} {
          --score-room: calc(172px + ${({ theme }) => theme.spacing.sm});
        }
      `}
  }
  ${cq.squat} {
    ${({ $covered }) => !$covered && "grid-column-end: -1;"}
  }
  ${cq.narrow} {
    visibility: ${({ $covered }) => ($covered ? "hidden" : "visible")};
  }
`;

export const BugSlot = styled.div`
  grid-area: bug;
  min-width: 0;
`;

/** Says that this already happened. */
export const ReplayTag = styled.div`
  ${panelSurface}
  width: fit-content;
  margin-top: ${({ theme }) => theme.spacing.xs};
  padding: 2px ${({ theme }) => theme.spacing.sm};
  border-radius: ${({ theme }) => theme.radii.md};
  font-size: ${({ theme }) => theme.fontSizes.sm};
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
`;

export const SpaceTag = styled.button`
  ${panelSurface}
  ${focusRing}
  width: fit-content;
  min-height: ${({ theme }) => theme.sizes.btnLg};
  margin-top: ${({ theme }) => theme.spacing.xs};
  padding: 0 ${({ theme }) => theme.spacing.md};
  border-color: ${({ theme }) => theme.colors.borderDanger};
  border-radius: ${({ theme }) => theme.radii.md};
  font: inherit;
  font-size: ${({ theme }) => theme.fontSizes.base};
  font-weight: 700;
  pointer-events: auto;
  cursor: pointer;
`;

/** Cards run along the bottom of the picture, in the controls' place while those are away. */
export const LowerSlot = styled.div<{ $covered: boolean; $clear: boolean }>`
  grid-area: ${({ $clear }) => ($clear ? "lower / lower / transport / lower" : "lower")};
  display: flex;
  align-items: flex-end;
  min-width: 0;
  min-height: 0;

  ${cq.squat} {
    /* The empty manager dock stays mounted for notifications. Use its space too. */
    ${({ $covered }) => !$covered && "grid-column-end: -1;"}
  }
  ${cq.narrow} {
    visibility: ${({ $covered }) => ($covered ? "hidden" : "visible")};
  }
`;

/**
 * The corner away from the cards and the scorebug: bottom right, like the cards in the controls'
 * place while those are away. On an upright phone the cards take the whole width, so it is below
 * the scorebug there.
 */
export const PromoSlot = styled.div<{ $clear: boolean }>`
  grid-row: lower / ${({ $clear }) => ($clear ? "transport" : "lower")};
  grid-column: 1 / -1;
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  min-width: 0;
  min-height: 0;

  ${cq.narrow} {
    align-items: flex-start;
  }
`;

export const FinalSlot = styled.div`
  grid-area: lower / bug / lower / side;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 0;

  /* Beside the scorebug instead of below it. */
  ${cq.short} {
    grid-area: bug / bug / lower / side;
    justify-content: flex-end;
    padding-left: 192px;
  }
  ${cq.narrow} {
    grid-area: lower;
    padding-left: 0;
  }
`;

export const SideSlot = styled.div`
  grid-area: side;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.spacing.sm};
  width: 380px;
  max-width: 48cqw;
  min-height: 0;

  &:empty {
    display: none;
  }
  ${cq.short} {
    max-width: 44cqw;
  }
  ${cq.narrow} {
    grid-area: lower;
    width: 100%;
    max-width: none;
  }
`;

/**
 * On small stages a new decision takes the whole slot, and the panel returns afterwards. Opening
 * the panel while the decision waits puts it in front instead.
 */
export const Panel = styled.section<{ $yields: boolean; $low: boolean }>`
  ${panelSurface}
  pointer-events: auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 ${({ theme }) => theme.spacing.md} ${({ theme }) => theme.spacing.md};
  border-radius: ${({ theme }) => theme.radii.xl};

  /* Whoever picks a seat needs to see the view from it above the panel. */
  ${cq.narrow} {
    max-height: ${({ $low }) => ($low ? "56cqh" : "none")};
  }
  ${cq.phone} {
    display: ${({ $yields }) => ($yields ? "none" : "block")};
  }
  /* On an upright phone, at the bottom of the window and over the page (see useSheet.ts). */
  &:popover-open {
    position: fixed;
    inset: auto 0 0;
    box-sizing: border-box;
    width: 100%;
    max-width: none;
    max-height: 75dvh;
    margin: 0;
    padding-bottom: max(${({ theme }) => theme.spacing.md}, env(safe-area-inset-bottom));
    border-width: 1px 0 0;
    border-radius: ${({ theme }) => theme.radii.xl} ${({ theme }) => theme.radii.xl} 0 0;
    text-align: left;
  }
`;

/** In the settings it stays in sight, and the way out and the way back with it. */
export const PanelHeader = styled.header<{ $stays: boolean }>`
  position: ${({ $stays }) => ($stays ? "sticky" : "static")};
  z-index: 1;
  top: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: ${({ theme }) => theme.colors.bgSurface};
  margin: 0 -${({ theme }) => theme.spacing.md};
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.xs} 0
    ${({ theme }) => theme.spacing.md};

  /* The arrow is drawn in the middle of its button, so this lines it up with the rows. */
  [data-back] {
    margin-left: -${({ theme }) => theme.spacing.md};
  }
  h2 {
    flex: 1;
    margin: 0;
    font-size: ${({ theme }) => theme.fontSizes.dialogTitle};
  }
`;

export const Caption = styled(BoothCaption)`
  grid-area: caption;
  justify-self: center;
  min-height: 0;
  max-height: 26cqh;
  box-sizing: border-box;
  overflow-y: auto;
  overflow-wrap: anywhere;
  &[tabindex] {
    pointer-events: auto;
  }
  ${focusRing}
`;

/** Reserve up to four lines even between calls. A long call scrolls inside
 * this row rather than changing the scale of the play under the pointer. */
export const CaptionLane = styled.div<{ $busy: boolean }>`
  grid-area: caption;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  min-width: 0;
  font-size: ${({ theme }) => theme.fontSizes.display};
  line-height: 1.35;
  height: min(calc(4lh + 2 * ${({ theme }) => theme.spacing.xs} + 3px), 26cqh);
  ${cq.notNarrow} {
    height: min(calc(2lh + 2 * ${({ theme }) => theme.spacing.xs} + 3px), 22cqh);
  }
  ${cq.narrow} {
    /* The question or settings sheet replaces the park on narrow stages. */
    ${({ $busy }) =>
      $busy &&
      css`
        height: min(calc(2lh + 2 * ${({ theme }) => theme.spacing.xs} + 3px), 18cqh);
        &:empty {
          height: 0;
        }
      `}
  }
  ${Caption} {
    grid-area: 1 / 1;
    align-self: center;
    max-height: 100%;
    pointer-events: auto;
  }
`;

/** Steps aside when nobody is using it, but stays reachable by touch, pointer and keyboard. */
export const TransportSlot = styled.div<{
  $idle: boolean;
  $covered: boolean;
}>`
  grid-area: transport;
  display: flex;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing.sm};
  min-width: 0;
  opacity: ${({ $idle }) => ($idle ? 0 : 1)};
  /* At once: fading opacity over the 3D picture freezes it (see GraphicCard/styles.ts). */

  && > * {
    pointer-events: ${({ $idle }) => ($idle ? "none" : "auto")};
  }
  &:has(:focus-visible) {
    opacity: 1;
  }
  ${cq.narrow} {
    flex-wrap: wrap;
    display: ${({ $covered }) => ($covered ? "none" : "flex")};
  }
`;
