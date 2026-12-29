import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

/** Side by side where there is room, or on a phone held sideways where height is short. */
export const Panel = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing.md};
  width: min(320px, 100%);

  > section {
    display: grid;
    gap: ${({ theme }) => theme.spacing.xs};
    align-content: start;
  }

  ${mq.notMobile} {
    grid-template-columns: 1fr 1fr;
    width: 560px;
  }

  ${mq.phoneLandscape} {
    grid-template-columns: 1fr 1fr;
    width: 560px;
  }
`;

export const Switches = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing.sm};
`;

export const Keys = styled.dl`
  display: grid;
  grid-template-columns: auto auto;
  gap: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.md};
  margin: 0;
  font: ${({ theme }) => theme.fontSizes.base} ${({ theme }) => theme.fonts.sans};

  dt {
    font-weight: 700;
    text-align: right;
  }

  dd {
    margin: 0;
  }
`;
