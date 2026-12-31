# Reproduce the two swing trials

Use Node 24 with the repository dependencies and a separate Python 3.12 environment with MuJoCo, NumPy and SciPy. The reconstruction used 4.2.0, 2.6.0 and 1.18.1 respectively. Keep outputs outside the repository. Set `SWING_TRIAL_DIR` to a new scratch directory with empty `ref` and `chain` subdirectories. Limit BLAS to one thread per worker. The following examples use shell variables.

```sh
trial=scripts/physics/swing-trial
out="$SWING_TRIAL_DIR"
yarn tsx "$trial/reference.ts" "$out/ref/middle.json"
python "$trial/branches.py" "$out/ref/middle.json" "$out/chain/middle.pkl" 2
python -m unittest discover -s "$trial"
```

Use only the chain you just generated. A pickle file from someone else can run code when opened.

The original scratch inputs weren't committed. This reference samples the recorded right-handed swing at style 0.5 for a 186 cm hitter, every 8 ms from −400 through +280 ms. Its local middle target is (0.24, 0.72, 0.93) m. The five shipped samples, including the approved middle, stay as they were.

Use the engine's full-swing target in the batter's frame. Reflect x for a lefty. Multiply by the ratio of hitter height to 183 cm and subtract the physical reference returned by `learn.ball_at`. Pass that same difference in meters to both `posed.py` and `learn.py --shift`. The axes are toward the pitcher, up and away from the hitter.

For the control, use `startEngineGame` with the default test lineup. Low outside is seed 58, event 69. High inside is seed 42, event 190. These are new reproducible cases. They cannot establish the pitch locations used for the earlier reports.
