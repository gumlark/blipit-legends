import { stageTitle } from "@shared/components/PlayerStage/styles";
import { mq } from "@shared/utils/mediaQueries";
import type * as React from "react";
import styled, { css } from "styled-components";

import PlayerPicture from "./PlayerPicture";

export { SrOnly } from "@blipit/broadcast/components/shared.styles";

/** Which screen is open: a part of the editor, or one player. */
export type Layout = "name" | "look" | "players" | "player";

/** The list, the picture and the fields of one player. */
const PLAYER_COLUMNS = css`
  grid-template-columns: 250px minmax(0, 1fr) minmax(0, 1fr);
`;

const DESKTOP_COLUMNS: Record<Layout, ReturnType<typeof css>> = {
  name: css`
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-areas: "picture main";
  `,
  look: css`
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-areas: "picture main";
  `,
  players: css`
    grid-template-columns: 340px minmax(0, 1fr);
    grid-template-rows: auto 1fr;
    grid-template-areas: "picture main" "side main";
  `,
  player: css`
    ${PLAYER_COLUMNS}
    grid-template-areas: "side picture main";
  `,
};

/**
 * Up to a tablet the editor is as high as the screen: the picture, tabs and buttons stay, and only
 * what is below the tabs scrolls when it has to. A desktop has room, so the page scrolls there.
 */
export const Workspace = styled.div.attrs<{ "data-scrolls-around"?: string }>({
  "data-scrolls-around": "",
})<{ $layout: Layout }>`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;

  ${mq.phone} {
    ${({ $layout }) =>
      $layout === "player" &&
      css`
        /* On a low screen the picture scrolls away, or hardly a field would fit below it. */
        overflow-y: auto;
        overscroll-behavior: contain;
        /* A swipe that has reached the end of the fields goes on here. */
        --fields-overscroll: auto;

        > :last-child {
          flex-shrink: 0;
          min-height: 250px;
        }
      `}
  }

  ${mq.twoColumns} {
    ${({ $layout }) =>
      $layout !== "players" &&
      css`
        display: grid;
        grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
        grid-template-rows: minmax(0, 1fr);
      `}
  }

  ${mq.desktop} {
    display: grid;
    flex: none;
    gap: ${({ theme }) => theme.spacing.xl};
    align-items: start;
    ${({ $layout }) => DESKTOP_COLUMNS[$layout]}
  }
`;

/** Holds the one 3D picture. It is never taken away, only hidden, so that it loads once. */
export const Picture = styled.div<{ $layout: Layout }>`
  flex: none;
  height: clamp(160px, 30dvh, 220px);
  ${({ $layout }) => $layout === "players" && "display: none;"}
  ${({ $layout, theme }) =>
    $layout === "player" &&
    css`
      /* The name goes below it, so that a longer one doesn't make the player smaller. On a low screen
         all of it scrolls. */
      --stage-picture-height: clamp(220px, 36dvh - 70px, 290px);
      height: auto;
      padding-inline: ${theme.spacing.sm};

      /* Here "Third Base, #29, 1 of 26" takes two rows and "Catcher, #2, 8 of 26" one. The fields
         below stay where they are for both. */
      @media (max-width: 370px) {
        --stage-name-height: 62px;
      }
    `}

  ${mq.twoColumns} {
    --stage-picture-height: initial;
    --stage-name-height: initial;
    height: 100%;
    max-height: 520px;
    padding-left: ${({ theme }) => theme.spacing.lg};
  }

  ${mq.desktop} {
    --stage-picture-height: initial;
    --stage-name-height: initial;
    display: block;
    grid-area: picture;
    position: ${({ $layout }) => ($layout === "players" ? "static" : "sticky")};
    top: calc(var(--header-height, 0px) + ${({ theme }) => theme.spacing.lg});
    height: ${({ $layout }) =>
      ({
        players: "280px",
        player: "clamp(380px, 100dvh - 260px, 640px)",
        name: "clamp(300px, 100dvh - 330px, 560px)",
        look: "clamp(300px, 100dvh - 330px, 560px)",
      })[$layout]};
    max-height: none;
    padding: 0;
  }
`;

