# Source maps

`SourceMapPolicy` is:

```text
false
hidden
linked
inline
```

Defaults are:

```text
production  → hidden
development → linked
```

Mapping to Vite is direct:

```text
false  → false
inline → inline
hidden → hidden
linked → true
```

## Hidden browser maps

There is an extra VX production behavior for the browser target. After Vite emits hidden source maps under `dist/client`, VX moves every `.map` file to:

```text
dist/maps/browser/<original-relative-path>
```

This keeps maps out of normal browser static output while preserving them for error reporting/upload workflows.

Server and edge hidden maps are not relocated by this helper; they remain in their respective target output trees using Vite's hidden source-map semantics.

## Security

A hidden map is still sensitive build output. Decide separately whether deployment packaging should include it or whether CI should upload it to an observability service and remove it from the final deployment artifact.
