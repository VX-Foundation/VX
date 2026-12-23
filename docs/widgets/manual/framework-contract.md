# Widget framework contract

This chapter defines what the current VX implementation guarantees and what it does not.

## Guaranteed by current implementation

- 44 canonical widget names generated from one registry.
- exact native element mapping for client and SSR.
- `data-vx-widget` identity.
- generated runtime default attributes.
- known property/event validation by name.
- registry metadata for property types/defaults/required flags/events/content.
- URL and SSR output security rules.
- form-control integration for the declared groups.
- Visual role compatibility rules.
- generated docs/tooling metadata from the same registry.

## Current boundaries

- canonical native-widget property types/required flags are not all structurally enforced with the same assignability engine as imported custom components;
- primitive `.vx` internal view code is not the runtime instance used by direct canonical lowering;
- not every semantic output declared in primitive contracts is synthesized by the generic DOM event adapter;
- media `loading` is normalized per widget: Image/IFrame use the native loading attribute while generic widget busy-state semantics remain separate;
- raw arbitrary HTML tag names are not the public canonical widget-lowering contract.

Documentation and implementation must change together. A release must not describe prototype behavior as if it were guaranteed runtime behavior.
