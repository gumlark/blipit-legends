# 27.15 Pitching practice

## BMAD implementation plan

1. Keep the practice menu and batting route independent. Read existing rosters through the practice picker. Allow a pitcher and an optional hitter from separate teams.
2. Show a full-screen bullpen with mirrored controls. Map pointer paths and keyboard timing to a normalized aim and shape error on the main thread. Use the selected repertoire and engine flight without starting a game.
3. Teach selection, aim and release over three skippable throws. Mark intended and actual locations, explain shape, shrink targets on hits and keep results readable without motion or color.
4. Reuse practice reports. Chart opens, first input and total pitches by mode. Keep names, paths and locations local. No changes to saves, stats, leagues, renderer or engine.
5. Check geometry and reports first, then setup, input cancellation, focus and repeat visits. Exercise desktop, portrait and landscape in isolated browser tests. Record physical device and assistive technology gaps before handoff.

## Implementation and checks

- The shared roster list and team selector read playable rosters. The optional hitter watches. Without one, the adapter still needs a lineup, so its first batter supplies the internal strike-zone reference. No swing is answered. The pitcher retains the original ID for delivery physics.
- The two-dimensional bullpen uses a fixed strike zone seen from the rubber. The dotted lines are teaching guides, not a reconstruction of the spin. Error changes the request only. The engine supplies the actual spot. No shared renderer, worker or engine changes. Follow the 18.50 latency decision before moving input off the page.
- Space reaches the aim at 900 ms. Escape, blur and interruptions cancel. Enter and tap are untimed alternatives. Only a completed or skipped lesson changes a device preference. No practice results persist.
- Solo review covered identity, left and right from the mound, control loss, first input, hidden pages and repeat visits. Node 24 passed 188 targeted app checks, including batting regressions, and both TypeScript checks. Eight analytics policy tests passed. The default Node 26 environment lacked localStorage in the existing batting integration suite.
- Chart definitions are in docs/analytics.md under Bullpen use and Pitches by practice mode. Existing events only. No dashboard or live-data changes. Physical phone, screen reader and production-build review remain pending.
- Additional unit coverage exercises the setup retry, empty rosters, target and trace markers, visibility and cleanup. All four additional cases passed on Node 24. The draft unit job had 81.93% line and statement coverage before these tests, below the unchanged 82% limit.
- Isolated headless Chromium on Windows, one worker with Vite, passed the three pitching flows at 1280×800, 390×844 and 740×360 and both enlarged-text keyboard navigation flows at 320 and 1280. Axe returned no WCAG A/AA violations on the tested screens. The browser run used the installed headless shell, not the CI image. No visual baselines changed.
- First and returning screenshots exposed an exit below the fold in landscape. Moved it beside the pitcher, restored the top of the controls on each throw and verified the exit fits all three viewports. Repeated the three browser flows, six pitching page tests and changed-file lint successfully.

## 3D revision

The browser results above cover the original diagram. The new setup uses batting practice’s PlayerStage and desktop PlayerSide for both selections. Pitchers wear a glove and show velocity, control, movement and their engine repertoire. The optional hitter uses the lineup and bench. Both controls use the existing player choice report.

The picture uses the broadcast scene and a taken pitch translated into the home bullpen. The pitcher, catcher and optional hitter use the saved uniforms and bodies. Only the aiming and feedback marks are drawn over the picture. Reduced motion keeps the camera at the plate. No renderer, simulation, storage or report schema changes. Check real phones, screen readers and real GPU performance separately.
