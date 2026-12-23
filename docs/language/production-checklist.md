# `.vx` production checklist

Before treating a `.vx` surface as release-ready:

- Run `vx check` so parser, semantic, component, Visual, accessibility, boundary, and type diagnostics are evaluated.
- Keep public props/outputs/actions explicit and stable.
- Keep client code free of secrets and host/server globals.
- Use deterministic query keys.
- Use explicit keys for collections.
- Give pages/layouts `#meta` title and description where appropriate.
- Prefer native Widgets and Visual contracts over raw DOM/CSS escapes.
- Resolve imported components through the project compiler rather than isolated lowering.
- Treat `cache fragment` as a server cache contract and verify its input safety.
- Use server authorization for protected operations; view visibility is not security.
- Keep superseded syntax out of new source.
- Run the full project build for the target adapters before release.
