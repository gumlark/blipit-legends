export function resolution(value) {
  const height = Number(value ?? 720);
  if (![720, 1080, 1440, 2160].includes(height)) throw Error("Use 720, 1080, 1440 or 2160");
  return { width: (height / 9) * 16, height };
}

// The first six seconds are supplied separately by the full broadcast capture.
const shots = [
  ["pitch", "play", "day"],
  ["bat", "close", "day"],
  ["run", "move", "sunset"],
  ["catch", "play", "night"],
  ["force", "close", "night"],
  ["bounce", "detail", "sunset"],
];

export function clipFrame(i) {
  if (!Number.isInteger(i) || i < 180 || i >= 900) throw Error("Pilot supplies frames 180–899");
  const [moment, lens, light] = shots[Math.floor((i - 180) / 120)];
  const j = (i - 180) % 120;
  return { moment, lens, light, reference: "7e8ce4546", offset: (j - 60) / 12 };
}
