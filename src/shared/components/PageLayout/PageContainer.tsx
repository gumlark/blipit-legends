import * as React from "react";

import { PageContainer as Container } from "@gumlark/blipit-components/game/PageLayout/styles";
import PageFooter from "@shared/components/SiteFooter";

type Props = React.ComponentProps<typeof Container> & {
  /** For a page that forgets what was chosen on it: the footer's links open beside it. */
  newTab?: boolean;
};

/** The page of every plain screen. It ends with the site's footer. */
const PageContainer: React.FunctionComponent<Props> = ({ children, newTab, ...rest }) => (
  <Container {...rest}>
    {children}
    <PageFooter newTab={newTab} />
  </Container>
);

export default PageContainer;
