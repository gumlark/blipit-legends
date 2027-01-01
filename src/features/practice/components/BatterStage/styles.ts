import styled from "styled-components";

export const Still = styled.div`
  display: grid;
  place-content: center;
  justify-items: center;
  gap: ${({ theme }) => theme.spacing.lg};
  width: 100%;
  height: 100%;
  background: ${({ theme }) => theme.colors.bgSurface};
`;

export const Load = styled.button`
  min-height: ${({ theme }) => theme.sizes.btnLg};
  padding: 0 ${({ theme }) => theme.spacing.lg};
  color: ${({ theme }) => theme.colors.textLink};
  background: ${({ theme }) => theme.colors.bgInput};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.lg};
  font: inherit;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: 2px;
  }
`;

/** For players from before everybody had a face. */
export const NoFace = styled.span`
  display: grid;
  place-items: center;
  color: ${({ theme }) => theme.colors.textMuted};
`;
