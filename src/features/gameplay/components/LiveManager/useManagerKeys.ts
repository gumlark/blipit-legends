import * as React from "react";

export const MANAGER_SHORTCUT = "Alt+Shift+M";
export const HOLD_SHORTCUT = "Alt+Shift+H";

type Command = (() => void) | null;

type ManagerKeys = {
  scope: React.RefObject<HTMLElement | null>;
} & ({ onOpen: Command } | { onHold: Command });

const fields = [
  "input",
  "select",
  "textarea",
  "[contenteditable]:not([contenteditable=false])",
  '[role="textbox"]',
  '[role="searchbox"]',
  '[role="combobox"]',
  '[role="listbox"]',
  '[role="spinbutton"]',
  '[role="slider"]',
  '[role="menu"]',
  "[aria-activedescendant]",
].join(",");

const dialogs = 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]';

function visible(element: Element) {
  if (!element.isConnected || element.closest('[hidden], [inert], [aria-hidden="true"]'))
    return false;
  if (element.checkVisibility) {
    return element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }
  const style = getComputedStyle(element);
  return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
}

function available(scope: HTMLElement) {
  if (document.hidden || !visible(scope)) return false;
  if (document.fullscreenElement && !document.fullscreenElement.contains(scope)) return false;
  if (Array.from(document.querySelectorAll(dialogs)).some(visible)) return false;
  if (!document.elementFromPoint) return true;
  const { x, y, width, height } = scope.getBoundingClientRect();
  if (!width || !height) return false;
  const top = document.elementFromPoint(x + width / 2, y + height / 2);
  // The broadcast overlay intentionally passes pointer events through to its stage.
  const surface = getComputedStyle(scope).pointerEvents === "none" ? scope.parentElement : scope;
  return !!top && !!surface?.contains(top);
}

function matches(event: KeyboardEvent, key: string) {
  if (
    !event.altKey ||
    !event.shiftKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.getModifierState?.("AltGraph") ||
    event.repeat ||
    event.defaultPrevented ||
    event.isComposing ||
    event.key === "Dead" ||
    event.key === "Process"
  )
    return false;
  // Option can produce a non-Latin symbol instead of the printed key.
  return (
    event.key.toUpperCase() === key || (!/^[a-z]$/i.test(event.key) && event.code === `Key${key}`)
  );
}

/**
 * Scope opening to the current game and Hold to the focused Manager panel.
 * Pass null in place of a command while a question, replay or another view owns the controls.
 */
export function useManagerKeys(options: ManagerKeys) {
  const { scope } = options;
  const opening = "onOpen" in options;
  const action = opening ? options.onOpen : options.onHold;

  React.useLayoutEffect(() => {
    if (!action) return;
    const handle = (event: KeyboardEvent) => {
      if (!matches(event, opening ? "M" : "H")) return;
      const region = scope.current;
      if (!region) return;
      const focus = document.activeElement;
      if (!region.contains(focus) && !(opening && focus === document.body)) return;
      if (
        event.target instanceof Element &&
        event.target !== document.body &&
        (!region.contains(event.target) || event.target.closest(fields))
      )
        return;
      if (focus?.closest(fields) || !available(region)) return;
      event.preventDefault();
      action();
    };
    document.addEventListener("keydown", handle);
    return () => document.removeEventListener("keydown", handle);
  }, [action, opening, scope]);
}
