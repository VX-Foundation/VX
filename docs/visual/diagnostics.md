# Visual diagnostics

Visual fails early on structural or styling-contract violations. Important diagnostic families include:

- `VX_VISUAL_UNKNOWN_PROPERTY` — property not in the Visual vocabulary;
- `VX_VISUAL_UNSAFE_VALUE` — ordinary property value cannot be safely emitted;
- `VX_VISUAL_UNKNOWN_ROLE` — role not provided by built-ins, Design System, imported module, or local component;
- `VX_VISUAL_ROLE_CATEGORY` — structural/semantic category mismatch;
- `VX_VISUAL_RESERVED_ROLE` — local code attempted to redefine a structural built-in;
- `VX_VISUAL_MULTIPLE_STRUCTURAL_ROLES` — more than one structural role on a widget/part;
- `VX_VISUAL_MULTIPLE_SEMANTIC_ROLES` — more than one semantic role on a widget/part;
- `VX_VISUAL_LAYOUT_ON_LEAF` — structural capability attached to a known leaf primitive;
- `VX_VISUAL_ROLE_CYCLE` — cyclic role composition;
- `VX_VISUAL_DUPLICATE_COMPOSITION` — same composed role repeated;
- `VX_VISUAL_UNKNOWN_COMPOSED_ROLE` — composed role cannot be resolved;
- `VX_VISUAL_HIDDEN_LAYOUT_COMPOSITION` — semantic role tried to hide a structural capability;
- `VX_VISUAL_UNKNOWN_ARGUMENT` — role argument not declared by that role;
- `VX_VISUAL_UNKNOWN_CONDITION` — unsupported `when` condition;
- `VX_VISUAL_DYNAMIC_STATE_PROPERTY` — reactive property used inside a condition;
- `VX_VISUAL_DUPLICATE_KEYFRAME` — duplicate generated keyframe identity;
- `VX_VISUAL_INVALID_PSEUDO` / `VX_VISUAL_INVALID_SELECTOR` — unsupported advanced selector construct;
- `VX_VISUAL_TOKEN_CSS_VARIABLE_COLLISION` — design tokens collapse to the same CSS custom property.

Visual-module validation additionally diagnoses widget trees in styling modules, missing role exports, duplicate exports, private/missing imported roles, and illegal component contracts.

Provider/Design System token and resource errors use their own `VX_DESIGN_*` contracts and are documented under `/project/design-systems`.
