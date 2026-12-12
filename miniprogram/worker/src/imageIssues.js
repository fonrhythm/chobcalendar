// Best-effort operational metadata only. No users, credentials or image bytes are stored.
export function createImageIssueReporter({request=fetch,now=Date.now}={}){
 const recent=new Map();
 return function report(env,ctx,url,code,status=null,variant='thumb'){
  if(env.SUPABASE_URL!=='https://fzkspluioupfjzqidxpy.supabase.co'||!env.SUPABASE_SERVICE_ROLE_KEY||typeof url!=='string'||url.length>2048||!url.startsWith('https:'))return;
  const key=variant+':'+url,old=recent.get(key);if(code==='healthy'&&!old)return;if(old?.code===code&&now()-old.at<600000)return;
  recent.delete(key);recent.set(key,{at:now(),code});while(recent.size>256)recent.delete(recent.keys().next().value);
  const task=Promise.resolve().then(()=>request(env.SUPABASE_URL+'/rest/v1/rpc/chob_record_image_result',{method:'POST',headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json'},body:JSON.stringify({image_address:url,result_code:code,observed_status:code==='healthy'?200:502,origin_status:status,image_variant:variant}),signal:AbortSignal.timeout(5000)})).then(async r=>{await r.body?.cancel();}).catch(()=>{});
  try{ctx?.waitUntil?.(task);}catch{}
 };
}
