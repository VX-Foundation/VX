// Writes a large VX application to measure the tools on: `vx check`, `vx build` and the dev server.
//
//   node scripts/benchmark/generate-large-app.mjs <folder> [--leaves 1000] [--groups 400] [--sections 100] [--pages 200] [--port 4191]
//
// The application has the shape of a real one: small components with state, components made of
// other components three levels deep, and pages that each use a few dozen instances inside a layout.
// The folder must be inside a place where `@vx-foundation/core` resolves (for example `tests/`).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const args = process.argv.slice(2);
const target = args[0] && !args[0].startsWith('--') ? resolve(args[0]) : undefined;
if (!target) {
  console.error('Usage: node scripts/benchmark/generate-large-app.mjs <folder> [--leaves n] [--groups n] [--sections n] [--pages n] [--port n]');
  process.exit(1);
}
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  const value = index >= 0 ? Number(args[index + 1]) : fallback;
  if (!Number.isInteger(value) || value < 1) throw new Error(`--${name} must be a positive integer.`);
  return value;
};
const leaves = option('leaves', 1000);
const groups = option('groups', 400);
const sections = option('sections', 100);
const pages = option('pages', 200);
const port = option('port', 4191);

let files = 0;
const write = (relative, content) => {
  const path = join(target, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  files += 1;
};
const pick = (count, seed, total) => Array.from({ length: count }, (_, offset) => ((seed * 7 + offset * 13) % total) + 1);

rmSync(join(target, 'src'), { recursive: true, force: true });
write('package.json', `${JSON.stringify({ name: 'vx-large-app-benchmark', private: true, type: 'module' }, null, 2)}\n`);
write('vx.config.ts', `import { defineConfig } from '@vx-foundation/core';\n\nexport default defineConfig({\n  seo: { title: 'Large application', language: 'en' },\n  server: { port: ${port} }\n});\n`);

for (let index = 1; index <= leaves; index += 1) {
  write(`src/components/leaf/Leaf${index}.vx`, `#script
  prop label: String = "Leaf ${index}"
  prop step: Int = 1
  state count: Int = 0
  derive total: Int = count * step
#end script

#view
  View {
    Text("{{ label }}: {{ total }}")
    Button("Add to {{ label }}") { click => count = count + 1 }
  }
#end view
`);
}

for (let index = 1; index <= groups; index += 1) {
  const used = pick(3, index, leaves);
  write(`src/components/group/Group${index}.vx`, `#script
${used.map((leaf) => `  import Leaf${leaf} from "../leaf/Leaf${leaf}.vx"`).join('\n')}

  prop title: String = "Group ${index}"
  state open: Bool = true
#end script

#view
  View {
    Title(title) { level: 3 }
    Button("Toggle {{ title }}") { click => open = !open }
    if open {
${used.map((leaf, position) => `      Leaf${leaf} { label: "G${index} leaf ${position + 1}" step: ${position + 1} }`).join('\n')}
    }
  }
#end view
`);
}

for (let index = 1; index <= sections; index += 1) {
  const used = pick(4, index, groups);
  write(`src/components/section/Section${index}.vx`, `#script
${used.map((group) => `  import Group${group} from "../group/Group${group}.vx"`).join('\n')}

  prop heading: String = "Section ${index}"
  state note: String = ""
#end script

#view
  View {
    Title(heading) { level: 2 }
    Input { ariaLabel: "Note of {{ heading }}" value: note change => note = $event }
${used.map((group, position) => `    Group${group} { title: "S${index} group ${position + 1}" }`).join('\n')}
  }
#end view
`);
}

for (let index = 1; index <= pages; index += 1) {
  const usedSections = pick(3, index, sections);
  const usedLeaves = pick(5, index + 3, leaves);
  write(`src/pages/p${index}/page.vx`, `#meta
  title: "Page ${index}"
#end meta

#script
${usedSections.map((section) => `  import Section${section} from "../../components/section/Section${section}.vx"`).join('\n')}
${usedLeaves.map((leaf) => `  import Leaf${leaf} from "../../components/leaf/Leaf${leaf}.vx"`).join('\n')}

  state visits: Int = 0
#end script

#view
  View {
    Title("Page ${index}") { level: 1 }
    Text("Page ${index} version one")
    Button("Visits: {{ visits }}") { click => visits = visits + 1 }
${usedSections.map((section, position) => `    Section${section} { heading: "P${index} section ${position + 1}" }`).join('\n')}
${usedLeaves.map((leaf, position) => `    Leaf${leaf} { label: "P${index} leaf ${position + 1}" }`).join('\n')}
  }
#end view
`);
}

write('src/pages/layout.vx', `#script
  content route: required
  state taps: Int = 0
#end script

#view
  View {
    Text("Layout version one")
    Button("Layout taps: {{ taps }}") { click => taps = taps + 1 }
${Array.from({ length: Math.min(pages, 12) }, (_, index) => `    Link("Page ${index + 1}") { href: "/p${index + 1}" }`).join('\n')}
    View {
      Content(route)
    }
  }
#end view
`);

write('src/pages/page.vx', `#meta
  title: "Large application"
#end meta

#view
  View {
    Title("Large application") { level: 1 }
    Text("${leaves + groups + sections} components and ${pages} pages.")
  }
#end view
`);

console.log(`Large application written to ${target}: ${leaves + groups + sections} components, ${pages + 1} pages, ${files} files.`);
