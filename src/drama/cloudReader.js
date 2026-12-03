let catalogCache=null;
async function artistCatalog(client,uid){if(catalogCache?.uid===uid&&Date.now()-catalogCache.at<300000)return catalogCache.rows;const rows=[];for(let offset=0;;offset+=500){const result=await client.from('artists').select('id,name,en_name,aliases,company,deleted_at').is('deleted_at',null).order('id').range(offset,offset+499);if(result.error)throw Error(result.error.message);rows.push(...result.data);if(result.data.length<500)break;}catalogCache={uid,at:Date.now(),rows};return rows;}
// Private preview reader. RLS denies this snapshot to anonymous/non-admin users.
export async function readPrivateDrama(client){
 if(!client)throw Error('私有预览尚未配置登录服务');
 const session=await client.auth.getSession();
 if(!session.data.session)throw Error('请先使用管理员账号登录，才能预览私有剧集资料');
 const profile=await client.from('users').select('role,is_active,email_verified').eq('id',session.data.session.user.id).single();
 if(profile.error)throw Error(profile.error.message);
 if(profile.data?.role!=='admin'||!profile.data?.is_active||!profile.data?.email_verified)throw Error('Drama 私有预览仅向管理员开放');
 const tables=['drama_series','drama_notices','drama_event_links','drama_platforms'];
 const results=await Promise.all(tables.map(t=>client.from(t).select('*')));
 for(const r of results)if(r.error)throw Error(r.error.message);
 const [series,notices,events,platforms]=results.map(r=>r.data);
 return {dramas:series.filter(r=>r.state!=='archived').map(r=>({...r.data,id:r.id,_version:r.version})),changes:notices.map(r=>r.change),events:events.map(r=>({...r.data,id:r.id,dramaId:r.series_id,eventId:r.event_id})),platforms,artists:await artistCatalog(client,session.data.session.user.id)};
}

// Public RPC only. Never cache sessions, private preview, or account responses here.
export function createPublicDramaReader({now=Date.now,ttl=60000,retryDelay=15000,request=fetch}={}){
 const entries=new WeakMap();
 async function read(client){
  if(!client)throw Error('剧集数据服务尚未配置');
  let entry=entries.get(client);if(!entry){entry={};entries.set(client,entry);}
  if(entry.value&&now()-entry.at<ttl)return entry.value;
  if(entry.pending)return entry.pending;
  if(entry.error&&now()<entry.retryAt)throw entry.error;
  entry.pending=Promise.resolve().then(()=>request(typeof location!=='undefined'&&location.hostname==='fonrhythm.github.io'?'https://chobcalendar.pages.dev/api/drama':'/api/drama',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(20000)}).then(async response=>response.ok?{data:await response.json()}:{error:{message:'剧集数据服务暂时不可用'}})).then(result=>{
   if(result.error)throw Error(result.error.message);
   if(!result.data||!Array.isArray(result.data.dramas)||!Array.isArray(result.data.changes))throw Error('剧集数据格式异常');
   entry.value=result.data;entry.at=now();entry.error=null;return result.data;
  }).catch(error=>{entry.error=error;entry.retryAt=now()+retryDelay;throw error;}).finally(()=>{entry.pending=null;});
  return entry.pending;
 }
 return {read,invalidate:client=>entries.delete(client)};
}
const publicReader=createPublicDramaReader();
export const readPublicDrama=client=>publicReader.read(client);
export const invalidatePublicDrama=client=>publicReader.invalidate(client);
