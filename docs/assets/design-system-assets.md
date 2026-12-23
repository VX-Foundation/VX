# Design System assets

Design Systems can project governed files into the asset pipeline as `VisualDesignAsset` records.

These resources must use public paths under:

```text
/assets/vx-design/
```

The source must be a regular file, not a symbolic link. VX verifies the declared SRI against the source bytes before copying.

If a target path already exists with different bytes, the build fails instead of silently overwriting the collision.

For the trust, lock, source and plugin side of this contract, use the Design Systems manual. This chapter only covers the final asset publication boundary.
