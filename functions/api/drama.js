const origins=new Set(['https://fonrhythm.github.io','https://chobcalendar.com','https://www.chobcalendar.com','https://chobcalendar.pages.dev']);
export async function onRequest({request,env}) {
 const origin=request.headers.get('Origin'),own=new URL(request.url).origin;
 if(origin&&origin!==own&&!origins.has(origin))return new Response(null,{status:403});
 const headers={'Cache-Control':'no-store','Vary':'Origin',...(origin?{'Access-Control-Allow-Origin':origin}:{})};
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type'}});
 if(request.method!=='POST')return new Response(null,{status:405,headers});
 if(typeof env.CALENDAR_FEED?.getDrama!=='function')return new Response(null,{status:503,headers});
 const response=await env.CALENDAR_FEED.getDrama();return new Response(response.body,{status:response.status,headers:{...Object.fromEntries(response.headers),...headers}});
}
