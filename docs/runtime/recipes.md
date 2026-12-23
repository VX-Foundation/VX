# Runtime recipes

## Batch related state writes

```ts
batch(() => {
  firstName.value = 'Ada';
  lastName.value = 'Lovelace';
});
```

## Abort stale asynchronous effect work

```ts
managedEffect(async ({ signal, commit }) => {
  const response = await fetch('/api/profile', { signal });
  const value = await response.json();
  commit(() => profile.value = value);
});
```

## Optimistic mutation

```ts
const save = createAction(async (action, title: string) => {
  action.optimistic(project, (current) => ({ ...current!, title }));
  await persist(title);
  action.invalidateTags(['projects']);
}, { name: 'project.save', queryClient });
```

## Request-scoped invalidation

```ts
const runtime = createRequestRuntime({ requestId: requestId });
runtime.invalidateTags(['profile']);
const invalidation = runtime.invalidationSnapshot();
```

Prefer equivalent `.vx` declarations when the behavior belongs to a normal component; these examples demonstrate the low-level integration surface.
