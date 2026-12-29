import * as React from "react";

import { PageContainer as Container } from "@gumlark/blipit-components/game/PageLayout/styles";
import PageFooter from "@shared/components/SiteFooter";

/** The page of every plain screen. It ends with the site's footer. */
const PageContainer: React.FunctionComponent<React.ComponentProps<typeof Container>> = ({
  children,
  ...rest
}) => (
  <Container {...rest}>
    {children}
    <PageFooter />
  </Container>
);

export default PageContainer;
