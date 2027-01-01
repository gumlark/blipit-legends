import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

import { FieldGroup, FieldLabel, TeamInfoSecondRow } from "./styles";

/** Browsers draw a border around a fieldset unless told not to. */
export const NameFields = styled.fieldset`
  min-width: 0;
  margin: 0 0 ${({ theme }) => theme.spacing.md};
  padding: 0;
  border: none;
  overflow-wrap: anywhere;

  input:focus-visible {
    outline-offset: 2px;
  }
`;

export const ShortNameAndCity = styled(TeamInfoSecondRow)`
  ${mq.desktop} {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: ${({ theme }) => theme.spacing.xs};

    /* Share the label, input and error rows, even when only one field needs extra lines. */
    > ${FieldGroup} {
      display: grid;
      grid-row: span 3;
      grid-template-rows: subgrid;
      grid-template-columns: minmax(0, 1fr);
      min-width: 0;
    }

    ${FieldLabel} {
      align-self: end;
    }
  }
`;
