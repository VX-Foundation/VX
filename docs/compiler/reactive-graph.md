# Reactive graph construction

`buildReactiveGraph()` turns reactive/script declarations into named graph nodes and dependency edges.

Reactive graph nodes are created for declarations such as const/state/model/context/derive/form/query/action/effect/lifecycle and relevant props/stores. Pure contract-only declarations such as imports, outputs, content regions, Visual parts, generics, schemas, forwarding, and fragment-cache declarations do not become ordinary reactive nodes.

Dependencies are extracted from source expressions/bodies with scope-aware identifier analysis. The graph then performs topological ordering and diagnoses cycles as `VX_CYCLE_DETECTED` / reactive-cycle diagnostics.

The graph is the source for later purity, mutation, data, and codegen decisions. It is not itself the runtime signal graph; generated client code constructs runtime primitives from the analyzed graph/order.
