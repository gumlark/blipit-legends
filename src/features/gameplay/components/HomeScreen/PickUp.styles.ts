import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

export const Section = styled.section`
  h2 {
    margin: 0 ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
    color: ${({ theme }) => theme.colors.textMuted};
    font-size: ${({ theme }) => theme.fontSizes.bodyLg};
    font-weight: 600;
  }

  > div {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr));
    gap: ${({ theme }) => theme.spacing.sm};
  }
`;

export const Card = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.sm};
  padding: ${({ theme }) => theme.spacing.s14} ${({ theme }) => theme.spacing.s18};
  background: ${({ theme }) => theme.colors.bgSurface};
  border: 1px solid ${({ theme }) => theme.colors.accentPrimary};
  border-radius: ${({ theme }) => theme.radii.hero};
  overflow-wrap: anywhere;

  p {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 ${({ theme }) => theme.spacing.md};
    margin: 0;
    font-size: ${({ theme }) => theme.fontSizes.sub};

    b {
      color: ${({ theme }) => theme.colors.accentPrimary};
      font-weight: 650;
    }
    span {
      color: ${({ theme }) => theme.colors.textMuted};
    }
  }

  > div {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.lg};
    margin-top: auto;

    > span {
      color: ${({ theme }) => theme.colors.textDialog};
      font-size: ${({ theme }) => theme.fontSizes.body};
    }
    button {
      flex: 0 1 auto;
      width: auto;
      min-width: min(100%, 10rem);
      max-width: 100%;

      /* All of the card can be tapped, because the button can be just below a phone's screen. */
      &::after {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: ${({ theme }) => theme.radii.hero};
      }
    }
  }
`;

/** Like a scoreboard: the team on the left and its runs on the right. */
export const Score = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: ${({ theme }) => theme.spacing.lg};
    color: ${({ theme }) => theme.colors.textDialog};
    font: 700 ${({ theme }) => theme.fontSizes.displaySm} / 1.25
      ${({ theme }) => theme.fonts.heading};
  }
  span,
  b {
    min-width: 0;
    color: inherit;
    font: inherit;
  }
  b {
    flex: none;
  }
`;

export const Lines = styled.ul`
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  background: ${({ theme }) => theme.colors.bgSurface};
  border: 1px solid ${({ theme }) => theme.colors.borderPanel};
  border-radius: ${({ theme }) => theme.radii.hero};

  li {
    flex: 0 1 auto;
  }
  li + li {
    border-top: 1px solid ${({ theme }) => theme.colors.borderPanel};
  }
`;

export const Slim = styled.button`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.md};
  width: 100%;
  min-height: ${({ theme }) => theme.sizes.btnXxl};
  padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.s18};
  background: none;
  border: 0;
  border-radius: ${({ theme }) => theme.radii.hero};
  color: ${({ theme }) => theme.colors.textHint};
  text-align: left;
  cursor: pointer;

  /* With large letters, the words to the right go below. */
  span {
    flex: 1 1 8rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  b {
    color: ${({ theme }) => theme.colors.textDialog};
    font-size: ${({ theme }) => theme.fontSizes.body};
    font-weight: 600;
  }
  small {
    display: block;
    color: ${({ theme }) => theme.colors.textMuted};
    font-size: ${({ theme }) => theme.fontSizes.sub};
  }
  em {
    flex: none;
    color: ${({ theme }) => theme.colors.accentBright};
    font-size: ${({ theme }) => theme.fontSizes.sub};
    font-style: normal;
    font-weight: 600;
  }

  ${mq.canHover} {
    &:hover {
      background: ${({ theme }) => theme.colors.bgInput};
    }
  }
  &:active {
    background: ${({ theme }) => theme.colors.bgNavActive};
  }
`;

export const More = styled.li`
  display: flex;
  flex-wrap: wrap;
  gap: 0 ${({ theme }) => theme.spacing.lg};
  padding: 0 ${({ theme }) => theme.spacing.s18};

  button {
    min-height: ${({ theme }) => theme.sizes.btnLg};
    padding: 0;
    background: none;
    border: 0;
    color: ${({ theme }) => theme.colors.textLink};
    font-size: ${({ theme }) => theme.fontSizes.sub};
    text-decoration: underline;
    cursor: pointer;
  }
`;
