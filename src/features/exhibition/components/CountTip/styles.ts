import { focusRing } from "@shared/utils/focusRing";
import styled from "styled-components";

export const Tip = styled.aside`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing.sm};
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.xs}
    ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.md};
  border: 1px solid ${({ theme }) => theme.colors.borderCard};
  border-radius: ${({ theme }) => theme.radii.xl};
  color: ${({ theme }) => theme.colors.textBody};
  font-size: ${({ theme }) => theme.fontSizes.base};
`;

export const Text = styled.p`
  flex: 1;
  min-width: 0;
  margin: 0;
  padding-block: ${({ theme }) => theme.spacing.sm};
  line-height: 1.5;

  a {
    ${focusRing}
    position: relative;
    display: inline-block;
    color: ${({ theme }) => theme.colors.textLink};
  }

  /* A thumb's 44 px around one line of text, without pushing the lines apart. */
  a::before {
    content: "";
    position: absolute;
    inset: -${({ theme }) => theme.spacing.s14} 0;
  }
`;

export const Close = styled.button`
  display: grid;
  place-items: center;
  flex: none;
  width: ${({ theme }) => theme.sizes.btnLg};
  height: ${({ theme }) => theme.sizes.btnLg};
  padding: 0;
  border: 0;
  border-radius: ${({ theme }) => theme.radii.lg};
  background: none;
  color: ${({ theme }) => theme.colors.textDialog};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.accentBright};
  }
`;
