---
title: "Swings shaped by your swipe: measurements"
created: 2026-12-29
updated: 2026-12-29
status: trial numbers from a temporary change, not in the repository
---

# Measurements: swings shaped by your swipe

The real engine with its physics at 677's commit c351bb70, with a temporary change to `planBat`. One right-handed hitter of average skill, mixed pitches as practice throws them, fixed seeds. The person is simulated: the touch is off by 25 ms (one standard deviation, normal), and practice's own forgiveness applies. 72,600 swings in four runs, plus 4,000 to settle the uppercut. A row has 600 or 1,000 swings, so a share can be off by about 2 to 4 points. Left-handed hitters weren't measured here.

Solid means at least 34 m/s and 3 to 45 degrees. Fouls, misses, solid hits and home runs are shares of all swings; ground and fly balls are shares of fair balls.

## Height

| Swing              | Level | Miss | Foul | Solid | Home runs | Ground balls | Fly balls | Median angle |
| ------------------ | ----- | ---- | ---- | ----- | --------- | ------------ | --------- | ------------ |
| Tap                | 1     | 1%   | 6%   | 89%   | 27%       | 5%           | 28%       | 20.2         |
| 5 up               | 1     | 1%   | 10%  | 84%   | 40%       | 2%           | 57%       | 26.9         |
| 7 up               | 1     | 1%   | 12%  | 80%   | 39%       | 1%           | 67%       | 29.9         |
| 10 down            | 1     | 1%   | 3%   | 60%   | 3%        | 41%          | 1%        | 6.4          |
| Tap                | 3     | 1%   | 14%  | 76%   | 23%       | 10%          | 33%       | 20.7         |
| 5 up               | 3     | 1%   | 22%  | 66%   | 23%       | 4%           | 50%       | 26.6         |
| 7 up               | 3     | 1%   | 26%  | 61%   | 21%       | 4%           | 52%       | 29.1         |
| 10 down            | 3     | 1%   | 5%   | 58%   | 9%        | 40%          | 10%       | 8.6          |
| Tap                | 9     | 35%  | 33%  | 16%   | 3%        | 33%          | 26%       | 16.8         |
| 7 up               | 9     | 47%  | 29%  | 12%   | 3%        | 23%          | 32%       | 26.1         |
| Tap, exact timing  | 9     | 8%   | 26%  | 40%   | 7%        | 27%          | 30%       | 18.4         |
| 7 up, exact timing | 9     | 9%   | 29%  | 36%   | 9%        | 19%          | 38%       | 27.1         |

A swipe up with a wobble of 30 degrees either way gave the same as a clean one, within 1 point, at levels 1 and 3.

## Side, with the height taken out

Minus is left field, the side this hitter pulls to. "To that side" is more than 15 degrees.

| Swing                  | Level | Foul | Solid | Median direction | To that side        | Median angle |
| ---------------------- | ----- | ---- | ----- | ---------------- | ------------------- | ------------ |
| Tap                    | 1     | 7%   | 89%   | -2.2             | 19% left, 11% right | 20.3         |
| 8 left                 | 1     | 12%  | 82%   | -11.9            | 41%                 | 19.3         |
| 8 right                | 1     | 10%  | 86%   | 7.5              | 26%                 | 20.8         |
| Tap                    | 3     | 14%  | 76%   | -2.5             | 23% left, 14% right | 20.4         |
| 8 left                 | 3     | 16%  | 75%   | -10.8            | 39%                 | 20.0         |
| 8 right                | 3     | 20%  | 69%   | 4.5              | 25%                 | 19.1         |
| 10 right               | 3     | 24%  | 64%   | 5.5              | 28%                 | 18.9         |
| Tap                    | 9     | 33%  | 16%   | -5.6             | 35% left, 19% right | 16.8         |
| 8 left                 | 9     | 30%  | 15%   | -6.2             | 35%                 | 15.3         |
| 8 right                | 9     | 29%  | 15%   | -5.3             | 20%                 | 11.8         |
| Tap, exact timing      | 9     | 26%  | 40%   | -5.3             | 29% left, 13% right | 18.4         |
| 10 left, exact timing  | 9     | 29%  | 39%   | -14.0            | 47%                 | 20.6         |
| 10 right, exact timing | 9     | 32%  | 34%   | 3.6              | 25%                 | 13.9         |

Without the correction, 12 degrees moved the median angle by 6 degrees up to the pull side and 8 down to the other. At level 9 some of the coupling is left on the other side.

## Hard: 2.5 m/s, scattered by 8 and 20 mm

| Swing | Level | Miss | Foul | Solid | Home runs | Median exit speed |
| ----- | ----- | ---- | ---- | ----- | --------- | ----------------- |
| Tap   | 1     | 1%   | 7%   | 89%   | 26%       | 102.8 mph         |
| Hard  | 1     | 1%   | 10%  | 73%   | 31%       | 107.9 mph         |
| Tap   | 5     | 8%   | 27%  | 45%   | 11%       | 98.9 mph          |
| Hard  | 5     | 9%   | 28%  | 42%   | 16%       | 104.0 mph         |
| Tap   | 9     | 35%  | 33%  | 16%   | 3%        | 94.2 mph          |
| Hard  | 9     | 40%  | 29%  | 16%   | 5%        | 99.5 mph          |

Without the scatter, 2 m/s more raised home runs at level 1 from 25 to 42% and cost nothing.

## Not measured

Left-handed hitters, weak and strong hitters, diagonals with the final amounts, real thumbs, a phone's frame times and anything in full games.
