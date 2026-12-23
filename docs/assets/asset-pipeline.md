# Deterministic asset pipeline

`runAssetPipeline()` is the production coordinator for client assets.

Its current order is:

1. create the client output directory;
2. copy/optimize public assets;
3. copy Design System assets after SRI verification;
4. discover and build requested responsive image variants;
5. inspect every emitted client asset;
6. compute stable identifiers, content hashes, SRI and metadata;
7. build the `bySource` lookup;
8. generate resource hints;
9. write stable JSON manifests.

The pipeline sorts filesystem walks, source lists, records, and serialized object keys so equivalent inputs generate stable manifests.

## Source-to-output lookup

`vx.assets.json` contains `bySource`. When both a preserved and immutable hashed public file exist, the preferred entry for the source is the immutable record. Site-icon resolution uses that mapping in production so a discovered favicon can point to the content-addressed output.