/** Room above and below for the bars, which would cover what has focus. */
const clearOfTheBars = css`
  ${mq.desktop} {
    :is(button, input, select, a, h2) {
      scroll-margin: 24px 0 150px;
    }
  }
`;

export const Side = styled.div`
  ${clearOfTheBars}

  &:empty {
    display: none;
  }

  ${mq.desktop} {
    grid-area: side;

    > [data-testid="player-side"] {
      max-height: clamp(380px, 100dvh - 260px, 640px);
    }
  }
`;

export const Main = styled.div`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  ${clearOfTheBars}

  ${mq.desktop} {
    display: block;
    grid-area: main;
  }
`;

/** Around what has the focus. */
const OUTLINE = 4;

/**
 * Chromium leaves a field where it is when half of it shows, so the rest stays under a bar. Up to
 * version 145 it also takes no notice of `scroll-margin` for a field that is inside the window, so
 * a desktop, where the page itself scrolls, is moved by hand.
 */
const showWhole = ({ target, currentTarget }: React.FocusEvent) => {
  if (!target.matches(":focus-visible")) return;
  target.scrollIntoView?.({ block: "nearest" });
  // On a low phone the fields scroll inside a part that scrolls as well, and some browsers leave the
  // last one half below its edge.
  const around = currentTarget.closest<HTMLElement>("[data-scrolls-around]");
  if (around) {
    const below =
      target.getBoundingClientRect().bottom + OUTLINE - around.getBoundingClientRect().bottom;
    if (below > 0) around.scrollTop += below;
  }
  const margin = parseFloat(getComputedStyle(target).scrollMarginBottom) || 0;
  const hidden = target.getBoundingClientRect().bottom + margin - window.innerHeight;
  if (margin > 0 && hidden > 0) window.scrollBy(0, hidden);
};

/**
 * The only part that scrolls up to a tablet. No site footer goes in here: with the buttons
 * below, it would stand in the middle of the page. Its least height has to fit above the buttons on a
 * phone held sideways: they lie over whatever sticks out.
 */
export const ScrollArea = styled.div.attrs({ onFocus: showWhole })`
  flex: 1 1 0;
  min-height: 64px;
  padding: 0 ${({ theme }) => theme.spacing.lg} ${({ theme }) => theme.spacing.xs};
  overflow-y: auto;
  overscroll-behavior: var(--fields-overscroll, contain);
  /* What gets focus comes fully into view, with its outline. */
  scroll-padding: ${({ theme }) => theme.spacing.lg} 0;

  ${mq.desktop} {
    padding: 0;
    overflow: visible;
  }
`;

// ── The bar at the top ────────────────────────────────────────────────────────

export const EditorHeader = styled.header`
  display: flex;
  flex: none;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.xs};
  min-height: ${({ theme }) => theme.sizes.btnXl};
  padding: 0 ${({ theme }) => theme.spacing.xs};

  ${mq.desktop} {
    margin-bottom: ${({ theme }) => theme.spacing.md};
    padding: 0;
  }
`;

/** Whose page it is stands below the picture. Here it says what kind of page, as in practice. */
export const PlayerTitle = styled.h1`
  margin: 0;
  ${stageTitle}

  &:focus {
    outline: none;
  }
`;

/** Below the fields on a desktop, where the two columns before them have the list and the picture. */
export const DoneBar = styled.div`
  button {
    min-height: ${({ theme }) => theme.sizes.btnLg};
    margin: 0;
  }

  ${mq.desktop} {
    display: grid;
    ${PLAYER_COLUMNS}
    gap: ${({ theme }) => theme.spacing.xl};

    button {
      grid-column: 3;
    }
  }
`;

export const HeaderText = styled.div`
  flex: 1;
  min-width: 0;
`;

