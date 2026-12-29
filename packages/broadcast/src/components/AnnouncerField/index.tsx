import * as React from "react";

import { SelectField } from "../panel/fields";
import { Note } from "../panel/styles";
import type { BroadcastSettings } from "../settings";
import { ANNOUNCER_OPTIONS, announcerChoice, chooseAnnouncers } from "../settings";

type Props = {
  settings: BroadcastSettings;
  onChange: (patch: Partial<BroadcastSettings>) => void;
};

/** Television, radio or no announcers. Separate from the picture: radio works with 3D too. */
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
      {choice === "radio" && <Note>Radio describes every play, so you can look away.</Note>}
    </>
  );
};

export default AnnouncerField;
