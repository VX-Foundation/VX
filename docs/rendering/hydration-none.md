# No hydration

`hydration: "none"` means server-rendered/static DOM stays server-owned and VX does not emit the normal application hydration payload or client module entry.

`renderDocument()` omits:

```html
<script type="application/json" id="__VX_STATE__">...</script>
<script type="module" src="...vx-client..."></script>
```

This is appropriate for fully static content, server-first pages that do not need client interaction, and generated documents where no browser runtime ownership is required.

## Important streaming nuance

`hydration: "none"` is **not a blanket promise of zero JavaScript bytes** when `streaming: "stream"` is also enabled. The streaming server document injects a small nonce-protected inline bootstrap that watches `data-vx-stream` payload scripts and replaces stream boundaries as deferred HTML arrives.

So the correct mental model is:

```text
hydration none
= no application hydration state/client entry
≠ no stream patch bootstrap when streaming is enabled
```
