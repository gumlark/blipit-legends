import { mq } from "@shared/utils/mediaQueries";
import styled, { css } from "styled-components";

/** The words in the slim bar at the top of a page with one player. */
export const stageTitle = css`
  color: ${({ theme }) => theme.colors.brandCream};
  font-family: ${({ theme }) => theme.fonts.heading};
  font-size: ${({ theme }) => theme.fontSizes.h1};
  line-height: 1.15;
  text-transform: uppercase;
`;

/** The picture with a name plate below it, so that no text is ever in front of the player. */
export const Card = styled.section<{ $framed: boolean }>`
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  min-width: 0;
  height: 100%;
  overflow: hidden;
  ${({ theme, $framed }) =>
    $framed &&
    css`
      box-sizing: border-box;
      background: ${theme.colors.bgSurface};
      border: 1px solid ${theme.colors.borderCard};
      border-radius: ${theme.radii.xl};

      /* The card has the frame. */
      [data-testid="uniform-model"],
      [data-testid="team-stage"] {
        border: 0;
        border-radius: 0;
      }

      /* A swipe up or down on the player scrolls the page, and one sideways turns the player. */
      [data-testid="uniform-model"] :has(> canvas) {
        touch-action: pan-y !important;
      }
    `}
`;

/**
 * It takes the height that the card leaves. A page can give it a height of its own instead, with
 * `--stage-picture-height`, and then the card grows with a long name.
 */
export const Picture = styled.div`
  flex: 1 1 auto;
  height: var(--stage-picture-height, 0);
  min-height: var(--stage-picture-height, 0);
`;

export const Plate = styled.div`
  display: grid;
  flex: none;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: stretch;
  gap: ${({ theme }) => theme.spacing.sm};
  padding: ${({ theme }) => theme.spacing.sm};
`;

const button = css`
  color: ${({ theme }) => theme.colors.textPrimary};
  background: ${({ theme }) => theme.colors.bgInput};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.lg};
  font: inherit;
  cursor: pointer;
  touch-action: manipulation;

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: 2px;
  }
  ${mq.canHover} {
    &:hover:not([aria-disabled="true"]) {
      border-color: ${({ theme }) => theme.colors.accentBright};
    }
  }
`;

export const Step = styled.button<{ $isForward: boolean }>`
  ${button}
  display: grid;
  place-items: center;
  width: 52px;
  min-height: 52px;
  padding: 0;

  &[aria-disabled="true"] {
    color: ${({ theme }) => theme.colors.textMuted};
    background: transparent;
    border-style: dashed;
    cursor: default;
  }
  svg {
    ${({ $isForward }) => $isForward && "transform: scaleX(-1);"}
  }
  ${mq.phoneLandscape} {
    min-height: 44px;
  }
  /* The name needs the room on the narrowest phones. */
  @container (max-width: 330px) {
    width: 44px;
  }
`;

export const Another = styled.button`
  ${button}
  /* As wide as its longest word. */
  width: min-content;
  min-width: 84px;
  padding: 0 ${({ theme }) => theme.spacing.sm};
  font-size: ${({ theme }) => theme.fontSizes.base};
  font-weight: 600;
`;

/** The name is the way to everybody else, so it looks like a menu that opens. */
export const NameButton = styled.button`
  ${button}
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.xs};
  min-width: 0;
  min-height: 44px;
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};

  /* Here the words often take a row more. A page can keep room for it. */
  @container (max-width: 352px) {
    min-height: var(--stage-narrow-name-height, 44px);
  }

  > svg {
    flex: none;
    transform: rotate(-90deg);
  }
`;

export const Words = styled.span`
  display: grid;
  flex: 1;
  align-content: center;
  min-width: 0;
  text-align: center;
`;

export const Name = styled.strong`
  color: ${({ theme }) => theme.colors.textPrimary};
  font-size: ${({ theme }) => theme.fontSizes.lg};
  line-height: 1.2;
  overflow-wrap: anywhere;
`;

export const Facts = styled.span`
  color: ${({ theme }) => theme.colors.textBody};
  font-size: ${({ theme }) => theme.fontSizes.base};
  line-height: 1.3;
  overflow-wrap: anywhere;
`;
