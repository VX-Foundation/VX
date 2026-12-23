# Assets production checklist

- [ ] Keep public files intentionally publishable; do not place secrets or private server data in `public/`.
- [ ] Verify `publicDir` is inside the project and outside `outDir`.
- [ ] Choose `preserve`, `hashed`, or `both` intentionally.
- [ ] Keep SRI enabled unless the deployment has a documented reason to disable it.
- [ ] Review `vx.assets.json` for expected public/output paths and byte sizes.
- [ ] Review `vx.hints.json` so only proven critical resources are preloaded.
- [ ] Install and lock `sharp` when responsive images are part of the build.
- [ ] Verify responsive widths/formats against real page usage rather than generating arbitrary variants.
- [ ] Prefer SVG + compatibility raster/ICO candidates for a polished favicon experience.
- [ ] Ensure SVG favicon has a `viewBox`.
- [ ] Ensure PNG favicon candidates are square and at least 32×32.
- [ ] Ensure Apple touch icon is square and at least 180×180.
- [ ] Verify the actual ICO contains the sizes you intend to advertise.
- [ ] Keep each favicon candidate below the 512 KiB budget.
- [ ] Check `vx.icons.json` and final `<head>` in SSR/static output.
- [ ] Configure CDN/host immutable caching for root-level hashed public files when required by your deployment.
- [ ] Test assets under the real production adapter, not only `vx dev`.
