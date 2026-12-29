import styled from "styled-components";

export const AtTheEnd = styled.div`
  flex: none;
  margin-top: auto;
  padding-top: ${({ theme }) => theme.spacing.lg};
`;

export const SrOnly = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
`;
