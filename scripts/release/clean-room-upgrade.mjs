import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

/**
 * Takes a project written for VX 0.2 to the release of this repository with `vx upgrade`, the way
 * its owner would: the new command line is run from outside the project, the packages come by
 * name and version from a registry, and the project is built afterwards.
 *
 * The project lists what a 0.2 project listed (the command package, the runtime, the router) and
 * has a page with an icon, so the three changes of 0.4.0 that touch package.json are exercised.
 */
export async function verifyUpgrade({ factory, projects, archives, port }) {
  const registry = spawn(process.execPath, [fileURLToPath(new URL('./local-registry.mjs', import.meta.url)), archives, String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise((resolveReady, reject) => {
      registry.stdout.once('data', resolveReady);
      registry.once('exit', (code) => reject(new Error(`The local registry stopped with code ${code}.`)));
    });
    const version = JSON.parse(readFileSync(join(factory, 'node_modules', '@vx-foundation', 'core', 'package.json'), 'utf8')).version;
    const vx = join(factory, 'node_modules', '@vx-foundation', 'core', 'bin', 'vx.js');
    const project = join(projects, 'upgraded-from-0.2');
    execute(pnpm, ['exec', 'create-vx', 'upgraded-from-0.2', '--template', 'basic'], factory);
    renameSync(join(factory, 'upgraded-from-0.2'), project);

    const manifestPath = join(project, 'package.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    manifest.packageManager = `pnpm@${spawnSync(pnpm, ['--version'], { encoding: 'utf8', shell: true }).stdout.trim().split(/\r?\n/u).pop()}`;
    manifest.dependencies = { ...manifest.dependencies, '@vx-foundation/core': '^0.2.0', '@vx-foundation/runtime': '^0.2.0', '@vx-foundation/router': '^0.2.0' };
    manifest.devDependencies = { ...manifest.devDependencies, '@vx-foundation/cli': '^0.2.0' };
    const old = `${JSON.stringify(manifest, null, 2)}\n`;
    writeFileSync(manifestPath, old);
    writeFileSync(join(project, '.npmrc'), `@vx-foundation:registry=http://127.0.0.1:${port}/\n`);
    assert.match(readFileSync(join(project, 'pnpm-workspace.yaml'), 'utf8'), /allowBuilds:\n  esbuild: false/, 'A project created for pnpm does not say whether esbuild may run its install script.');
    mkdirSync(join(project, 'src', 'pages', 'menu'), { recursive: true });
    writeFileSync(join(project, 'src', 'pages', 'menu', 'page.vx'), '#view\nView {\n  Button { label: "Menu" iconLeft: "bars" }\n}\n#end view\n');
    writeFileSync(join(project, 'src', 'pages', 'menu', 'route.json'), '{ "render": "server" }\n');

    // Without --write: the plan and the breaking changes, and nothing changed.
    const plan = execute(process.execPath, [vx, 'upgrade'], project);
    assert.match(plan, new RegExp(`VX 0\\.2\\.0 -> ${version.replaceAll('.', '\\.')}`), 'vx upgrade did not name the two releases.');
    assert.match(plan, /@vx-foundation\/cli: merged into @vx-foundation\/core/, 'vx upgrade did not plan the removal of the old command package.');
    assert.match(plan, /@vx-foundation\/icons: icons are an optional package/, 'vx upgrade did not plan the icon package for a project that shows icons.');
    assert.match(plan, /\[0\.4\.0\] Icons are an optional package/, 'vx upgrade did not print the breaking changes the registry holds for the release.');
    assert.equal(readFileSync(manifestPath, 'utf8'), old, 'vx upgrade without --write changed package.json.');
    assert.equal(existsSync(join(project, 'node_modules')), false, 'vx upgrade without --write installed packages.');

    // A failed installation leaves package.json as it was.
    const broken = JSON.parse(old);
    broken.dependencies['@vx-foundation/not-published'] = '^0.2.0';
    writeFileSync(manifestPath, `${JSON.stringify(broken, null, 2)}\n`);
    const failed = spawnSync(process.execPath, [vx, 'upgrade', '--write'], { cwd: project, encoding: 'utf8', env: { ...process.env, CI: 'true' } });
    assert.notEqual(failed.status, 0, 'vx upgrade --write reported success although a package could not be installed.');
    assert.match(`${failed.stdout}${failed.stderr}`, /package\.json was put back as it was/, 'vx upgrade did not say that package.json was restored.');
    assert.equal(readFileSync(manifestPath, 'utf8'), `${JSON.stringify(broken, null, 2)}\n`, 'A failed vx upgrade left package.json changed.');
    writeFileSync(manifestPath, old);

    // With --write: package.json, installation, migration and doctor.
    const applied = execute(process.execPath, [vx, 'upgrade', '--write'], project);
    assert.match(applied, new RegExp(`The project is at VX ${version.replaceAll('.', '\\.')}\\.`), `vx upgrade --write did not end with the project at the new release:\n${applied}`);
    const upgraded = JSON.parse(readFileSync(manifestPath, 'utf8'));
    assert.deepEqual(
      Object.fromEntries(Object.entries({ ...upgraded.dependencies, ...upgraded.devDependencies }).filter(([name]) => name.startsWith('@vx-foundation/'))),
      { '@vx-foundation/core': `^${version}`, '@vx-foundation/icons': `^${version}` },
      'After vx upgrade the project does not list exactly the core and the icon package.'
    );
    for (const name of ['core', 'icons']) {
      assert.equal(JSON.parse(readFileSync(join(project, 'node_modules', '@vx-foundation', name, 'package.json'), 'utf8')).version, version, `@vx-foundation/${name} was not installed at ${version}.`);
    }
    assert.equal(existsSync(join(project, 'node_modules', '@vx-foundation', 'cli')), false, 'The old command package is still installed after vx upgrade.');

    // The upgraded project works, and a second run has nothing to do.
    for (const script of ['check', 'build']) execute(pnpm, ['run', script], project);
    const again = execute(process.execPath, [join(project, 'node_modules', '@vx-foundation', 'core', 'bin', 'vx.js'), 'upgrade'], project);
    assert.match(again, /Nothing to do\./, 'A second vx upgrade did not find the project up to date.');
    return project;
  } finally {
    registry.kill();
  }
}

function execute(executable, args, cwd) {
  const result = spawnSync(executable, args, { cwd, encoding: 'utf8', shell: executable === pnpm, env: { ...process.env, CI: 'true' } });
  assert.equal(result.status, 0, `${basename(executable)} ${args.join(' ')} failed in ${basename(cwd)}:\n${result.stdout}\n${result.stderr}`);
  return `${result.stdout}${result.stderr}`;
}
