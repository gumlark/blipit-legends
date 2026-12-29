import { mq } from "@shared/utils/mediaQueries";
import styled, { css } from "styled-components";

/** The picture with a name plate below it, so that no text is ever in front of the player. */
export const Card = styled.section`
  min-width: 0;
  overflow: hidden;
  background: ${({ theme }) => theme.colors.bgSurface};
  border: 1px solid ${({ theme }) => theme.colors.borderCard};
  border-radius: ${({ theme }) => theme.radii.xl};
`;

/** Tall enough to see at a glance who is tall and who is not. */
export const Picture = styled.div`
  width: 100%;
  height: 440px;

  /* The card has the frame. */
  [data-testid="uniform-model"] {
    border: 0;
    border-radius: 0;
  }

  /* A swipe up or down on the player scrolls the page, and one sideways turns the player. */
  [data-testid="uniform-model"] :has(> canvas) {
    touch-action: pan-y !important;
  }

  ${mq.phone} {
    height: clamp(230px, calc(100dvh - 430px), 430px);
  }
  ${mq.phoneLandscape} {
    height: 230px;
  }
`;

export const Still = styled.div`
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  background: ${({ theme }) => theme.colors.bgSurface};
`;

export const Plate = styled.div`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  padding: ${({ theme }) => theme.spacing.sm};
  text-align: center;
`;

export const Next = styled.button<{ $isForward?: boolean }>`
  display: grid;
  place-items: center;
  width: 48px;
  height: 64px;
  padding: 0;
  background: ${({ theme }) => theme.colors.bgInput};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.lg};
  color: ${({ theme }) => theme.colors.textPrimary};
  cursor: pointer;

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: 2px;
  }
  ${({ $isForward }) =>
    $isForward &&
    css`
      svg {
        transform: scaleX(-1);
      }
    `}
`;

export const Name = styled.h2`
  margin: 0;
  color: ${({ theme }) => theme.colors.textPrimary};
  font-size: ${({ theme }) => theme.fontSizes.display};

  ${mq.phone} {
    display: none;
  }
`;

/** On upright phones the name is also the list of everybody. */
export const NameMenu = styled.div`
  display: none;

  select {
    min-height: 44px;
    font-weight: 700;
    text-align: center;
    text-align-last: center;
    text-overflow: ellipsis;
  }

  ${mq.phone} {
    display: block;
  }
`;

export const Facts = styled.p`
  margin: ${({ theme }) => theme.spacing.xs} 0 0;
  color: ${({ theme }) => theme.colors.textBody};
  font-size: ${({ theme }) => theme.fontSizes.base};
`;

export const Ratings = styled.ul`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0 ${({ theme }) => theme.spacing.md};
  margin: ${({ theme }) => theme.spacing.xs} 0 0;
  padding: 0;
  list-style: none;
  color: ${({ theme }) => theme.colors.textBody};
  font-size: ${({ theme }) => theme.fontSizes.base};

  strong {
    color: ${({ theme }) => theme.colors.textScoreHeader};
  }
`;
