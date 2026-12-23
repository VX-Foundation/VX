import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

type Cell={engine:string;profile:string;status:'passed'|'failed'|'skipped';durationMs:number;retry:number};

class PP5Reporter implements Reporter{
  private cells=new Map<string,Cell>();
  onTestEnd(test:TestCase,result:TestResult):void{
    const engine=test.parent.project()?.name??'unknown';
    const match=test.title.match(/^(\S+)\s+\[production-artifact-browser\]$/u);
    if(!match)return;
    const cell:Cell={engine,profile:match[1]!,status:result.status==='passed'?'passed':result.status==='skipped'?'skipped':'failed',durationMs:result.duration,retry:result.retry};
    this.cells.set(`${engine}:${cell.profile}`,cell);
  }
  onEnd(result:FullResult):void{
    const root=resolve(import.meta.dirname,'../../..');
    const cells=[...this.cells.values()];
    const expected=12;
    const complete=result.status==='passed'&&cells.length===expected&&cells.every((cell)=>cell.status==='passed');
    const core={
      schema:'vx.production-artifact-browser-evidence',version:1,phase:'PP-5',
      generatedAt:new Date().toISOString(),status:complete?'passed':'blocked',
      sourceRevision:process.env['GITHUB_SHA']??'local-unbound',
      workflowRunId:process.env['GITHUB_RUN_ID']??'local-unbound',
      workflowRunAttempt:process.env['GITHUB_RUN_ATTEMPT']??'local-unbound',
      sourceRepository:process.env['GITHUB_REPOSITORY']??'local-unbound',
      expectedCells:expected,provenCells:cells.length,cells
    };
    mkdirSync(resolve(root,'artifacts/product-proof'),{recursive:true});
    writeFileSync(resolve(root,'artifacts/product-proof/pp5-browser-evidence.json'),`${JSON.stringify({...core,evidenceDigest:sha256(JSON.stringify(core))},null,2)}\n`);
  }
}
function sha256(value:string):string{return createHash('sha256').update(value).digest('hex');}
export default PP5Reporter;
