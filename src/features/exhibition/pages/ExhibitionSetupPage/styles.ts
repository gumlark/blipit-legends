import { LogoBox } from "@feat/teamLogos/components/TeamLogo/styles";
import {
  Settings as BaseSettings,
  SetupForm as BaseSetupForm,
} from "@gumlark/blipit-components/game/Exhibition/styles";
import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

import { Club } from "../../components/CustomTeamMatchup/styles";
import { FieldGroup, FieldLabel, SectionLabel } from "../../styles";

export * from "@gumlark/blipit-components/game/Exhibition/styles";
export { PageContainer } from "@shared/components/PageLayout/styles";

export const SetupForm = styled(BaseSetupForm)`
  ${mq.shortNotMobile} {
    ${Club} {
      padding-block: ${({ theme }) => theme.spacing.sm};
    }

    ${Club} ${LogoBox} {
      width: ${({ theme }) => theme.sizes.btnLg};
      height: ${({ theme }) => theme.sizes.btnLg};
    }
  }

  ${mq.phone} {
    ${Club} {
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      overflow-wrap: anywhere;

      ${LogoBox} {
        width: ${({ theme }) => theme.sizes.btnLg};
        height: ${({ theme }) => theme.sizes.btnLg};
      }

      select {
        grid-column: 1 / -1;
      }
    }
  }
`;

export const Settings = styled(BaseSettings)`
  ${mq.shortNotMobile} {
    padding: ${({ theme }) => theme.spacing.md};
    row-gap: ${({ theme }) => theme.spacing.sm};
  }
`;

/** Let the controls take a full row when larger text no longer fits beside the label. */
export const CompactGroup = styled(FieldGroup)`
  ${mq.phone} {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: ${({ theme }) => theme.spacing.xs};

    ${SectionLabel}, ${FieldLabel} {
      flex: 0 0 4.5rem;
      max-width: 100%;
      margin: 0;
      overflow-wrap: break-word;
    }

    > div {
      flex: 1 1 12rem;
      min-width: 0;
    }

    > p + div + p {
      flex: 1 0 100%;
      margin: 0;
    }
  }
`;
