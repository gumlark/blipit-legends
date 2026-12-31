# Player accessories

Run `python scripts/characters/accessories/build_accessories.py` from `packages/scene3d` with the character builder dependencies installed. The build needs NumPy, SciPy and meshoptimizer. Run `yarn test accessories.test.ts` in the same directory to decode and check the files.

These are standalone parts for the existing player. The build writes one GLB per style and distance in `public/broadcast/characters`, beside the catcher kits. Replace `{level}` with `near`, `mid` or `far`.

| Filename                      | Mesh names                      | Fit targets                       |
| ----------------------------- | ------------------------------- | --------------------------------- |
| `sunglasses-wrap-{level}.glb` | `glasses_frame`, `glasses_lens` | `wide`, `on_brim`, `under_helmet` |
| `sunglasses-flat-{level}.glb` | `glasses_frame`, `glasses_lens` | `wide`, `on_brim`, `under_helmet` |
| `glasses-clear-{level}.glb`   | `glasses_frame`, `glasses_lens` | `wide`, `on_brim`, `under_helmet` |
| `bandana-{level}.glb`         | `bandana`, `bandana_tie`        | `under_cap`, `under_helmet`       |
| `headband-wide-{level}.glb`   | `headband`                      | `under_cap`, `under_helmet`       |

## Fitting to the player

- Load with `MeshoptDecoder` and `readPart` as for the masks. The origin is the player’s bind origin, +Y up and +Z forward. The script works in millimetres. Decoded positions and offsets are metres. Each vertex has full weight on `head`.
- Use `applyShapes` before `settleHead`. Apply the same head adjustment once to every named part. The current game has no slots for these yet.
- For a bare head or a cap, measure the half-width at the temples above the ear (around y = 1.729, z = 0.075), excluding hair. The usual fit follows a 73–79 mm temple. For broader heads up to 85 mm, `wide: 1` moves the arms out 6 mm per side. Intermediate weights interpolate. The near lenses sit about 13 mm ahead of the lids at x = ±33 mm, y = 1719 mm. All three curve back toward the cheeks. The two full-rim pairs use wide plastic arms. The flat sunglasses have a level brow and squared openings. The clear pair has rounded openings, a wrapped rim and a padded saddle. The pads belong to the frame.
- Apply `on_brim: 1` to **both** parts to rest the glasses on the cap bill. Use `under_helmet: 1` for the batting helmet, classic catcher or hockey catcher. It flexes both arms under the shell, including the open ear side. Use only one eyewear target at a time. Unchanged targets are omitted.
- On cloth, select `under_cap: 1` for the cap or `under_helmet: 1` for any of the three rigid kits. The bandana covers the crown in every fit. Its gathered sides taper toward a knot below the shell. A cap leaves a thin strip of cloth at the brow. The sweatband has a closed, rolled cross-section and an open crown.
- Preserve the two materials for eyewear. The frame uses the existing cage, metal and pad zone IDs. The optical surface uses metal in its own slot. Tint by slot so hinge pins stay with the frame. The clear lens uses alpha blending at 0.12 opacity. Keep depth testing on and depth writes off for that surface. Use environment lighting for the mirrored finish. Cloth uses the strap zone. All materials are solid colors without textures.
- Rotate `bandana_tie` as one piece about its attachment, before applying the head transform. In bind metres the pivots are `[0, 1.709, -0.046]` bare, `[0, 1.709, -0.047]` under a cap and `[0, 1.651, -0.033]` under a helmet. The knot and both tails belong to this mesh. Motion belongs to the eventual wearer.
- The fit previews are static. Start with the normal hat tuck. Then use the nearest fitted accessory surface, with the contact rules in [the test helper](../../../src/renderer/characters/accessoryFit.testHelper.ts). Sample around the arms and both hem edges to accommodate coarse hair triangles. Keep the nose contact local so a hat’s long look-ahead does not pull in the nose tip. Pass the lining to `growHair` and tuck the spread strand edges too. Under rigid shells apply `clearNape` to long hair so it clears the cloth between the straps and can fall back below the knot. The renderer integration still needs to apply these rules and check moving hair and tails.

## Sources and rights

