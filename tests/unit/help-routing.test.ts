import {it,expect} from 'vitest';
import {readFile} from 'node:fs/promises';
it('serves tutorial media separately from the SPA while keeping the Help page routable',async()=>{
 const config=JSON.parse(await readFile('vercel.json','utf8'));
 const fallback=new RegExp('^'+config.rewrites[0].source+'$');
 expect(fallback.test('/help')).toBe(true);
 expect(fallback.test('/help/continuum-setup-0.3.0.webm')).toBe(false);
 expect(fallback.test('/help/continuum-setup-0.3.0.vtt')).toBe(false);
 expect(fallback.test('/downloads/continuum-chrome-0.2.5.zip')).toBe(false);
 const types=config.headers.flatMap((rule:any)=>rule.headers.map((h:any)=>h.value));
 expect(types).toContain('video/webm');expect(types).toContain('text/vtt; charset=utf-8');
});
