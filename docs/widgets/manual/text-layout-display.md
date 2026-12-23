# Text, layout, and display widgets

Text and Title provide text primitives. View, ScrollView and Divider are layout primitives. Avatar and Badge are display widgets.

Use `Title` according to document hierarchy rather than visual size only; Visual typography controls appearance. Use `Text` for textual content and semantic roles when additional intent is needed.

`View` is the general container and lowers to `<div>`. Layout belongs in Visual structural roles such as grid/row/column/stack instead of bespoke widget property maps.

Display widgets must not communicate critical state only through color or imagery. Provide adjacent text/accessible naming when meaning would otherwise be lost.