Original geometry, surface profiles, materials and build scripts by this project, GPL-3.0-only. The builder reuses the project's `hockey/gear.py`, `meshops.py`, `glb.py`, `part.py` and `skeletonRest.json`. No external meshes, textures, logos or traced outlines. The [asset register](../../../../../docs/broadcast/assets.md) covers the existing player in the review views, including the MakeHuman community base and rig (CC0 1.0), Microsoft Rocketbox faces (© 2020 Microsoft, MIT, [notice](../../../public/broadcast/characters/LICENSE-rocketbox.txt)), and the project uniform and hats.

Photo references helped judge lens coverage, arm angle, how the brow sits below the bill, and where the fabric narrows behind the ears. The publishers and photographers retain their rights. No photo is included or used as a texture.

[Alex Bregman under the bill (MLB)](https://www.mlb.com/news/alex-bregman-elbow-injury-keeping-him-out-of-white-sox-series), [Todd Helton’s twin lenses (MLB)](https://www.mlb.com/news/todd-helton-climbs-in-2023-hall-of-fame-vote), [Eric Sogard’s clear rims (Jennifer Stewart/Getty Images via FOX6)](https://www.fox6now.com/sports/milwaukee-brewers-sign-infielder-eric-sogard-to-2-4m-1-year-contract-deal), [Bo Bichette in profile (MLB)](https://www.mlb.com/news/blue-jays-plans-to-fill-in-for-injured-bo-bichette), [Bichette from the front (MLB)](https://www.mlb.com/news/bo-bichette-is-the-blue-jay-to-watch-in-2023), [Andrew McCutchen with a cap over cloth (SI)](https://www.si.com/mlb/pirates/onsi/news/pittsburgh-pirates-ryan-ohearn-wants-andrew-mccutchen-back).

[Andrew McCutchen’s skullcap in profile (WTAE)](https://www.wtae.com/article/22-facts-about-pirates-star-andrew-mccutchen/7400006), [McCutchen in three-quarter view (Boston 25)](https://www.boston25news.com/sports/andrew-mccutchen-39/ACE7ISKNFMY7HF5XVBEXQQ4OWY/), [Amed Rosario’s frame at the temple (MLB)](https://www.mlb.com/news/amed-rosario-potential-role-on-2024-rays-roster), [Bo Bichette from the back (Sportsnet)](https://www.sportsnet.ca/mlb/article/bo-bichette-would-not-be-surprised-at-all-by-trade-from-blue-jays/), [Bichette’s sweatband (Blue Jays Nation)](https://bluejaysnation.com/news/bo-bichette-setting-professional-tone-revamped-blue-jays-clubhouse).

For the two full-rim pairs I compared the brow, lower rim, bridge width, and the line from hinge to ear against the following photographs and game footage. These are visual references only. The publishers and photographers retain their rights.

- [Flat brow and squared lenses, front view (Chicago Sun-Times)](https://chicago.suntimes.com/white-sox/2019/5/20/18633525/eloy-jimenez-returns-to-white-sox-with-more-reasonable-goals), [three-quarter view (Yahoo Sports)](https://sports.yahoo.com/articles/chicago-white-sox-sign-4-060331395.html) and [side view (Yahoo Sports)](https://sports.yahoo.com/articles/los-angeles-dodgers-trade-cy-060000653.html).
- [Chris Sabo, front (MLB)](https://www.mlb.com/cut4/reds-third-baseman-chris-sabo-celebrates-56th-birthday-c264894814), [three-quarter view (Blog Red Machine)](https://blogredmachine.com/2016/05/08/best-cincinnati-reds-ever-chris-sabo-v-hal-morris/) and [profile (Yahoo Sports)](https://sports.yahoo.com/blogs/mlb-duk/ten-random-photos-archives-chris-sabos-goggles--mlb.html).
- [1990 World Series, Game 3 (MLB)](https://www.mlb.com/dodgers/video/sabo-s-two-home-runs-c85804883), also [on YouTube](https://www.youtube.com/watch?v=giObaaMgld4&t=76s). The opening shot shows the side protection under the bill. Around 1:18 Sabo lifts the helmet, revealing the full brow and sides as he turns.
