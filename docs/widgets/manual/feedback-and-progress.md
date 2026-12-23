# Feedback and progress widgets

Feedback widgets include ErrorSummary, FieldError, FormError, ProgressBar, Skeleton, Spinner, Toast and Tooltip.

Feedback must not depend only on visual styling. Status/error content should use appropriate live-region/alert semantics without stealing focus or announcing duplicates.

Form errors have dedicated integration with field identity and ErrorSummary. Spinner/Skeleton are visual loading affordances; make the owning region's busy state available semantically when needed.

Toast `onDismiss` and similar semantic outputs exist in the public contract, but the generic DOM runtime does not currently synthesize every high-level lifecycle event. Verify the actual event path before building critical behavior around it.
