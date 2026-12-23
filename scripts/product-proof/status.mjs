import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root=process.cwd();
const phases=[
  {id:'PP-3',quality:'quality/product-proof-pp3.json',artifacts:['artifacts/product-proof/pp3-create-vx-evidence.json']},
  {id:'PP-5',quality:'quality/product-proof-pp5.json',artifacts:['artifacts/product-proof/pp5-production-artifact-evidence.json','artifacts/product-proof/pp5-browser-evidence.json']}
];

console.log('\nVX Product Proof Status');
console.log('──────────────────────────────────────────────────────────────────────');
for(const phase of phases){
  const quality=JSON.parse(readFileSync(resolve(root,phase.quality),'utf8'));
  const artifacts=(phase.artifacts??[]).map((path)=>{
    if(!existsSync(resolve(root,path))) return {path,status:'missing'};
    try{
      const value=JSON.parse(readFileSync(resolve(root,path),'utf8'));
      return {path,status:value.status??'unknown',sourceRevision:value.sourceRevision??'unbound',workflowRunId:value.workflowRunId??'unbound'};
    }catch{return {path,status:'invalid-json'};}
  });
  const material=artifacts.length===0 ? 'n/a' : artifacts.map((entry)=>`${entry.status}`).join(',');
  console.log(`${phase.id.padEnd(5)} ${quality.status.padEnd(52)} material=${material}`);
}
console.log('──────────────────────────────────────────────────────────────────────');
console.log('Structural implementation is not the same as material proof.');
console.log('Run `pnpm validate:framework` for the fail-closed full validation.\n');
