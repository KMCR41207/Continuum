export function runtimeEndpoint(value){
 const url=new URL(value);
 if(url.protocol!=='http:'||!['127.0.0.1','localhost'].includes(url.hostname)||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error('Use an exact loopback runtime address, for example http://127.0.0.1:3102');
 return url.origin;
}
export async function pairRuntime(endpoint,code,provider,fetcher=fetch){
 const origin=runtimeEndpoint(endpoint);
 if(!['local','drive'].includes(provider))throw Error('Select Local SQLite or Google Drive');
 if(typeof code!=='string'||code.length<20||code.length>64)throw Error('Enter the one-use runtime pairing code');
 const response=await fetcher(origin+'/api/v1/pair',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({code}),signal:AbortSignal.timeout(10000)});
 const result=await response.json();
 if(!response.ok||result.provider!==provider||!/^ctm_[a-f0-9]{64}$/.test(result.token)||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(result.project_id))throw Error('Pairing failed or the runtime provider does not match your selection');
 return {endpoint:origin,token:result.token,project:result.project_id,runtimeProvider:provider,supabaseKey:'',consent:false,consentRevision:0,auto:false,captureFiles:false};
}
