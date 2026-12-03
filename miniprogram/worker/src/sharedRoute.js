import {sharedStub} from './sharedPublic.js';
export async function sharedRoute(request,env){
 const path=new URL(request.url).pathname;
 const conditional={};const tag=request.headers.get('X-Public-If-None-Match');if(tag&&tag.length<=128)conditional['X-Public-If-None-Match']=tag;
 if(request.method!=='POST')return new Response(null,{status:405});
 if(path==='/public/feed'){
  if(typeof env.SHARED_CACHE_TOKEN!=='string'||env.SHARED_CACHE_TOKEN.length<32||request.headers.get('Authorization')!=='Bearer '+env.SHARED_CACHE_TOKEN)return new Response(null,{status:401});
  return sharedStub(env,'feed').fetch(new Request('https://internal/feed',{method:'POST',headers:conditional}));
 }
 if(path==='/public/drama'){
  const ip=request.headers.get('CF-Connecting-IP');
  if(typeof env.SHARED_CACHE_TOKEN==='string'&&env.SHARED_CACHE_TOKEN.length>=32&&request.headers.get('Authorization')==='Bearer '+env.SHARED_CACHE_TOKEN)return sharedStub(env,'drama').fetch(new Request('https://internal/drama',{method:'POST',headers:conditional}));
  if(!ip||!env.FEED_LIMITER)return new Response(null,{status:503});
  if(!(await env.FEED_LIMITER.limit({key:'drama:'+ip})).success)return new Response(null,{status:429,headers:{'Retry-After':'60'}});
  return sharedStub(env,'drama').fetch(new Request('https://internal/drama',{method:'POST',headers:conditional}));
 }
 return new Response(null,{status:404});
}
