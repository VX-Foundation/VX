export class GovernanceJsonError extends SyntaxError {
  constructor(readonly code: 'VX_GOVERNANCE_JSON_INVALID' | 'VX_GOVERNANCE_JSON_DUPLICATE_KEY', message: string, readonly offset: number, readonly path: string) {
    super(`${code} at ${path} (offset ${offset}): ${message}`);
    this.name = 'GovernanceJsonError';
  }
}

export function parseStrictGovernanceJson(source: string): unknown {
  if (typeof source !== 'string') throw new TypeError('VX governance JSON source must be a string.');
  new Scanner(source).parse();
  return JSON.parse(source) as unknown;
}

class Scanner {
  #offset = 0;
  constructor(readonly source: string) {}
  parse(): void { this.skip(); this.value('$'); this.skip(); if (!this.end) this.fail('VX_GOVERNANCE_JSON_INVALID', 'Unexpected trailing content.', '$'); }
  value(path: string): void { this.skip(); const c=this.peek(); if(c==='{') return this.object(path); if(c==='[') return this.array(path); if(c==='"'){this.string();return;} if(c==='-'||digit(c)) return this.number(path); if(this.keyword('true')||this.keyword('false')||this.keyword('null')) return; this.fail('VX_GOVERNANCE_JSON_INVALID','Expected a JSON value.',path); }
  object(path:string):void { this.expect('{',path); const keys=new Set<string>(); this.skip(); if(this.match('}')) return; for(;;){this.skip(); const at=this.#offset; if(this.peek()!=='"') this.fail('VX_GOVERNANCE_JSON_INVALID','Expected a quoted object key.',path); const key=this.string(); if(keys.has(key)) throw new GovernanceJsonError('VX_GOVERNANCE_JSON_DUPLICATE_KEY',`Duplicate object key '${key}'.`,at,path); keys.add(key); this.skip(); this.expect(':',path); this.value(`${path}.${segment(key)}`); this.skip(); if(this.match('}')) return; this.expect(',',path);} }
  array(path:string):void { this.expect('[',path); this.skip(); if(this.match(']')) return; let i=0; for(;;){this.value(`${path}[${i++}]`); this.skip(); if(this.match(']')) return; this.expect(',',path);} }
  string():string { this.expect('"','$'); let out=''; while(!this.end){const c=this.next(); if(c==='"')return out; if(c==='\\'){if(this.end)this.fail('VX_GOVERNANCE_JSON_INVALID','Unterminated escape sequence.','$'); const e=this.next(); const simple:Record<string,string>={'"':'"','\\':'\\','/':'/',b:'\b',f:'\f',n:'\n',r:'\r',t:'\t'}; if(Object.prototype.hasOwnProperty.call(simple,e)){out+=simple[e]!;continue;} if(e!=='u')this.fail('VX_GOVERNANCE_JSON_INVALID',`Invalid escape sequence \\${e}.`,'$'); const hex=this.source.slice(this.#offset,this.#offset+4); if(!/^[0-9a-fA-F]{4}$/u.test(hex))this.fail('VX_GOVERNANCE_JSON_INVALID','Invalid Unicode escape sequence.','$'); out+=String.fromCharCode(Number.parseInt(hex,16)); this.#offset+=4; continue;} if(c.charCodeAt(0)<0x20)this.fail('VX_GOVERNANCE_JSON_INVALID','Control characters are not allowed in JSON strings.','$'); out+=c;} this.fail('VX_GOVERNANCE_JSON_INVALID','Unterminated JSON string.','$'); }
  number(path:string):void { const m=/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/u.exec(this.source.slice(this.#offset)); if(!m)this.fail('VX_GOVERNANCE_JSON_INVALID','Invalid JSON number.',path); this.#offset+=m[0].length; }
  keyword(k:string):boolean { if(!this.source.startsWith(k,this.#offset)) return false; this.#offset+=k.length; return true; }
  expect(c:string,path:string):void { if(!this.match(c))this.fail('VX_GOVERNANCE_JSON_INVALID',`Expected '${c}'.`,path); }
  match(c:string):boolean { if(this.peek()!==c)return false; this.#offset++; return true; }
  skip():void { while(/\s/u.test(this.peek()))this.#offset++; }
  peek():string{return this.source[this.#offset]??'';} next():string{return this.source[this.#offset++]??'';} get end():boolean{return this.#offset>=this.source.length;}
  fail(code:'VX_GOVERNANCE_JSON_INVALID'|'VX_GOVERNANCE_JSON_DUPLICATE_KEY',message:string,path:string):never{throw new GovernanceJsonError(code,message,this.#offset,path);}
}
function digit(v:string):boolean{return v>='0'&&v<='9';}
function segment(v:string):string{return /^[A-Za-z_$][A-Za-z0-9_$]*$/u.test(v)?v:JSON.stringify(v);}
