# Widget troubleshooting

## “Unsupported widget”

Check the generated `/widgets` catalog. Canonical names are case-sensitive and arbitrary HTML tag-shaped names are not the public primitive API.

## “Unknown property/event”

Open the widget reference and compare the exact generated contract. Do not assume browser attribute names are automatically accepted as widget properties.

## A semantic event never fires

Check whether it is one of the events normalized by the generic runtime. Higher-level names such as `onDismiss` or `onEndReached` are contract metadata today but may require a component/runtime layer to dispatch them.

## Modal/Accordion does not look like the primitive source prototype

Direct canonical lowering uses the registry's native element, not the primitive file's prototype `#view` as a mounted component implementation.

## Media `loading` behaves unexpectedly after hydration

Image and IFrame normalize `loading` to the native media attribute (`lazy` or `eager`); generic VX busy-state loading is handled separately. If hydration differs from SSR, verify that the property value is one of the supported media values and that generated widget metadata is current.

## Styling is missing

Widget markup and Visual CSS are separate pipelines. Confirm compiled Visual/static stylesheet delivery; widgets do not carry a hidden theme stylesheet by themselves.
