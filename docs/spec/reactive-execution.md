# Reactive Execution

`state`, `derive`, `query`, `action`, `effect`, `store`, models/forms, context, and lifecycle declarations contribute to the analyzed execution graph according to their semantics.

Dependencies are inferred from expressions/bodies with local-scope awareness. Reactive cycles are diagnosed. State mutation and read-only mutation rules are compiler-owned, not ordinary JavaScript assignment rules.

Queries normalize a closed policy surface and require deterministic inputs. Actions are managed mutation/operation boundaries. Effects lower to managed client effects; browser effects are not kept running by SSR. Stores acquire explicit runtime lifetimes.

The browser runtime uses fine-grained state/derive/effect/query/action/store primitives. Server codegen evaluates request-owned values through the server render/runtime context rather than keeping a persistent browser reactive graph after the response.
