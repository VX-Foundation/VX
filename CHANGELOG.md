# Changelog

All notable VX changes are documented here. The project follows Semantic Versioning and uses Changesets for package-level release notes.

## [0.4.0] - 2026-12-28

### Added
- One page says what a project can count on: `docs/STABILITY.md`. In 0.x a patch release never asks a project to change and a minor release may break something; from 1.0 only a major release breaks, and a part of the public API is marked deprecated at least one minor release before it is removed. A breaking change is always a changelog entry marked `**Breaking:**`, shown by `vx upgrade` before a project is changed. The page also says what counts as public API. The compatibility policy said that only a major release may break, which 0.4.0 itself contradicted; it now states the 0.x rule.
- A 0.x release can be published as a normal version. The release workflow could only publish a prerelease (`0.4.0-next.1`) or `1.0.0`, so the `latest` tag, the one a plain `npm install` or `npm create` uses, stayed on `0.1.2`. A new `release` channel publishes the version exactly as `release/version.json` records it, under `latest`, with the same checks as `next`; `stable` stays reserved for 1.0.0 and later. The install commands in the README and the documentation no longer ask for `@next`.
- Packages have three stability tiers instead of two: stable (`core`, `server`, `create-vx`, `router`, `runtime`, `widgets`, `forms`, `icons`), internal (`compiler`, `bundler`, `language`, `interop`, `types`, `tooling`, `package-system`, `plugins`, `design-system`: they come with the core, a project does not import them and they can change in any release) and experimental. The nine internal packages were in the same tier as the public API, with the same promise. The tier of a package is now where a user sees it: the `vx.stability` field of its published `package.json` and one line at the top of its README, written by `node scripts/verify-package-tiers.mjs --write` and checked without the flag. That line replaces a notice that still said "VX 0.2 is an unstable release line" in 18 READMEs.
- `vx doctor` names the VX packages a project lists that are experimental or internal, as a `NOTE` that does not fail the command.
- `vx upgrade` takes a project to a newer release. Without `--write` it changes nothing and prints the plan: the two releases, each VX package whose version changes, the packages removed from or added to `package.json`, the breaking changes of every release in between and what is left to do by hand. With `--write` it rewrites `package.json`, installs (a failed installation puts `package.json` back as it was), lets the release just installed migrate the sources and ends with its doctor. Crossing 0.4.0 it removes `@vx-foundation/cli` and the packages the core now brings unless the code of the project imports them, removes the three merged packages, and adds `@vx-foundation/icons` only to a project whose views show icons. `--tag` chooses the channel or an exact version; a release older than the installed one is refused. A project on 0.1 to 0.3 runs it once with `npx -p @vx-foundation/core@latest vx upgrade`. See `docs/migrations/upgrading.md`.
- The breaking changes of each release travel with the core. The changelog entries that start with `**Breaking:**` are copied by `pnpm version:sync` into the `vxUpgrade` field of the manifest of `@vx-foundation/core`, which a registry answers without the package being downloaded, and `pnpm version:check` fails when the two differ.
- The clean-room proof upgrades a project written for 0.2 with `vx upgrade`: the packages come by name and version from a registry that serves the archives of this repository (`scripts/release/local-registry.mjs`), the plan is checked, a failed installation is checked to restore `package.json`, and the upgraded project is checked and built.
- `vx doctor` checks that every VX package of the project has the same version. The packages are released together and only work with each other at one version; a project with the core at 0.4.0 and an adapter left at 0.2.0 failed later with errors that did not name the cause. The new `VX packages` line names each package that differs from `@vx-foundation/core` and the command that fixes it (`vx update`), and names a package that is declared but not installed. It is part of `vx doctor --report` too.

- Browser tests for the widgets: a small application built with the real `vx build` is opened in Chromium, Firefox and WebKit and each widget is used as a person would use it — mouse, keyboard, focus, the names read by assistive technology (`pnpm test:widgets:browser`, also run by CI).
- The dev server keeps the local state of components when a file is saved: a counter keeps its number, typed text stays, an open panel stays open. Until now a hot update put every `state` back to its initial value. A state whose declaration was edited starts from its new initial value; a change to the names or types of the states still reloads the page. Production builds carry none of this code. Covered by browser tests against the running dev server (`pnpm test:hot:browser`).
- A saved component is replaced where it is used. The dev server no longer mounts the whole screen again for it: only the instances of that component are created again, with their state and the state of the components inside them, and nothing else on the page is touched, so focus, scroll and text typed in other fields stay. On a page with 600 components, the time from saving one component to the screen changing went from about 470 ms to about 50 ms. A page or a layout, which the router owns, is still mounted again, keeping its state.
- A saved page is replaced inside its layout, and a saved layout around its page: the dev server no longer mounts the application again for them. What is outside the saved file keeps its elements and its state, and the route data is not requested again. The application is still mounted again when the new code fails.
- Only the modules whose code changed are sent to the browser after a save; until now every component of the page was sent again.
- State is given back by position in the tree of components, not by the order in which components were created, so a component never receives the state of an instance that lives somewhere else.
- An event can run several statements: `click => { saved = true; open = false }`.
- `vx doctor --report` prints the VX version, Node, system, package manager, adapter, the installed VX packages and the result of the checks as plain text that fills the bug report form. It names no folder or user. `vx doctor` also shows the version of the package manager.
- `Slider` with `orientation: "vertical"` stands upright, `TextArea` with `minRows` or `maxRows` grows and shrinks with its text, `List` fires `onEndReached` when scrolling brings its end near (how near is `onEndReachedThreshold`), and `ScrollView` with `bounces: false` stops at its edge without pulling the page along. The four were declared and did nothing. `layout` also accepts `row-reverse` and `column-reverse`.

### Changed

- Large projects: a component used by many pages is read, resolved and compiled once per run instead of once per page that uses it, in `vx build`, in `vx check` and when the dev server starts; the search for external components and the devtools manifest keep what did not change between saves. Measured on a generated application of 1,500 components and 200 pages (`node scripts/benchmark/generate-large-app.mjs`): dev server ready in 20 s instead of 43 s, first page in 4 s instead of 16 s, a saved component on screen in about 350 ms instead of 700 ms, a saved page in about 700 ms instead of 1.3 s, `vx check` with a warm cache in 8 s instead of 16 s, and `vx build` in about 165 s instead of 203 s with byte-identical output.
- **Breaking:** a project lists one framework package. `@vx-foundation/cli` was merged into `@vx-foundation/core`, which now provides the `vx` command, so the command is no longer installed as a package of its own. The templates list `@vx-foundation/core` and nothing the framework brings by itself: `basic` and `starter` list only `@vx-foundation/core`; `fullstack` and `api` also list `@vx-foundation/server`, which their own code imports; `library` asks its host application for `@vx-foundation/core` instead of carrying the runtime and the widgets. To upgrade a project, remove `@vx-foundation/cli`, `@vx-foundation/tooling`, `@vx-foundation/router`, `@vx-foundation/runtime`, `@vx-foundation/forms` and `@vx-foundation/widgets` from its `package.json` unless its own code imports them. `create-vx` now depends on `@vx-foundation/core`. Workspace packages: 35 to 34.
- **Breaking:** icons are an optional package. `@vx-foundation/runtime` no longer depends on `@vx-foundation/icons` (6.8 MB of icon data that every project installed, an API included). A project that shows icons installs the package with `vx add icons`; the application entries then give the runtime its renderer (`setIconSource`, exported by `@vx-foundation/runtime/client` and `/server`): every set on the server, and in the browser only the set a page shows. A view that gives a widget an icon by name (`iconLeft`, `iconRight`, `dataIcon`) in a project without the package stops the build with `VX_OPTIONAL_PACKAGE_REQUIRED` and the command to run; the `Icon` component was already imported from the package by the file that uses it.
- `vx add` takes the short name of an official extra (`icons`, `devtools`, `data`, `cache`, `pwa`, `testing`, `react`, `vue`, `svelte`) and installs the package at the version of the framework the project has, so the VX packages of a project stay on one version; development tools go to `devDependencies`.
- The clean-room proof builds one project with every optional package together: pages, an API, icons, data, cache, the installable application, the test helpers, the devtools and an external framework, proved in turn with React, Vue and Svelte. The project is installed without hoisting, where a package reaches only what it declares, and must pass `doctor`, `check`, `lint` and `build`, serve the page and the API from the preview and render the page in development. It found the three defects of external frameworks listed under Fixed.
- The clean-room proof adds a page with an icon to a generated project and checks that the build stops and names the package, then installs six extras together with `vx add` and checks that the project still checks, builds, serves the icon from the server and starts in development.
- **Breaking:** `packageLibrary` is imported from `@vx-foundation/core/package`, where it was already exported, and no longer from `@vx-foundation/core`. The main entry is the module every `vx.config.ts` imports for `defineConfig`, and exporting the function there loaded the compiler into every command.
- The command line loads the implementation of a command when that command runs. Before, `vx` loaded the compiler, the bundler, the router, the runtime and the widgets before it read its arguments, in every project, an API included: `vx --version` took 1.2 s and takes 0.12 s, importing `@vx-foundation/core` took 1.0 s and takes 0.24 s, and `vx doctor` and `vx check` no longer load the bundler.
- The browser devtools are an optional package. A new project does not install them; add `@vx-foundation/devtools` to a project to get the overlay in `vx dev`.
- The clean-room proof creates an `api` project too, runs every generated project outside the folder that holds all packages, and starts the development server of each one and loads the page and its scripts.
- **Breaking:** three small packages were merged into the packages that used them, so the core is 18 packages instead of 21. `@vx-foundation/seo` is now `@vx-foundation/router/seo`, `@vx-foundation/dev-server` is now `@vx-foundation/bundler/dev-server`, and what was used from `@vx-foundation/shared` (content hashing, the mutation protocol, render invalidation) is exported by `@vx-foundation/types`. The file, path and diagnostic helpers of `shared` had no user and were removed. Code that imported one of the three names has to import the new one; applications configured through `defineConfig()` and `#meta` need no change, and new projects no longer list a separate SEO package.
- The type check is incremental. Results are kept in `.vx/cache/typecheck.json`, and a script is checked again only when its own code, a component it imports, a TypeScript or JavaScript module it reads, the compiler options or the lockfile changed. The result of an import that does not resolve is never kept. `VX_TYPECHECK_CACHE=0` turns it off.
- `vx check` no longer generates code it does not use and reads `tsconfig.json` once: on the documentation (90 files) it went from 17 s to 9 s the first time and 4 s afterwards.
- Builds are faster: lowering an expression to JavaScript is remembered for identical expressions, and the compressed sizes of the bundle analysis are measured in parallel. The documentation build went from 119 s to 55 s on the same machine, with byte-identical JavaScript, CSS and source maps.
- Every package now has a stability tier, core or experimental, recorded in `release/package-tiers.json` and checked by `scripts/verify-package-tiers.mjs`. See `docs/PACKAGE-TIERS.md`.
- `@vx-foundation/core` and `@vx-foundation/cli` no longer install `governance`, `release`, or the design-system provider, security, and acquisition packages. They are loaded on demand, and a feature that needs a missing one stops with `VX_OPTIONAL_PACKAGE_REQUIRED` naming the package.
- CLI commands that fail asynchronously now print the error message and exit with status 1 instead of an unhandled rejection trace.
- `vx dev`, `vx build`, and `vx check` now run the same project compilation and TypeScript check, so an error reported by one is reported by all three. Previously the type check ran only in `vx build`, and `vx check` did not compare property types across components.
- The TypeScript check reuses the loaded `tsconfig.json`, module resolutions, standard library lookups, and parsed declaration files between components. On the documentation site (73 pages) its cost dropped from about 19 s to about 4 s.
- The dev server shows the cause of a failed request (for example a compile or type error) instead of a bare `Internal Server Error`.
- **Breaking:** seven widget properties that were declared and never did anything are removed, so writing them is now reported instead of silently ignored: `Canvas` `contextType` (the code chooses the context when it calls `getContext`), `DatePicker` `placeholder` (browsers show none on a date field), `List` `keyExtractor`, `refreshing` and `onRefresh`, and `ScrollView` `contentContainerStyle` and `scrollEventThrottle`.
- **Breaking:** the public interface of 0.4.0 is now the reference the next versions are compared with. The icons are no longer one exported name each, which is almost all of the difference from 0.3.

### Fixed