export const HeaderButton = styled.button`
  display: grid;
  flex: none;
  place-items: center;
  min-width: ${({ theme }) => theme.sizes.btnLg};
  min-height: ${({ theme }) => theme.sizes.btnLg};
  padding: 0;
  color: ${({ theme }) => theme.colors.textLink};
  background: transparent;
  border: none;
  border-radius: ${({ theme }) => theme.radii.lg};
  font: inherit;
  font-size: ${({ theme }) => theme.fontSizes.f20};
  cursor: pointer;
  touch-action: manipulation;

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: -2px;
  }

  &:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }
`;

// ── The lists of players ──────────────────────────────────────────────────────

/** Which of the three lists is in view, and new looks for many. */
export const RosterBar = styled.div`
  display: flex;
  flex: none;
  gap: ${({ theme }) => theme.spacing.sm};
  padding: ${({ theme }) => theme.spacing.s6} ${({ theme }) => theme.spacing.md};

  ${mq.desktop} {
    justify-content: flex-end;
    padding: 0;
  }
`;

export const RosterSwitch = styled.button`
  flex: 1;
  min-height: ${({ theme }) => theme.sizes.btnLg};
  padding: 0;
  color: ${({ theme }) => theme.colors.textLink};
  background: ${({ theme }) => theme.colors.bgSurface};
  border: 1px solid ${({ theme }) => theme.colors.borderPanel};
  border-radius: ${({ theme }) => theme.radii.lg};
  font: inherit;
  font-size: ${({ theme }) => theme.fontSizes.md};
  cursor: pointer;
  touch-action: manipulation;

  &[aria-pressed="true"] {
    color: ${({ theme }) => theme.colors.textPrimary};
    background: ${({ theme }) => theme.colors.borderCard};
    border-color: ${({ theme }) => theme.colors.borderForm};
    font-weight: 600;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: 2px;
  }
`;

/** Lineup beside bench and pitchers, where there is room. */
export const RosterColumns = styled.div`
  ${mq.desktop} {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: ${({ theme }) => theme.spacing.xl};
    align-items: start;
  }
`;

export const StageFrame = styled.div`
  position: relative;
  display: grid;
  place-items: center;
  container-type: size;
  grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
  height: 100%;
  overflow: hidden;
  background: ${({ theme }) => theme.colors.bgSurface};
  border-radius: ${({ theme }) => theme.radii.lg};

  /* Keep the drawing or model in the flexible row when the choices move to the edges. */
  > :nth-child(2) {
    grid-row: 2;
  }
`;

/** Room for the 3D load or retry message below the jerseys and for the selectors at the sides. */
export const DrawingFrame = styled.div`
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  box-sizing: border-box;
  padding: ${({ theme }) => theme.spacing.xs} 0
    calc(${({ theme }) => theme.sizes.btnLg} + ${({ theme }) => theme.spacing.xl});

  @container (height < 244px) {
    padding-inline: 64px;
  }
`;

export const PictureNote = styled.div`
  position: absolute;
  bottom: ${({ theme }) => theme.spacing.sm};
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.md};
  color: ${({ theme }) => theme.colors.textMuted};
  background: ${({ theme }) => theme.colors.bgSurface};
  border-radius: ${({ theme }) => theme.radii.lg};
  font-size: ${({ theme }) => theme.fontSizes.base};
`;

