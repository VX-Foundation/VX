# Data program IR

The compiler normalizes managed data declarations into `DataProgramIR`.

```ts
interface DataProgramIR {
  fragmentCache?: RenderFragmentPolicyIR;
  schemas: SchemaIR[];
  forms: FormIR[];
  queries: QueryIR[];
  actions: ActionIR[];
  effects: EffectIR[];
  stores: StoreIR[];
}
```

A `QueryIR` includes the normalized query policy, operation expression, named inputs, side, dependencies, and span. `ActionIR` records parameters, return type, side, dependencies, and whether the body is asynchronous. `StoreIR` records its static key and lifetime.

The IR deliberately avoids live runtime objects. It is suitable for server/client codegen and render dependency metadata while keeping compilation deterministic and serializable.
