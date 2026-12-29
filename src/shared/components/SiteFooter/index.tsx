import * as React from "react";

import { HELP_HOME, WHATS_NEW } from "@feat/help/helpAddress";
import { SHOWN_IN_RECORDINGS } from "@feat/recording/masking";
import { StudioFooter } from "@gumlark/blipit-components/game/Home/index";
import Icon from "@shared/components/Icon";
import { sendEvent } from "@shared/utils/analytics";
import { runningVersion } from "@shared/utils/release";
import { ISSUE_FORMS_URL } from "@shared/utils/reportLinks";
import { useInRouterContext, useNavigate, useOutletContext } from "react-router";

import type { AppShellOutletContext } from "@storage/types";

import { AtTheEnd, SrOnly } from "./styles";

type Props = {
  /** Without it, the footer has no link to the help. */
  onHelp?: () => void;
  /** Without it, the footer has no link for reports, which goes to the contact page offline. */
  onContact?: () => void;
  onCredits?: () => void;
  update?: React.ReactNode;
  /** Every link opens beside the page, because leaving it would interrupt a game or a form. */
  newTab?: boolean;
};

const beside = (label: string) => (
  <span>
    {label} <SrOnly>(opens in a new tab)</SrOnly>
  </span>
);

/** The studio, the version, help and the way to report a problem. */
export const SiteFooter: React.FunctionComponent<Props> = ({
  onHelp,
  onContact,
  onCredits,
  update,
  newTab = false,
}) => {
  const link = (href: string, label: string, onPress?: () => void) =>
    newTab
      ? {
          href,
          label: beside(label),
          target: "_blank",
          onPress: () => void window.open(href, "_blank", "noopener"),
        }
      : { href, label, onPress };
  return (
    <StudioFooter
      publicProps={SHOWN_IN_RECORDINGS}
      version={runningVersion()}
      news={link(WHATS_NEW, `Version ${runningVersion()}`)}
      update={update}
      onStudio={() => sendEvent("link_clicked", { link: "gumlark" })}
      credits={link("/credits", "Credits", onCredits)}
      contact={link("/contact", "Contact", onContact)}
      help={onHelp && { ...link(HELP_HOME, "How to Play", onHelp), icon: <Icon name="help" /> }}
      feedback={
        onContact && {
          href: ISSUE_FORMS_URL,
          icon: <Icon name="contact" />,
          ...(newTab && { label: beside("Report a bug or idea") }),
        }
      }
    />
  );
};

const RoutedFooter: React.FunctionComponent<Pick<Props, "newTab">> = ({ newTab }) => {
  const navigate = useNavigate();
  const shell = useOutletContext<AppShellOutletContext | null | undefined>();
  return (
    <AtTheEnd data-testid="page-footer">
      <SiteFooter
        newTab={newTab}
        onHelp={shell?.onHelp ?? (() => navigate("/help"))}
        onContact={() => navigate("/contact")}
        onCredits={() => navigate("/credits")}
      />
    </AtTheEnd>
  );
};

/**
 * The footer of every page but home, which has more to put in it. It belongs at the end of whatever
 * scrolls, and in a column it goes to the bottom of a page that is short.
 */
const PageFooter: React.FunctionComponent<Pick<Props, "newTab">> = (props) =>
  // Single screens can be drawn without the app around them.
  useInRouterContext() ? <RoutedFooter {...props} /> : null;

export default PageFooter;
