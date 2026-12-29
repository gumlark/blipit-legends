import styled from "styled-components";

import { focusRing } from "../shared.styles";

export const Pages = styled.ul`
  margin: ${({ theme }) => theme.spacing.xs} 0 0;
  padding: 0;
  list-style: none;

  li {
    border-top: 1px solid ${({ theme }) => theme.colors.borderPanel};
  }
`;

/** Leads to a second page, and says what is chosen there. */
export const PageRow = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  width: 100%;
  min-height: ${({ theme }) => theme.sizes.btnLg};
  padding: ${({ theme }) => theme.spacing.xs} 0;
  background: transparent;
  border: 0;
  border-radius: ${({ theme }) => theme.radii.lg};
  color: ${({ theme }) => theme.colors.textPrimary};
  font: inherit;
  font-size: ${({ theme }) => theme.fontSizes.md};
  text-align: left;
  cursor: pointer;

  strong {
    flex: 1 1 auto;
  }
  span {
    color: ${({ theme }) => theme.colors.textMuted};
    text-align: right;
  }
  &::after {
    content: "";
    flex: none;
    width: 7px;
    height: 7px;
    margin: 0 ${({ theme }) => theme.spacing.xs};
    border: solid ${({ theme }) => theme.colors.textScoreHeader};
    border-width: 2px 2px 0 0;
    rotate: 45deg;
  }
  &:hover {
    background: ${({ theme }) => theme.colors.helpButtonBgHover};
  }
  ${focusRing}
`;

export const Field = styled.label`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  min-height: ${({ theme }) => theme.sizes.btnXl};
  font-size: ${({ theme }) => theme.fontSizes.md};
`;

export const Check = styled.label`
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: ${({ theme }) => theme.sizes.btnLg};
  font-size: ${({ theme }) => theme.fontSizes.md};
  cursor: pointer;

  input {
    width: 22px;
    height: 22px;
    accent-color: ${({ theme }) => theme.colors.accentPrimary};
  }
`;

export const Channel = styled.div`
  display: grid;
  grid-template-columns: 7.5em minmax(0, 1fr) auto;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  font-size: ${({ theme }) => theme.fontSizes.md};

  input {
    width: 100%;
    height: ${({ theme }) => theme.sizes.btnLg};
    accent-color: ${({ theme }) => theme.colors.accentPrimary};
    cursor: pointer;
  }
`;

export const Keys = styled.dl`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.lg};
  margin: 0 0 ${({ theme }) => theme.spacing.sm};
  color: ${({ theme }) => theme.colors.textMuted};
  font-size: ${({ theme }) => theme.fontSizes.base};

  div {
    display: flex;
    gap: ${({ theme }) => theme.spacing.s6};
  }
  dt {
    color: ${({ theme }) => theme.colors.textPrimary};
    font-weight: 700;
  }
  dd {
    margin: 0;
  }
`;
