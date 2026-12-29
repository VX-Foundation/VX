import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

/**
 * What the commands know about the machine and the project folder. Nothing here loads the
 * compiler or the bundler, so the commands that only need this start at once.
 */

export function collectVXFiles(target: string): string[] {
  if (!existsSync(target)) throw new Error(`Path '${target}' does not exist.`);
  if (statSync(target).isFile()) {
    if (extname(target) !== '.vx') throw new Error(`Expected a .vx file, received '${target}'.`);
    return [target];
  }
  const output: string[] = []; const stack = [target];
  while (stack.length > 0) {
    const directory = stack.pop()!;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (['node_modules', 'dist', '.git', '.vx', 'coverage', 'build'].includes(entry.name)) continue;
      const path = resolve(directory, entry.name);
      if (entry.isDirectory()) stack.push(path); else if (entry.isFile() && extname(entry.name) === '.vx') output.push(path);
    }
  }
  return output.sort();
}

export function detectPackageManager(root: string): 'pnpm' | 'npm' | 'yarn' | 'bun' {
  const manifestPath = resolve(root, 'package.json');
  if (existsSync(manifestPath)) {
    try {
      const manifest: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
      const declared = manifest && typeof manifest === 'object' && !Array.isArray(manifest)
        ? (manifest as Record<string, unknown>)['packageManager']
        : undefined;
      if (typeof declared === 'string') {
        const manager = declared.split('@', 1)[0];
        if (manager === 'pnpm' || manager === 'npm' || manager === 'yarn' || manager === 'bun') return manager;
      }
    } catch { /* Invalid manifests are reported by the command that consumes them. */ }
  }
  if (existsSync(resolve(root, 'pnpm-lock.yaml'))) return 'pnpm';
  if (existsSync(resolve(root, 'bun.lock')) || existsSync(resolve(root, 'bun.lockb'))) return 'bun';
  if (existsSync(resolve(root, 'yarn.lock'))) return 'yarn';
  return 'npm';
}
/** The version a command prints, or undefined when the command cannot be run. */
export function commandVersion(command: string): string | undefined {
  const executable = process.platform === 'win32' && !command.endsWith('.cmd') && !command.endsWith('.exe') ? `${command}.cmd` : command;
  const result = spawnSync(executable, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: process.platform === 'win32' });
  if (result.status !== 0) return undefined;
  return result.stdout.trim().split(/\r?\n/)[0]?.trim() || 'unknown version';
}

/**
 * Windows can only start `.cmd` shims through cmd.exe, which re-parses the command line.
 * Arguments are therefore quoted when they contain spaces and refused when they contain
 * characters cmd.exe would interpret, so a value such as `--filter "a & b"` can neither be
 * split nor run a second command. Other platforms spawn without a shell.
 */
export function shellSafeArguments(args: readonly string[], platform: NodeJS.Platform = process.platform): string[] {
  if (platform !== 'win32') return [...args];
  return args.map((argument) => {
    if (/[&|<>^%!"\r\n]/.test(argument)) {
      throw new Error(`Argument '${argument}' contains characters that cannot be passed safely to a Windows command.`);
    }
    return /\s/.test(argument) || argument === '' ? `"${argument}"` : argument;
  });
}

/** Runs a package-manager command; on Windows these are `.cmd` shims that only start through the shell. */
export function run(command: string, args: string[], cwd: string): void {
  const executable = process.platform === 'win32' && !command.endsWith('.cmd') && !command.endsWith('.exe') ? `${command}.cmd` : command;
  const result = spawnSync(executable, shellSafeArguments(args), { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited with code ${result.status ?? 1}.`);
}
