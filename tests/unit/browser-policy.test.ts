import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
it('F07: supplies a restrictive report-only CSP without enforcing it and restricts browser capabilities',()=>{
 const config=JSON.parse(readFileSync('vercel.json','utf8'));
 const headers=Object.fromEntries(config.headers.find((entry:{source:string})=>entry.source==='/(.*)').headers.map((h:{key:string,value:string})=>[h.key,h.value]));
 const csp=headers['Content-Security-Policy-Report-Only'];
 expect(csp).toContain("default-src 'self'");expect(csp).toContain("script-src 'self'");
 expect(csp).toContain("object-src 'none'");expect(csp).toContain("frame-ancestors 'none'");
 expect(csp).not.toContain("'unsafe-eval'");expect(headers['Content-Security-Policy']).toBeUndefined();
 expect(headers['Permissions-Policy']).toContain('camera=()');expect(headers['Permissions-Policy']).toContain('microphone=()');
});
