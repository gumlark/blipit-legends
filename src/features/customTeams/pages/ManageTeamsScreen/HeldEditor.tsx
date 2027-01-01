import * as React from "react";

import CustomTeamEditor from "../../components/CustomTeamEditor";
import { useDraftHold } from "../../components/CustomTeamEditor/useDraftHold";

type Props = Omit<React.ComponentProps<typeof CustomTeamEditor>, "onDevice">;

/** The editor, once it is known whether another tab has the same unsaved work open. */
const HeldEditor: React.FunctionComponent<Props> = (props) => {
  const hold = useDraftHold(props.team?.id);
  return hold === "asking" ? null : <CustomTeamEditor {...props} onDevice={hold === "mine"} />;
};

export default HeldEditor;