- **Security:** one request can no longer hold an API that validates an email. A field declared with `format: "email"` in a JSON schema was checked with a pattern whose time grew with the square of the length of the text: a text of 64 KiB built for it held the server for about 2 seconds, one of 256 KiB for 27 seconds, and the default limit of a request body is 1 MiB. No sign-in was needed, and `maxLength` did not protect, because the format was checked anyway. The check now reads the text once and refuses what is longer than 320 characters, as `email()` of `@vx-foundation/forms` already did; the two now give the same answer, where before an address longer than 320 characters was accepted by one and refused by the other.
- Twenty-seven places that cleaned or read a text with a pattern whose time could grow with the square of the length of the text now read it once: the slashes at the end of an address or of a cache prefix, the names made from a title, the prefix of an API key, the list of folders of `pnpm-workspace.yaml`, the names of custom elements, the conditions written without parentheses, the strings the editor colours and the scope of the CSS of a component. In all of them the text comes from the configuration or from the files of the project, not from a visitor, so none was a way to stop a server; the result of each one is the same as before.
- The release check of a package accepts as `homepage` only the site of the project. It compared the start of the address, so `https://vx.veellv.tech.example.com` passed.
- The OpenAPI document keeps a path or a method named `__proto__` as an ordinary key. Through a controller or an endpoint the path always starts with `/`, so nothing happened; with a list of routes built by hand and a pattern without it, the operation was written on the object every other object inherits from, for the whole process.
- An icon definition whose element name or attribute name is not a plain name is refused with a `TypeError`. A name is written as it is, and one with a space, a quote or a `>` in it added markup of its own; the values of the attributes and the title were already escaped. None of the 11 032 elements of the icons that come with the package is affected.
- The build leaves no comment in an SVG when removing one joins the pieces of another.
- The repository resolves `parse5` 8.1.1, `semver` 6.3.2 and 7.8.6 and `minimatch` 11.0.31, the versions that fix four published advisories about a text that takes too long to read (GHSA-wp8c-jm64-5g84, GHSA-rfgr-cjwv-66j6, GHSA-p9q2-3w37-w9wr). The one of high severity was only in the test tools. A project that installs VX resolves these versions by itself, since they are inside the ranges already asked for.
- A page rendered on the server with `hydration: "islands"` becomes interactive. The server named each island after the route, and a route id such as `route:/products` gave a name with two hyphens in a row. The name is written inside an HTML comment, which cannot hold two hyphens in a row, so it was written differently from the name the page state carries: the browser found no island, and nothing on the page answered a click, with no error anywhere. The same happened to resumable boundaries. The name no longer has anything a comment cannot hold. The browser suite now renders its server page in this mode, for pure VX and for the three integrations.
- A React, Vue or Svelte component that fails no longer takes the page with it. VX passed the error on after it had already removed the fallback: with Svelte the whole page went blank, and with React and Vue the place of the component stayed empty, with nothing to tell that it had failed. VX now removes what is left of the component, puts the fallback back, marks the host with `data-vx-external-status="error"` and writes `VX_EXTERNAL_ISLAND_ACTIVATION_FAILED` to the console with the source of the component; the rest of the page keeps working. The mount contract of an integration gains an optional `onError`, through which `@vx-foundation/react` reports what React finds after the mount call returned. The browser suite proves it for the three integrations in Chromium, Firefox and WebKit, which completes the eleven situations the release check asks for.
- `vx check` type checks the TypeScript files of the project. Before, only the `#script` of a `.vx` file was checked: in an API, which has no `.vx` file, `vx check` answered `0 files, 0 errors` and `vx build` succeeded with a type error in a service. The check uses the project's `tsconfig.json` and its own TypeScript, and adds about two seconds.
- A project with React, Vue or Svelte builds. The three adapters reported `0.2.0` as their version and declared support for VX `>=0.2.0 <0.3.0`, while the bundler and the compiler told them the framework was `0.2.0` whatever its version: with the real packages of this release, `vx build` stopped with `VX_EXTERNAL_ADAPTER_IDENTITY_MISMATCH` and `vx check` with `VX_OPTIONAL_LIBRARY_VERSION_INCOMPATIBLE`. The bundler and the compiler now report the version they are published with, `pnpm version:sync` writes the version constant of each adapter and of `@vx-foundation/pwa` and the release line each optional library supports, and `pnpm version:check` fails when one of them is left behind.
- `vx dev` renders a page with a React or Vue component on the server. The adapter resolves the framework to a file of its own installation, and the development server evaluated that CommonJS file itself, as an ES module: the page answered 500 with `module is not defined`. During a server render in development the bundler now hands the CommonJS files of installed packages to Node. A production build was not affected.
- `vx remove` takes the short name of an official extra, as `vx add` does: `vx remove icons`.
- A page downloads only the icons it shows. Two things made one icon cost megabytes. The build put every file of an installed package in one chunk, so the three sets of `@vx-foundation/icons`, which the package loads one at a time, travelled together: 2.8 MB of JavaScript. And a set was downloaded at all, 1.7 MB for Font Awesome, to draw a name the compiler could already read. Now a file that a package loads on demand keeps a chunk of its own, and the compiler lists the icon names a view writes as text (`iconLeft: "bars"`, `Icon { name: "house" }`, each branch of `open ? "xmark" : "bars"`); the build writes the data of exactly those icons into the code of the view, about half a kilobyte each, and the runtime draws them at once (`registerIcons`, exported by `@vx-foundation/runtime/client`). A page with one icon went from 1,842 kB of JavaScript to 156 kB. A name that only exists at run time, a property or a value from data, still loads its set on demand.
- A new project installs with pnpm 11. pnpm 11 stops an installation until the project says whether each dependency with an install script may run it, and a project created by `vx new` said nothing, so its first `pnpm install` ended with `ERR_PNPM_IGNORED_BUILDS` for esbuild, and so did every later one. A project created for pnpm now has a `pnpm-workspace.yaml` that answers no for esbuild, which works without its script, so no code runs during installation; inside a pnpm workspace nothing is written, because the setting belongs to the workspace root. The clean-room proof did not see the defect because it installed with scripts disabled; it now installs every generated project the plain way.
- A page with a React or a Vue component stayed blank in the development server; the built site was not affected. The integration hands every import of the framework the copy it installed, as a file, and that file does not load in a browser: React is published as CommonJS and the entry of Vue for Node re-exports CommonJS. The framework's own plugin also asked the bundler to find the framework from the project's root, where a VX project does not have it. The integrations now announce their copy to the development server, which prepares it for the browser like any other dependency.
- On Windows, saving the file of a React, Vue or Svelte component reloaded the whole page instead of updating the component in place, because the saved path and the recorded one were written with different separators. React and Vue keep the state of the component across the edit again; Svelte 5 shows the edit with a fresh state, by its own design.
- In a project with a server, a React component appeared in the development server but never answered a click. The server sends a content security policy with every page, and the browser refused the inline tags the development server adds to the document, among them the prelude React needs before it can run. In development each document now gets a nonce of its own: the tags the development server writes carry it, and the policy the application sent is widened by that nonce alone. The policy of the project is not changed and none of this exists in a production build.
- The browser suite of the installable application runs and passes in Chromium, Firefox and WebKit (111 scenarios). It had never run: it could not start, and 27 scenarios rested on things no browser does. The pages of the fixture allowed the browser to reuse them for a minute, so a second visit never reached the service worker's network path; a single dropped connection was expected to be seen as a failure, while every browser repeats the request on its own; and the offline switch of the browser automation does not cover a service worker or its update check. The fixture now makes the origin really unreachable. Nothing changed in the package: the offline copy, the offline page, the refusal of a corrupted copy and of a private page were already right.
- A test run that ends without a word leaves a record. On the Windows machines of the CI the test run of this release stopped part of the way, with no failed test and no message, and passed when repeated, so the cause could not be read. `pnpm test` now says how the run ended (exit status, signal, time, cores and free memory), names the packages that were still running and shows the end of the logs written last; on CI the output of a package is written as it comes, so what was running when a run stops is already in the log.
- The browser suite of the React, Vue and Svelte integrations proves four more situations, in the four kinds of project and in Chromium, Firefox and WebKit: a page the server writes before any script runs, a form that changes data on the server, a cached page that shows the change once the form invalidates it, and the development panel naming the integration in use. The release check asks for eleven situations and six were tested; with the containment of a failing component, described under Fixed, the eleven are proven.
- The clean-room proof presses the component of each external framework in a real browser, in the development server: the answer of the server alone already held the component as text and hid both problems.
- A prerelease could not be built for publication. `@vx-foundation/create-vx` asked for the core at a fixed version, so once the release script renamed every package to `0.4.0-next.1` the workspace no longer had the version it asked for and the build stopped. It now uses `workspace:*` like every other package, which is published as the exact version.
- A prerelease refused React, Vue, Svelte and the PWA package. An optional library supports a release line (`>=0.4.0 <0.5.0`), and `0.4.0-next.1` sorts before `0.4.0`, so the host was judged too old. A prerelease host is now judged by the release it leads to. For the same reason `vx upgrade` to a prerelease skipped the changes of that release; it now applies them.
- A prerelease shipped adapters that stated the wrong version. The release script changed the version in every `package.json` and not the one written in the adapter code, and a project refuses an adapter whose two versions differ (`VX_EXTERNAL_ADAPTER_IDENTITY_MISMATCH`). The script now changes both.
- The library template would have been published to npm as `vx-library-template`. It was the only template not marked private. It is private in the workspace now, and `vx new --template library` removes the mark so the library a person creates can still be published.
- `pnpm test` passes on a cold run. It ran ten packages at once and the test runner of each started its own worker processes, about 40 on a 12-core machine, each loading the TypeScript compiler; the processor stayed at 100%, everything ran 8 to 14 times slower, and the heaviest type-checking test of the compiler went over its 30 second limit every time nothing was cached (a rerun passed only because it reused cached results). `scripts/quality/run-tests.mjs` now shares the cores between the two layers, packages at once times workers per package, and that test takes 8.6 s instead of 34 to 39 s. The disk was measured and was not the cause.
- A build no longer depends on timing to find a shared component. A component is compiled once, with the first page that uses it; a second page could ask for it while the first was still storing what it compiled, and the build stopped with `VX virtual component ... is not available in the current graph`. The request now waits for the compilations in progress. The window was too short to be hit until a step of the build became slower.
- A library project type checks. `@vx-foundation/core` exports the types `VXConfig` and `StyleConfig`: a library emits declarations, and TypeScript reported TS2742 on its `vx.config.ts` because the type of a configuration could only be named through `@vx-foundation/types`, a package the project does not list. The new type check of `vx check` found it in a generated library.
- `@vx-foundation/server` declares `@vx-foundation/forms` and `@vx-foundation/tooling` declares `typescript`. Both imported the package without listing it and worked only because another package installed the same dependency, which fails under a strict installation. `scripts/verify-declared-dependencies.mjs` now reads every published file and fails when one imports a package its own package does not declare; it is part of `verify:package-layout`.
- A new API project no longer shows `"openapi" is not exported by "src/server/app.module.ts"` on its first build. The optional exports of the application module, of the server configuration and of the middleware file are read from a copy of the module, where a missing one is `undefined`.
- `vx dev` in a project without `@vx-foundation/devtools`: the browser entry imported the package unconditionally, the entry answered 500, and the page was shown without any interactivity. The entry now loads the overlay only when the project has the package. No test covered it because every template installed the devtools.
- The clean-room proof created its projects inside the folder that holds every package, so a package a template forgot to list was still found one folder up; and it never created an `api` project or started a development server.
- The dev server recognises a saved file when the project is reached through a symbolic link (a linked workspace, the temporary folder on macOS). The saved file was not matched to its component, so the screen was not updated and a compile error was not shown.
- Sandboxed plugins start on macOS. The sandbox was given the path of its integrity file through the `/var` symbolic link while the read permission was granted for the real `/private/var` path, so every sandboxed plugin failed there.
- The page that a hot update replaced is now disposed. It used to keep running behind the new one, with its effects and listeners, and after a second save of the same page the state went back to an older value. `router.dispose({ preserveDOM: true })` now returns the function that disposes the page it kept on screen.
- After an error in a saved component is fixed, the error goes away even when the code is back to what it was.
- `Modal` and `Drawer` no longer hide the page scrollbar while they are open, which made the page wider and shifted its content. The page keeps its scrollbar and its layout; only the scrolling behind the open panel is cancelled, and content inside the panel still scrolls.
- The `@vx-foundation/cli` package no longer ships build leftovers found inside its project templates (`node_modules`, `dist`, `.turbo`, `.vx`); the package is about a third smaller.
- The package verification (`pnpm release:artifacts`) works on Windows.
- Found by the browser tests:
  - The helper text of `Input`, `TextArea` and the other fields is now linked to the field (`aria-describedby`), so it is read together with it.
  - A block after `=>` on an event (`click => { a = true; b = false }`) ran nothing; it is now compiled as statements.
  - `Tooltip`: releasing Escape showed again the tip that pressing it had just hidden.
  - Safari does not focus a button when it is clicked: the arrow keys of `Radio` and `Tabs` did nothing after a click, and `Drawer` and `Modal` did not give the focus back to the button that opened them. The widgets now take the focus themselves and remember what was pressed.
  - `Radio`, `Tabs` and `Drawer` read the element an event was attached to, which is not available there; the arrow keys and the press outside the `Drawer` now use the pressed element.
- The release checks had fallen behind the code and several had stopped running: a failure in the first one hid seven others. They are back in step with the packages as they are now (the command line inside the core, the development server inside the bundler, 33 public packages), the coverage run uses each package's own test settings, and the browser suites of the installable-app and external-framework packages start again.

## [0.3.1] - 2026-12-24

### Added

- **Widgets (`@vx-foundation/widgets`)**: Built full `#view` UI implementations with VX styling, size/color variants, and WAI-ARIA semantics for `Switch`, `Slider`, `ProgressBar`, `Checkbox`, `Radio`, and `Divider`.
- **Widgets (`@vx-foundation/compiler`)**: Added tree-shaken, zero-specificity (`:where([data-vx-widget="..."])`) default VX base styles for all 21 atomic primitive widgets (`Button`, `Input`, `TextArea`, `Select`, `Link`, `Form`, `FieldGroup`, `FieldError`, `FormError`, `ErrorSummary`, `Title`, `Text`, `List`, `ScrollView`, `Image`, `Video`, `Audio`, `Canvas`, `IFrame`, `View`, `External`).
- **Tooltip (`@vx-foundation/widgets`)**: Added `trigger` modes (`"hover"`, `"click"`, `"both"`), 4-way positioning (`"top"`, `"bottom"`, `"left"`, `"right"`), directional arrows, and entrance animations.
- **Runtime & SSR (`@vx-foundation/runtime`)**: Added automatic client and SSR rendering for `Select` (`options`, `placeholder`), `List` (`items`, `emptyText`), `Button` (`iconLeft`, `iconRight`), and `Input` / `TextArea` / `Select` companion `label`, `helperText`, and `error` elements.

### Changed

- **Composite Widgets (`@vx-foundation/widgets`)**: Standardized all 17 existing composite widgets (`Accordion`, `Avatar`, `Badge`, `Breadcrumb`, `Combobox`, `DataTable`, `DatePicker`, `Drawer`, `FileUpload`, `Modal`, `Popover`, `Skeleton`, `Spinner`, `Tabs`, `Toast`, `Tooltip`, `VirtualList`) with a cohesive light-first VX visual identity and explicit `[data-vx-mode="dark"]` support.
- **Accordion (`@vx-foundation/widgets`)**: Upgraded opening transitions to smooth grid-height expansion (`grid-template-rows: 0fr` → `1fr`) with an animated chevron indicator.
- **Badge & Toast (`@vx-foundation/widgets`)**: Wired `variant` styling (`default`, `success`, `warning`, `danger`, `neutral`) to visible visual tokens.
- **Spinner, Skeleton, Breadcrumb & VirtualList**: Added `@keyframes` animations for `Spinner` and `Skeleton`, CSS `data-separator` rendering for `Breadcrumb`, and `content-visibility: auto` rendering optimization for `VirtualList`.
- **Select (`@vx-foundation/widgets`)**: `Select` is now a built-in component with its own trigger and floating list (`role="combobox"` / `listbox`) instead of the native `<select>`; `options` must be declared as `List<Any>`.

### Fixed

