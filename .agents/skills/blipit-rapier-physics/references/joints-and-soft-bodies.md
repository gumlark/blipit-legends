# Joints and soft bodies

Documented facts are from the [joint](https://rapier.rs/docs/user_guides/javascript/joints) guide, the package's types and its [changelog](https://github.com/dimforge/rapier/blob/master/bindings/typescript/CHANGELOG.md).

## Two kinds of joint

- **Impulse joints** hold two bodies together by pushing. They can stretch a little under load, work in loops and are cheap.
- **Multibody joints** leave only the allowed movements, so they can't come apart. They can't form a loop.

Types: fixed, revolute (a hinge, such as a knee), prismatic, spherical (a ball joint, such as a shoulder or a link of hair), rope, spring and generic. Motors pull toward an angle or a speed with a stiffness and a damping.

A joint doesn't stop its two bodies from touching each other. Turn that off with `setContactsEnabled(false)` where they overlap by design.

## Ball joints

Measured in 0.21.0:

- `createImpulseJoint` with `JointData.spherical` hands back a plain joint. The motor methods exist in the package, but not on that object. This puts them back (a ball joint of the multibody kind has the same fault):

  ```ts
  Object.setPrototypeOf(joint, RAPIER.SphericalImpulseJoint.prototype);
  ```

- The public methods offer no angle limits, but the inner joint set does. The axes are 3, 4 and 5 for X, Y and Z:

  ```ts
  joint.rawSet.jointSetLimits(joint.handle, axis, -0.3, 0.3);
  ```

  A link that fell to 3.1 radians without limits stopped at 0.30 with them. `rawSet` is protected in the types, so keep this in one function and a test on it, because an update may remove it.

- `JointAxesMask` (8, 16, 32) and `JointAxis` (3, 4, 5) are different numbers for the same axes.

## Soft bodies

New in 0.21.0, so expect changes. A soft body is made of particles that are held together.

- Make one with `SoftBodyDesc`: `rope`, `cloth`, `clothTube`, `cuboid`, `sphere`, `trimesh` or `volumetric`, then `world.createSoftBody`.
- Thickness is the radius of the particles.
- Hold it by pinning particles, moving them with `setParticleKinematicTarget`, or attaching them to a body.
- Two solvers: `Constraints`, the usual one, and `Fem`.
- It can stretch, bend, keep its volume, stay bent, and tear. Tearing sends an event.
- It doesn't touch itself unless told to. Use tension only for a net, so that it folds instead of standing.
- A soft body in a deciding world changes what the solver does for the others. Picture only, unless a test shows otherwise.

Measured on a cloud computer, one picture at 60 a second:

| Thing                                        | Time   |
| -------------------------------------------- | ------ |
| Net of 20 by 20 points                       | 1.2 ms |
| Net of 40 by 40 points                       | 4.2 ms |
| 18 heads, 4 soft ropes of 5 points           | 2.2 ms |
| 18 heads, the same as links with ball joints | 1.1 ms |

For 18 heads with 4 strands of 5 points, links cost half as much as ropes. With 3 strands of 4 it was two thirds, and with a single strand of 4 links cost more (0.20 against 0.12 ms). Links can hold a hairstyle with springs. Use soft bodies for surfaces and links for strands.
