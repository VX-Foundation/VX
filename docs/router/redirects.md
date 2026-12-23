# Redirects

A route policy can redirect without rendering a page.

```json
{
  "redirect": {
    "to": "/new-path",
    "status": 308,
    "replace": true
  }
}
```

Supported status codes are `301`, `302`, `303`, `307`, and `308`. The destination must be a non-empty string.

A standalone `<name>.route.json` with a redirect creates a redirect-only route even when no `.vx` page exists for that basename.

Redirect destinations can interpolate route parameters with `:name`. Missing interpolation parameters fail rather than silently emitting an invalid URL.
