import { Card } from "@feat/careerStats/components/CareerCard/styles";
import { PageContainer } from "@shared/components/PageLayout/styles";
import { focusRing } from "@shared/utils/focusRing";
import styled from "styled-components";

export {
  GamesStatus,
  MoreButton,
  SectionLabel,
  StatsTable,
  TabBar,
  TabBtn,
  TableWrapper,
  Td,
  Th,
} from "../../styles";

export const PlayerCareerContainer = styled(PageContainer)`
  /* Keep the card’s dark ink on cream and the ring inside the scrolling table. */
  ${Card} :is(button, [tabindex]):focus-visible {
    outline-offset: -2px;
  }
`;

/** Prev/Next navigation row. */
export const NavRow = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing.sm};
  margin-bottom: ${({ theme }) => theme.spacing.lg};
`;

/** Prev/Next button. */
export const NavBtn = styled.button`
  ${focusRing}
  background: ${({ theme }) => theme.colors.bgSurfaceAlt};
  border: 1px solid ${({ theme }) => theme.colors.borderLog};
  color: ${({ theme }) => theme.colors.textLight};
  padding: ${({ theme }) => theme.spacing.s6} ${({ theme }) => theme.spacing.s14};
  border-radius: ${({ theme }) => theme.radii.sm};
  cursor: pointer;
  font-size: ${({ theme }) => theme.fontSizes.base};
  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.bgPaginationHover};
    color: ${({ theme }) => theme.colors.textPrimary};
  }
  &:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }
`;
