import { Body, Window } from "@shared/components/ConfirmWindow/styles";
import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

export const Group = styled.section`
  & + & {
    margin-top: ${({ theme }) => theme.spacing.lg};
  }
`;

export const Title = styled.h3`
  margin: 0 0 ${({ theme }) => theme.spacing.xs};
  color: ${({ theme }) => theme.colors.textSecondaryLink};
  font-size: ${({ theme }) => theme.fontSizes.label};
  font-weight: 600;
  letter-spacing: ${({ theme }) => theme.letterSpacing.wider};
  text-transform: uppercase;
`;

export const People = styled.ul`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  margin: 0;
  padding: 0;
  list-style: none;
`;

export const Choice = styled.button`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.s10};
  width: 100%;
  min-height: ${({ theme }) => theme.sizes.btnXl};
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
  color: ${({ theme }) => theme.colors.textPrimary};
  background: transparent;
  border: 0;
  border-radius: ${({ theme }) => theme.radii.lg};
  font: inherit;
  text-align: left;
  cursor: pointer;
  touch-action: manipulation;

  ${mq.canHover} {
    &:hover {
      background: ${({ theme }) => theme.colors.bgSurface};
    }
  }
  /* A bar and a bolder name as well as another color. */
  &[aria-current] {
    background: ${({ theme }) => theme.colors.bgInput};
    box-shadow: inset 4px 0 ${({ theme }) => theme.colors.accentPrimary};
    font-weight: 700;
  }
  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: -3px;
  }
  ${mq.forcedColors} {
    &[aria-current] {
      outline: 2px solid;
      outline-offset: -2px;
    }
  }
`;

/** Has its size before there is anything in it, so that nothing moves. */
export const Face = styled.span`
  display: block;
  width: 44px;
  height: 38px;
  overflow: hidden;
  background: ${({ theme }) => theme.colors.bgInput};
  border-radius: ${({ theme }) => theme.radii.md};

  > * {
    width: 100%;
    height: 100%;
  }
`;

export const Who = styled.span`
  min-width: 0;
  font-size: ${({ theme }) => theme.fontSizes.md};
  line-height: 1.25;
  overflow-wrap: anywhere;
`;

export const Detail = styled.span`
  display: block;
  color: ${({ theme }) => theme.colors.textBody};
  font-size: ${({ theme }) => theme.fontSizes.label};
  font-weight: 400;
`;

export const Aside = styled.span`
  display: grid;
  justify-items: end;
  color: ${({ theme }) => theme.colors.textBody};
  font-size: ${({ theme }) => theme.fontSizes.label};
  font-weight: 400;
  line-height: 1.3;
`;

/** Scrolls by itself, so that the picture stays in view. */
export const Side = styled.nav`
  position: relative;
  max-height: inherit;
  overflow-y: auto;
  overscroll-behavior: contain;
`;

export const WideWindow = styled(Window)`
  width: min(480px, calc(100vw - 24px));
`;

export const Top = styled.div`
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing.sm};
  padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.sm}
    ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.lg};
  border-bottom: 1px solid ${({ theme }) => theme.colors.borderFormAlpha30};

  > h2 {
    margin: 0;
  }
`;

export const Close = styled.button`
  display: grid;
  flex: none;
  place-items: center;
  width: ${({ theme }) => theme.sizes.btnLg};
  height: ${({ theme }) => theme.sizes.btnLg};
  padding: 0;
  color: ${({ theme }) => theme.colors.textLink};
  background: none;
  border: 0;
  border-radius: ${({ theme }) => theme.radii.lg};
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: -2px;
  }
`;

export const Listed = styled(Body)`
  padding: ${({ theme }) => theme.spacing.md} ${({ theme }) => theme.spacing.sm};
  overscroll-behavior: contain;
`;
