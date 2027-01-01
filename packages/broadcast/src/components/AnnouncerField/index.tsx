import * as React from "react";

import { SelectField } from "../panel/fields";
import { Note } from "../panel/styles";
import type { BroadcastSettings } from "../settings";
import { ANNOUNCER_OPTIONS, announcerChoice, chooseAnnouncers } from "../settings";

type Props = {
  settings: BroadcastSettings;
  onChange: (patch: Partial<BroadcastSettings>) => void;
};

/** One play-by-play call, independent of the picture. */
const AnnouncerField: React.FunctionComponent<Props> = ({ settings, onChange }) => {
  const choice = announcerChoice(settings);
  return (
    <>
      <SelectField
        label="Announcers"
        value={choice}
        options={ANNOUNCER_OPTIONS}
        onChange={(chosen) => onChange(chooseAnnouncers(settings, chosen))}
      />
      {choice === "radio" && <Note>Walt and Jim call the game on TV and Radio.</Note>}
    </>
  );
};

export default AnnouncerField;
