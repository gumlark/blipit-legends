import * as React from "react";

import { useBackFromHelp } from "@feat/help/hooks/useBackFromHelp";
import { CreditsPage as Credits } from "@gumlark/blipit-components/game/Credits/index";

import { CREDITS } from "./credits";
export default function CreditsPage() {
  const back = useBackFromHelp("/help");
  return <Credits credits={CREDITS} onBack={back} />;
}
