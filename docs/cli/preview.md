# `vx preview`

`vx preview [root]` serves an existing production build locally through Core's preview implementation.

```bash
vx preview
vx preview ./apps/store --host 0.0.0.0 --port 5050
```

## Options

```text
--host <host>   default 127.0.0.1
--port <port>   default 4173
```

The CLI converts the port string with `Number()` and passes it to `preview()`. Core is responsible for serving the generated output.

`vx preview` host/port options are independent of `server` settings used by `vx dev`.

Preview is a local inspection tool. Production cache headers, TLS termination, CDN behavior, and platform-specific routing remain responsibilities of the selected production adapter/host.
