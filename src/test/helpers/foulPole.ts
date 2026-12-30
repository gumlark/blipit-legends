import type { BatPhysics } from "@blipit/engine";

type Hit = Parameters<NonNullable<BatPhysics["flyBall"]>>[0];

const rad = Math.PI / 180;
/** How hard a ball at a pole is hit. */
export const AT_POLE = { speed: 45, angle: 24, spin: 180 };
const isHard = ({ velocity: { x, y, z } }: Hit) => Math.hypot(x, z) > 30 && y > 12 && z < 0;

/**
 * From now on every hard fly ball leaves the bat that many degrees from center field: the steel stands
 * at 42.76 of them, and its screen at 42.56. Returns what ends that.
 */
export const hitTheFoulPole = (physics: BatPhysics, spray: number): (() => void) => {
  const flyBall = physics.flyBall!;
  const across = AT_POLE.speed * Math.cos(AT_POLE.angle * rad);
  const toward = (ball: Hit): Hit => ({
    ...ball,
    position: { x: 0, y: 1, z: 0 },
    velocity: {
      x: across * Math.sin(spray * rad),
      y: AT_POLE.speed * Math.sin(AT_POLE.angle * rad),
      z: -across * Math.cos(spray * rad),
    },
    spin: { x: AT_POLE.spin, y: 0, z: 0 },
    weather: { ...ball.weather, wind: [0, 0], celsius: 22 },
  });
  physics.flyBall = (ball, see) => flyBall(isHard(ball) ? toward(ball) : ball, see);
  return () => {
    physics.flyBall = flyBall;
  };
};
