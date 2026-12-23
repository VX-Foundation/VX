# `vx doctor`

`vx doctor [root]` performs a focused workspace/toolchain diagnosis.

Current checks are:

```text
Node.js
package-manager executable
VX configuration load
presence of VX source files
vx.lock parse when present
```

The package manager is selected using the existing-project detector. The configuration check calls Core `loadConfig()`. Source detection uses the `.vx` collector. If `vx.lock` does not exist, doctor reports that it is not required until a package mutation.

Each check prints `PASS` or `FAIL`. Any failed check makes the command fail.

## Node-version boundary

The CLI package itself declares Node `>=22.11.0 <23 || >=24.11.0 <25`. The current `doctorCommand()` check is looser: it only requires the Node major version to be `>=20`.

Therefore `vx doctor` passing its Node line is **not** currently equivalent to proving that the installed Node version satisfies the package's published engine range. Package manager engine enforcement and the package manifest remain the stricter compatibility contract.
