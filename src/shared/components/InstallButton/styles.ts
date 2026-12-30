import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

/** In the corner of the home picture. */
export const Install = styled.button`
  position: absolute;
  top: ${({ theme }) => theme.spacing.md};
  right: ${({ theme }) => theme.spacing.md};
  min-height: max(44px, ${({ theme }) => theme.sizes.btnLg});
  padding: 0 ${({ theme }) => theme.spacing.lg};
  background: ${({ theme }) => theme.colors.bgGameDeep};
  border: 1px solid ${({ theme }) => theme.colors.accentPrimary};
  border-radius: ${({ theme }) => theme.radii.md};
  color: ${({ theme }) => theme.colors.accentBright};
  font: inherit;
  font-weight: 700;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.colors.bgInput};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: 2px;
  }

  /* Large text grows up to the top of a narrow picture, and must stop below the button. */
  ${mq.narrowHero} {
    ~ div {
      padding-top: 72px;
    }
  }
`;

export const Text = styled.p`
  margin: 0 0 ${({ theme }) => theme.spacing.md};
  color: ${({ theme }) => theme.colors.textBody};
  line-height: 1.5;
`;
