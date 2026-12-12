import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {createHash,timingSafeEqual,randomUUID} from 'node:crypto';
import {publicReader} from './public.js';
import {rpcReader} from './rpc.js';
import {readJson} from './http-utils.js';
import {userProxy} from './user-proxy.js';
import legacyAuth from './legacy-auth.js';
import {SnapshotStore} from './snapshot-store.js';
import {mediaReader} from './media.js';
import {clientGateway} from './client-gateway.js';
const hash=s=>createHash('sha256').update(s).digest();
const matches=(actual,expected)=>typeof expected==='string'&&expected.length>=32&&timingSafeEqual(hash(String(actual||'')),hash(expected));
export function createServer(env=process.env,request=fetch,log=console.log){
 const readRpc=rpcReader(env,request);const gateway=clientGateway(env,readRpc,request===fetch?undefined:request);
 const reader=publicReader(readRpc,{snapshotStore:env.PUBLIC_CACHE_DIR?new SnapshotStore(env.PUBLIC_CACHE_DIR):null});let count=0,until=Date.now()+60000,inflight=0,publicCount=0,publicUntil=Date.now()+60000;
 const image=mediaReader(reader,request);
 const server=http.createServer(async(req,res)=>{
  const routingUrl=new URL(req.url,'http://localhost');routingUrl.searchParams.delete('__migration');req.url=routingUrl.pathname+routingUrl.search;
  const id=randomUUID(),start=performance.now();let finished=false;
  const send=(status,body,cache)=>{if(finished)return;finished=true;res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Request-Id':id,'X-Process-Uptime-Ms':String(Math.round(process.uptime()*1000)),'Server-Timing':'app;dur='+Math.round(performance.now()-start),...(cache?{'X-Cache-State':cache}:{}),...(status===429?{'Retry-After':'60'}:{})});res.end(Buffer.isBuffer(body)?body:JSON.stringify(body));req.resume();log(JSON.stringify({event:'complete',requestId:id,status,elapsedMs:Math.round(performance.now()-start),cache,route:['/health','/feed','/drama','/catalog','/announcements','/client'].includes(req.url)?req.url:'other',processUptimeMs:Math.round(process.uptime()*1000),errorCode:!Buffer.isBuffer(body)&&typeof body?.error==='string'&&/^[a-z0-9_]{1,80}$/.test(body.error)?body.error:undefined}));};
  if(req.url==='/health'&&req.method==='GET')return send(200,{ok:true,build:'20261212-network-metrics-v3'});
  const kind=({'/feed':'feed','/drama':'drama','/announcements':'announcements','/catalog':'catalog'})[req.url];
  const client=req.url==='/client';const admin=req.url==='/cache/invalidate';const supplied=admin?req.headers.authorization?.replace(/^Bearer /,''):req.headers['x-test-token']||req.headers.authorization?.replace(/^Bearer /,'');
  if(!kind&&!client&&!matches(supplied,admin?env.CACHE_INVALIDATION_TOKEN:env.TEST_TOKEN))return send(401,{error:'unauthorized'});
  if(kind||client){if(Date.now()>publicUntil){publicCount=0;publicUntil=Date.now()+60000;}if(++publicCount>600)return send(429,{error:'public_rate_limit'});}else{if(Date.now()>until){count=0;until=Date.now()+60000;}if(++count>30)return send(429,{error:'test_rate_limit'});}
  if(inflight>=8)return send(429,{error:'test_concurrency_limit'});
  if(admin){if(req.method!=='POST')return send(405,{error:'method_not_allowed'});try{await reader.invalidate();return send(200,{ok:true,scope:'instance_only'});}catch{return send(503,{error:'cache_invalidation_failed'});}}
  if(env.ENABLE_INTEGRATION!=='true')return send(503,{error:'integration_disabled'});

  inflight++;
  try{
   if(client){if(req.method!=='POST')return send(405,{error:'method_not_allowed'});const result=await gateway(await readJson(req,32768));return send(result.status,result.body,result.cache);}
   if(req.url==='/media/image'){if(req.method!=='POST')return send(405,{error:'method_not_allowed'});const result=await image(await readJson(req,2048));return send(200,result);}
   if(kind){if(req.method!=='POST')return send(405,{error:'method_not_allowed'});const args=await readJson(req,2048);const result=await reader.read(kind,args);return send(200,result.data,result.cache);}
   if(req.url.startsWith('/rest/v1/')||req.url.startsWith('/auth/v1/')){
    if(env.ENABLE_USER_PROXY!=='true')return send(503,{error:'user_proxy_disabled'});
    const result=await userProxy({path:req.url,method:req.method,authorization:req.headers.authorization,body:req.method==='POST'?await readJson(req):undefined},env,request);return send(result.status,result.body);
   }
   if(['/login','/bind','/merge/preview','/merge/confirm'].includes(req.url)){
    if(env.ENABLE_LOGIN_TESTS!=='true')return send(503,{error:'login_tests_disabled'});
    if(req.url!=='/login')return send(503,{error:'identity_changes_disabled_in_test'});
    if(req.method!=='POST')return send(405,{error:'method_not_allowed'});
    const allowed=(env.LOGIN_TEST_USER_IDS||'').split(',').map(v=>v.trim()).filter(Boolean);
    if(!allowed.length||allowed.length>5||allowed.some(v=>!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)))return send(503,{error:'test_identity_allowlist_missing'});
    if(!env.LOGIN_SERVER_KEY||!env.WECHAT_APP_ID||!env.WECHAT_APP_SECRET)return send(503,{error:'login_configuration_missing'});
    const data=await readJson(req,2048);
    if(env.SUPABASE_URL!=='https://fzkspluioupfjzqidxpy.supabase.co'||!(/^(sb_secret_|eyJ)/.test(env.LOGIN_SERVER_KEY)))return send(503,{error:'login_credential_format_unsupported'});
    const response=await legacyAuth.fetch(new Request('https://test.invalid'+req.url,{method:'POST',headers:{'Content-Type':'application/json','CF-Connecting-IP':'127.0.0.1'},body:JSON.stringify(data)}),{...env,LOGIN_EXISTING_ONLY:'true',LOGIN_TEST_USER_IDS:allowed.join(','),MERGE_ENABLED:'false',LOGIN_LIMITER:{async limit(){return {success:count<=30};}},SUPABASE_SERVICE_ROLE_KEY:env.LOGIN_SERVER_KEY});
    return send(response.status,Buffer.from(await response.arrayBuffer()));
   }
   return send(404,{error:'not_found'});
  }catch(e){const known=['shared_cache_configuration_missing','integration_disabled','configuration_invalid','body_too_large','invalid_json','body_timeout','invalid_feed','invalid_drama','user_auth_required','route_not_allowed','query_not_allowed','projection_not_allowed','limit_not_allowed','invalid_feed_query'];const code=e.publicCode||(known.includes(e.message)?e.message:e.name==='TimeoutError'?'upstream_timeout':e.status?'upstream_http':['invalid_image_request','image_source_not_allowed','image_query_not_allowed','public_image_not_found','invalid_image_format','image_too_large','image_busy'].includes(e.message)?e.message:'request_or_upstream_failed');return send(e.status&&e.status>=400&&e.status<500?e.status:code==='upstream_timeout'?504:['configuration_invalid','shared_cache_configuration_missing'].includes(code)?503:known.includes(code)&&code!=='invalid_feed'&&code!=='invalid_drama'?400:502,{error:code,requestId:id});}finally{inflight--;}
 });
 server.requestTimeout=20000;server.headersTimeout=10000;server.keepAliveTimeout=5000;return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const server=createServer();server.listen(80,'0.0.0.0');process.on('SIGTERM',()=>server.close());}



