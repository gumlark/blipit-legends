# Player accessories

Run `python scripts/characters/accessories/build_accessories.py` from `packages/scene3d` with the character builder dependencies installed. The build needs NumPy, SciPy and meshoptimizer. Run `yarn test accessories.test.ts` in the same directory to decode and check the files.

These are standalone parts for the existing player. The build writes one GLB per style and distance in `public/broadcast/characters`, beside the catcher kits. Replace `{level}` with `near`, `mid` or `far`.

| Filename                                                   | Mesh names                      | Fit targets                 |
| ---------------------------------------------------------- | ------------------------------- | --------------------------- |
| `sunglasses-wrap-{level}.glb`                              | `glasses_frame`, `glasses_lens` | `on_brim`, `under_helmet`   |
| `sunglasses-flat-{level}.glb`                              | `glasses_frame`, `glasses_lens` | `on_brim`, `under_helmet`   |
| `glasses-clear-{level}.glb`                                | `glasses_frame`, `glasses_lens` | `on_brim`, `under_helmet`   |
| `bandana-{level}.glb`                                      | `bandana`, `bandana_tie`        | `under_cap`, `under_helmet` |
| `headband-narrow-{level}.glb`, `headband-wide-{level}.glb` | `headband`                      | `under_cap`, `under_helmet` |

## Fitting to the player

- Load with `MeshoptDecoder` and `readPart` as for the masks. The origin is the player’s bind origin, +Y up and +Z forward. The script works in millimetres. Decoded positions and offsets are metres. Each vertex has full weight on `head`.
- Use `applyShapes` before `settleHead`. Apply the same head adjustment once to every named part. The current game has no slots for these yet.
- The default eyewear fits the bare face or a cap worn normally. Apply `on_brim: 1` to both parts to rest the bottom rim on the cap. Use `under_helmet: 1` to flex the arms inside either ear flap. The lens does not move in that fit. Unchanged targets are omitted. For cloth, pick the matching target when a cap or helmet is present. Use one fit at a time.
- Preserve the two materials for eyewear. The frame uses the existing cage, metal and pad zone IDs. The optical surface uses metal in its own slot. Tint by slot so hinge pins stay with the frame. The clear lens uses alpha blending at 0.12 opacity. Keep depth testing on and depth writes off for that surface. Use environment lighting for the mirrored finish. Cloth uses the strap zone. All materials are solid colors without textures.
- Rotate `bandana_tie` as one piece about its attachment, before applying the head transform. In bind metres the pivots are `[0, 1.722, -0.065]` bare, `[0, 1.713, -0.044]` under a cap and `[0, 1.654, -0.034]` under a helmet. The knot and both tails belong to this mesh. Motion belongs to the eventual wearer.
- For skin and hair, use the nearest `HatLining` surface of the fitted pieces and hat. Include the arms even on the open ear side. Tuck the head using `HAT_GAP` for its level. Continue the lining above the upper hem to keep coarse hair triangles from crossing the seam. The review views sample up to 24 mm above it in 6 mm steps. Pass the lining to `growHair` and tuck the spread strand edges too. On the helmet fit, below the usual 1.64 m cutoff, keep the central 112 mm of hair forward of z = −30 mm down to y = 1.58 m to leave the tie free. Live hair and tie movement will need the same clearance when integrated.

## Sources and rights

Original geometry, surface profiles, materials and build scripts by this project, GPL-3.0-only. The builder reuses the project's `hockey/gear.py`, `meshops.py`, `glb.py`, `part.py` and `skeletonRest.json`. No external meshes, textures, logos or traced outlines. The [asset register](../../../../../docs/broadcast/assets.md) covers the existing player in the review views, including the MakeHuman community base and rig (CC0 1.0), Microsoft Rocketbox faces (© 2020 Microsoft, MIT, [notice](../../../public/broadcast/characters/LICENSE-rocketbox.txt)), and the project uniform and hats.

Photo references helped judge lens coverage, arm angle, how the brow sits below the bill, and where the fabric narrows behind the ears. The publishers and photographers retain their rights. No photo is included or used as a texture.

[Alex Bregman under the bill (MLB)](https://www.mlb.com/news/alex-bregman-elbow-injury-keeping-him-out-of-white-sox-series), [Todd Helton’s twin lenses (MLB)](https://www.mlb.com/news/todd-helton-climbs-in-2023-hall-of-fame-vote), [Eric Sogard’s clear rims (Jennifer Stewart/Getty Images via FOX6)](https://www.fox6now.com/sports/milwaukee-brewers-sign-infielder-eric-sogard-to-2-4m-1-year-contract-deal), [Bo Bichette in profile (MLB)](https://www.mlb.com/news/blue-jays-plans-to-fill-in-for-injured-bo-bichette), [Bichette from the front (MLB)](https://www.mlb.com/news/bo-bichette-is-the-blue-jay-to-watch-in-2023), [Andrew McCutchen with a cap over cloth (SI)](https://www.si.com/mlb/pirates/onsi/news/pittsburgh-pirates-ryan-ohearn-wants-andrew-mccutchen-back).
