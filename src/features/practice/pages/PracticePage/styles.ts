import { mq } from "@shared/utils/mediaQueries";
import { Link } from "react-router";
import styled from "styled-components";

export const HomeLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  min-height: ${({ theme }) => theme.sizes.btnLg};
  padding-right: ${({ theme }) => theme.spacing.md};
  color: ${({ theme }) => theme.colors.textLink};
  font-size: ${({ theme }) => theme.fontSizes.bodyLg};
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: -2px;
    border-radius: ${({ theme }) => theme.radii.sm};
  }
`;

/** The page's own landmark: `PageContainer` has the footer in it too. */
export const Content = styled.main`
  h1 {
    margin: ${({ theme }) => theme.spacing.sm} 0 ${({ theme }) => theme.spacing.xs};
    color: ${({ theme }) => theme.colors.textDialog};
    font: 700 ${({ theme }) => theme.fontSizes.displayMd} / 1.2
      ${({ theme }) => theme.fonts.heading};
    text-transform: uppercase;

    ${mq.mobile} {
      font-size: ${({ theme }) => theme.fontSizes.h1};
    }
  }
`;

export const Lead = styled.p`
  margin: ${({ theme }) => theme.spacing.xs} 0 ${({ theme }) => theme.spacing.lg};
  color: ${({ theme }) => theme.colors.textMuted};
  font-size: ${({ theme }) => theme.fontSizes.bodyLg};
  line-height: 1.5;
`;

export const Kinds = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${({ theme }) => theme.spacing.md};

  h2 {
    margin: 0;
    font: 700 ${({ theme }) => theme.fontSizes.displaySm} / 1.1
      ${({ theme }) => theme.fonts.heading};
    text-transform: uppercase;
    color: ${({ theme }) => theme.colors.textDialog};
  }
  p {
    margin: ${({ theme }) => theme.spacing.xs} 0 0;
    color: ${({ theme }) => theme.colors.textBody};
    font-size: ${({ theme }) => theme.fontSizes.bodyLg};
    line-height: 1.4;
  }

  ${mq.desktop} {
    grid-template-columns: minmax(0, 1fr) 20rem;
    align-items: start;
    gap: ${({ theme }) => theme.spacing.lg};
  }
`;

export const Batting = styled.section`
  overflow: hidden;
  background: ${({ theme }) => theme.colors.bgSurface};
  border: 1px solid ${({ theme }) => theme.colors.accentPrimary};
  border-radius: ${({ theme }) => theme.radii.hero};

  img {
    display: block;
    width: 100%;
    height: clamp(120px, 30dvh, 340px);
    object-fit: cover;
    object-position: 70% 22%;
  }
  > div {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: ${({ theme }) => theme.spacing.lg};
    padding: ${({ theme }) => theme.spacing.lg} ${({ theme }) => theme.spacing.s18};

    > div {
      flex: 1 1 14rem;
      min-width: 0;
    }
  }
  button {
    flex: 1 1 11rem;
    width: auto;
    max-width: none;
    &:focus-visible {
      outline: 2px solid ${({ theme }) => theme.colors.textDialog};
      outline-offset: 2px;
    }
  }

  ${mq.narrowHero} {
    img {
      object-position: 50% 14%;
    }
  }
  ${mq.notMobile} {
    button {
      flex: 0 0 auto;
      padding-inline: ${({ theme }) => theme.spacing.xxxl};
    }
  }
`;

/** Not there yet, so it stays small and quiet. */
export const Pitching = styled.section`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.md};
  padding: ${({ theme }) => theme.spacing.md} ${({ theme }) => theme.spacing.s18};
  border: 1px solid ${({ theme }) => theme.colors.borderPanel};
  border-radius: ${({ theme }) => theme.radii.hero};
  color: ${({ theme }) => theme.colors.textMuted};

  > div {
    flex: 1 1 9rem;
    min-width: 0;
  }
  h2 {
    color: ${({ theme }) => theme.colors.textMuted};
    font-size: ${({ theme }) => theme.fontSizes.h2};
  }
  p {
    color: ${({ theme }) => theme.colors.textMuted};
    font-size: ${({ theme }) => theme.fontSizes.subLg};
  }

  ${mq.desktop} {
    flex-direction: column;
    align-items: flex-start;
    padding: ${({ theme }) => theme.spacing.xxl};

    > div {
      flex: none;
    }
  }
`;

/** Turned off, so it is words and a lock without anything that looks like a button. */
export const Soon = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  padding: 0;
  background: none;
  border: 0;
  color: ${({ theme }) => theme.colors.textMuted};
  font: 600 ${({ theme }) => theme.fontSizes.subLg} ${({ theme }) => theme.fonts.sans};
  cursor: default;
`;
