import {
  Actions,
  Artwork as Picture,
  HomeContainer as BaseContainer,
  PrimaryBtn,
  SecondaryBtn,
} from "@gumlark/blipit-components/game/Home/styles";
import { mq } from "@shared/utils/mediaQueries";
import styled, { css } from "styled-components";

/** A column, so that the footer goes to the bottom of a window with room to spare. */
export const HomeContainer = styled(BaseContainer)`
  display: flex;
  flex-direction: column;
  min-height: ${({ theme }) => theme.sizes.page};

  > * {
    flex: none;
    min-width: 0;
  }
  > footer {
    margin-top: auto;
  }
`;

/** On a phone the words can grow up over the picture, so it gets dark behind them. */
export const Artwork = styled(Picture)`
  ${mq.narrowHero} {
    ~ div {
      background: linear-gradient(transparent, ${({ theme }) => theme.colors.bgGameDeep} 9rem);
    }
  }
`;

/** One large button, and the other ways to play side by side for as long as their words fit. */
export const Play = styled(Actions)`
  ${mq.notMobile} {
    flex-flow: row wrap;
    max-width: none;

    > div > button {
      height: 100%;
    }
  }
  ${mq.mobile} {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.25rem), 1fr));
    max-width: 24rem;

    > div {
      grid-column: 1 / -1;
    }
  }
  ${mq.narrowHero} {
    max-width: none;
  }
`;

export const Way = styled(SecondaryBtn)<{ $stands?: boolean }>`
  min-height: ${({ theme }) => theme.sizes.btnXxl};
  padding: ${({ theme }) => theme.spacing.sm};
  ${({ $stands, theme }) =>
    $stands &&
    css`
      border-color: ${theme.colors.accentPrimary};
    `}

  ${mq.notMobile} {
    width: auto;
    padding-inline: ${({ theme }) => theme.spacing.xl};
  }
`;

export const Words = styled.span`
  min-width: 0;
  overflow-wrap: anywhere;
  color: inherit;
  text-align: center;

  small {
    display: block;
    margin-top: ${({ theme }) => theme.spacing.xxs};
    color: ${({ theme }) => theme.colors.textMuted};
    font-size: ${({ theme }) => theme.fontSizes.sub};
    font-weight: 500;
  }
`;

export const Club = styled.nav`
  h2 {
    margin: 0 ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
    color: ${({ theme }) => theme.colors.textMuted};
    font-size: ${({ theme }) => theme.fontSizes.bodyLg};
    font-weight: 600;
  }
`;

export const ClubList = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  background: ${({ theme }) => theme.colors.bgSurface};
  border: 1px solid ${({ theme }) => theme.colors.borderPanel};
  border-radius: ${({ theme }) => theme.radii.hero};

  li + li {
    border-top: 1px solid ${({ theme }) => theme.colors.borderPanel};
  }

  ${mq.desktop} {
    display: grid;
    grid-template-columns: 1.3fr repeat(3, 1fr);

    li + li {
      border-top: 0;
      border-left: 1px solid ${({ theme }) => theme.colors.borderPanel};
    }
  }
`;

export const ClubButton = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.lg};
  width: 100%;
  height: 100%;
  min-height: ${({ theme }) => theme.sizes.btnXxl};
  padding: ${({ theme }) => theme.spacing.s6} ${({ theme }) => theme.spacing.s18};
  background: none;
  border: 0;
  border-radius: ${({ theme }) => theme.radii.hero};
  color: ${({ theme }) => theme.colors.accentPrimary};
  text-align: left;
  cursor: pointer;

  /* The name on the left and what is in it on the right, or below where there's no room. */
  span {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0 ${({ theme }) => theme.spacing.md};
    overflow-wrap: anywhere;
  }
  b {
    color: ${({ theme }) => theme.colors.textDialog};
    font: 700 ${({ theme }) => theme.fontSizes.h2} / 1.2 ${({ theme }) => theme.fonts.heading};
    text-transform: uppercase;
  }
  small {
    color: ${({ theme }) => theme.colors.textMuted};
    font: 500 ${({ theme }) => theme.fontSizes.sub} / 1.4 ${({ theme }) => theme.fonts.sans};
  }
  > svg:last-child {
    color: ${({ theme }) => theme.colors.textHint};
  }

  /* The way back to what is being played comes first, a little larger. */
  li:first-child > & {
    min-height: ${({ theme }) => theme.spacing.s48};
    padding-block: ${({ theme }) => theme.spacing.md};

    b {
      font-size: ${({ theme }) => theme.fontSizes.displaySm};
    }
  }

  ${mq.canHover} {
    &:hover:enabled {
      background: ${({ theme }) => theme.colors.bgInput};
    }
  }
  &:active:enabled {
    background: ${({ theme }) => theme.colors.bgNavActive};
  }

  ${mq.desktop} {
    padding: ${({ theme }) => theme.spacing.xl};

    span {
      flex-direction: column;
      align-items: flex-start;
      justify-content: center;
      gap: ${({ theme }) => theme.spacing.xs};
    }
  }
`;

/**
 * Starting a league keeps its place and size when there is something to go on with. That gets the
 * only bright button then.
 */
export const Start = styled(PrimaryBtn)<{ $isQuiet?: boolean }>`
  ${({ $isQuiet, theme }) =>
    $isQuiet &&
    css`
      background: ${theme.colors.bgGameDeep}e6;
      border-color: ${theme.colors.borderForm};
      color: ${theme.colors.textDialog};

      &:hover {
        background: ${theme.colors.bgNavActive};
      }
      svg {
        color: ${theme.colors.accentPrimary};
      }
    `}
`;
