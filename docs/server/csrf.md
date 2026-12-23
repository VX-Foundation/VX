# CSRF protection

VX has first-party CSRF primitives for actions and server forms.

`createCsrfToken()` signs a versioned token with HMAC-SHA-256 over token data plus a non-empty binding. Secrets must contain at least 32 bytes. The default token TTL is two hours and verification tolerates at most five minutes of future clock skew.

```ts
const token = await createCsrfToken({
  secret,
  binding: sessionId
});
```

`csrfTokenFromRequest()` reads `x-vx-csrf`.

Server forms can also read `_vx_csrf` from form data. Policies are `required`, `same-origin`, and `disabled`; `required` needs an actual verification callback.

CSRF is not authorization. A valid token proves request binding/origin properties; permissions must still be enforced separately.
