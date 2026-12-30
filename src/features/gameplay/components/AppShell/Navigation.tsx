import * as React from "react";

import NameStamp from "@feat/gameplay/components/NameStamp";
import { HELP_HOME } from "@feat/help/helpAddress";
import type { HeaderItem } from "@shared/components/AppHeader";
import Icon from "@shared/components/Icon";
import { useLocation, useNavigate } from "react-router";

import type { AppShellOutletContext } from "@storage/types";

import { BrandLockup, SettingsHeader } from "./styles";

type Props = {
  actions: AppShellOutletContext;
  openHelp: (() => void) | null;
  openSaves: (() => void) | null;
  settings: React.ReactNode;
  onPanelChange: (open: boolean) => void;
};

export default function Navigation({
  actions,
  openHelp,
  openSaves,
  settings,
  onPanelChange,
}: Props) {
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  const inGame = !!(openHelp || openSaves);
  // A league game keeps itself, and has no saves to choose from.
  const inLeagueGame = pathname.startsWith("/game/league/");
  const section = pathname.split("/")[1];
  const items: HeaderItem[] = [
    {
      id: "leagues",
      label: "Leagues",
      icon: <Icon name="trophy" size={19} />,
      href: "/leagues",
      onSelect: () => navigate("/leagues"),
      current: section === "leagues" || inLeagueGame,
      // On a phone it takes the place that Saves has in other games.
      essential: !inGame || inLeagueGame,
    },
    {
      id: "teams",
      label: "Teams",
      icon: <Icon name="teams" size={20} />,
      href: "/teams",
      onSelect: actions.onManageTeams,
      current: section === "teams",
      essential: !inGame,
    },
    {
      id: "practice",
      label: "Practice",
      icon: <Icon name="ball" size={19} />,
      href: "/practice",
      onSelect: () => navigate("/practice"),
      current: section === "practice",
    },
    {
      id: "saves",
      label: "Saves",
      icon: <Icon name="saves" size={18} />,
      href: openSaves ? undefined : "/saves",
      onSelect: openSaves ?? actions.onLoadSaves,
      current: section === "saves",
      essential: inGame,
      hasPopup: openSaves ? "dialog" : undefined,
      testId: openSaves ? "saves-button" : undefined,
      accessibleName: openSaves ? "Open saves panel" : undefined,
    },
    {
      id: "stats",
      label: "Career Stats",
      icon: <Icon name="stats" size={19} />,
      href: "/stats",
      onSelect: actions.onCareerStats,
      current: section === "stats" || section === "career-stats",
    },
    {
      id: "help",
      label: "Help",
      icon: <Icon name="help" size={20} />,
      href: openHelp ? undefined : HELP_HOME,
      onSelect: openHelp ?? actions.onHelp,
      current: section === "help",
      essential: inGame,
      hasPopup: openHelp ? "dialog" : undefined,
      testId: openHelp ? "instructions-help-button" : undefined,
      accessibleName: openHelp ? "Help · How to play" : undefined,
    },
  ];

  return (
    <SettingsHeader
      route={key}
      home={{
        label: "BlipIt Baseball Legends Home",
        href: "/",
        current: pathname === "/",
        onSelect: actions.onBackToHome,
        testId: pathname === "/game" ? "back-to-home-button" : undefined,
      }}
      brand={
        <BrandLockup>
          <img width={44} height={44} alt="" src="/images/logo-mark.svg" />
          <NameStamp />
        </BrandLockup>
      }
      items={inLeagueGame ? items.filter(({ id }) => id !== "saves") : items}
      settings={settings}
      onPanelChange={onPanelChange}
    />
  );
}
