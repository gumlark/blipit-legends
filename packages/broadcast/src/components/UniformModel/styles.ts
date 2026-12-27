import styled from "styled-components";

/** As large as whatever it is put in. */
export const ModelFrame = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: ${({ theme }) => theme.colors.fieldGrass};
  border-radius: ${({ theme }) => theme.radii.lg};
  & > [role="group"] {
    flex: none;
    background: ${({ theme }) => theme.colors.bgSurface};
    padding-top: ${({ theme }) => theme.spacing.xs};
  }
`;

export const ModelPicture = styled.div`
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
`;

export const Surface = styled.div<{ $shown: boolean }>`
  position: absolute;
  inset: 0;
  visibility: ${({ $shown }) => ($shown ? "visible" : "hidden")};

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.bgSurface};
    outline-offset: -4px;
    box-shadow: inset 0 0 0 6px ${({ theme }) => theme.colors.accentBright};
  }

  & > canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
`;

export const StandIn = styled.div`
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
`;

/** At the foot of the picture, so that it doesn't cover the drawing. */
export const ModelNote = styled.p`
  position: absolute;
  bottom: ${({ theme }) => theme.spacing.sm};
  left: 50%;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.md};
  width: max-content;
  max-width: calc(100% - ${({ theme }) => theme.spacing.lg});
  margin: 0;
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.md};
  transform: translateX(-50%);
  color: ${({ theme }) => theme.colors.textPrimary};
  background: ${({ theme }) => theme.colors.bgSurface};
  border-radius: ${({ theme }) => theme.radii.lg};
  font-size: ${({ theme }) => theme.fontSizes.base};
`;
