import * as React from "react";

import { SPEED_NORMAL } from "@feat/gameplay/components/GameControls/constants";

interface Playback {
  paused: boolean;
  speed: number;
}

const initial = { paused: false, speed: SPEED_NORMAL };
const Controls = React.createContext<Playback>(initial);
const Publish = React.createContext<((playback: Playback) => void) | null>(null);

/** Share the scheduler's controls between siblings. Frame updates stay inside the field. */
export const ClassicPlayback: React.FunctionComponent<React.PropsWithChildren> = ({ children }) => {
  const [controls, setControls] = React.useState(initial);
  return (
    <Publish.Provider value={setControls}>
      <Controls.Provider value={controls}>{children}</Controls.Provider>
    </Publish.Provider>
  );
};

export const useClassicControls = (paused: boolean, speed: number) => {
  const publish = React.useContext(Publish);
  React.useLayoutEffect(() => {
    publish?.({ paused, speed });
  }, [paused, speed, publish]);
};

export const usePlayback = () => React.useContext(Controls);
