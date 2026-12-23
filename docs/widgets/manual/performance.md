# Widget performance

Native lowering is intentionally small: canonical widgets become native elements rather than mounting a heavyweight component runtime for every primitive.

Performance guidelines:

- avoid client hydration for pages/widgets that are static;
- keep collection keys stable;
- virtualize/paginate very large data sets;
- declare media dimensions to avoid layout shift;
- prefer browser-native controls/semantics where the widget already lowers to them;
- style through compiled Visual rules rather than rebuilding style maps per render;
- dispose subscriptions, observers, timers and event ownership in custom components.

Performance does not override accessibility or correctness; use the simplest semantic widget that satisfies the interaction.
