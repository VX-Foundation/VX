# Server rendering

`render: "server"` executes the compiled server page and layout modules and returns HTML for the matched route.

## Request flow

```text
Request
  ↓
match route + canonical path
  ↓
decode typed params/search
  ↓
route cache lookup
  ↓
create RequestRuntime + ServerRenderContext
  ↓
middleware + loaders
  ↓
load server page/layout modules
  ↓
resolve module metadata
  ↓
render page
  ↓
wrap through layouts from inner to outer
  ↓
resolve SEO + head + styles/assets
  ↓
renderDocument()
  ↓
Response or ReadableStream
```

The server passes route props containing decoded parameters, `route`, typed search values, hash, and loader data. Layouts receive the already-rendered child through the `route` content region.

## Request ownership

Server rendering creates a request-scoped runtime with query/store ownership and a `ServerRenderContext`. Cleanup is deterministic. For a blocking response, the render context is disposed before returning. For streaming, ownership is transferred until the document stream completes or is cancelled.

## Error handling

If route rendering throws, the server uses the inherited `error` boundary when present. The public error object intentionally contains a generic message (`The route could not be rendered.`) rather than leaking arbitrary internal exception details.
