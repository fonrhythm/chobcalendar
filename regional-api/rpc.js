import https from 'node:https';
import {Readable} from 'node:stream';
// Public bridge only: retain TLS verification and avoid the IPv6 connection path.
const publicAgent=new https.Agent({keepAlive:true,maxSockets:4,maxFreeSockets:2,timeout:60000});
function publicRequest(url,options){return new Promise((resolve,reject)=>{
 const req=https.request(url,{method:options.method,headers:options.headers,signal:options.signal,family:4,agent:publicAgent},res=>{
  const headers=new Headers();for(const [key,value]of Object.entries(res.headers))if(value!==undefined)headers.set(key,Array.isArray(value)?value.join(', '):value);
  if(res.statusCode===204){res.resume();resolve(new Response(null,{status:204,headers}));}
  else resolve(new Response(Readable.toWeb(res),{status:res.statusCode,headers}));
 });req.on('error',reject);req.end(options.body);
});}
import {category} from './network.js';
export function rpcReader(env,request=fetch){
 const snapshots=new Map();const transport=request===fetch?publicRequest:request;
 const read=async name=>{
  if(!['chob_public_feed','chob_drama_public_feed'].includes(name))throw Error('rpc_not_allowed');
  if(env.ENABLE_INTEGRATION!=='true')throw Error('integration_disabled');
  const key=name==='chob_drama_public_feed'&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.SUPABASE_PUBLISHABLE_KEY||'')?env.SUPABASE_PUBLISHABLE_KEY:env.SUPABASE_TEST_SECRET;
  if(env.SUPABASE_URL!=='https://fzkspluioupfjzqidxpy.supabase.co'||!/^sb_(secret|publishable)_[A-Za-z0-9_-]+$/.test(key||''))throw Error('configuration_invalid');
  if(name==='chob_public_feed'&&!key.startsWith('sb_secret_'))throw Error('configuration_invalid');
  if(!env.SHARED_PUBLIC_URL)throw Error('shared_cache_configuration_missing');const shared=new URL(env.SHARED_PUBLIC_URL);
  if(shared.protocol!=='https:'||!((shared.hostname==='chobcalendar-wechat.chobjaii.workers.dev'&&shared.pathname==='/')||(shared.hostname==='chobcalendar.pages.dev'&&shared.pathname==='/api/shared/'))||shared.port||shared.username||shared.password||shared.search||shared.hash||typeof env.SHARED_CACHE_TOKEN!=='string'||env.SHARED_CACHE_TOKEN.length<32)throw Error('shared_cache_configuration_missing');
  const saved=snapshots.get(name);
  let response;try{response=await transport(shared.origin+(shared.hostname==='chobcalendar.pages.dev'?'/api/shared/':'/public/')+(name==='chob_public_feed'?'feed':'drama'),{method:'POST',headers:{Authorization:'Bearer '+env.SHARED_CACHE_TOKEN,'Content-Type':'application/json',...(saved?{'X-Public-If-None-Match':saved.etag}:{})},body:'{}',redirect:'error',signal:AbortSignal.timeout(25000)});}catch(error){throw Object.assign(Error('shared_upstream_unavailable'),{publicCode:'shared_'+category(error)});}
  if(response.status===204&&saved)return saved.data;
  if(!response.ok||response.status===204){await response.body?.cancel();throw Object.assign(Error('upstream_http'),{status:response.status});}
  let size=0,chunks=[];for await(const c of response.body){size+=c.length;if(size>16777216)throw Error('response_too_large');chunks.push(c);}
  const data=JSON.parse(Buffer.concat(chunks).toString());
  if(name==='chob_public_feed'&&(!Array.isArray(data.records)||!Array.isArray(data.artists)))throw Error('invalid_feed');
  if(name==='chob_drama_public_feed'&&['dramas','platforms','changes','events','artists'].some(k=>!Array.isArray(data[k])))throw Error('invalid_drama');
  const etag=response.headers.get('etag');if(etag)snapshots.set(name,{etag,data});else snapshots.delete(name);
  return data;
 };
 read.invalidate=()=>snapshots.clear();return read;
}
