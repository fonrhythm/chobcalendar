export async function onRequest({request,env}){
 if(request.method!=='POST')return new Response(null,{status:405});
 const peer=request.headers.get('Authorization');if(!/^Bearer [A-Za-z0-9_-]{32,128}$/.test(peer||''))return new Response(null,{status:401});
 const reader=request.body?.getReader();if(!reader)return new Response(null,{status:400});let size=0,chunks=[];
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>32768){await reader.cancel();return new Response(null,{status:413});}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 let data;try{data=JSON.parse(new TextDecoder().decode(bytes));}catch{return new Response(null,{status:400});}
 if(typeof env.CALENDAR_FEED?.regional!=='function')return new Response(null,{status:503});
 const r=await env.CALENDAR_FEED.regional(peer,data,request.headers.get('CF-Connecting-IP'));
 return new Response(r.body,{status:r.status,headers:{'Content-Type':r.headers.get('Content-Type')||'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
