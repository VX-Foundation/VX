# File anatomy and top-level regions

The tokenizer recognizes exactly three block kinds: `script`, `meta`, and `view`. A file may also contain top-level `model Name { ... }` declarations outside those regions.

```vx
model Product {
  id: Int
  name: String
}

#script
  // declarations
#end script

#meta
  // one metadata field per line
#end meta

#view
  // widget/component tree + top-level Visual roles
#end view
```

## Region rules

- A file may declare at most one `#script`, one `#meta`, and one `#view`.
- Each opened block must be closed with the matching `#end <kind>`.
- Unknown block names are errors.
- `#data`, `#state`, `#logic`, and `#style` are explicitly diagnosed as superseded.
- A module without `#view` is classified as headless by the compiler.
- A `#view` containing no widgets and only exported top-level roles may be classified as a Visual module.

Region order is not used as runtime control flow. The parser collects blocks into one `ProgramNode`, and later compiler stages locate the script/meta/view block by kind.
