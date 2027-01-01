import * as React from "react";

import { focusRing } from "@shared/utils/focusRing";
import styled from "styled-components";

const Link = styled.a`
  ${focusRing}
  position: relative;
  white-space: nowrap;
  color: ${({ theme }) => theme.colors.textLink};
  font-weight: 600;
  text-decoration: underline;

  /* A thumb's 44 px around one line of text, without pushing the lines apart. */
  &::before {
    content: "";
    position: absolute;
    inset: -${({ theme }) => theme.spacing.s14} 0;
  }
`;

/** The way to the page that backs up or restores everything. A plain link: that page is a
 * separate document, so the router doesn't know it. */
const BackupLink: React.FunctionComponent = () => (
  <Link href="/recover/">Back up or restore progress</Link>
);

export default BackupLink;
