import styled from "styled-components";

/** A label with what it is for, well apart from the next one. */
export const Field = styled.div`
  width: 100%;

  & + & {
    margin-top: ${({ theme }) => theme.spacing.lg};
  }

  select {
    min-height: 44px;
  }
`;
