// Keep the ball solver in one lazy chunk shared by the page and all three workers.
// Only expose the operations the game uses to Promise.all.
export { flyBall, flyInto, jostle, meet, strike } from "@blipit/physics";
