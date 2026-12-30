import * as React from "react";

import { useBackFromHelp } from "@feat/help/hooks/useBackFromHelp";
import { CreditsPage as Credits } from "@gumlark/blipit-components/game/Credits/index";
import WithFooter from "@shared/components/PageLayout/WithFooter";

import { CREDITS } from "./credits";
export default function CreditsPage() {
  const back = useBackFromHelp("/help");
  return (
    <WithFooter>
      <Credits credits={CREDITS} onBack={back} />
    </WithFooter>
  );
}
