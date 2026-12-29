import { mq } from "@shared/utils/mediaQueries";
import styled, { css, keyframes } from "styled-components";

import { Window } from "../ConfirmWindow/styles";

const show = keyframes`
  from { opacity: 0; }
`;
const run = keyframes`
  from { transform: translateX(-100%); }
  to { transform: translateX(300%); }
`;

/* Only opacity and transform: those keep moving while the page itself is busy. */
const late = css`
  animation: ${show} 150ms 250ms backwards;
`;

export const Working = styled(Window)<{ $isNext: boolean }>`
  outline: none;
  ${({ $isNext }) => !$isNext && late}

  &::backdrop {
    ${({ $isNext }) => !$isNext && late}
  }

  p {
    margin: 0;
    padding: ${({ theme }) => theme.spacing.xl};
    color: ${({ theme }) => theme.colors.accentPrimary};
    font-size: ${({ theme }) => theme.fontSizes.dialogTitle};
    font-weight: 700;
    text-align: center;
  }
`;

export const Bar = styled.div`
  position: relative;
  flex: none;
  height: 4px;
  overflow: hidden;
  background: ${({ theme }) => theme.colors.borderFormAlpha30};

  &::after {
    content: "";
    position: absolute;
    inset: 0;
    background: ${({ theme }) => theme.colors.accentPrimary};
  }

  ${mq.motionOk} {
    &::after {
      width: 33%;
      will-change: transform;
      animation: ${run} 1.4s ease-in-out infinite;
    }
  }
`;
