const project='https://fzkspluioupfjzqidxpy.supabase.co';
const rpcNames=new Set(['chob_mini_set_collection','chob_mini_toggle_favorite','chob_mini_submit','chob_mini_submissions','chob_report_correction','chob_mini_update_profile','chob_wechat_logout','chob_submit_drama','chob_reminder_list','chob_reminder_cancel']);
const tables=new Set(['chob_personal','chob_corrections','users','drama_submissions']);
export function userTarget(path,method){
 if(method==='POST'&&path.startsWith('/rest/v1/rpc/')&&rpcNames.has(path.slice('/rest/v1/rpc/'.length)))return path;
 if(method==='GET'){
  const url=new URL(path,project);if(url.origin!==project)throw Error('route_not_allowed');
  if(tables.has(url.pathname.slice('/rest/v1/'.length))&&url.pathname.startsWith('/rest/v1/')){
   if([...url.searchParams.keys()].some(k=>!['select','id','user_id','owner_id','status','order','limit','offset'].includes(k)))throw Error('query_not_allowed');
   const select=url.searchParams.get('select');if(!select||/[!*():]/.test(select)||select.length>250)throw Error('projection_not_allowed');
   if(!url.searchParams.has('limit'))url.searchParams.set('limit','1000');
   if(!/^\d{1,4}$/.test(url.searchParams.get('limit'))||Number(url.searchParams.get('limit'))>1000)throw Error('limit_not_allowed');
   return url.pathname+url.search;
  }
  if(path==='/auth/v1/user')return path;
 }
 if(method==='POST'&&['/auth/v1/token?grant_type=refresh_token','/auth/v1/logout?scope=local'].includes(path))return path;
 throw Error('route_not_allowed');
}
export async function userProxy({path,method,body,authorization},env,request=fetch){
 const target=userTarget(path,method);
 if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.SUPABASE_PUBLISHABLE_KEY||''))throw Error('public_key_missing');
 const refresh=target==='/auth/v1/token?grant_type=refresh_token';
 if(!refresh&&(!authorization?.startsWith('Bearer ')||authorization.length>8192))throw Error('user_auth_required');
 if(refresh&&(!body||Object.keys(body).length!==1||typeof body.refresh_token!=='string'||body.refresh_token.length>8192))throw Error('invalid_refresh');
 const response=await request(project+target,{method,headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',...(!refresh?{Authorization:authorization}:{})},...(method==='POST'?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(15000)});
 let size=0,chunks=[];for await(const chunk of response.body||[]){size+=chunk.length;if(size>1048576)throw Error('user_response_too_large');chunks.push(chunk);}
 return {status:response.status,body:Buffer.concat(chunks),contentType:'application/json'};
}
