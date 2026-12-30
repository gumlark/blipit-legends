// In a frame this page shows nothing: it only answers the game on the new address. See asked.ts.
void (window.parent === window ? import("./page") : import("./asked").then((it) => it.answer()));

export {};
