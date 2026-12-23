# Router troubleshooting

## My page is not found

Verify it is under `src/pages`, that the directory does not start with `_` or `.`, and that its filename is `page.vx` or a non-reserved flat `.vx` filename.

## A dynamic route fails checking

Make sure each dynamic segment has a matching page prop with the expected VX type. Check duplicate/reserved parameter names and typed generation entries.

## A layout fails with `VX_ROUTE_LAYOUT_OUTLET`

Declare `content route: required` in `#script` and render `Content(route)`.

## Search parameters fail at runtime

Match the declared kind and repeat/required contract. Repeated scalar values are rejected when `repeat` is false.

## Static generation fails

Dynamic generated routes need explicit `generation.entries`. Static/incremental generation cannot run with `render: client`.

## Streaming fails validation

Streaming currently requires server rendering, dynamic generation, and no full-route cache.

## Client links perform full document navigation

Check origin, target, `download`, `rel="external"`, `data-vx-router-ignore`, router base path, and whether the application router has started.
