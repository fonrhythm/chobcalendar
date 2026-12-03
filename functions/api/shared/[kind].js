// Fixed server-to-server bridge over the existing Pages service binding.
export async function onRequest({request,env,params}){
 const kind=params.kind;
 if(!['feed','drama'].includes(kind))return new Response(null,{status:404});
 if(request.method!=='POST')return new Response(null,{status:405});
 if(request.headers.get('Content-Length')&&Number(request.headers.get('Content-Length'))>2048)return new Response(null,{status:413});
 const auth=request.headers.get('Authorization');
 if(!auth||!/^Bearer [A-Za-z0-9_-]{32,128}$/.test(auth))return new Response(null,{status:401});
 if(typeof env.CALENDAR_FEED?.getShared!=='function')return new Response(null,{status:503});
 await request.body?.cancel();
 return env.CALENDAR_FEED.getShared(kind,auth,request.headers.get('X-Public-If-None-Match'));
}