- **Compiler (`@vx-foundation/compiler`)**: Fixed `borderToken()` failing to resolve VX palette tokens, `theme.*` tokens, raw CSS colors, and multi-token shorthands, which previously emitted invalid CSS `border` values.
- **Bundler (`@vx-foundation/bundler`)**: Wrapped foundation `a` and `button, input, textarea, select` resets in `:where(...)` so `color: inherit` no longer overrides `Button` text color or `Link` color.
- **Button styling (`@vx-foundation/compiler`)**: Replaced `background` gradient shorthand with `background-color` so user `surface:` overrides and transparent buttons inside composite widgets (`Accordion`, `Modal`, `Drawer`, `Toast`, `Combobox`) work cleanly, and matched normalized `full-width` attributes.
- **Dark mode isolation**: Scoped dark-mode widget overrides to explicit `[data-vx-mode="dark"]` instead of unconditional `@media (prefers-color-scheme: dark)` so OS dark mode no longer breaks light-themed pages.
- **Runtime & SSR (`@vx-foundation/runtime`)**: Fixed `View` `background` style props being blocked by URL attribute sanitization (preserving `url()`/`expression()` XSS protection), restoring dynamic fills on `Badge`, `ProgressBar`, `Slider`, `Switch`, `Checkbox`, `Radio`, `Toast`, and `Divider`.
- **Field labels (`@vx-foundation/runtime`)**: `label` no longer replaces the content of every widget. On `Input`, `TextArea` and `Select` it renders a linked `<label>`; on `Button` it keeps icons and children; on `FieldGroup` it renders a `<legend>` and `description` a linked paragraph. Field errors are linked with `aria-describedby`.
- **Accessibility attributes (`@vx-foundation/runtime`)**: Compound `aria*` properties (`ariaDescribedBy`, `ariaLabelledBy`) and `noValidate` are written with their correct attribute names on the client and on the server.
- **Forms (`@vx-foundation/forms`)**: A field or `FieldError` inside a wrapper (`View`, `FieldGroup`) no longer throws "must be nested under a VX Form with a controller". `FieldError`, `FormError` and `ErrorSummary` take no space while empty, and `ErrorSummary` shows a heading.
- **Event values (`@vx-foundation/runtime`)**: `Slider` reports a number, file inputs report the chosen files, a multiple `Select` reports every chosen value, media `error` reports a message, and `Canvas` fires `ready` with the element. `Canvas` `width`/`height` set the drawing surface.
- **Text and ScrollView (`@vx-foundation/runtime`)**: `Text` `align`, `maxLines`, `truncate` and `selectable`, and `ScrollView` `direction` and `showsIndicators`, now take effect.
- **Widget defaults (`@vx-foundation/widgets`)**: `Video` and `Audio` show their controls by default and `TextArea` defaults to three rows.
- **Button (`@vx-foundation/compiler`)**: `loading` shows a spinner and ignores clicks, `size` is applied consistently, and `Link` `underline` is honoured.
- **Keyboard and focus (`@vx-foundation/widgets`, `@vx-foundation/runtime`)**: Arrow keys move between `Tabs`, `Radio` options and `Combobox` options; `Popover` and `Combobox` close on a press outside (new `pressOutside` event on `View`); `Drawer` takes and traps the focus and returns it on close; `Modal` and `Drawer` stop the page behind from scrolling; `Tooltip` hides on Tab; `Slider` shows a focus outline.
- **Composite widgets (`@vx-foundation/widgets`)**: `Checkbox`, `Radio` and `Switch` accept `ariaLabel` and submit their value through a hidden input; `Slider` emits `dragStart`/`dragEnd`; `Tabs` emits `onTabChange` and `DataTable` emits `onSortChange`/`onRowClick` from `dataTab`, `dataSort` and `dataRow` elements; `Toast` restarts its timer each time it becomes visible; `Avatar` falls back to initials when the image fails; `FileUpload` reports its files and supports `multiple`; `ProgressBar` animates the indeterminate variant and accepts `ariaLabel`; `Popover` and the `Combobox` list float over the page; `Accordion` chevron and animation follow `expanded`.
- **Icons (`@vx-foundation/bundler`)**: An icon drawing now fills its icon box, so the requested `size` is the real size and icons stay centred next to text.
- **Compiler (`@vx-foundation/compiler`)**: `typography: label.md` stays a type token in components that declare a `label` prop, and `field` reaches composite controls as a prop.
- **Dev server (`@vx-foundation/dev-server`)**: The startup banner prints the installed version instead of a fixed `0.2.0`.

## 0.3.0 - Unreleased

### Framework audit

- Composite widgets (Accordion, Avatar, Badge, Breadcrumb, Combobox, DataTable, DatePicker, Drawer, FileUpload, Modal, Popover, Skeleton, Spinner, Tabs, Toast, Tooltip, VirtualList) compile as real components with their own structure, ARIA and behaviour, and need no import. **Breaking:** a component prop named after a JavaScript reserved word such as `class` is rejected (`VX_COMPONENT_RESERVED_PROP_NAME`); use `forward class`.
- A `.vx` file can import an ordinary `.ts`/`.mts`/`.js`/`.mjs` project module for server declarations. It is bundled into the server output only; using its bindings in client state or the view is `VX_SERVER_MODULE_CLIENT_USE`.
- **Breaking:** the access rule of a route folder (sign-in, roles, permissions) now also guards endpoint files and the server actions, streams and forms declared by its pages and layouts. Endpoints and actions answer `401`/`403`; form posts keep the sign-in redirect.
- The client router matches and preserves locale-prefixed URLs when `i18n.locales` is configured.
- **Breaking:** the automatic canonical URL is path-only unless `siteUrl` is configured, so it no longer reflects the request host.
- Incremental builds notice changes in sources outside the project root reached through `tsconfig` path aliases.
- Concurrent plugin hooks keep their own identity and permissions.
- `Title { level: n }` renders the matching heading element on the server and in the browser.

### Sovereign Industrial Backend Engine — `@vx-foundation/server` (Phases 1–5)

- **Hierarchical Dependency Injection & Modular Architecture (`container.ts`, `modules.ts`)**: Introduced a zero-dependency IoC `ServiceContainer` supporting `singleton`, `request`, and `transient` provider scopes, circular dependency detection, and deterministic `onInit` / `onShutdown` lifecycle hooks across `defineModule`, `defineController`, `defineRoute`, and `defineChannel`.
- **End-to-End Compile-Time Typed API Client (`client.ts`, `modules.ts`)**: Preserved literal route contracts (`method`, `path`, `params`, `query`, `body`, `response`) across nested controllers and imported modules, powering `TypedApiClient<TModule>` (`createApiClient<typeof AppModule>()`) with full compile-time route validation and automatic response inference without fragile code generation.
- **Radix Trie Router, Universal Schema & OpenAPI 3.1 (`route-trie.ts`, `schema.ts`, `openapi.ts`, `openapi-ui.ts`, `problem.ts`)**: Added a high-performance Radix Trie HTTP router with typed parameter constraints (`:id(int)`, `:id(uuid)`), zero-dependency `UniversalSchema` validation, automatic OpenAPI 3.1 specification generation with built-in interactive API Explorer UI, and RFC 9457 Problem Details error responses.
- **Sovereign Authentication, RBAC/ABAC & Multi-Tenant Isolation (`auth.ts`, `auth-credentials.ts`, `guards.ts`)**: Implemented native `scrypt` password hashing, JWT (`HS256`, `RS256`, `EdDSA`) signing/verification, API key authentication, declarative RBAC/ABAC authorization guards, and first-class multi-tenant context isolation.
- **Multipart Magic-Bytes Verification & Testing Harness (`body.ts`, `testing.ts`)**: Hardened `multipart/form-data` uploads with binary Magic Bytes signature inspection (preventing MIME spoofing across PNG, JPEG, GIF, WebP, PDF, ZIP, WASM), path-traversal filename sanitization, and `schema.file()` validation. Added `createTestingModule` with selective DI `.overrideProvider()` / `.overrideGuard()` and principal/tenant simulation.
- **Native SQLite Engine, Transactional Migrations & Seeding (`database.ts`, `database-orm.ts`)**: Added a zero-dependency SQL adapter backed by `node:sqlite` (`DatabaseSync` with WAL mode), `TransactionManager` with nested `SAVEPOINT` support, cursor/offset pagination, transactional SQL migration runner (`_vx_migrations`) with SHA-256 checksum verification and concurrency locks, and environment-aware deterministic seeding.
- **Distributed Cluster Fabric (`cluster.ts`)**: Added `ClusterKVStore`, `ClusterPubSubBus`, `DistributedLockManager` with monotonic fencing tokens, cross-node Render Fabric cache invalidation (`invalidateRenderCache`), distributed rate limiting, cluster session storage, and a durable `PersistentJobStore` with stale-lease recovery and Dead-Letter Queue (DLQ).
- **Zero-Dependency RFC 6455 WebSocket Engine (`websocket.ts`)**: Implemented native RFC 6455 handshake, binary frame parser/serializer, XOR unmasking, payload size enforcement, automatic ping/pong heartbeats, room-based pub/sub broadcasting, and schema-validated `defineChannel` endpoints integrated with DI and guards.
- **Resilience & Observability (`resilience.ts`, `observability.ts`, `security.ts`)**: Added circuit breakers, bulkhead concurrency isolation, exponential backoff retry with jitter, timeout policies, W3C Trace Context propagation, `/healthz` and `/readyz` probes, and control-character sanitization on reflected `Access-Control-Request-Headers` CORS headers.

### Realtime Broadcast Hub, Offline Sync & Dynamic Dev Routing

- **Realtime & Offline Data Layer (`@vx-foundation/data`)**: Added cross-tab `BroadcastChannel` synchronization (`broadcast.ts`), realtime subscription hub (`hub.ts`, `realtime.ts`), infinite cursor queries (`infinite.ts`), offline mutation queue with conflict resolution (`offline.ts`), and versioned client persistence (`persistence.ts`).
- **Dynamic File-System Route Discovery in `vx dev` (`@vx-foundation/bundler`, `@vx-foundation/dev-server`)**: Added live filesystem watchers for `page.vx` and `layout.vx` creation and removal inside `src/pages`, automatically invalidating the virtual client/SSR route manifest and hot-reloading routes without restarting the development server.
- **Official Interactive Documentation Portal (`apps/docs`)**: Rebuilt the `@vx-foundation/docs` portal in pure `.vx` with compiler-owned Visual IR styling, interactive Getting Started guides (Quickstart, Installation, CLI Commands, Project Structure, Enterprise Monorepo Architecture), and a categorized 45 Headless UI Widgets navigation hierarchy.

### Official Unified Icons System — `@vx-foundation/icons` (Font Awesome, Heroicons & Lucide)

- Introduced `@vx-foundation/icons` as an official library delivering 4,737 enterprise-grade icons across Font Awesome 6 Free (2,060 icons: solid, regular, brands), Heroicons (648 icons: outline, solid), and Lucide (2,029 stroke icons).
- Architecturally decoupled the `Icon` component from `@vx-foundation/widgets` into `@vx-foundation/icons`, making `@vx-foundation/icons` the dedicated, authoritative owner of icon components and registries.
- Universal multi-framework adapters for Pure VX (`.vx`), React (`.tsx`), Svelte (`.svelte`), and Vue (`.vue`).
- Dynamic registry (`@vx-foundation/icons/register`) resolving icons by qualified or short names with `data-icon` attribute emission, SSR SVG inlining, zero layout shift, and full hydration preservation.
- Bundled complete webfont assets (`.woff2`, `.ttf`) and stylesheets under `@vx-foundation/icons/fonts` and `@vx-foundation/icons/css`.
- Updated documentation app (`apps/docs`) to import and render `Icon` with real SVGs, clean SSR output, and zero unicode emojis.
- Full WAI-ARIA and accessibility compliance (`aria-hidden="true"`, accessible `<title>` and `role="img"` fallback), normalized dimensions, and 100% test coverage (10/10 Vitest tests passing).
### Advanced Client Routing — Segment-Level Diffing, Layout Retention & Speculative Pre-fetching

- Implemented hierarchical route segment diffing (`diffRouteSegments`) in `@vx-foundation/router`. Rather than re-mounting entire nested layout trees upon child route transitions, the router now computes the exact shared ancestor boundary and only updates diverging child segments (`retained`, `mounted`, `unmounted`).
- Layout state retention: preserved active DOM nodes, form input state, scroll positions, and local component states across child route transitions within common parent layouts.
- Integrated the native View Transitions API with parallel slots (`@modal`) and optimistic navigation. Coordinated element transitions and fallback animations (`slide`, `fade`, `scale`) occur smoothly without tearing or flashing when opening/closing parallel intercepting route modals.
- Implemented network-aware speculative prefetching (`createSpeculativePrefetcher`). Intelligently adjusts prefetch concurrency based on `navigator.connection` (`saveData`, `effectiveType`), avoiding mobile bandwidth consumption on 2G/3G connections while caching candidate chunks in an LRU bounded structure via `requestIdleCallback`.
- Migrated crypto hashing utilities in `@vx-foundation/router` (image optimizer) to standard Web Cryptography (`globalThis.crypto.subtle.digest`), ensuring full bundler sandbox isolation and zero Node.js runtime leakage into client bundles.

### Headless UI Primitives, Encrypted Sessions, SSE Streaming & Background Jobs

- Created WAI-ARIA compliant Headless UI primitives in Pure `.vx` within `@vx-foundation/widgets`: `Dialog.vx`, `Popover.vx`, `Combobox.vx`, `Tabs.vx`, `Toast.vx`, and `DataTable.vx`. Supports full keyboard navigation (Escape, arrow keys, Tab trapping), focus restoration, ARIA live region announcements, and server-driven sorting/pagination.
- Implemented first-party encrypted session management (`createSessionManager`) in `@vx-foundation/server`. Supports both stateless encrypted cookies (AES-256-GCM with timing-safe HMAC authentication) and stateful stores (Redis/in-memory) with automatic key rotation, configurable TTL, and CSRF integration.
- Introduced declarative route and action security guards (`auth`, `roles`, `permissions`) in `.route.json` and `@vx-foundation/server`. Guards evaluate before route loaders and actions execute, issuing automatic redirects to login or throwing structured HTTP 401/403 authorization errors.
- Added typed Server-Sent Events (SSE) streaming (`createEventStream`, `useEventStream`) connecting `@vx-foundation/server` endpoints with `@vx-foundation/runtime` client state, enabling LLM token streaming, real-time metrics, live log tailing, and automatic reconnection with exponential backoff.
- Introduced native background job and cron processing (`defineJob`, `defineCron`, `createJobQueue`) in `@vx-foundation/server`. Features in-process concurrency management, exponential retry with jitter, dead-letter tracking, and cron-scheduled execution without blocking HTTP request workers.

### Toolchain Integrity, Repository Conformance & Release Readiness

- Synchronized `pnpm-lock.yaml`, `catalog:` specifications, and package dependencies across all 39 workspace manifests.
- Verified repository policies across 3,420 files: enforced file length constraints (<1,000 lines), strict English code/manifest policy, and zero undeclared dependencies.
- Verified test suite integrity: all unit and integration test suites pass across 13 core packages (over 300 tests passing with zero failures).
- Validated enterprise release readiness via `scripts/release/verify-v1-readiness.mjs --channel next` and `@vx-foundation/cli release:check . --channel next` with 0 blockers.

### P0 Performance & Navigation — Reliability, Performance Truth, and Route Transactions

