import {it,expect} from 'vitest';import {readFileSync} from 'node:fs';import {randomBytes} from 'node:crypto';
it('F01/F03: repository provides secret and resolved-Compose release gates',async()=>{
 const p=JSON.parse(readFileSync('package.json','utf8'));
 expect(p.scripts['security:scan']).toBe('node scripts/security-scan.mjs');
 expect(p.scripts['compose:safe']).toBe('node scripts/compose-safe.mjs');
 const {scanText}=await import('../../scripts/security-scan.mjs');
 const candidate='ctm_'+randomBytes(32).toString('hex');
 const findings=scanText('fixture.json',candidate);
 expect(findings).toHaveLength(1);expect(JSON.stringify(findings)).not.toContain(candidate);
 expect(scanText('fixture.ts',"'ctm_' + 'a'.repeat(64)")).toEqual([]);
 const {assertChromaIsolation}=await import('../../scripts/compose-safe.mjs');
 const safe={services:{chroma:{image:'chromadb/chroma:1.5.9',networks:{vectors:null}}},networks:{vectors:{internal:true}}};
 expect(()=>assertChromaIsolation(safe)).not.toThrow();
 for(const override of [{ports:[{target:8000,published:'8000'}]},{network_mode:'host'},{networks:{default:null}}])expect(()=>assertChromaIsolation({...safe,services:{chroma:{...safe.services.chroma,...override}}})).toThrow(/Chroma/i);
 expect(()=>assertChromaIsolation({...safe,networks:{vectors:{internal:false}}})).toThrow(/Chroma/i);
});
