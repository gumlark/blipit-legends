# 27.15 Pitching practice

## BMAD implementation plan

1. Keep the practice menu and batting route independent. Read existing rosters through the practice picker. Allow a pitcher and an optional hitter from separate teams.
2. Show a full-screen bullpen with mirrored controls. Map pointer paths and keyboard timing to a normalized aim and shape error on the main thread. Use the selected repertoire and engine flight without starting a game.
3. Teach selection, aim and release over three skippable throws. Mark intended and actual locations, explain shape, shrink targets on hits and keep results readable without motion or color.
4. Reuse practice reports. Chart opens, first input and total pitches by mode. Keep names, paths and locations local. No changes to saves, stats, leagues, renderer or engine.
5. Check geometry and reports first, then setup, input cancellation, focus and repeat visits. Exercise desktop, portrait and landscape in isolated browser tests. Record physical device and assistive technology gaps before handoff.