- Fixed a critical starter-template navigation failure in which an internal `Link` click called `preventDefault()` but did not commit the target route. The browser stayed on `/`, even though the route manifest and the client route matcher were correct.
- Root cause: after the initial full hydration completed, the router disposed its `HydrationRegistry` while the generated runtime object still exposed the disposed registry through a value captured by object spread. The next route mount attempted to claim hydration nodes from that stale object and failed with `Cannot use a disposed VX hydration registry.`. The generated browser entry also had no default navigation error reporter, so the failure was silent to developers.
- The router now exposes a live hydration reference, clears that reference before disposal, and preserves the active route until the next route has loaded and mounted successfully. Navigation commits are staged and rollback-safe; loading and failed transitions no longer clear the current document prematurely.
- Added permanent router regressions for post-hydration internal clicks, history updates, slow route loading, failed route loading, stale-navigation cancellation, and disposed-registry protection. The starter was verified in a real browser: `/about` is reached client-side, the title is updated, the page content is mounted, and no console or page errors are emitted.
- Added `PerformanceTrace` to the runtime and router with startup, route-resolution, module-resolution, navigation, commit, hydration, data, and cache observations. Trace snapshots are exposed through `router.performance` and are emitted through the existing VX DevTools bridge when available.
- Added compiler and bundler observability for project compile duration, module/edge counts, dependency revisions, TypeScript cache hits/misses/evictions, and build-stage timings persisted to `vx.build.json`. The intentional bounded TypeScript cache remains `MAX_CACHE_SIZE = 1`.
- Extended the route manifest with loading/error/not-found boundary metadata and deterministic dependency hashes, providing a stable foundation for incremental compilation, selective invalidation, prefetching, and route-aware tooling.
- Replaced the raw Vite development URL output with a VX-branded startup summary containing the local URL, route count, and ready time. The development browser entry now loads DevTools asynchronously so optional inspection cannot delay initial router startup or the home page.
- Added a regression protecting the browser entry from awaiting DevTools before `router.start()`. The complete starter command set (`check`, `lint`, `format:check`, `test`, and `build`) passes; runtime, router, bundler, and dev-server typechecks and targeted test suites pass; PP-4 remains at 270/270 approved baselines and PP-5 passes for all four generated consumers.
- Formalized the public `NavigationTransaction` contract with an immutable id, URL, options, abort signal, start time, and `pending`/`committed`/`cancelled`/`failed` lifecycle. `router.currentTransaction` and the DevTools `navigation` category now expose the same transaction across normal navigation, redirects, and not-found resolution, so tooling can correlate one user action instead of observing disconnected route events.
- Completed Link and History semantics: internal anchors are intercepted without reloading route modules, hash-only changes update the current route and focus/scroll target, query changes re-run route data, push/replace state receives `__vxRouteKey` and `__vxHistoryIndex`, and browser back/forward follows the same transaction path. Blocked pop navigation now rolls the browser entry back to the committed route; its regression waits for the actual `/about` pop and compensating `/contact` traversal rather than relying on a fixed 40 ms sleep.
- Corrected the generated docs portal at the source (`writeLayout()`), preserving the intentional expanded route navigation and selectively compacting only PWA chapters. Visual inspection proved that the old PP4 expected shell was from an untracked prior portal version; only the 54 docs screenshots affected by the intentional shell change were regenerated. A mobile-only Visual condition hides the nonessential brand label/version so the current topbar preserves Learn/Reference/GitHub links without horizontal overflow.
- Final evidence for this phase: router `68/68` tests, global `102/102` test tasks, typecheck `89/89` tasks, documentation verification/component harness passed, PP-4 `270/270` browser cells passed, PP-5 `12/12` consumer cells passed, and `pnpm validate:framework` completed with unified `RESULT PASS` across PP-1 through PP-6.
- Follow-up lint stabilization: `pnpm lint` exposed an unsafe `throw` inside the dev-server test cleanup `finally` block and a formatter-produced `count + = 1` expression in the fullstack template. The test now keeps assertions in `try` and cleanup in `finally`; the template uses the formatter-stable `count = count + 1` form. The affected lint, check, component test, and fullstack build pass, and the complete lint finishes with `82/82` tasks.


### PWA Documentation + Release Gate — Phase 15

- Consolidated the canonical PWA manual into 18 stable chapters under `docs/pwa/` and the matching `/pwa` section in `apps/docs`, including dedicated Router/Data orchestration, PWA DevTools, testing and troubleshooting chapters.
- Added `quality/pwa-phase-delivery-contract.json` and `verify:pwa:release-contract` so PWA phases from P15 onward must ship implementation, tests, canonical docs, generated portal pages, examples, diagnostics, DevTools evidence when applicable, and release-gate wiring in the same change.
- Added source examples for production PWA configuration and application-owned install UX, and wired the P15 contract into `verify:pwa` so Stable transitively fails closed on incomplete phase evidence.

### PWA Stable Testing Matrix & Real-Browser E2E — Phase 14

- Added a machine-readable 17-scenario PWA Stable test contract and the complete 18-cell JavaScript on/off × online/offline/flaky × fresh/existing/update-available matrix.
- Added dedicated Playwright PWA suites for Chromium, Firefox and WebKit using Service Workers generated by the actual VX bundler, covering lifecycle/update/replacement, offline/cache/assets/recovery, corrupted-cache integrity, timeout/slow/flaky networks, multiple tabs, reload during update, Forms replay/idempotency, Auth privacy, storage, and unregister/reinstall.
- Added CI/release wiring so the real-browser matrix is source-revision evidence for Stable while native browser/OS install/uninstall/reinstall remains a separate integrity-sealed device-lab requirement instead of a fabricated automated claim.

### PWA Production & Deployment — Phase 13

- Added a build-owned `vx.pwa-deployment.json` contract with fail-closed cache semantics: Service Worker `no-cache`, manifest revalidation, PWA/security metadata `no-cache`, revisioned `/assets/*` one-year immutable, and safe revalidation for unrevisioned Node static files.
- Official Node, Vercel, Netlify, Cloudflare Workers/Pages, and Static adapters now consume the same P13 policy when their deployment format supports static response headers; overlapping custom portable Cache-Control rules are rejected instead of merged ambiguously.
- Added `@vx-foundation/pwa/deployment` with read-only post-deploy validation and structured diagnostics so CDN/reverse-proxy drift is detected against the actual public origin.
- Node static responses now preserve the selected cache policy on `304 Not Modified`, and `verify:pwa` includes the P13 deployment gate before Stable readiness.

> **VX 0.3 is an unstable 0.x release.** This section records the industrialization work completed on top of the 0.2 line. No long-term compatibility claim is implied; VX 1.0 remains blocked until its stable-release gate is formally closed.

### 0.2 → 0.3 — Industrialization Baseline

VX 0.2 established the compiler/runtime foundation, visual pipeline, package-manager support, security hardening, and the first stable package boundaries. VX 0.3 raises that foundation to a production-oriented framework contract focused on predictable rendering, safe infrastructure integration, first-party platform features, lower application boilerplate, and explicit operational diagnostics.

- **Rendering moved from route-level policy to a Render Fabric** capable of composing static, cached, dynamic, streamed, and interactive subtrees inside the same application route.
- **Caching moved from process-local page reuse to a provider-neutral cache architecture** with fragment caching, navigation payload caching, SWR, stale-if-error, unified invalidation, distributed stores, atomic leases, and multi-instance stampede protection.
- **Infrastructure capabilities are now proven instead of assumed**. Adapters must explicitly guarantee streaming, background work, cache topology, tag invalidation, atomic leases, and related semantics before a build can rely on them.
- **Operational behavior is now observable** through structured Render Fabric diagnostics, dependency snapshots, cache HIT/MISS/STALE events, lease contention, invalidations, regeneration events, and DevTools transport.
- **`vx dev` now provides integrated visual DevTools instead of only a transport package.** A Shadow DOM floating indicator opens a unified inspector for the mounted `.vx` tree, runtime-observed reactive dependencies, active queries/actions, cache/tags, route/layout inheritance, resolved SEO, measured hydration/island cost, external islands, computed Visual tokens, matched CSS and `.vx` source locations, bounded accessibility checks, structured problems/HMR state, and compiler-derived explanations for why modules participate in the application graph. The same sanitized bridge/protocol feeds the browser UI, and the overlay/manifest client is development-only behind `import.meta.hot`.

- **PWA support is an optional, sandboxed package instead of core framework weight.** `@vx-foundation/pwa` must be installed and explicitly activated through the Plugin API. P1 provides the deterministic Web App Manifest/icons, P2 establishes framework-owned Service Worker execution, P3 adds verified Precache / Asset Graph integration, P4 adds bounded Runtime Cache Policies, and P5 adds Router-proven offline navigation with an explicit public fallback and optional bounded public-document reuse. **P6 closes the coordinated Update Lifecycle:** `prompt`, `on-reload`, `automatic-safe`, and `manual` are typed strategies; activation is always authorized by the exact waiting-worker SHA-256 revision; `clients.claim()` remains absent; a scope-specific framework registry records only exact VX-owned cache names; stale-cache cleanup probes all in-scope clients and defers on old, legacy, timed-out, or unknown clients; unregistered caches are preserved; and failure preserves stale caches rather than risking a destructive partial cleanup. The build emits framework-owned `vx.updates.json`, the optional `@vx-foundation/pwa/client` entrypoint exposes `checkPWAUpdate()`, `activatePWAUpdate()` and `onPWAUpdate()`, and browser events expose ready/activating/activated/rejected/failed/cleanup states. **P7 adds application-owned Installability UX** without automatic banners or synthetic support claims. **P8 adds independent opt-in Push and Notifications contracts** while keeping delivery, subscription persistence, and permission UX application/backend-owned. **P9 adds capability-gated Background Sync and Periodic Background Sync adapters** behind `@vx-foundation/pwa/background`: both are disabled by default, runtime support is feature-detected, enabled families require `fallback: 'foreground'`, and periodic execution remains browser-controlled rather than a VX scheduling promise. **P10 makes Security & Storage Governance a Stable gate**, with scope/origin/update ownership, worker/code and persisted-data integrity, private-response denial, bounded/versioned storage, safe purge/migration and structured diagnostics. **P12 adds read-only PWA DevTools observability** for worker/manifest/cache/network/update/storage/capability state plus per-resource `Why cached?` provenance from real managed metadata, without registering a worker, requesting permissions, exposing Push secrets, or mutating Cache Storage. Forms/actions/RPC are still never generically replayed.
- **Forms now have a closed Progressive Enhancement 1.0 execution contract.** The same compiler-generated form works as native HTML with JavaScript disabled and as an automatically enhanced submission when runtime is present. Failed submissions restore safe values/errors and native focus after Post/Redirect/Get; enhanced failures focus the first field or form-level error; successful actions propagate query/tag invalidation through QueryClient and Render Fabric before Router-native redirects; multipart uploads expose controller-owned progress/cancellation; replacement submissions abort previous enhanced requests; and internal route recovery no longer depends on the browser `Referer` header.
- **React, Vue, and Svelte islands are now high-level VX interop instead of manual custom-element wiring.** Explicit local `.tsx`/`.jsx`, `.vue`, and `.svelte` default imports become typed external-component handles that render only through the official `External` widget. VX owns the host, Visual role, serializable props boundary, event bridge, hydration strategy, SSR island registration, revision fingerprint, HMR/DevTools metadata, and route reachability; native React/Vue/Svelte Vite toolchains remain responsible for compiling the external source and CSS. Unused external files do not activate a framework, server builds do not import external framework runtimes, and VX Router remains the sole application-router owner.
- **SEO became a first-party framework capability** instead of an application concern. VX 0.2 did not ship the current integrated SEO system; the 0.3 line includes inherited metadata, canonical URLs, Open Graph, Twitter cards, JSON-LD, verification tags, `robots.txt`, `sitemap.xml`, `X-Robots-Tag` safeguards, and canonical base-path support.
- **Document titles are now owned by the SEO metadata pipeline.** Resolved application/page metadata emits the real `<title>` and description in SSR/static documents, including `hydration: none`, while client navigation updates the same managed state. Generated applications receive project-name-aware `seo.title`, `titleTemplate`, description, language, Open Graph site identity, and Twitter defaults that remain fully customizable in `vx.config.ts` and overridable per page with `#meta`.
- **Search visibility is now isolated from document identity.** `seo: false`, `seo.enabled: false`, and `indexing: false` force page-level `noindex` plus `X-Robots-Tag` and suppress sitemap publication without removing `<title>`/description metadata. Private/no-index sites keep crawler access in `robots.txt` so engines can observe the noindex directive instead of being blocked before they can de-index the URL.
- **Widgets are now an official and required application primitive package.** `@vx-foundation/widgets` is installed by VX application templates, forms part of the frozen public framework contract, and is the standard UI authoring model. Application templates and first-party documentation no longer teach raw HTML as the normal view layer.
- **Project creation is intentionally minimal.** `basic`, `starter`, `fullstack`, and `library` no longer generate showcase dashboards or oversized demo landing pages; generated projects start with the smallest useful VX structure so developers can reach application code faster.
- **Consumer templates and official applications are package-manager neutral.** Raw templates no longer pin pnpm or carry `engines.pnpm`; `create-vx` detects npm, pnpm, Yarn, or Bun and records only the selected manager. Official `apps/*` manifests use normal registry semver rather than `workspace:`/`catalog:` ranges and their package scripts do not shell out to a specific manager. The Foundation monorepo may still use pnpm internally without imposing that choice on VX applications.
- **Stylesheet delivery is independent from hydration in 0.3.** The development server links the framework foundation stylesheet, configured project styles, and compiler-extracted `.vx` visual CSS directly into server/static documents. Production application CSS is consolidated and every emitted CSS asset is attached by deployment bootstraps, so `hydration: none` routes remain fully styled without relying on a browser entry or dynamically imported route module.
- **Image is now aligned with the VX Widget/Visual boundary.** Rendered width/height, object fit/position, and corners live exclusively in Visual; the Image widget uses `intrinsicWidth`/`intrinsicHeight` for native media dimensions, normalizes loading/decoding/fetch priority consistently across client and SSR, applies a sanitized one-shot fallback, and can opt literal local `public/` sources into automatic responsive WebP generation. `placeholder: "blur"` on that local responsive path produces a tiny build-time WebP placeholder in `vx.assets.json`; explicit `build.assets.responsiveImages` remains the advanced override and dynamic/remote sources are deliberately outside automatic local discovery.
- **The official documentation and framework resource origin is now `https://vx.veellv.tech`.** Package homepages, templates, generated documentation, SEO canonicals, portal metadata, and first-party links were aligned to the official VX site.
- **The Plugin API for Design Systems now has a framework-fidelity manual and native Style Dictionary/contrast policy support.** `docs/design-systems/*` and `/project/design-systems/*` document the real provider/IR/plugin/security/cache/lock pipeline, Tokens Studio, DTCG, Figma Variables, declarative Style Dictionary JSON import, provider-stage color-token contrast enforcement, remote acquisition, asset integrity, CLI workflows, token typing, incremental behavior, and provenance boundaries. Style Dictionary remains data-only inside the zero-trust provider boundary: VX never executes its JavaScript config, custom transforms, formatters, or hooks.
- **Project overwrite is now explicit and rollback-protected.** `vx new --overwrite` / `vx create --overwrite` propagate the confirmed overwrite decision into a transactional scaffold replacement. Existing targets remain protected by default in interactive and non-interactive runs; failed promotion restores the previous directory, and an unrecoverable rollback preserves the backup instead of deleting user work.
- **Release reproducibility gates were reconciled.** Internal workspace packages and monorepo applications (`apps/docs`) retain `workspace:*` and pnpm `catalog:` policy; the lockfile matches all workspace importers, repository overrides have one canonical source, and a permanent lockfile-sync verifier rejects future manifest/lock drift.
- **Freeze/readiness and source-package verification now fail closed.** Version synchronization no longer rewrites specification/API freeze baselines implicitly, `next` readiness executes the real stabilization gates, Phase 17 CSS expectations match hydration-independent stylesheet delivery, and clean allowlisted source archives regenerate deterministic API-reference inputs before portal drift checks.

