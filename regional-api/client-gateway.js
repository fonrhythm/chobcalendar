import {category} from './network.js';
import {requestOnce} from './rpc.js';
import {userProxy} from './user-proxy.js';
import {PublicCache} from './cache.js';
const workerPaths=new Set(['/login','/bind','/merge/preview','/merge/confirm','/reminders/preview','/reminders/save']);
export function clientGateway(env,readRpc,request=requestOnce){
 const cache=new PublicCache({maxEntries:128,maxBytes:12*1024*1024});
 const membership=new PublicCache({maxEntries:256,maxBytes:256*1024});
 const bridge=async input=>{if(!env.SHARED_CACHE_TOKEN||env.SHARED_CACHE_TOKEN.length<32)throw Error('regional_configuration_missing');return request('https://chobcalendar.pages.dev/api/regional',{method:'POST',headers:{Authorization:'Bearer '+env.SHARED_CACHE_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(22000)});};
 return async input=>{
 if(!input||typeof input!=='object')throw Error('invalid_client_request');
 if(input.service==='image'){
  if(typeof input.url!=='string'||input.url.length>2048||!input.url.startsWith('https://'))throw Error('invalid_image_request');
  const catalog=input.catalog||'feed';if(!['feed','drama'].includes(catalog))throw Error('invalid_image_request');const size=input.size||'full';if(!['thumb','full'].includes(size))throw Error('invalid_image_request');await membership.read(input.url,async()=>{
   // Only URLs actually contained in anonymous public snapshots may be fetched.
   const contains=(data)=>{const todo=[data];let visited=0;while(todo.length&&visited++<100000){const x=todo.pop();if(x===input.url)return true;if(x&&typeof x==='object')todo.push(...Object.values(x));}return false;};
   const names=catalog==='drama'?['chob_drama_public_feed','chob_public_feed']:['chob_public_feed','chob_drama_public_feed'];let found=names.some(name=>{const data=readRpc.peek?.(name);return data&&contains(data)});if(!found)for(const name of names){if(contains(await readRpc(name))){found=true;break;}}if(!found)throw Error('public_image_not_found');return true;
  },{ttl:300000,swr:0,sie:0});
  // Fixed X media paths identify the asset; other origins keep the original five-minute lifetime.
  const immutableX=/^https:\/\/pbs\.twimg\.com\/media\/[A-Za-z0-9_-]+(?:\.(?:jpg|jpeg|png|webp))?(?:\?|$)/.test(input.url);
  const result=await cache.read(size+':'+input.url,async()=>{
   let r;try{r=await bridge({service:'image',url:input.url,size});}catch(error){throw Object.assign(Error('image_bridge_unavailable'),{publicCode:'image_bridge_'+category(error)});}if(!r.ok){let error;try{error=await r.json();}catch{}const allowed={image_upstream_http:'image_origin_http_error',invalid_image_format:'image_origin_not_image',image_too_large:'image_too_large',regional_upstream_unavailable:'image_origin_unavailable'};throw Object.assign(Error('image_upstream_unavailable'),{publicCode:allowed[error?.error]||(r.status===401||r.status===403?'image_bridge_authorization_failed':'image_bridge_http_error')});}
   const type=r.headers.get('content-type');if(!['image/jpeg','image/png','image/webp'].includes(type))throw Error('invalid_image_format');const bytes=Buffer.from(await r.arrayBuffer());if(bytes.length>700000)throw Error('image_too_large');return {mime:type,base64:bytes.toString('base64')};
  },{ttl:immutableX?6*3600000:300000,swr:0,sie:0});return {status:200,body:Buffer.from(JSON.stringify(result.value)),cache:result.state};
 }
 if(!['GET','POST'].includes(input.method)||typeof input.path!=='string'||typeof input.authorization!=='string'||input.authorization.length>8192)throw Error('invalid_client_request');
 if(input.service==='supabase')return userProxy({path:input.path,method:input.method,body:input.body,authorization:input.authorization},env,request);
 if(input.service!=='worker'||input.method!=='POST'||!workerPaths.has(input.path))throw Error('route_not_allowed');
 // Mutations and login-code exchanges are never retried, cached or replayed.
 const r=await bridge({...input,body:JSON.stringify(input.body||{})});const bytes=Buffer.from(await r.arrayBuffer());if(bytes.length>1048576)throw Error('user_response_too_large');return {status:r.status,body:bytes};
 };
}
