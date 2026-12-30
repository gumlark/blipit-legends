import type { PitchFlight, Triple } from "../contract";
import { pitchAtPlate, type Pitcher3D } from "../physics/pitchFlight3d";

const triple = ({ x, y, z }: { x: number; y: number; z: number }): Triple => [x, y, z];

/**
 * The same pitch as games recorded it before pitchers threw by forces: let go where his slot has
 * it, with the spin of his grip. Saved games still hold such pitches, and the picture shows them.
 */
export const gripPitch = (flight: PitchFlight, by: Pitcher3D): PitchFlight => {
  const { forced: _forced, release: _release, spin: _spin, ...asked } = flight;
  const { release, releaseVelocity, spin, position, velocity, arrives } = pitchAtPlate(asked, by);
  return {
    ...asked,
    release: triple(release),
    releaseVelocity: triple(releaseVelocity),
    spin: triple(spin),
    position: triple(position),
    velocity: triple(velocity),
    arrives,
  };
};
