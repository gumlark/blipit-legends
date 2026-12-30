import * as React from "react";

import PageFooter from "@shared/components/SiteFooter";

import { LooseFooter } from "./styles";

/** The footer of a game page with nothing but a notice, at the bottom of the window. */
const NoticeFooter: React.FunctionComponent = () => (
  <LooseFooter data-loose-footer>
    <PageFooter />
  </LooseFooter>
);

export default NoticeFooter;