/** Keep the centre of the shot open, especially in a face close-up. */
export const UniformChoices = styled.div<{ $atCorners?: boolean }>`
  position: absolute;
  top: ${({ theme }) => theme.spacing.xs};
  left: ${({ theme }) => theme.spacing.xs};
  right: ${({ theme }) => theme.spacing.xs};
  z-index: 1;
  display: grid;
  justify-self: stretch;
  grid-template-columns: max-content 1fr max-content;
  gap: ${({ theme }) => theme.spacing.xs};
  pointer-events: none;

  /* On short, wide pictures only the sides are free. Keep taps in the middle for the camera. */
  button:nth-child(2) {
    grid-column: 3;
  }
  button:nth-child(3) {
    grid-column: 1;
  }

  ${({ $atCorners, theme }) =>
    $atCorners
      ? css`
          top: ${theme.spacing.sm};
          right: ${theme.spacing.sm};
          left: ${theme.spacing.sm};

          /* A low picture has its own buttons all the way down the sides, so these go beside them. */
          @container (min-height: 164px) and (max-height: 211.9px) {
            right: 60px;
            left: 60px;
          }
        `
      : css`
          /* On taller pictures the uniforms fill the width, so give these a row of their own. */
          @container (min-height: 244px) {
            position: static;
            display: flex;
            justify-content: center;
            flex-wrap: wrap;
            padding-bottom: ${theme.spacing.xs};
          }
        `}

  button {
    pointer-events: auto;
    min-height: 44px;
    min-width: 44px;
    padding: 0 ${({ theme }) => theme.spacing.sm};
    color: ${({ theme }) => theme.colors.textLink};
    background: ${({ theme }) => theme.colors.bgSurface};
    border: 1px solid ${({ theme }) => theme.colors.borderForm};
    border-radius: ${({ theme }) => theme.radii.lg};
    font: inherit;
    font-size: ${({ theme }) => theme.fontSizes.base};
    font-weight: 600;
    cursor: pointer;
    &[aria-pressed="true"] {
      color: ${({ theme }) => theme.colors.accentBright};
      border-color: currentColor;
      box-shadow: inset 0 -2px currentColor;
    }
    &:hover {
      color: ${({ theme }) => theme.colors.textPrimary};
    }
    &:focus-visible {
      outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
      outline-offset: -4px;
    }
  }
`;

const focusRing = css`
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: 2px;
  }
`;

export const StepList = styled.ol`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: ${({ theme }) => theme.spacing.sm};
  margin: 0;
  padding: 0 ${({ theme }) => theme.spacing.md};
  list-style: none;

  ${mq.desktop} {
    margin-bottom: ${({ theme }) => theme.spacing.lg};
    padding: 0;
  }
`;

export const StepButton = styled.button<{ $done: boolean }>`
  width: 100%;
  min-height: ${({ theme }) => theme.sizes.btnLg};
  padding: ${({ theme }) => theme.spacing.xs} 0;
  color: ${({ theme }) => theme.colors.textSecondaryLink};
  background: transparent;
  border: none;
  border-top: 4px solid
    ${({ theme, $done }) => ($done ? theme.colors.textNavDim : theme.colors.borderCard)};
  font: inherit;
  font-size: ${({ theme }) => theme.fontSizes.md};
  text-align: left;
  cursor: pointer;

  &[aria-current] {
    color: ${({ theme }) => theme.colors.textPrimary};
    border-top-color: ${({ theme }) => theme.colors.accentPrimary};
    font-weight: 700;
  }

  ${focusRing}
`;

export const CardDetail = styled.span`
  display: block;
  overflow-wrap: anywhere;
  color: ${({ theme }) => theme.colors.textMuted};
  font-size: ${({ theme }) => theme.fontSizes.label};
  font-weight: 400;
`;

/** Not on a phone, where nine rows fit without scrolling. */
export const RowDetail = styled(CardDetail)`
  ${mq.mobile} {
    display: none;
  }
`;

export const RowFace = styled(PlayerPicture)`
  width: 44px;
  height: 38px;
`;

export const Chevron = styled.span`
  color: ${({ theme }) => theme.colors.textSecondaryLink};
  font-size: ${({ theme }) => theme.fontSizes.xl};
`;

/** Stands out while the team can't be saved without it. */
export const FillCard = styled.div<{ $urgent: boolean }>`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.s10};
  margin-bottom: ${({ theme }) => theme.spacing.lg};
  padding: ${({ theme }) => theme.spacing.md} ${({ theme }) => theme.spacing.s14};
  color: ${({ theme }) => theme.colors.textPrimary};
  background: ${({ theme }) => theme.colors.bgSurface};
  border: 1px solid
    ${({ theme, $urgent }) => ($urgent ? theme.colors.accentPrimary : theme.colors.borderForm)};
  border-radius: ${({ theme }) => theme.radii.lg};

  > p {
    flex: 1 1 160px;
    margin: 0;
    font-weight: 600;
  }
`;

