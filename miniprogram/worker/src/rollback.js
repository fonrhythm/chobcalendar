// Compatibility rollback: retain new cache namespace and API shapes, delegate the original feed route to the pinned live worker.
import legacy,{CalendarFeed as LegacyCalendarFeed} from './legacy/index.js';
import {sharedRoute} from './sharedRoute.js';
import {sharedStub} from './sharedPublic.js';
export * from './legacy/index.js';
export {SharedPublic} from './sharedPublic.js';
export class CalendarFeed extends LegacyCalendarFeed {
 getFeed(rawBody,ip){return super.getFeed(rawBody,ip);}
 getDrama(){return sharedStub(this.env,'drama').fetch(new Request('https://internal/drama',{method:'POST'}));}
}
export default {...legacy,fetch(request,env,ctx){return new URL(request.url).pathname.startsWith('/public/')?sharedRoute(request,env):legacy.fetch(request,env,ctx);}};