### Plugin Security Foundation — Phase 0

- Rebuilt the existing plugin host around a **zero-trust, deny-by-default grant model**: a plugin manifest requests capabilities/permissions, while `vx.config` must authorize the exact set for that plugin identity before setup can run.
- Added Plugin Manifest v1 (`manifestVersion: 1`) and explicit execution modes (`sandboxed` / `trusted`) so compatibility and trust level are machine-verifiable rather than implicit.
- Replaced Worker-based third-party execution with a **separate child-process sandbox**. Timeouts terminate the process boundary rather than leaving plugin code in the host process.
- Added a synchronous ESM loader security layer that blocks CommonJS, WebAssembly, native addons, remote/data modules, undeclared dependency-graph files, and sensitive Node built-ins such as filesystem, process, child-process, worker, networking, TLS, module-loader and OS APIs.
- Added Node process permission restrictions as defense-in-depth, with no filesystem write, child-process, worker, native-addon, WASI, or inspector capability granted to sandboxed plugins.
- Added **path-scoped grants** for mediated project reads and build-output writes. Broad permissions without `projectRead` / `outputWrite` scopes are rejected. Secret-like files, protected directories, traversal, symlink escapes, and oversized files remain blocked at the host boundary.
- Local/project-relative executable plugins are disabled by default and require both explicit enablement and an exact source pin. Package plugins are bound to the exact requested package/subpath identity to prevent manifest identity spoofing.
- Classified `view-transform`, `route-middleware`, and `adapter` as **trusted-only capabilities** in Plugin API v1 because those legacy hooks select modules that execute outside the sandbox. Sandboxed plugins cannot use them as an indirect host-code execution escape.
- Added bounded operation counts, IPC payloads, diagnostics, emitted bytes, source-package size, deterministic cache values, and per-call timeouts, plus strict validation of every sandbox operation before it reaches the host.
- Strengthened detached source-integrity and Ed25519 signer pinning, security snapshots, and CLI integration verification so CI/developers can inspect execution mode, granted capabilities, permissions, signer, and source-integrity state.
- Plugin security is treated as a layered boundary, not a single sandbox primitive; external security review remains part of the VX 1.0 release gate before third-party executable plugins are considered production-ready.

### Plugin Kernel — Phase 1

- Added a dedicated **Plugin Kernel** above the Phase 0 security host. Discovery, resolution, dependency ordering, activation and lifecycle state are now separate stages rather than one implicit load step.
- Plugin discovery is **metadata-only and non-executing**. Finding a package, workspace plugin, configured reference or official catalog entry never authorizes or activates it.
- Added explicit framework compatibility ranges to Plugin Manifest v1. The Kernel fails closed when a plugin does not support the current VX version.
- Added explicit plugin-to-plugin `requires` contracts with deterministic topological activation, version checks, missing-dependency rejection and cycle detection.
- Plugin dependencies are never installed or activated transitively: every required plugin must also be explicitly configured and pass its own Phase 0 grant.
- Added separate `workspace` source classification. Workspace-linked executable plugins remain local code, are disabled by default, require `allowWorkspacePlugins`, and require an exact source pin in their grant.
- Bound installed/workspace plugin manifest versions to their package versions so package metadata and runtime identity cannot silently disagree.
- Strengthened detached-manifest discovery so `vx.plugin.json` requires source-integrity metadata and package identity/version consistency before it is presented as a valid discovered manifest.
- Kept activation isolated from broad discovery: malformed metadata from an unrelated, unconfigured package cannot block configured plugins from resolving and starting; only explicitly configured references enter the activation path.
- Added kernel snapshots with framework version, plugin lifecycle state, resolved dependency graph, activation order and sanitized failure state for CI/DevTools integration.
- Added `vx plugins:list`, `vx plugins:inspect`, and `vx plugins:verify`; list/inspect operate on discovery metadata without activating plugin code, while verify performs the full sandbox + authorization path.

### Design System IR — Phase 2

- Added `@vx-foundation/design-system` as the declarative Design System IR package for the VX 0.3 line. Design systems are represented as versioned data before any provider/plugin execution is considered.
- Added Design System IR v1 with typed tokens, explicit references, semantic aliases, theme inheritance, generic variant axes, breakpoints, visual roles, component contracts, accessibility requirements, and project/package asset references.
- Added strict fail-closed validation: unknown fields, exotic prototypes/accessor properties, prototype-pollution keys, non-finite values, unsafe CSS token delimiters, missing references, alias cycles, theme cycles, unstable token kinds, unsafe asset paths, and bounded-resource violations are rejected.
- Themes and variants may override existing token contracts but cannot silently introduce hidden token names or change a token's semantic kind.
- Added component compatibility analysis so design-system mappings cannot weaken required props, events, slots, parts, states, accessible names, roles, focus semantics, or keyboard interactions.
- Component mappings are bound to the canonical `@vx-foundation/widgets` registry; arbitrary pseudo-widgets are rejected so design systems cannot create a parallel primitive namespace.
- Added deterministic Design System IR resolution and projection into the existing compiler `VisualDesignSystem`, keeping a single VX visual compiler pipeline instead of introducing a parallel styling runtime.
- Added design-system diffing with breaking/non-breaking classification for token, component, theme, variant, and asset surface changes.
- Added `vx design:validate`, `vx design:inspect`, and `vx design:diff`; these commands intentionally accept declarative JSON only and never execute a design-system module.
- Added strict declarative JSON parsing for Design System IR, including duplicate-key rejection and CLI file-size/type checks before reading input.
- Remote/provider-backed design-system ingestion remains outside Phase 2. Figma/Tokens Studio and similar adapters must enter through the Plugin Security Foundation/Kernel and produce validated IR rather than bypassing it.

### Design System Providers — Phase 3

- Added `@vx-foundation/design-system-providers` as the first-party provider translation layer. Providers produce validated Design System IR and never receive direct compiler-internal access.
- Added deterministic importers for canonical VX-IR JSON, DTCG design tokens, Tokens Studio legacy/DTCG documents, and Figma Variables REST response payloads.
- Kept remote acquisition separate from parsing: providers do not read credentials or perform unrestricted network requests; authentication/network access remains a permissioned Plugin Security Foundation concern.
- Added declarative component mappings from external source identifiers into existing Design System IR component contracts, with strict prop/event/slot target validation and no executable-module mapping surface.
- Added content-derived provider revisions (`SHA-256` over canonical IR + mappings), provider sessions, safe file watching, bounded hot reload, and automatic `vx dev` full reload after successful validation.
- Added `designSystemProvider` project configuration and fail-closed source resolution. Direct visual config, a declarative provider, and plugin-published design systems cannot silently compete; ambiguous projects fail with `VX_DESIGN_SYSTEM_SOURCE_CONFLICT`.
- Added Plugin API capability `design-system-provider`. Sandboxed plugins may publish serialized design-system data only with an exact grant; the host revalidates IR/mappings before publication.
- Added a permanent `verify:design-system-providers` conformance gate covering import formats, mixed-format rejection, mappings, content revisions, plugin publication, and real file hot reload.

### Design System Trust Boundary — P0.1

- Unified design-system source trust into explicit `inline`, `file`, `remote`, and `plugin` source kinds. Source-kind allow/deny policy is enforced before compiler projection.
- `strict` organization policy now rejects inline design-system sources; `locked-down` additionally excludes remote sources from the effective source-kind ceiling. Project configuration cannot broaden those ceilings.
- Inline `designSystem` objects can no longer satisfy lock/signature policy and are rejected with `VX_DESIGN_INLINE_UNATTESTABLE`; their visual scalars are also structurally validated before compiler use.
- Plugin-published design systems now carry immutable plugin provenance (identity/version, execution mode, deterministic flag, source kind/specifier, package version, source integrity, manifest integrity, signer, detached-manifest state).
- Plugin publications are materialized as deterministic synthetic `vx-ir` supply-chain sources. Their exact provenance + IR + mappings are bound into the design-system source digest and must pass the same lockfile, design-system signer, trust-root, identity, format, and approval policy as file/remote sources.
- This removes transitive trust: authorizing a plugin with `design-system-provider` capability no longer authorizes arbitrary design-system content by itself. Plugin trust and design-system trust are independent requirements.
- `vx design:lock`, `design:verify`, and `design:audit` now support governed plugin publications, so enterprise users can mint and verify an independent design-system lock without weakening plugin sandbox policy.
- Governance CI verification now evaluates plugin-published/inline design-system sources through the same active-source resolver instead of checking only `designSystemProvider`.
- Added permanent `verify-design-system-trust-boundary.mjs` attack coverage for provenance drift, inline bypass, unsafe inline CSS scalars, forged publication identity/revision, and strict-policy source-kind violations.

### Design System Trusted Lock Minting — P0.2

- Separated design-system import-cache behavior into explicit `normal`, `verify`, and `bypass` modes. Cache remains an optimization and can no longer serve as an authority when a new lock is minted.
- `vx design:lock` now requires a fresh deterministic provider import with import-cache bypass. `design:verify` and `design:audit` fresh-import and fail if a pre-existing normalized cache disagrees with current deterministic semantics.
- Propagated trust-mint cache bypass into remote acquisition: lock minting does not consume or populate the remote response cache, rejects offline operation, does not send cached validators, and rejects HTTP 304 reuse. A fresh bounded HTTPS 200 response is required.
- Added `verifyDesignSystemLockCandidate()` so the complete candidate lock is checked in memory against source identity, provider format, integrity, semantic revision, approvals, signer policy, trust roots, and Ed25519 verification before filesystem mutation.
- `frozenLockfile=true` is now enforced before `design:lock` begins; the command can no longer rewrite the very lock that policy declares frozen.
- Replaced truncate-and-write lock updates with same-directory temporary-file commit, file `fsync`, atomic rename, cleanup on failure, and directory flush where supported.
- Added the permanent `verify-design-system-trusted-lock-minting.mjs` attack gate covering poisoned-but-valid import cache, fresh remote requirements, forged candidate signatures, pre-commit non-mutation, and atomic lock replacement.

### Design System Parser & Filesystem Hardening — P0.3

- Added a strict JSON nesting budget of 128 container levels. Oversized nesting now fails deterministically with `VX_DESIGN_JSON_DEPTH_EXCEEDED` before `JSON.parse`, preventing stack-exhaustion denial of service while preserving duplicate-key rejection.
- Hardened design-system source, lockfile, normalized import-cache, and remote-cache reads around opened file descriptors. Security-sensitive reads use `O_NOFOLLOW` where supported, verify regular-file identity with `fstat`, re-resolve containment after open/read, and consume bytes from the verified descriptor rather than reopening a pathname.
- Standardized design-system cache/lock writes on exclusive same-directory temporary files, file `fsync`, atomic rename, post-commit verification, cleanup on failure, and directory `fsync` where supported. Symlink/non-directory ancestors are rejected before commit.
- Split IPv4 and IPv6 SSRF blocklists to avoid Node `BlockList` mapped-address ambiguity, while explicitly denying IPv4-compatible/mapped IPv6, NAT64, Teredo/IETF transition space, 6to4, 6bone, site-local, link-local, multicast, documentation, and other non-global ranges. Native public IPv4/IPv6 remain permitted.
- Added permanent `verify-design-system-parser-filesystem-hardening.mjs` coverage for nesting exhaustion, duplicate keys, transition-address bypasses, public-address regressions, final-component symlinks, cache ancestor symlinks, and atomic temporary-file cleanup.

### Design System Plugin Cache Trust-Mint Barrier — P0.4

- Added explicit `normal`, `verify`, and `bypass` runtime modes for deterministic plugin caches, covering both trusted in-process integrations and process-sandboxed plugins.
- `vx design:lock` now propagates `bypass` through the Plugin Kernel and sandbox IPC, so plugin-published design systems are recomputed fresh and persistent plugin cache is neither read nor written while a new design-system trust anchor is minted.
- `vx design:verify`, `vx design:audit`, and governance plugin verification use `verify`: cache never supplies the result, fresh deterministic computation is canonicalized and compared with any existing persistent entry, and divergence/invalid cache fails closed with `VX_PLUGIN_CACHE_MISMATCH`.
- Verification is non-mutating: a missing cache remains missing, and bypass/verify never populate or replace persistent plugin cache state.
- Added the permanent `verify-design-system-plugin-cache-trust-mint-barrier.mjs` gate covering trusted and sandbox execution, poisoned cache rejection, fresh bypass, verification mismatch, and non-mutating cache misses.

### Design System Resource-Safe Visual Contract — P1.1

- Replaced raw design-system resource URLs with explicit `asset.<name>` references. Resource-capable role properties reject `url(...)` at Design System IR validation and again in compiler lowering.
- Asset references are accepted only on explicit properties (`backgroundImage`, `mask`, `cursor`), must resolve to a declared asset with SRI, and are checked against compatible asset kinds before compiler use.
- Verified design-system assets are projected into `VisualDesignSystem.assets` with a content-addressed `/assets/vx-design/...` public path; compiler resolved properties retain asset identity/public path/integrity as metadata instead of manufacturing user-spoofable raw CSS.
- The build asset pipeline revalidates SRI immediately before copying design-system assets into the browser output. Dev serving uses the same content-addressed path and revalidates integrity on every read, so post-verification tampering fails closed.
- Inline design systems cannot reference external resources; governed IR/provider/plugin sources must be used for asset-backed visual roles.
- Added the permanent `verify-design-system-resource-safe-visual-contract.mjs` gate covering raw URL rejection, missing/kind-mismatched references, content-addressed lowering, bundler materialization, and post-verification tamper rejection.

### Design System Managed Signing & Typed Compiler Contract — P1

- Added provider-backed Design System Attestation signing through the governance `GovernanceSigningProvider` contract, allowing enterprise authority tooling to reuse AWS KMS, Azure Key Vault, GCP KMS, Vault Transit, PKCS#11, and challenge-bound remote signers without passing private-key bytes into the design-system security layer.
- Added monotonic `managedSigningRequired` policy. Projects and central organization policy may require managed custody explicitly, while `strict`/`locked-down` profiles force it and reject local-key/unsigned minting. Final attestations remain locally verified against policy-selected Ed25519 public keys.
- Preserved `DesignTokenKind` through `VisualDesignSystem.tokenKinds` and into `VisualResolvedProperty`, so the compiler validates token semantics against the target visual property instead of treating every token as an untyped CSS scalar.
- Denied generic string tokens on resource-capable properties such as background-image/mask/filter surfaces until VX has an explicit asset/resource token kind, and blocked manually authored `var(--vx-...)` references from bypassing typed `theme.<token>` analysis.
- Added collision rejection for token/alias names that would project to the same compiler custom property (for example `color.brand` and `color-brand` → `--vx-color-brand`), with a second fail-closed check in theme CSS emission for legacy compiler inputs.
- Added the permanent `verify-design-system-managed-signing-token-contract.mjs` gate covering provider key substitution, managed-signing policy, alias kind preservation, property-kind mismatch, resource-token rejection, and direct internal-variable bypasses.

