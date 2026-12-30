import styled from "styled-components";

export const Setting = styled.div`
  grid-column: 1 / -1;
  align-items: center;
`;

export const Choice = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.md};
  min-height: 44px;
  padding: 0 ${({ theme }) => theme.spacing.md};
  color: ${({ theme }) => theme.colors.textDialog};
  font-size: ${({ theme }) => theme.fontSizes.subLg};
  font-weight: 600;
  overflow-wrap: anywhere;
  cursor: pointer;

  input {
    flex: none;
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: ${({ theme }) => theme.colors.accentPrimary};
  }
`;

export const Note = styled.p`
  margin: 0;
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.md}
    ${({ theme }) => theme.spacing.md};
  color: ${({ theme }) => theme.colors.textBody};
  font-size: ${({ theme }) => theme.fontSizes.sub};

  a {
    display: inline-block;
    padding: ${({ theme }) => theme.spacing.md} 0;
    color: ${({ theme }) => theme.colors.accentPrimary};
  }
`;
