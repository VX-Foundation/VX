# QueryClient

`QueryClient` owns query records and their lifecycle.

Core operations include `observe`, `prefetch`, `ensureQueryData`, `getData`, `getSnapshot`, `getQueries`, `invalidate`, `invalidateTags`, `cancelQueries`, `removeQueries`, `setData`, `hydrate`, `dehydrate`, `subscribe`, `setOnline`, `refreshOnFocus`, `refreshOnReconnect`, `clear`, and `dispose`.

A query record contains a stable key hash, input, source, policy, tags, metadata, current snapshot, listeners, optional in-flight promise/controller, GC timer, and optional refetch interval.

`setData()` returns a rollback function. Actions use that capability for optimistic transactions.

After the last observer releases a record, retention policy controls delayed cleanup rather than forcing immediate deletion.
