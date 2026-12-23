# Navigation widgets

Breadcrumb, Link and Tabs form the navigation category. Use native semantics and stable destinations wherever possible.

`Link` lowers to `<a>` and its URL is sanitized. `target="_blank"` is hardened with `noopener noreferrer`.

Tabs exposes a semantic contract, but the generic widget runtime does not currently synthesize a complete tab keyboard/focus/selection model merely from the `Tabs` primitive. If an application needs an advanced composite interaction, implement/consume a VX component whose component contract owns that behavior rather than assuming registry metadata creates it automatically.

Navigation state such as current page/tab must be represented accessibly and should remain stable across SSR and hydration.