### Design System Runtime Integrity & Atomic Hot Reload — P2

- Made provider hot reload generation-aware: an older asynchronous import that finishes after a newer reload has started is discarded before publication, and stale failures are discarded as well.
- Serialized provider-session apply callbacks and moved the session commit marker after successful consumer apply, preventing callback overlap and keeping failed updates from advancing `session.current`.
- Made the core dev-server design-system swap locally transactional: module invalidation/active-system replacement/full-reload are applied with rollback of the active system if the apply path throws.
- Replaced hot-reload pathname re-open reads with `O_NOFOLLOW`/FD-backed bounded reads plus `fstat`/path identity checks before and after consumption, closing the remaining watched-file TOCTOU/symlink-replacement window.
- Turned Design System IR asset SRI into enforcement. Project/package assets with `sha256`/`sha384`/`sha512` metadata are resolved through verified file descriptors, hashed over exact bytes, and rejected on mismatch.
- Added monotonic `requireAssetIntegrity` policy. Baseline projects/organizations may opt in, while `strict`/`locked-down` profiles force every declared asset to carry a valid SRI pin.
- Applied asset verification to local/remote provider loading, fresh lock minting, hot reload, and governed plugin-published design systems; package assets are constrained to the resolved package root.
- Added permanent `verify-design-system-runtime-integrity.mjs` coverage for reverse-completion reload races, failed-apply rollback, symlink replacement, project/package asset tampering, core integration, and enterprise asset-integrity policy.

### Design System Security & Supply Chain — Phase 4

- Added `@vx-foundation/design-system-security` as the supply-chain security layer for declarative design systems. It is separate from provider translation and from executable plugin trust.
- Added exact **source integrity** (`SHA-512` over imported bytes) and **semantic integrity** (`SHA-256` provider revision over canonical IR + mappings). Both are pinned so changing source bytes, normalized output, mappings, identity, provider format, or importer pipeline version is detectable.
- Added Design System Attestation v1 with detached **Ed25519** signatures and stable signer identities. Private signing keys are never stored in the project lockfile; projects configure only public trust roots.
- Added `vx.design.lock.json` / Design System Lockfile v1 with strict duplicate-key/unknown-field rejection, bounded size/cardinality, exact provider/path/identity/version/revision pins, and symlink-safe project-local writes.
- Added organization policy through `designSystemSecurity`: required/frozen lockfiles, required signatures, public trust roots, signer allowlists, provider-format allowlists, design-system identity allowlists, and content-addressed import-cache control.
- Organization format/identity policy now runs as a **preflight before reading/importing provider data**, so a provider forbidden by policy does not get parser execution first.
- Added a bounded content-addressed design-system import cache under `.vx/cache/design-systems`. Cache keys include source integrity, provider options and importer pipeline version; cached results are revalidated semantically and never bypass lock/signature verification. Corrupt/tampered cache records are discarded and rebuilt.
- Provider provenance now pins `pipelineVersion: 1`, preventing a future importer algorithm change from being indistinguishable from the pipeline that produced an existing lock entry.
- Plugin-published design systems retain the Plugin Security Foundation as their code trust boundary and now expose a canonical semantic revision for audit; the design-system lockfile is not allowed to replace plugin grants/source-integrity/signature checks.
- Added `vx design:lock`, `vx design:verify`, and `vx design:audit` for generating exact locks, optional Ed25519 attestations, frozen verification, trust-root validation and human-readable provider/security audits.
- Added a permanent `verify:design-system-security` conformance gate covering source integrity, semantic locking, Ed25519 verification and drift rejection.

### Controlled Remote Design System Acquisition — Phase 5

- Added `@vx-foundation/design-system-acquisition` as the controlled network boundary for remote design-system sources; provider parsing remains separate from network access.
- Remote acquisition is deny-by-default and requires `designSystemSecurity.remote.enabled: true` plus an exact host allowlist. Wildcard hosts, embedded credentials, query-string secrets, non-HTTPS URLs, non-default ports and redirects are rejected.
- Added first-party remote source contracts for bounded generic HTTPS JSON and Figma Variables REST payload acquisition. Credentials are referenced only by environment-variable name and are excluded from request fingerprints, cache records, lock provenance and audits.
- Added SSRF/DNS-rebinding defenses: resolved addresses are checked before connection, private/non-public destinations are denied by default, and the vetted address is pinned into the HTTPS connection while preserving TLS hostname verification.
- Added bounded TLS/HTTP behavior with TLS 1.2 minimum, CA verification, request timeouts, response byte limits, JSON content-type enforcement, unexpected content-encoding rejection, and no redirect following.
- Treats injected/custom transport responses as untrusted input: HTTP status, header objects/values, body type and body size are revalidated at the host boundary before cache or provider parsing.
- Added a raw remote-source cache keyed by a deterministic request fingerprint that never includes credential values. ETag/Last-Modified conditional requests and offline reuse are supported, but cached bytes never bypass source-integrity, lockfile, signature or Design System IR validation.
- Remote build/dev requires a design-system lockfile even when local-provider policy is more permissive. Offline remote builds additionally require a frozen lockfile so cache state cannot become an independent trust root.
- Added `verify:design-system-acquisition` and Figma/HTTPS acquisition tests covering host denial, private-network denial, credential isolation, response limits, content-type/encoding enforcement, conditional cache reuse and offline behavior.


### Organization Policy & Enterprise Governance — Phase 6

- Added `@vx-foundation/governance` as the signed organization-policy layer for the VX 0.3 line. Central policy is applied above project-local plugin and Design System configuration and can only make effective permissions more restrictive.
- Added Ed25519-signed Organization Policy v1 and a separate public trust-store contract with strict duplicate-key, unknown-field, accessor, size and signer validation.
- Added `baseline`, `strict` and `locked-down` trust profiles. Strict profiles enforce plugin signatures/integrity pins, frozen signed Design System locks, enforce sandbox-only plugin execution (denying local/workspace/trusted in-process execution) and private-network Design System acquisition; locked-down additionally denies remote Design System acquisition.
- Closed a governance trust-boundary gap: `strict`/`locked-down` policies are accepted only from externally supplied CI/environment policy + trust store. A repository cannot claim enterprise enforcement by committing both its policy and replaceable trust root beside the application.
- Hardened external-authority provenance: enterprise policy/trust paths must be absolute and, for `strict`/`locked-down`, resolve outside the application project root; repository scripts cannot promote project-local policy files to external authority through environment variables.
- Added organization plugin allow/deny rules, capability/permission ceilings, signer allowlists, exact integrity requirements, trusted-execution policy and explicit signed approvals.
- Closed artifact-signer substitution in enterprise mode: the external trust store now pins separate public-key roots for plugin signers and Design System attestation signers. `strict`/`locked-down` profiles never inherit project-controlled artifact keys; an absent central signer root is deny-by-default.
- Added Design System identity/format deny rules, organization approvals by version/revision/source integrity, signer ceilings, and remote host deny rules layered above existing allowlists.
- Added monotonic policy composition: project config is intersected with organization allowlists and unioned with organization denylists; conflicting local approvals cannot replace signed organization approvals.
- Added externally forced configuration via `VX_ORGANIZATION_POLICY_FILE`, `VX_ORGANIZATION_TRUST_STORE_FILE` and `VX_ORGANIZATION_POLICY_REQUIRED`, including enforcement even when a project has no `vx.config` file.
- Added `vx governance:sign`, `vx governance:audit` and `vx governance:verify` for policy signing, non-executing governance inspection, and CI enforcement.
- Added a permanent `verify:governance` conformance gate covering external-policy loading, signature verification, monotonic restrictions, approvals and plugin denial.


### Enterprise Audit Trail & Policy Distribution — Phase 7

- Added centrally distributed **Organization Policy Bundles**: each bundle binds one signed organization policy, one candidate trust-store snapshot, a policy epoch, a trust epoch, revocations, issuance/expiry metadata, and the hash of the previous accepted bundle.
- Added **dependency-proven trust-root rotation**. A new trust-store snapshot is accepted only when its bundle is signed by an authority root from the previously trusted snapshot; signing a replacement trust store with only its own new key is rejected.
- Added monotonic **policy epochs** and **trust epochs** with chain continuity, no-gap policy progression, bounded trust-epoch advancement, same-epoch equivocation detection, and hard rollback denial.
- Added explicit signer revocation for organization-policy, plugin, and Design System signers. Revoked artifact keys are removed from the effective enterprise trust set and a policy cannot continue authorizing a signer already revoked for its epoch.
- Added HTTPS central distribution synchronization with TLS verification, redirect denial, bounded responses/timeouts, DNS pinning, public-network enforcement by default, optional explicit private-network authority support, and environment-only bearer-token references.
- Added an external governance `state` file as the anti-rollback commit marker. Distribution/history updates are written before state so interrupted synchronization fails closed rather than partially advancing authority.
- Added tamper-evident JSONL governance history. Every accepted bundle appends a deterministic SHA-256 hash-chained record bound to organization, epochs, bundle hash, policy fingerprint and trust-store fingerprint; the externally committed state pins the current history head and sequence.
- Added CI/release **governance evidence bundles** containing the verified distribution chain, policy/trust fingerprints, epochs, checks, warnings and history anchor under a deterministic digest. Evidence can be reverified against the bootstrap trust store.
- Added `vx governance:sync`, `vx governance:bundle:sign`, `vx governance:verify --evidence-out`, and `vx governance:evidence:verify` to operate the complete enterprise distribution/evidence lifecycle without exposing private signing keys to projects.
- Hardened the release public-API snapshot collector so disjoint value/type re-exports from the same declaration module are all included; CI/release snapshots no longer silently omit later `export type { ... }` projections.
- Preserved Phase 6 direct signed-policy mode for compatibility. Phase 7 distributed `strict`/`locked-down` governance additionally requires external state and history so enterprise mode cannot silently lose anti-rollback guarantees.

### Distributed Enterprise Trust & Release Attestation — Phase 8

- Added **threshold policy authority** for enterprise bundles. Trust stores can require N-of-M distinct Ed25519 authorities, and every bundle/trust transition is authorized against the previous trusted authority state rather than the candidate state it carries.
- Added bundle co-signing with canonical payload separation so multiple authorities sign the same epoch/policy/trust payload while the final bundle hash commits the complete authorization set. Duplicate, unknown, revoked, malformed, or invalid declared authority signatures fail closed.
- Made signer revocation **cumulative and monotonic across the verified distribution chain**. Later bundles cannot silently restore a revoked policy/plugin/Design System signer by omitting the historical revocation; conflicting revocation metadata is treated as equivocation.
- Added independent **transparency witness trust** and threshold-signed checkpoints binding organization, policy/trust epochs, bundle hash, trust-store fingerprint, and tamper-evident history head/sequence.
- Added independent **release-attestor trust** and governed release attestations binding verified governance evidence, optional transparency checkpoint, named release subjects, SBOM digest, VX provenance digest, and the active enterprise epochs.
- Added CLI operations for bundle co-signing, checkpoint create/co-sign/verify, and release attestation create/co-sign/verify. SPDX/CycloneDX declarations and VX provenance integrity are validated before release metadata is attested.
- Kept Phase 7 compatibility: trust stores without an explicit authority threshold remain valid with a one-signature authority contract, while transparency/release roles are opt-in until an organization configures them.
- Added a permanent Phase 8 conformance verifier covering insufficient quorum, replay/mutation, 2-of-3 root rotation, persistent revocation, 2-of-2 transparency, evidence binding, and 2-of-2 release attestation tamper rejection.

### Enterprise Federation & Transparency Infrastructure — Phase 9

- Added **federated regional quorum** on top of global N-of-M authority thresholds. Organizations can require independently satisfied regions for policy authority, transparency witnesses, release attestors, root ceremonies, and break-glass authorization; one signer cannot count for multiple regions, and aliases that reuse the same Ed25519 public key cannot manufacture independent quorum.
- Hardened trust transitions so any trust-store fingerprint change requires exactly one `trustEpoch` advancement, while a spurious trust-epoch increment without a trust-store change is rejected.
- Added **offline root ceremonies** as a distinct authority domain. When configured, trust-root rotation requires a separately threshold-signed ceremony bound to organization, policy epoch, old/new trust epochs, and the exact candidate trust-store fingerprint.
- Added a provider-neutral **HSM/KMS signing contract**. Governance signing APIs can consume Ed25519 signatures from an external provider/key identifier without requiring VX to read or persist a private-key file.
- Added governed, short-lived **break-glass authorizations** with explicit scopes, ticket/reason, expiry, threshold signatures, optional regional quorum, active-epoch binding, and release/evidence digest binding. For governed releases, a valid `release` authorization may waive only release-attestor regional diversity during an incident; the global release N-of-M threshold is never waived.
- Added an append-only **Merkle transparency log** with domain-separated leaf/node hashes, signed tree-head checkpoints, inclusion proofs, and consistency proofs so CI/auditors can prove that a policy bundle was published and that later log heads extend earlier heads without rewriting history.
- Bound Phase 9 transparency checkpoints/inclusion proofs and break-glass authorizations into governance evidence and governed release attestations. Release verification now revalidates the referenced governance evidence from its bootstrap trust root instead of trusting a caller-supplied typed object.
- Added chronology enforcement across bundles, revocations, ceremonies, checkpoints, evidence, break-glass and release attestations while preserving historical auditability: signed historical evidence is verified at its own `generatedAt`, so later expiry does not invalidate previously valid records.
- Transparency-log append now commits semantic governance artifact digests (bundle/evidence/ceremony/break-glass/release digests) rather than raw file-byte hashes, preventing representation changes from severing evidence linkage.
- Added CLI operations for root ceremonies, break-glass creation/co-sign/verify, transparency-log append/checkpoint/proofs, and Phase 9 evidence inputs.
- Added a permanent Phase 9 conformance verifier covering regional-quorum bypass attempts, trust-epoch misuse, ceremony omission/tamper, HSM-provider signing, proof tampering, witness federation, break-glass expiry/scope, evidence tamper, and federated release attestation.

### Distributed Transparency Service, Remote Signing & Recovery Governance — Phase 10

