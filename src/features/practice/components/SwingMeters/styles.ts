import { mq } from "@shared/utils/mediaQueries";
import styled, { css } from "styled-components";

import { EDGE, good, resultHeight } from "../BattingStage/styles";

type Way = "across" | "up";

export const Scale = styled.div<{ $way: Way }>`
  position: relative;
  border: 1px solid ${({ theme }) => theme.colors.brandCream};
  border-radius: ${({ theme }) => theme.radii.pill};
  background: color-mix(
    in srgb,
    ${({ theme }) => theme.colors.brandCream} 30%,
    ${({ theme }) => theme.colors.bgVoid}
  );
  ${({ $way, theme }) =>
    $way === "across"
      ? css`
          height: 14px;
          margin-top: ${theme.spacing.md};
        `
      : css`
          width: 14px;
          margin: 0 ${theme.spacing.s6};
        `}
`;

/** Where it should have been. It turns green only when the other meter was right as well. */
export const Zone = styled.span<{ $isGood: boolean }>`
  position: absolute;
  inset: 0;
  background: ${({ theme, $isGood }) =>
    $isGood ? theme.colors.statusSuccess : theme.colors.brandCream};
`;

export const Mark = styled.span<{ $way: Way; $isOff?: boolean }>`
  position: absolute;
  background: ${({ theme, $isOff }) =>
    $isOff ? theme.colors.statusWarn : theme.colors.textPrimary};
  border: 2px solid ${({ theme }) => theme.colors.bgVoid};
  border-radius: ${({ theme }) => theme.radii.sm};
  ${({ $way }) =>
    $way === "across"
      ? css`
          inset-block: -6px;
          width: 9px;
          margin-left: -4.5px;
        `
      : css`
          inset-inline: -7px;
          height: 11px;
          margin-top: -5.5px;
        `}
`;

export const Ends = styled.div`
  display: flex;
  justify-content: space-between;
  margin-top: ${({ theme }) => theme.spacing.s6};
  font: 600 ${({ theme }) => theme.fontSizes.label} ${({ theme }) => theme.fonts.sans};
`;

/** Across the plate from the hitter, above the words. Sideways it is next to them. */
export const Panel = styled.div<{
  $side: "left" | "right";
  $isLifted: boolean;
  $isShort: boolean;
  $isGood: boolean;
}>`
  position: absolute;
  /* On a short phone just above the Swing button, or above where that would be. */
  bottom: ${({ $isShort, $isLifted }) =>
    $isShort ? ($isLifted ? "128px" : "24px") : `calc(${resultHeight($isLifted)}px + 10px)`};
  ${({ $side }) => $side}: max(${EDGE}, calc(50% - 300px));
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.md};
  width: 106px;
  height: clamp(150px, 26dvh, 210px);
  padding: ${({ theme }) => theme.spacing.sm};
  background: ${({ theme }) => theme.colors.overlayDark};
  border-radius: ${({ theme }) => theme.radii.card};
  font: 600 ${({ theme }) => theme.fontSizes.label} ${({ theme }) => theme.fonts.sans};
  pointer-events: none;
  ${({ $isGood }) => $isGood && good}

  ${mq.phoneLandscape} {
    inset: 72px auto auto auto;
    ${({ $side }) => $side}: calc(${EDGE} + 236px + ${({ theme }) => theme.spacing.md});
  }
`;

export const Column = styled.div`
  display: flex;
  flex: 1;
  padding-bottom: ${({ theme }) => theme.spacing.xs};
`;

export const Names = styled.div`
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  margin: -0.4em 0 -0.4em ${({ theme }) => theme.spacing.s6};
  color: ${({ theme }) => theme.colors.textMuted};

  [data-is] {
    color: ${({ theme }) => theme.colors.textPrimary};
    font-weight: 800;
  }
`;
