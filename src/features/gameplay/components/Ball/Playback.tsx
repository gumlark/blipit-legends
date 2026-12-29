import * as React from "react";

import { SPEED_NORMAL } from "@feat/gameplay/components/GameControls/constants";

interface Playback {
  paused: boolean;
  speed: number;
  announcementVolume: number;
  musicVolume: number;
}

interface Transport {
  canSkip: boolean;
  canReplay: boolean;
  replaying: boolean;
  skip(): void;
  replay(): void;
}

const idle: Transport = {
  canSkip: false,
  canReplay: false,
  replaying: false,
  skip: () => {},
  replay: () => {},
};
const TransportContext = React.createContext(idle);
const PublishTransport = React.createContext<((value: Transport) => void) | null>(null);
export const useClassicTransport = () => React.useContext(TransportContext);
export function useTransportActions(actions: Transport) {
  const publish = React.useContext(PublishTransport);
  React.useLayoutEffect(() => {
    publish?.(actions);
  }, [actions, publish]);
  React.useLayoutEffect(() => () => publish?.(idle), [publish]);
}

const initial = { paused: false, speed: SPEED_NORMAL, announcementVolume: 1, musicVolume: 1 };
const Controls = React.createContext<Playback>(initial);
const Publish = React.createContext<((playback: Playback) => void) | null>(null);

/** Share the scheduler's controls between siblings. Frame updates stay inside the field. */
export const ClassicPlayback: React.FunctionComponent<React.PropsWithChildren> = ({ children }) => {
  const [controls, setControls] = React.useState(initial);
  const [transport, setTransport] = React.useState(idle);
  return (
    <Publish.Provider value={setControls}>
      <PublishTransport.Provider value={setTransport}>
        <TransportContext.Provider value={transport}>
          <Controls.Provider value={controls}>{children}</Controls.Provider>
        </TransportContext.Provider>
      </PublishTransport.Provider>
    </Publish.Provider>
  );
};

export const useClassicControls = (
  paused: boolean,
  speed: number,
  announcementVolume = 1,
  musicVolume = 1,
) => {
  const publish = React.useContext(Publish);
  React.useLayoutEffect(() => {
    publish?.({ paused, speed, announcementVolume, musicVolume });
  }, [paused, speed, announcementVolume, musicVolume, publish]);
};

export const usePlayback = () => React.useContext(Controls);
