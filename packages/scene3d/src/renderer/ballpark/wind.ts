/** The way the wind blows over the ground, as x and z. Center field is at negative z. */
export const windAlong = (windTowardDeg: number): readonly [number, number] => {
  const angle = (windTowardDeg * Math.PI) / 180;
  return [Math.sin(angle), -Math.cos(angle)];
};
