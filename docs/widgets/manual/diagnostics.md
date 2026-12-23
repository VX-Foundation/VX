# Widget diagnostics

The compiler reports unsupported widget names and unknown properties/events rather than silently treating them as arbitrary DOM APIs. Visual role compatibility is checked separately by the Visual analyzer.

Common causes:

- misspelled canonical widget name;
- raw HTML tag used as if it were a VX widget;
- property/event not present in the generated registry;
- two structural or two semantic Visual roles attached to one widget;
- structural role attached to a compiler-known leaf widget;
- imported custom component used without a matching component contract.

The generated per-widget reference is the quickest source for exact names and current metadata.