- Added an independent **disaster-recovery authority domain** to enterprise trust stores. Recovery keys are validated separately from policy authority keys and cannot reuse the same Ed25519 key material as normal bundle authority.
- Added signed **recovery ceremonies** bound to organization, incident ticket/reason, exact last-known-good bundle hash, optional last-known-good transparency checkpoint, old/new trust epochs, and the exact candidate trust-store fingerprint.
- Recovery is a real authority-loss path rather than a renamed root rotation: a valid recovery ceremony can authorize the trust transition without signatures from an unavailable/compromised previous policy authority, while the recovering bundle must satisfy the **candidate authority's own global/federated quorum**.
- Added independently keyed **transparency-service replicas**. Replica receipts acknowledge a specific witness-signed log checkpoint and are verified under their own N-of-M/federated trust policy with freshness/lag bounds.
- Added signed-checkpoint **progression verification** that requires an RFC6962 consistency proof to bind the old and new witness-signed roots.
- Added cryptographic **witness-equivocation proofs** for the case where one or more trusted witnesses sign different Merkle roots for the same organization/tree size.
- Added challenge-bound **remote Ed25519 signing requests/responses** with request ID, payload digest, bounded expiry, random challenge, signer/key identity binding, and local signature verification before VX accepts the response.
- Added locally verified **HSM/KMS provider adapters**. External devices/services return raw Ed25519 signatures, but VX verifies every returned signature against the configured public key before it can count toward governance.
- Added CLI operations for recovery create/co-sign/verify, transparency replica receipts/quorum verification, checkpoint progression verification, and equivocation proof create/verify.
- Added a permanent Phase 10 conformance verifier covering authority-loss recovery, recovery tampering, replica-region quorum, replica lag, consistency tampering, witness equivocation, HSM/KMS bad-signature rejection, and remote challenge mismatch/replay binding.

### Managed Trust Infrastructure & Autonomous Security Operations — Phase 11

- Added dependency-light managed Ed25519 signing adapters for AWS KMS, Azure Key Vault, GCP KMS, Vault Transit, and PKCS#11 integration boundaries. VX receives only a public key, non-secret key identifier, and delegated signing client; private key bytes/credentials remain outside the governance package.
- Managed signing responses are bound to the requested key identity and **locally verified against the configured Ed25519 public key** before a signature can enter governance. Wrong key IDs, malformed signatures, and cryptographically invalid signatures fail closed.
- Added signed **transparency gossip messages** from trusted service replicas. Gossip comparisons reject same-tree-size split views immediately and require an RFC6962 consistency proof before accepting progression between different tree sizes.
- Added a bounded first-party **transparency HTTP service surface** with append authorization, atomic append-if-next storage semantics, body/query limits, no-store/security headers, checkpoint generation, log reads, inclusion proofs, and consistency proofs. No permissive write mode exists when authorization is omitted.
- Added a persistent **disaster-recovery state machine** with explicit `authorized → applying → committed|aborted` transitions, monotonic revisions, digest chaining, terminal-state enforcement, ceremony binding, and atomic compare-and-swap file persistence. A committed state requires the recovered bundle digest.
- Added tamper-evident **operational audit records** and deterministic security-alert derivation for split-view, replica lag, signing failure, recovery, and break-glass events. Critical/high events surface automatically; warning emission is policy-controlled by the caller.
- Added CLI verification/operations for transparency gossip, recovery-state initialization/transition/verification, and operational-audit verification/alert output.
- Added a permanent Phase 11 conformance gate covering managed signer key/signature substitution, gossip split views/missing consistency, recovery terminal/CAS violations, operational-audit tampering, and authenticated bounded HTTP transparency behavior.

### Render Fabric — Hybrid Rendering and Cache Architecture

- Introduced **Route Policy V2**, separating execution, generation, cache, hydration, and delivery concerns instead of overloading a single route-generation mode.
- Added route cache strategies for `none`, `immutable`, TTL, and SWR while retaining compatibility with legacy `generation.revalidateSeconds` behavior.
- Replaced the router's fixed in-process `Map<string, CachedPage>` architecture with replaceable render-cache contracts.
- Added **stale-while-revalidate**, **stale-if-error**, cache versions, response cache states, background regeneration, and regeneration deduplication.
- Added a **Render Dependency Graph** for structural `query → fragment → route → payload` relationships with cycle protection and bounded cardinality.
- Added a versioned **Render Dependency Manifest** generated from compiler knowledge rather than discovering the entire render graph only at runtime.
- Added **Fragment Cache Boundaries**, allowing individual component subtrees to be cached independently of the complete route document.
- Fragment artifacts preserve HTML together with dehydrated query state, hydration metadata, resumable boundaries, and island metadata required to safely reuse the subtree.
- Added transitive fragment revisions so persistent/shared cache entries are invalidated by code changes across component dependency chains.
- Added **nested fragment caching** with child freshness/version tracking so a cached parent cannot hide an invalidated or expired child.
- Added **streaming fragment boundaries**: cache hits can render inline while misses/expired fragments can be deferred and delivered as stream patches.
- Added independent **Navigation Payload Cache** so client navigation can reuse server-produced route state without downloading/recomputing complete HTML documents.
- Added unified server/client invalidation so server actions can propagate query/tag invalidation through data cache, fragment cache, route document cache, navigation payload cache, and browser `QueryClient` state.
- Added dynamic query-tag indexing without placing request-cardinality keys into the structural dependency graph.

### Distributed Cache, Multi-Instance Safety and Platform Bridges

- Added `SharedCacheBackend` as a provider-neutral distributed-cache contract for route documents, render fragments, and navigation payloads.
- Added atomic regeneration leases with acquisition, ownership, renewal, release, expiry, and wait-for-new-version semantics.
- Blocking cache misses and SWR background revalidation now use shared leases to prevent **cache stampedes across multiple VX server instances**.
- Added an in-memory shared backend used as the reference implementation for deterministic multi-instance tests.
- Added the first-party `@vx-foundation/cache` package for production cache integrations.
- Added `RedisSharedCacheBackend` with atomic scripts/conditional writes, shared indexes, tag invalidation, lease epochs, and cluster-safe namespace/hash-slot design.
- Added `TransactionalKeyValueSharedCacheBackend` for strongly consistent transactional KV systems. Eventually consistent KV stores are not treated as safe distributed render caches by default.
- Added `PlatformCacheBridge` as a separate CDN/platform invalidation abstraction rather than pretending a CDN cache is the Render Fabric's durable state store.
- Added Cloudflare platform-cache support for public cache tagging and tag/URL purge, plus a generic webhook bridge for private infrastructure.
- Added same-origin protection for platform purge URLs to prevent cross-origin purge abuse.
- Added platform/background-work integration so router revalidation can participate in adapters with `waitUntil`-style execution semantics.

### Adapter Capability Engine

- Expanded adapter capabilities beyond target/runtime declarations into a **deployment semantics contract**.
- Builds can now reason about streaming, background tasks, process-local versus shared cache topology, strong consistency, atomic leases, tag invalidation, and external shared-cache guarantees.
- Added explicit diagnostics such as unsupported streaming, missing background execution, missing shared cache, missing atomic leases, and unsafe process-local cache assumptions.
- External cache configuration must prove required capabilities; a boolean such as `externalSharedCache: true` is no longer sufficient evidence.
- Capability evaluation does not combine unrelated process-local guarantees with an external backend to manufacture a false shared-cache capability.
- Removed optimistic provider assumptions: an adapter no longer claims native ISR/cache functionality merely because its deployment target is known to offer such a feature. VX only declares capabilities implemented by the VX adapter contract itself.
- Generated `vx.capabilities.json` now includes explainable per-capability decisions, requirement sources, affected routes, satisfaction status, and diagnostics suitable for CI and tooling.

### Render Fabric Observability and Inspector

- Added a provider-neutral Render Fabric diagnostics API with bounded in-memory event storage and structured observer callbacks.
- Added `renderDiagnosticsSnapshot()`, `renderDiagnosticsSummary()`, and diagnostics reset support on server applications.
- Added structured events for route/fragment/navigation cache hits, misses, stale responses, writes, stale-if-error recovery, streaming deferral, invalidations, dependency bindings, leases, background regeneration, platform purge, and failures.
- Diagnostics use stable **cache-key fingerprints** instead of exposing raw cache keys that may contain query, partition, tenant, or session information.
- Observer failures are isolated from application execution; telemetry cannot crash a request path.
- Added server logger integration for Render Fabric events without automatically logging sensitive cache tags.
- Added the **Render Fabric Inspector / DevTools transport** for development, including timeline data, summaries, dependency graph state, and capability decisions.
- The internal Inspector endpoint is disabled by default, enabled for development tooling, marked `no-store`, and supports incremental event retrieval by sequence.
- The development server now preserves the SSR application instance until the SSR module actually changes, allowing cache state and diagnostics to remain meaningful across development requests.

### First-Party SEO Platform

- Added `@vx-foundation/seo` as the integrated SEO layer for VX applications.
- Added inherited `#meta` page metadata and server/static generation support for title, description, canonical URL, Open Graph, Twitter metadata, structured JSON-LD, and site-verification metadata.
- Added first-party `robots.txt` and `sitemap.xml` generation.
- Added an HTTP `X-Robots-Tag` safeguard so private/non-indexable applications are protected beyond HTML meta tags alone.
- Added `seo: false` no-index behavior with `noindex`, `nofollow`, `noarchive`, `nosnippet`, `noimageindex`, `X-Robots-Tag`, crawl-visible robots policy, and sitemap suppression.
- Added official canonical base-path support so the VX documentation can correctly use `https://vx.veellv.tech` rather than requiring a domain-root deployment.
- Updated documentation portal canonical URLs, sitemap, robots output, social assets, and generated metadata to use the official VX site path.

### Official Widget-First UI Contract

- Promoted `@vx-foundation/widgets` into the official required UI primitive package for VX applications.
- Application templates include widgets by default; standalone installation is only needed when consuming the contracts outside a generated VX application.
- The public widget registry contains the first-party component contracts used by compiler, tooling, documentation, and generated applications.
- Application-facing VX examples are widget-first rather than raw-HTML-first, keeping the view model inside the validated VX language and widget contract.
- Widget contracts remain decoupled from compiler internals so the compiler can lower validated primitives without importing a third-party UI runtime.
- Public widget API compatibility is included in the frozen VX API baseline.
- Widget source, registry generation, parser/lowering conformance, and documentation are verified as part of repository release gates.

### Performance and Development Agility

- Added subtree-level reuse so a dynamic route no longer requires all of its content to be regenerated together.
- Added navigation-payload reuse, query dehydration reuse, fragment HIT paths, and streamed cache misses to reduce duplicated server/client work.
- Added atomic lease deduplication for expensive regeneration under concurrency and across server processes.
- Maintained compiler-first styling as the default path with no additional static stylesheet HTTP request required by the VX visual pipeline.
- Continued fine-grained reactive DOM lowering and island/resumable hydration so interactive code can remain scoped to the parts that require it.
- Simplified generated projects so developers start from application structure instead of deleting demo UI before beginning real work.
- Preserved automatic project generation for pnpm, npm, Yarn, and Bun.
- Updated the dev server to preserve meaningful runtime state between requests while still recreating the application when HMR changes the SSR module.
- Added stronger build/repository/API/manifest conformance gates so architectural regressions are detected before release rather than deferred to application users.

### Security, Isolation and Breach Closure

VX 0.3 treats security as an architectural constraint, including areas introduced by the new rendering/cache infrastructure.

- Preserved the 0.2 URL-sanitization, prototype-pollution, and CORS-origin hardening as mandatory parts of the 0.3 baseline.
- Public render cache is bypassed when request authentication/session state (`Authorization`, cookies, session/form state) cannot be proven safe for reuse.
- Added explicit public/private/partitioned cache scopes rather than implicitly sharing personalized render output.
- Prevented a public cached parent fragment from absorbing a private/partitioned child and accidentally publishing restricted HTML.
- Added deterministic cache-key validation and safe partition handling; unsafe/non-serializable request state causes controlled cache bypass instead of unpredictable key generation.
- Kept dynamic request keys out of the structural Render Dependency Graph to avoid unbounded memory growth from slugs, IDs, tenants, users, or request-specific tags.
- Added strong-consistency/atomic-lease requirements for distributed regeneration. VX does not treat eventually consistent storage as equivalent to an atomic distributed lock.
- Added ownership-aware lease release/renewal and epoch invalidation so stale workers cannot release or renew a newer worker's lease.
- Platform cache purge rejects cross-origin paths when an origin is configured.
- Render Fabric diagnostics never expose raw cache keys to the browser Inspector or external observers.
- Observability callbacks are failure-isolated and cannot become a request-availability dependency.
- Streaming/full-document caching combinations that cannot be proven correct are rejected or bypassed instead of being silently cached in an unsafe form.
- Capability Engine validation prevents deployment on infrastructure that cannot preserve the rendering/cache semantics required by the application.
- Generated cache/infrastructure behavior is explicit and auditable rather than relying on provider-name heuristics.

### Project Templates and Official Developer Experience

- Reworked `basic`, `starter`, `fullstack`, and `library` templates around a **minimal-first** philosophy.
- Removed oversized showcase dashboards, metric cards, promotional feature grids, unnecessary counters, and landing-page content from default scaffolds.
- Templates now demonstrate only the architecture necessary for their purpose and link directly to the official documentation.
- Standardized the official project/documentation URL to `https://vx.veellv.tech` across generated templates and first-party project metadata.
- Preserved package-manager-specific scaffold commands so README instructions remain correct for pnpm, npm, Yarn, and Bun.
- Updated the documentation application, generated portal, package homepages, schemas, release references, and first-party links around the official VX website.

### Direction Toward 1.0

The road to 1.0 is intentionally focused on closing architectural gaps before declaring long-term compatibility. The release target is a framework that is fast to start, explicit about infrastructure semantics, safe under multi-instance production workloads, observable in development and production, and opinionated about first-party primitives without requiring applications to assemble essential platform behavior themselves.

The next 1.0 hardening track starts with the **Plugin Security Foundation** before general plugin execution is enabled: zero-trust capabilities, explicit permissions, manifest/version validation, isolation, integrity/provenance, sandbox boundaries, and a declarative-first Design System IR. Plugin extensibility will not be allowed to bypass compiler/runtime security boundaries.

## 0.2.0 - 2026-08-06

### Major Architecture Milestone — Dual-Mode Visual CSS Pipeline

- **Dual-Mode Visual CSS Architecture**: Introduced a dual-mode styling architecture (`styles.mode`) in `@vx-foundation/compiler` and `@vx-foundation/bundler`:
  - **`compiler` Mode (Default)**: Preserves maximum native Direct-DOM lowering performance with compiler-scoped visual roles (`@role`), zero extra `.css` asset HTTP requests, zero FOUC, and surgical node-level DOM reactivity.
  - **`static` Mode (Opt-In)**: Extracts all visual role declarations (`@role`) into static physical `.css` bundle assets (`dist/assets/vx-[hash].css`) during `vx build`, injected via `<link rel="stylesheet">` tags in SSR HTML.
