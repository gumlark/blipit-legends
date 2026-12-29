import styled from "styled-components";

/** Says that the game made this team. */
export const AutoTag = styled.span`
  margin-right: ${({ theme }) => theme.spacing.s6};
  padding: 0 ${({ theme }) => theme.spacing.s6};
  border: 1px solid currentColor;
  border-radius: 999px;
  white-space: nowrap;
`;

export const LockNote = styled.p`
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing.s6};
  margin: ${({ theme }) => theme.spacing.s6} 0 0;
  color: ${({ theme }) => theme.colors.textSecondaryLink};
  font-size: ${({ theme }) => theme.fontSizes.label};

  svg {
    flex: none;
  }
`;
