# Asset security

The public directory is a publish boundary and VX treats it accordingly.

## Symbolic links

Production public walks refuse symbolic links. Favicon source checks independently reject symlinks as well.

## Sensitive directories

The public pipeline rejects segments named:

```text
.git
.vx
node_modules
```

## Sensitive configuration and key material

It rejects `.env`, `.env.*`, common credentials/service-account/private-key names, private-key extensions such as `.key`, `.pem`, `.p12`, `.pfx`, `.jks`, `.keystore`, and SSH private-key names.

These checks reduce accidental publication. They are not a substitute for repository secret scanning or deployment access control.

## Responsive source containment

Responsive image source paths are resolved inside the project root. An escaping source is a build error.

## Favicon path safety

Configured favicon paths must be relative to the public directory. URL-like, absolute and `..`-style paths are rejected.
