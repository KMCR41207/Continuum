import {expect,it,vi} from 'vitest';
import {DriveTransport,DriveCursorExpiredError} from '../../server/driveTransport';
const auth={credentials:async()=>({account_id:'account'}),accessToken:async()=>'test-token'};
it('retries transient rate limits with bounded backoff and uses appDataFolder IDs',async()=>{
 const waits:number[]=[],fetcher=vi.fn().mockResolvedValueOnce(new Response('{}',{status:429})).mockResolvedValueOnce(new Response(JSON.stringify({ids:['file-id']})));
 const transport=new DriveTransport(auth,'account',fetcher,async ms=>{waits.push(ms);});
 expect(await transport.allocateId()).toBe('file-id');expect(fetcher).toHaveBeenCalledTimes(2);expect(waits[0]).toBeGreaterThanOrEqual(500);
 expect(fetcher.mock.calls[0][0]).toContain('space=appDataFolder');
});
it('does not retry permanent authorization errors or access another account',async()=>{
 const fetcher=vi.fn().mockResolvedValue(new Response('{}',{status:403}));
 await expect(new DriveTransport(auth,'account',fetcher).allocateId()).rejects.toThrow(/denied/);expect(fetcher).toHaveBeenCalledTimes(1);
 await expect(new DriveTransport(auth,'other',fetcher).allocateId()).rejects.toThrow(/account mismatch/);expect(fetcher).toHaveBeenCalledTimes(1);
});
it('acknowledges repeated immutable uploads only after exact readback',async()=>{
 const event={event_id:'qa',summary:'Retain'},fetcher=vi.fn().mockResolvedValueOnce(new Response('{}',{status:409})).mockResolvedValueOnce(new Response(JSON.stringify(event)));
 expect(await new DriveTransport(auth,'account',fetcher).upload('same-id',event)).toEqual({file_id:'same-id',persisted:true});
 const mismatch=vi.fn().mockResolvedValueOnce(new Response('{}')).mockResolvedValueOnce(new Response('{}'));
 await expect(new DriveTransport(auth,'account',mismatch).upload('same-id',event)).rejects.toThrow(/readback mismatch/);
});
it('reports expired change cursors without repeatedly requesting the invalid cursor',async()=>{
 const fetcher=vi.fn().mockResolvedValue(new Response('{}',{status:410}));
 await expect(new DriveTransport(auth,'account',fetcher).changes('expired')).rejects.toBeInstanceOf(DriveCursorExpiredError);
 expect(fetcher).toHaveBeenCalledTimes(1);
});
