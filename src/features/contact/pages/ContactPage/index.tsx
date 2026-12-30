import * as React from "react";

import CrashReport from "@feat/gameplay/components/CrashScreen/CrashReport";
import { Heading, Text } from "@feat/gameplay/components/CrashScreen/styles";
import { useBackFromHelp } from "@feat/help/hooks/useBackFromHelp";
import { ContactPage as Contact } from "@gumlark/blipit-components/game/Contact/index";
import WithFooter from "@shared/components/PageLayout/WithFooter";
import { lastCrash } from "@shared/utils/crashReport";
import {
  buildIssueUrl,
  buildReportEmailUrl,
  CONTACT_EMAIL,
  describeReport,
} from "@shared/utils/reportLinks";
import { useSearchParams } from "react-router";

import { LastCrash } from "./styles";

const ISSUE_FORMS = [
  {
    template: "bug_report.yml",
    hasDetails: true,
    label: "Something is broken",
    hint: "A crash, a button that does nothing, missing data, or trouble with the picture or sound.",
    testId: "contact-page-issue-link",
  },
  {
    template: "wrong_play.yml",
    hasDetails: true,
    label: "A play or call looks wrong",
    hint: "The baseball wasn't right, like a wrong score or a runner on the wrong base.",
    testId: "contact-page-wrong-play-link",
  },
  {
    template: "feature_request.yml",
    hasDetails: false,
    label: "Suggest an idea",
    hint: "Something you would like the game to do, or do better.",
    testId: "contact-page-idea-link",
  },
] as const;

const ContactPage: React.FunctionComponent = () => {
  const handleBack = useBackFromHelp("/");
  const [searchParams] = useSearchParams();
  const [crash] = React.useState(lastCrash);
  const fromDataUpgrade = searchParams.get("source") === "data-upgrade";
  const code = /^\w{1,20}$/.exec(searchParams.get("code") ?? "")?.[0];
  const details = describeReport({
    source: fromDataUpgrade ? "data-upgrade" : "contact-page",
    code,
  });

  return (
    <WithFooter>
      <Contact
        onBack={handleBack}
        forms={ISSUE_FORMS.map(({ template, hasDetails, ...form }) => ({
          ...form,
          href: buildIssueUrl(template, hasDetails ? details : undefined),
        }))}
        email={CONTACT_EMAIL}
        emailUrl={buildReportEmailUrl(details)}
        fromDataUpgrade={fromDataUpgrade}
        code={code}
      />
      {crash && (
        <LastCrash aria-labelledby="last-crash">
          <Heading id="last-crash">The game crashed on this device</Heading>
          <Text>
            That was on {new Date(crash.at).toLocaleString()}. The crash report helps us find out
            why.
          </Text>
          <CrashReport report={crash.report} />
        </LastCrash>
      )}
    </WithFooter>
  );
};
export default ContactPage;
