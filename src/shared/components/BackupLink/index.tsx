import * as React from "react";

import styled from "styled-components";

const Link = styled.a`
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: ${({ theme }) => theme.colors.textLink};
  font-weight: 600;
  text-decoration: underline;
`;

/** The way to the page that backs up or restores everything. A plain link: that page is a
 * separate document, so the router doesn't know it. */
const BackupLink: React.FunctionComponent = () => (
  <Link href="/recover/">Back up or restore progress</Link>
);

export default BackupLink;
