# Asset classification

The manifest classifies output into these current asset kinds:

```text
image
font
icon
svg
video
audio
css
worker
wasm
script
document
other
```

Classification is extension-driven with an additional icon convention for SVG paths containing `icon` and worker filename patterns.

This classification feeds resource hints, metadata, diagnostics, and deployment bootstrap. It is not a security MIME-sniffing mechanism.
