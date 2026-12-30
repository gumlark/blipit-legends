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

  /* The shared buttons draw "Reset view" just like "Turn left". Here it is a frame round a dot. */
  [data-testid="look-reset"] {
    svg {
      display: none;
    }
    &::before {
      content: "";
      width: 24px;
      height: 24px;
      background: currentColor;
      forced-color-adjust: none;
      mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5'/%3E%3Ccircle cx='12' cy='12' r='2.5' fill='%23000'/%3E%3C/svg%3E")
        center / contain no-repeat;
    }
  }
`;

export const ModelPicture = styled.div`
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
`;

export const Surface = styled.div<{ $shown: boolean; $outdated: boolean }>`
  position: absolute;
  inset: 0;
  visibility: ${({ $shown }) => ($shown ? "visible" : "hidden")};
  /* Mostly the next player is there sooner than this, and then nothing flickers. */
  opacity: ${({ $outdated }) => ($outdated ? 0 : 1)};
  transition: opacity 0s ${({ $outdated }) => ($outdated ? "150ms" : "0s")};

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
