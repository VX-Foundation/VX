# Effects

`effect()` tracks every state/derived read performed while its callback executes.

```ts
const subscription = effect(() => {
  document.title = `Count ${count.value}`;
  return () => console.log('cleanup previous run');
}, { priority: 'normal', label: 'document-title' });
```

The cleanup returned by the callback runs before the next execution and on disposal.

## Timing

- initial execution is synchronous;
- subsequent dependency invalidations are scheduler-owned;
- multiple writes before the scheduled flush coalesce through the subscriber queue;
- `effect.update()` cancels pending work and executes immediately;
- `dispose()` stops future work and runs the current cleanup.

`reaction` remains exported only as a deprecated alias of `effect`.

## Error handling

Use local `onError` or register `onReactiveError()`. An unhandled error from the initial run is thrown synchronously; a later unhandled effect error is rethrown through a microtask.
