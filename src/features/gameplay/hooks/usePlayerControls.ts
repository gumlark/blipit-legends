import * as React from "react";

import { appLog } from "@shared/utils/logger";

interface PlayerControlsArgs {
  setManagerMode: (v: boolean) => void;
}

export const usePlayerControls = ({ setManagerMode }: PlayerControlsArgs) => {
  const [notifPermission, setNotifPermission] = React.useState<
    NotificationPermission | "unavailable"
  >(() => {
    if (typeof Notification === "undefined") return "unavailable";
    return Notification.permission;
  });

  const handleManagerModeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const enabled = e.target.checked;
    setManagerMode(enabled);
    if (!enabled) return;
    if (typeof Notification === "undefined") {
      appLog.warn("Manager Mode enabled — Notification API not available in this browser");
      return;
    }
    appLog.log(`Manager Mode enabled — current permission="${Notification.permission}"`);
    if (Notification.permission === "default") {
      appLog.log("Requesting notification permission…");
      Notification.requestPermission().then((result) => {
        appLog.log(`Notification permission result="${result}"`);
        setNotifPermission(result);
      });
    } else {
      setNotifPermission(Notification.permission);
    }
  };

  const handleRequestNotifPermission = React.useCallback(() => {
    if (typeof Notification === "undefined") return;
    Notification.requestPermission().then((result) => {
      appLog.log(`Notification permission result="${result}"`);
      setNotifPermission(result);
    });
  }, []);

  return { notifPermission, handleManagerModeChange, handleRequestNotifPermission };
};
