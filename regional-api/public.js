import {PublicCache} from './cache.js';
import {parseQuery,projectFeed} from './feedQuery.js';
// Adapter must be an approved, read-only upstream implementation. No key is bundled.
export function publicReader(readRpc,cacheOptions={}){const cache=new PublicCache(cacheOptions);const policy={feed:{ttl:30000,swr:60000,sie:300000},drama:{ttl:60000,swr:120000,sie:600000}};
 return {invalidate:()=>{readRpc.invalidate?.();return cache.invalidate()},async read(kind,args={}){
  if(!['feed','drama','announcements','catalog'].includes(kind))throw Error('invalid_public_operation');
  const isDrama=kind==='drama';if(isDrama&&Object.keys(args).length)throw Error('invalid_feed_query');let query;try{query=!isDrama?parseQuery(args):null;}catch{throw Error('invalid_feed_query');}
  const result=await cache.read(isDrama?'drama':'feed',()=>readRpc(isDrama?'chob_drama_public_feed':'chob_public_feed'),{ttl:1000,swr:0,sie:policy[isDrama?'drama':'feed'].sie});
  const data=isDrama?result.value:projectFeed(result.value,query);
  return {cache:result.state,data:kind==='announcements'?{announcements:data.announcements}:kind==='catalog'?{artists:data.artists,types:data.types,conditions:data.conditions}:data};
 }};
}




