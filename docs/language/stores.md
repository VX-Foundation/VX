# Stores and lifetimes

A store declaration acquires shared reactive state using a static quoted store key and an explicit or default lifetime.

```vx
#script
  store cart from "commerce.cart" lifetime route
  server store requestCache from "request.cache"
#end script
```

Current lifetimes are:

```text
component
tree
route
session
application
request
manual
```

The default is `component` for client declarations and `request` for server declarations.

Store semantics validate the store key, side/lifetime compatibility, and server isolation requirements. The runtime owns the actual store registry and lease behavior; the language declaration only describes the acquisition contract.