export const RosterList = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
`;

export const RowItem = styled.li<{ $dragged?: boolean }>`
  display: flex;
  align-items: stretch;
  background: ${({ theme }) => theme.colors.bgGame};
  border-bottom: 1px solid ${({ theme }) => theme.colors.borderDark};
  opacity: ${({ $dragged }) => ($dragged ? 0.5 : 1)};
`;

export const DragHandle = styled.button`
  flex: none;
  width: ${({ theme }) => theme.sizes.btnLg};
  color: ${({ theme }) => theme.colors.textHint};
  background: transparent;
  border: none;
  font-size: ${({ theme }) => theme.fontSizes.lg};
  cursor: grab;
  touch-action: none;

  ${focusRing}
`;

export const Grip = styled.span`
  margin-right: ${({ theme }) => theme.spacing.xs};
  font-size: ${({ theme }) => theme.fontSizes.base};
`;

export const OpenRow = styled.button`
  display: grid;
  grid-template-columns: 44px 34px minmax(0, 1fr) 34px 14px;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  flex: 1;
  width: 100%;
  min-width: 0;
  min-height: 52px;
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.xs};

  ${mq.mobile} {
    min-height: ${({ theme }) => theme.sizes.btnLg};
    padding-block: 0;
  }

  color: ${({ theme }) => theme.colors.textPrimary};
  background: transparent;
  border: none;
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.colors.bgSurface};
  }

  &[aria-current] {
    background: ${({ theme }) => theme.colors.bgInput};
    box-shadow: inset 3px 0 ${({ theme }) => theme.colors.accentPrimary};
  }

  ${focusRing}
`;

export const RowPosition = styled.span`
  color: ${({ theme }) => theme.colors.textSecondaryLink};
  font-size: ${({ theme }) => theme.fontSizes.base};
  font-weight: 700;
`;

export const RowName = styled.span`
  overflow-wrap: anywhere;
  font-weight: 600;
`;

export const RowNumber = styled.span`
  color: ${({ theme }) => theme.colors.textHint};
  font-size: ${({ theme }) => theme.fontSizes.label};
  text-align: right;
`;

export const RowProblem = styled.span`
  color: ${({ theme }) => theme.colors.textWarn};
`;

/** Offers to solve a position that two players have. */
export const SwapOffer = styled.div`
  display: grid;
  justify-items: start;
  gap: ${({ theme }) => theme.spacing.sm};
  margin-bottom: ${({ theme }) => theme.spacing.md};
  padding: ${({ theme }) => theme.spacing.s10} ${({ theme }) => theme.spacing.md};
  color: ${({ theme }) => theme.colors.textPrimary};
  background: ${({ theme }) => theme.colors.bgWarnSurface};
  border: 1px solid ${({ theme }) => theme.colors.borderWarn};
  border-radius: ${({ theme }) => theme.radii.md};
`;

export const LookTabs = styled.div`
  display: flex;
  flex: none;
  margin-bottom: ${({ theme }) => theme.spacing.md};
  border-bottom: 1px solid ${({ theme }) => theme.colors.borderCard};
`;

export const LookTab = styled.button`
  flex: 1;
  min-height: ${({ theme }) => theme.sizes.btnLg};
  color: ${({ theme }) => theme.colors.textSecondaryLink};
  background: transparent;
  border: none;
  border-bottom: 3px solid transparent;
  font: inherit;
  font-weight: 600;
  cursor: pointer;

  &[aria-selected="true"] {
    color: ${({ theme }) => theme.colors.textPrimary};
    border-bottom-color: ${({ theme }) => theme.colors.accentPrimary};
  }

  ${focusRing}
`;
