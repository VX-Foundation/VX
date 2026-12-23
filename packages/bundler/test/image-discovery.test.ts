import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { discoverResponsiveImageRequests } from '../src/assets/image-discovery.js';

const roots: string[] = [];
afterEach(() => { while (roots.length) fs.rmSync(roots.pop()!, { recursive: true, force: true }); });

describe('Image responsive discovery', () => {
  it('discovers literal public Image sources that opt into responsive optimization', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-image-discovery-'));
    roots.push(root);
    fs.mkdirSync(path.join(root, 'src', 'pages'), { recursive: true });
    fs.mkdirSync(path.join(root, 'public', 'products'), { recursive: true });
    fs.writeFileSync(path.join(root, 'public', 'products', 'hero.png'), pngHeader(1600, 900));
    fs.writeFileSync(path.join(root, 'src', 'pages', 'page.vx'), `#view
  Image @hero {
    src: "/products/hero.png"
    responsive: true
  }
  @hero {
    width: fill
    maxWidth: 800
    objectFit: cover
  }
#end view`);

    const requests = discoverResponsiveImageRequests({ root, srcDir: 'src', publicDir: 'public' });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.sourcePath).toBe('public/products/hero.png');
    expect(requests[0]?.formats).toEqual(['webp']);
    expect(requests[0]?.quality).toBe(82);
    expect(requests[0]?.placeholder).toBe('blur');
    expect(requests[0]?.widths.at(-1)).toBe(1600);
  });

  it('does not guess dynamic or non-opted-in sources', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-image-discovery-'));
    roots.push(root);
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    fs.mkdirSync(path.join(root, 'public'), { recursive: true });
    fs.writeFileSync(path.join(root, 'public', 'hero.png'), pngHeader(800, 600));
    fs.writeFileSync(path.join(root, 'src', 'page.vx'), `#script
  prop image: String
#end script
#view
  Image { src: image responsive: true }
  Image { src: "/hero.png" }
#end view`);
    expect(discoverResponsiveImageRequests({ root, srcDir: 'src', publicDir: 'public' })).toEqual([]);
  });
});

function pngHeader(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(24);
  bytes[0] = 0x89; bytes.write('PNG', 1, 'ascii');
  bytes.writeUInt32BE(width, 16); bytes.writeUInt32BE(height, 20);
  return bytes;
}
