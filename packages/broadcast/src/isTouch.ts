/** Phones and tablets. A laptop with a touch screen still has a mouse as its main pointer. */
export const isTouch = (): boolean => window.matchMedia?.("(pointer: coarse)").matches ?? false;