- **Fine-Grained `class:` Attribute Cascading**: Added fine-grained `class:` attribute cascading overrides for widgets (`View`, `Text`, `Button`, `Input`, `Title`, `Image`, `Link`). Explicit classes (e.g. `class: "bg-red-600 shadow-xl"`) selectively override target visual properties while preserving default widget styles (padding, corners, cursor, transition).
- **External Stylesheet Integration**: Supported `styles: { mode: 'compiler' | 'static', files: [...] }` in `vx.config.ts` (`VXConfig` / `loadConfig()`) for seamless integration with custom `.css` files and external frameworks (Bootstrap, Tailwind v4, global utilities).
- **Multi-Framework Interop Support**: Added native support for importing and resolving external framework components (`.tsx`, `.jsx`, `.vue`, `.svelte`) in `@vx-foundation/language` and `@vx-foundation/compiler`. Interop components are resolved as integration islands within `.vx` view structures while preserving strict zero-static CSS guarantees in `compiler` mode.
- **Native Industrial Color Palette System**: Integrated native industrial color palettes (`VX_COLOR_PALETTES` in `@vx-foundation/types` and `colorToken` resolution in `@vx-foundation/compiler`) featuring curated 50-950 shade scales across 22 color families (`cloud`, `smoke`, `steel`, `charcoal`, `rock`, `cherry`, `coral`, `sunset`, `lemon`, `mint`, `forest`, `emerald`, `turquoise`, `sky`, `ocean`, `sapphire`, `lavender`, `plum`, `violet`, `blossom`, `rose`, `ruby`, `white`, `black`).
- **Decoupled Widgets Architecture**: Decoupled `@vx-foundation/widgets` from `@vx-foundation/compiler` dependencies. Integrated native HTML primitives catalog in `@vx-foundation/compiler` (`primitives.ts`), allowing the VX compiler core to remain 100% lightweight, zero-bloat, and independent of external UI component libraries.

### Industrial-Grade CLI & Universal Package Manager Support

- **Interactive Scaffolding Prompts**: Added zero-dependency TTY-aware interactive prompts (`prompt.ts`) for project creation (`vx create`, `vx new`, `create-vx`) supporting interactive template and package manager selection.
- **Universal Package Manager Support**: Upgraded project scaffolding (`normalizeManifest` in `project.ts`) to dynamically configure `packageManager` and `engines` for `npm`, `yarn`, `bun`, and `pnpm`.
- **Progressive Port Allocation & Default Port 4000**: Updated default dev/production server port from `3000` to `4000`. Enabled progressive port searching (`strictPort: false`), automatically falling back to `4001`, `4002`, `4003`, etc., if port `4000` is currently occupied. Added `server: { port, strictPort, host, https }` configuration in `vx.config.ts`.

### Security & Compiler Hardening

- **URL Sanitization XSS Defense**: Hardened `sanitizeSingleURL` in `@vx-foundation/runtime` (`url.ts`) to validate protocol-relative URLs (`//`) and reject embedded executable protocol schemes (`//javascript:`).
- **Prototype Pollution Prevention**: Added `FORBIDDEN_PROPERTY_KEYS` filtering (`__proto__`, `constructor`, `prototype`) in `@vx-foundation/cli` (`project.ts`) during manifest parsing.
- **CORS Origin Reflection Hardening**: Sanitized control characters and validated Origin headers in `@vx-foundation/server` (`security.ts`).
- **Compiler Resolver Modularization**: Extracted media query and environment condition resolution into `resolver-media.ts`.

## 0.1.3 - 2026-08-04

### Security & Vulnerability Hardening

- **Security Audit Resolution**: Resolved all 21 vulnerabilities reported by GitHub CI and `pnpm audit` (4 low, 14 moderate, 3 high).
- **PostCSS High-Severity Patch (GHSA-r28c-9q8g-f849)**: Upgraded `postcss` to `>=8.5.18` to resolve Path Traversal in Previous Source Map Auto-Loading (`sourceMappingURL`) causing arbitrary `.map` file disclosure.
- **Brace Expansion High-Severity DoS Patch (GHSA-mh99-v99m-4gvg)**: Upgraded `brace-expansion` to `>=2.1.3` to resolve DoS via unbounded expansion length causing out-of-memory process crashes.
- **Brace Expansion High-Severity Array DoS Patch (GHSA-rgw5-rvv9-x895)**: Upgraded `brace-expansion` to `>=2.1.4` to resolve DoS via unbounded intermediate arrays bypassing CVE-2026-14257 mitigations.
- **DOMPurify Sanitization Patch (GHSA-cmwh-pvxp-8882 & GHSA-c2j3-45gr-mqc4)**: Upgraded `dompurify` to `>=3.4.12` to resolve `ALLOWED_ATTR` pollution and custom element sanitization bypasses.
- **Minimatch & Subdependency Patches**: Upgraded `minimatch` to `>=9.0.5` and updated transitive dependency resolutions.

## 0.1.2

### Breaking Changes

- **@vx-foundation/compiler**: Added new public APIs for TypeScript integration (`AnalyzeOptions` extended with `rootDir` and `importedContracts`, `analyzeScriptWithTSProgram` signature updated, and new exports: `createTSProgramCacheKey`, `createVirtualCompilerHost`, `generateContractDTS`, `generateVirtualTS`, `generateVisualRoleDTS`, `loadTSConfig`, `mapTSDiagnostic`, `VirtualFileStore`, `VirtualSpanMapping`, `VirtualTSOutput`).

### Runtime & Compiler — Performance, Diagnostics and Security Hardening

- **Runtime Scheduler**: Optimized `pendingCount` in `@vx-foundation/runtime` (`scheduler.ts`) by replacing $O(N)$ array `.reduce()` iterations with $O(1)$ `pendingCounts` Map counters updated on task state transitions.
- **Compiler Dependency Graph**: Updated cycle detection in `@vx-foundation/compiler` (`graph-builder.ts`) by removing the `&& !hasCycle` early exit, enabling full-program traversal that reports all circular dependency diagnostics instead of stopping at the first cycle.
- **URL Sanitization Hardening**: Extended `sanitizeURLAttribute` in `@vx-foundation/runtime` (`security/url.ts`) to sanitize `srcset` candidate URLs, protocol-relative URLs (`//`), and the `data` attribute (e.g. for `<object>` elements).

### Visual System — Advanced Styling Capabilities

- Extended the `.vx` visual role declaration syntax with three new block types: `keyframes { }`, pseudo-element blocks (`before`, `after`, `placeholder`, `selection`, `firstLine`, `firstLetter`, `marker`, `backdrop`), and relational selector blocks (`child`, `has`, `not`, `sibling`, `adjacent`, `is`, `where`).
- Added `css { "..." }` raw CSS escape hatch inside visual role declarations for values that cannot be expressed through the VX visual vocabulary.
- Compiler now emits `@keyframes` blocks scoped to the component (`scopeId-roleName`) and wires the `animation-name` automatically when a role declares a `keyframes` block.
- Pseudo-element rules and relational selector rules are emitted with a `__SELECTOR__` placeholder resolved at emit time, keeping the pipeline composable.
- Added a side-channel `keyframeRegistry` that decouples keyframe registration (`resolveUse`) from emission (`collectKeyframeBlocks`), cleared per compilation pass to avoid stale state.
- Expanded `resolveCondition` with seven new non-dimensional media conditions: `print`, `screen`, `hoverNone`, `coarsePointer`, `forced`, `hdr`, and `reducedData`.
- Extended the visual property vocabulary with CSS Grid shorthand helpers (`gridRows`, `gridAreas`, `gridColumn`, `gridRow`, `autoColumns`, `autoRows`, `autoFlow`), gradient properties, advanced filter properties, and extended animation controls.
- `safe()` in `properties.ts` now returns `UNSAFE_VALUE_SENTINEL` instead of silently discarding unsafe values, enabling early detection in `validateVisualProperty`.

### Visual System — New AST Nodes

- Added `VisualKeyframeStepNode` (stop: `from | to | number`, properties array) to `@vx-foundation/types`.
- Added `VisualPseudoBlockNode` (pseudo name, properties array) to `@vx-foundation/types`.
- Added `VisualSelectorBlockNode` (combinator, selector string, properties array) to `@vx-foundation/types`.
- Extended `VisualRoleDeclarationNode` with optional `keyframes`, `pseudos`, `selectors`, and `rawCss` fields.
- Extended `VisualResolvedRole` with optional `keyframesName`, `pseudoRules`, `selectorRules`, and `rawCss` fields.
- Extended `VisualProgramIR` with optional `keyframeBlocks` field.

### Visual System — Parser

- `view-parser.ts` now parses `keyframes { from { } to { } N% { } }` blocks inside visual role declarations.
- Parser recognises all eight pseudo-element keywords and emits `VisualPseudoBlockNode`.
- Parser recognises all seven relational selector combinators and emits `VisualSelectorBlockNode`.
- Parser parses `css { "raw string" }` and stores the value in `VisualRoleDeclarationNode.rawCss`.

### Visual System — New Diagnostics

- `VX1221 InvalidKeyframeStep` — emitted when a keyframe stop is not `from`, `to`, or a valid percentage.
- `VX1222 InvalidPseudoElement` — emitted when an unrecognised pseudo-element keyword is used.
- `VX1223 InvalidSelectorCombinator` — emitted when an unrecognised relational selector combinator is used.
- `VX1224 InvalidRawCss` — emitted when the `css { }` block contains a malformed or empty value.
- `VX_VISUAL_DUPLICATE_KEYFRAME` — emitted when the same role defines more than one `keyframes` block in the same scope.
- `VX_VISUAL_INVALID_PSEUDO` — emitted at resolve time when a pseudo-element name has no CSS mapping.
- `VX_VISUAL_INVALID_SELECTOR` — emitted at resolve time when a combinator has no CSS mapping or the selector argument is empty.
- `VX_VISUAL_UNSAFE_VALUE` — emitted when a visual property value cannot be safely emitted to CSS.

### Project Templates — Styled Welcome Experience

- All four project templates (`basic`, `starter`, `fullstack`, `library`) now ship with fully styled `.vx` pages using the VX visual system — no raw CSS, no external stylesheets.
- `basic` template: welcome page with logo, display headline, tagline, and a three-button reactive counter (`+`, `Reset`, `−`) with hover/press states and elevation.
- `starter` template: styled top navigation bar with logo, wordmark, and nav links; home page with hero section and reactive counter card; about page with a 2-column feature grid; shared layout with footer.
- `fullstack` template: full-width topbar with brand and doc/GitHub links; hero section with badge, display heading, body copy, CTA buttons, and logo visual; stats row; 3-column feature grid with hover lift effect; shared layout with max-width content container.
- `library` template: `Card.vx` component with header/body regions, description prop, hover elevation, and visual roles for title, description, and body slot.
- All interactive elements (buttons, links, cards) use `transition: fast`, `transform: lift`/`press`, and layered `elevation` tokens for a polished, production-grade feel.

### Visual Modules — Export and Import

- Visual roles can now be marked `exported` inside a `.vx` file, making them available for import by other components.
- `resolveVisualProgram` accepts an `importedVisualRoles` map and merges imported declarations into the effective design system at a precedence layer between the design system and local roles.
- `mergeImportedRolesIntoDesignSystem` converts `VisualRoleDeclarationNode` entries into `VisualDesignRoleDefinition` records so the existing `materializeRole` pipeline resolves them without changes to core logic.
- Added `VX_VISUAL_DUPLICATE_EXPORT` diagnostic for roles exported more than once within the same visual module.

### TypeScript Integration — Real Type Checking for VX Scripts

- Implemented full TypeScript program compilation (`ts.createProgram`) for VX `#script` blocks instead of fragment-based parsing, enabling complete type inference and semantic analysis.
- Added `generateContractDTS` to generate `.d.ts` declarations for VX module contracts (visual, headless, and component modules) with appropriate type exports (`VisualRole`, `VXComponentProps`, `VXComponentOutputs`).
- Extended `generateVirtualTS` to accept `importedContracts` and generate virtual `.d.ts` files for imported VX modules, mapping import paths from `.vx` to `.vx.d.ts`.
- Implemented `loadTSConfig` to load and merge project `tsconfig.json` with VX defaults, respecting user-configured compiler options like lib, JSX, and paths.
- Added content-addressable TS program cache (`TSProgramCache`) with FIFO eviction to avoid expensive recompilation of identical `#script` blocks.
- Implemented hybrid `CompilerHost` that serves virtual TypeScript files (generated code and `.d.ts` dependencies) alongside real filesystem access for standard library resolution.
- Added diagnostic mapper to convert TypeScript diagnostics back to VX source spans, suppressing VX-specific codes (`TS2304`, `TS2307`, `TS2339`, `TS2552`, `TS2540`, `TS2669`, `TS2693`, `TS2749`) that are handled by VX's own semantic passes.
- Updated `analyzeScriptWithTSProgram` to support `rootDir` and `importedContracts` parameters, enabling project-level type checking with proper module resolution for VX imports.
- Added `ScriptTypeCheckResult` interface returning the TS program, type checker, mapped diagnostics, and virtual output for downstream consumers.

### TypeScript Integration — New Modules

- Added `packages/compiler/src/typecheck/contract-dts.ts` — generates `.d.ts` declarations for VX module contracts.
- Added `packages/compiler/src/typecheck/tsconfig-loader.ts` — loads and merges project TypeScript configuration.
- Added `packages/compiler/src/typecheck/index.ts` — unified exports for type checking utilities.
- Added `packages/compiler/test/typescript-integration.test.ts` — comprehensive test suite for TypeScript integration features.

### TypeScript Integration — Updated Modules

- Updated `packages/compiler/src/typecheck/virtual-ts.ts` to accept `importedContracts` and generate `.d.ts` dependencies for VX module imports.
- Updated `packages/compiler/src/typecheck/ts-program-cache.ts` to support project `tsconfig` loading and virtual `.d.ts` file integration.
- Updated `packages/compiler/src/core.ts` to pass `rootDir` and `importedContracts` to TypeScript analysis.
- Updated `packages/compiler/src/project.ts` to provide project root directory to the compiler pipeline.
- Updated `packages/compiler/src/index.ts` to export new type checking utilities.

### TypeScript Integration — Diagnostics

- `TS5074` and `TS6379` errors are now handled gracefully by respecting `composite` project settings and avoiding invalid `incremental` configuration in virtual TS programs.

## 0.1.1 - Unreleased

- Migrated every public npm package from the legacy `@vx/*` namespace to the VX Foundation-owned `@vx-foundation/*` namespace.
- Added the public `@vx-foundation/vx` facade and moved the project generator to `@vx-foundation/create-vx`.
- Fixed clean CI builds by removing generated TypeScript build information from version control and enforcing the rule in repository policy checks.
- Fixed static server loading so compiled server entries can resolve their relative chunks.
- Updated npm bootstrap, package verification, API documentation, and release automation for the 25 synchronized public packages.

This version is intended for the `next` distribution tag. It is not VX 1.0 and does not carry stable compatibility guarantees.

## 0.1.0 - Internal baseline

- Migrated the development toolchain to pnpm 11.17.0, replaced the removed `packageManagerStrictVersion` setting with `pmOnFail`, moved pnpm project settings to `pnpm-workspace.yaml`, and aligned generated templates and release gates with pnpm 11.
- Completed the internal language, compiler, runtime, router, server, data, forms, tooling, package, testing, documentation, and conformance baseline delivered through Phases 1-22.

This version was not published as the VX Foundation npm package line.
