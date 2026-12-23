# Registry and public contracts

Every widget definition contains its name, category, native element, semantic groups, optional call property, runtime defaults, source, public contract, properties, events, and content regions.

```ts
interface WidgetDefinition {
  readonly name: string
  readonly category: WidgetCategory
  readonly nativeElement: string
  readonly groups: readonly WidgetGroup[]
  readonly callProperty: string | null
  readonly defaults: Readonly<Record<string, string>>
  readonly source: string
  readonly contractSource: string
  readonly properties: readonly WidgetPropertyContract[]
  readonly events: readonly WidgetEventContract[]
  readonly content: readonly WidgetContentContract[]
}
```

The public contract is extracted from the primitive's `#script` declarations. Public `prop`, `output`, and `content` declarations become registry metadata. Private implementation declarations such as actions/effects are not part of `contractSource`.

## Current compiler enforcement boundary

For canonical native widgets, the analyzer validates that property/event names are known and that expressions are in scope. The registry records types, required flags and defaults, but the current native-widget analyzer does **not** enforce every registry type/required rule with the same structural assignability used for imported custom components. Treat the generated contract as authoritative API metadata, while understanding this current compiler boundary.

Imported VX components use a richer component-contract validator for required props, assignability, outputs, content cardinality, parts and forwarding.
