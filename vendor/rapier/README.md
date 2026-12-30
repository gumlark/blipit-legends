# `@blipit/rapier`

[Rapier](https://rapier.rs) 0.21.0 as one script, for the page, the worker and the tests. It takes the place of `@dimforge/rapier3d-compat` for everything here, also for `@gumlark/blipit-physics`, which imports that name (see `resolutions` in the root `package.json`). There must never be two builds at once: two would cost 4 MB more and could disagree.

It differs from that package in three ways:

- It is the deterministic build, which gives the same results on every kind of computer.
- It has one more method, `RigidBody.setAllowFastRotation(true)`. Rapier lets a body turn by at most an eighth of a turn in a step, and a hit ball spins faster. Use it for round things only.
- A rolling ball no longer sinks into the ground. That is [Rapier's open pull request 1071](https://github.com/dimforge/rapier/pull/1071) by Paul Robello, taken in early.

`rapier.mjs` is made by a script. Don't edit it. How to build and check it, and when to drop it for the published package, is in [scripts/physics/rapier-build](../../scripts/physics/rapier-build/README.md).

## Upgrading

A new version can change the results of games. Treat it as a change to the engine: raise `ENGINE_VERSION` when a recorded game changes.

## License

Rapier is Copyright 2020 Dimforge EURL, under the [Apache License 2.0](LICENSE). The first line of `rapier.mjs` names the commit it was built from and what we changed. [NOTICES](NOTICES) lists the other Rust packages inside, with the texts that their licenses ask for. The site offers both texts at `/licenses/rapier.txt`.
