import * as React from "react";

import { TextButton } from "../shared.styles";
import { Cover, Held } from "./styles";

interface CoverProps {
  onBringBack: () => void;
  /** Something else lies over it. */
  quiet?: boolean;
}

/** Stands in the picture's place while the floating window has it. */
const PoppedOut: React.FunctionComponent<CoverProps> = ({ onBringBack, quiet = false }) => {
  // Screen readers only read out what changes in a place they already know.
  const [text, setText] = React.useState("");
  React.useEffect(() => setText("Playing in the pop-out window"), []);
  return (
    <Cover data-testid="broadcast-popped-out" $quiet={quiet}>
      <p role="status">{text}</p>
      <TextButton type="button" onClick={onBringBack}>
        Bring it back
      </TextButton>
    </Cover>
  );
};

interface FieldProps {
  away: boolean;
  onBringBack: () => void;
  children: React.ReactNode;
}

/** Radio's field. It stays on the page unseen meanwhile, because the window copies it. */
export const PoppableField: React.FunctionComponent<FieldProps> = ({
  away,
  onBringBack,
  children,
}) => (
  <Held $away={away}>
    <div inert={away}>{children}</div>
    {away && <PoppedOut onBringBack={onBringBack} />}
  </Held>
);

export default PoppedOut;
