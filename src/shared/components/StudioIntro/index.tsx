import * as React from "react";

import { default as Intro } from "@gumlark/blipit-components/game/StudioIntro/index";

import { createBigChew } from "./bigChew";
import { isIntroDue, markIntroSeen } from "./seen";
import { createIntroSound } from "./sound";
export default function StudioIntro() {
  return (
    <Intro
      renderer={createBigChew}
      due={isIntroDue}
      remember={markIntroSeen}
      audio={createIntroSound}
    />
  );
}
