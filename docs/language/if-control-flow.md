# `if` / `else if` / `else`

Conditional view control flow is a compiler-owned structural node rather than JavaScript statements embedded in HTML.

```vx
#script
  state ready: Bool = true
  state pending: Bool = false
#end script

#view
  if ready {
    Text("Ready")
  } else if pending {
    Text("Pending")
  } else {
    Text("Idle")
  } transition("fade")
#end view
```

Each conditional branch has its own expression scope. The parser requires a condition for `if` and `else if`, allows one final `else`, and can record an optional structural `transition(expression)` after the complete structure.

The compiler/lowering layer is responsible for preserving structural identity, disposing removed branch resources, and emitting the client/server structural runtime calls. Transition values are expressions; they are not a hard-coded list in the parser.
