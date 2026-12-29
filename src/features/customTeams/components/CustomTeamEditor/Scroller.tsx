import * as React from "react";

import PageFooter from "@shared/components/SiteFooter";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";
import { mq } from "@shared/utils/mediaQueries";

import { ScrollArea } from "./workspaceStyles";

/**
 * Up to a tablet only this part of the editor scrolls, so the site's footer is at the end of it. On
 * a desktop the whole page scrolls, and `ManageTeamsScreen` puts the footer under the editor.
 */
export const Scroller: React.FunctionComponent<React.ComponentProps<typeof ScrollArea>> = ({
  children,
  ...rest
}) => {
  const isDesktop = useMediaQuery(mq.desktop);
  return (
    <ScrollArea {...rest}>
      <div>{children}</div>
      {!isDesktop && <PageFooter newTab />}
    </ScrollArea>
  );
};
