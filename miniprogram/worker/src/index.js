// Preserve all non-public handlers from the pinned live deployment unchanged.
import legacy,{CalendarFeed as LegacyCalendarFeed} from './legacy/index.js';
import feed from './feed.js';
import {regional} from './regional.js';
import {getBoundFeed} from './boundFeed.js';
import {sharedRoute} from './sharedRoute.js';
import {sharedStub} from './sharedPublic.js';
export * from './legacy/index.js';
export {SharedPublic} from './sharedPublic.js';
export class CalendarFeed extends LegacyCalendarFeed {
 regional(peer,input,ip){return regional(this.env,this.ctx,peer,input,ip,legacy);}
 getShared(kind,authorization,tag){
  if(!['feed','drama'].includes(kind)||typeof this.env.SHARED_CACHE_TOKEN!=='string'||this.env.SHARED_CACHE_TOKEN.length<32||authorization!=='Bearer '+this.env.SHARED_CACHE_TOKEN)return new Response(null,{status:401});
  return sharedStub(this.env,kind).fetch(new Request('https://internal/'+kind,{method:'POST',headers:typeof tag==='string'&&tag.length<=128?{'X-Public-If-None-Match':tag}:{}}));
 }
 getFeed(rawBody,ip){return this.env.SHARED_CACHE_ACTIVE==='true'?getBoundFeed(rawBody,ip,this.env):super.getFeed(rawBody,ip);}
 getDrama(){return sharedStub(this.env,'drama').fetch(new Request('https://internal/drama',{method:'POST'}));}
}
export default {...legacy,fetch(request,env,ctx){const path=new URL(request.url).pathname;return path.startsWith('/public/')?sharedRoute(request,env):path==='/feed'&&env.SHARED_CACHE_ACTIVE==='true'?feed.fetch(request,env,ctx):legacy.fetch(request,env,ctx);}};
