import styled from "styled-components";

export const Options = styled.div`
  display: grid;
  grid-template-columns: 96px 96px;
  grid-auto-rows: minmax(50px, auto);
  gap: ${({ theme }) => theme.spacing.sm};
`;

export const Later = styled.small`
  display: block;
  color: ${({ theme }) => theme.colors.textMuted};
  font-weight: 500;
`;
