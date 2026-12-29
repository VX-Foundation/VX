# VX Support

## Release lines

- `latest`: the newest VX 0.x release, the one a plain install gets. It receives security fixes and corrections of critical defects, and every breaking change between two releases is recorded in the changelog and shown by `vx upgrade`.
- `next`: release candidates of the coming release, for evaluation. A candidate is superseded by the next one or by the release, without backports.
- `canary`: experimental builds with no support guarantee.

Earlier 0.x releases are superseded by the newest one: a fix is published as a new release, not backported. VX 1.0 is published only after every mandatory stable-release criterion is satisfied. The full policy is in [`docs/SUPPORT-POLICY.md`](docs/SUPPORT-POLICY.md).

## Getting help

Start with the documentation at https://vx.veellv.tech and with `npx vx doctor`, which checks the installation of a project.

Then use GitHub Issues at https://github.com/VX-Foundation/vx/issues/new/choose:

- **Bug report** for a reproducible defect.
- **Question** for a usage question.
- **RFC proposal** for a change to the language or the public API.

Include the VX package versions, Node version, operating system, browser or deployment target, a minimal reproduction, and the exact diagnostics. `npx vx doctor --report` prints the versions and the environment, and names no folder or user.

Do not use public issues for vulnerabilities. Follow [`SECURITY.md`](SECURITY.md).
