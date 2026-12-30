"""Build a separate hockey mask in the player rig's bind space.

Original geometry for BlipIt Legends. Visual references only (product photos
copyright their respective owners, no reuse license assumed or images shipped):
https://all-starsports.com/products/mvp-pro-helmet-large
https://smashitsports.com/products/all-star-mvp-pro-catchers-helmet

Fit and test inputs from public/broadcast/characters: Microsoft Rocketbox
heads (MIT, LICENSE-rocketbox.txt), MakeHuman rig (CC0), project equipment.
See ../README.md for upstream sources. No scanned gear or decals used.
"""

from pathlib import Path

ASSETS = Path(__file__).resolve().parents[3] / "public/broadcast/characters"
LEVELS = ("near", "mid", "far")
