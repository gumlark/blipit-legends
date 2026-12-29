import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

export const Pair = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: ${({ theme }) => theme.spacing.md};
  margin-block: ${({ theme }) => theme.spacing.md};

  ${mq.phone} {
    grid-template-columns: minmax(0, 1fr);
  }
`;

export const Waiting = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing.md};
  padding: ${({ theme }) => theme.spacing.lg};
  background: ${({ theme }) => theme.colors.bgVoid};
  color: ${({ theme }) => theme.colors.textBody};
  text-align: center;
`;
