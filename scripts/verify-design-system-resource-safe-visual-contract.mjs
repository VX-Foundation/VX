import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseDesignSystemIR } from '../packages/design-system/dist/index.js';
import { verifyDesignSystemAssets } from '../packages/design-system-security/dist/index.js';
import { inspectVisualAssetReference } from '../packages/compiler/dist/visual/token-contract.js';
import { UNSAFE_VALUE_SENTINEL, visualAssetPropertyToCss, visualPropertyToCss } from '../packages/compiler/dist/visual/properties.js';
import { runAssetPipeline } from '../packages/bundler/dist/assets/index.js';
import { parse } from '../packages/language/dist/index.js';
import { analyze } from '../packages/compiler/dist/index.js';

const sri=(bytes,algorithm='sha384')=>`${algorithm}-${createHash(algorithm).update(bytes).digest('base64')}`;
const root=mkdtempSync(join(tmpdir(),'vx-p11-assets-'));
mkdirSync(join(root,'assets'),{recursive:true});
const bytes=Buffer.from('vx-resource-safe-visual-contract');
writeFileSync(join(root,'assets/hero.png'),bytes);
const integrity=sri(bytes);
const make=(value='asset.hero',kind='image',pin=integrity)=>({schema:'https://vx.veellv.tech/schemas/design-system/v1',schemaVersion:1,name:'@vx-test/resources',version:'1.0.0',tokens:{},roles:{hero:{category:'visual',properties:{backgroundImage:value}}},assets:{hero:{kind,source:{kind:'project',path:'assets/hero.png'},...(pin?{integrity:pin}:{})}}});

assert.throws(()=>parseDesignSystemIR(make('url(https://evil.invalid/x.png)')),/VX_DESIGN_RESOURCE_URL_FORBIDDEN/);
assert.throws(()=>parseDesignSystemIR(make('asset.missing')),/VX_DESIGN_ASSET_REF_MISSING/);
assert.throws(()=>parseDesignSystemIR(make('asset.hero','font')),/VX_DESIGN_ASSET_REF_KIND_MISMATCH/);
assert.throws(()=>parseDesignSystemIR(make('asset.hero','image','')),/VX_DESIGN_ASSET_REF_INTEGRITY_REQUIRED/);
const system=parseDesignSystemIR(make());
const verified=verifyDesignSystemAssets({root,system});
assert.equal(verified.length,1);
assert.match(verified[0].publicPath,/^\/assets\/vx-design\/hero-[a-f0-9]{20}\.png$/);
const visual={name:system.name,assets:{hero:{kind:verified[0].kind,sourcePath:verified[0].path,publicPath:verified[0].publicPath,integrity:verified[0].integrity,mediaType:'image/png'}}};
assert.equal(inspectVisualAssetReference('backgroundImage','asset.hero',visual).reference?.name,'hero');
assert.equal(inspectVisualAssetReference('filter','asset.hero',visual).issue?.code,'VX_VISUAL_ASSET_PROPERTY_INVALID');
assert.equal(visualPropertyToCss('backgroundImage','url(https://evil.invalid/x.png)')?.[0]?.value,UNSAFE_VALUE_SENTINEL);
assert.match(visualAssetPropertyToCss('backgroundImage',verified[0].publicPath)?.[0]?.value??'',/^url\("\/assets\/vx-design\//);

const analyzed=parse('#view\n  Button("x") @hero\n#end view','resource-safe.vx');
const analysis=analyze(analyzed.ast,{designSystem:{...visual,roles:{hero:{category:'semantic',properties:{backgroundImage:'asset.hero'}}}}});
assert.equal(analysis.diagnostics.some((item)=>item.severity==='error'),false);
assert.match(analysis.visual?.cssText??'',/background-image: url\("\/assets\/vx-design\//);
assert.doesNotMatch(analysis.visual?.cssText??'',/asset\.hero|evil\.invalid/);

const clientDir=join(root,'dist/client');
await runAssetPipeline({root,clientDir,publicDir:join(root,'public'),publicAssetMode:'hashed',integrity:'sha384',optimize:false,preload:false,prefetch:false,criticalAssets:[],responsiveImages:[],designSystemAssets:Object.values(visual.assets)});
const output=join(clientDir,verified[0].publicPath.replace(/^\//,''));
assert.equal(existsSync(output),true);
assert.deepEqual(readFileSync(output),bytes);
writeFileSync(join(root,'assets/hero.png'),Buffer.from('tampered'));
await assert.rejects(()=>runAssetPipeline({root,clientDir:join(root,'dist2/client'),publicDir:join(root,'public'),publicAssetMode:'hashed',integrity:'sha384',optimize:false,preload:false,prefetch:false,criticalAssets:[],responsiveImages:[],designSystemAssets:Object.values(visual.assets)}),/failed integrity verification/);
console.log('VX Design System P1.1 resource-safe visual contract verification passed.');
