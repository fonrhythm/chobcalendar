import {PublicCache} from './cache.js';
import {category} from './network.js';
export function xImageUrl(value){const url=new URL(value);if(url.protocol!=='https:'||url.hostname!=='pbs.twimg.com'||url.username||url.password||url.port||!/^\/media\/[A-Za-z0-9_-]+(?:\.(?:jpg|jpeg|png|webp))?$/.test(url.pathname))throw Error('image_source_not_allowed');if([...url.searchParams.keys()].some(k=>!['format','name'].includes(k)))throw Error('image_query_not_allowed');url.searchParams.set('name','small');return url;}
function mime(bytes){if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';if(bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a')return 'image/png';if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')return 'image/webp';throw Error('invalid_image_format');}
export function mediaReader(reader,request=fetch){const cache=new PublicCache({maxEntries:24,maxBytes:8*1024*1024});let active=0;return async input=>{
 if(!input||Object.keys(input).some(k=>!['kind','id','index'].includes(k))||!['event','drama'].includes(input.kind)||!/^[0-9a-f-]{36}$/i.test(input.id||'')||!Number.isInteger(input.index)||input.index<0||input.index>8)throw Error('invalid_image_request');
 const data=(await reader.read(input.kind==='event'?'feed':'drama',input.kind==='event'?{ids:[input.id]}:{})).data;
 const row=input.kind==='event'?data.records.find(r=>r.kind==='event'&&r.id===input.id):data.dramas.find(r=>r.id===input.id);
 if(!row)throw Error('public_image_not_found');
 const images=input.kind==='event'?row.images||[]:[...new Set([row.poster,...(Array.isArray(row.images)?row.images:typeof row.images==='string'?row.images.split(/\r?\n/):[])].filter(Boolean))].slice(0,9);
 const url=xImageUrl(images[input.index]);
 return (await cache.read(url.href,async()=>{if(active>=2)throw Error('image_busy');active++;try{const response=await request(url,{redirect:'error',headers:{Accept:'image/jpeg,image/png,image/webp'},signal:AbortSignal.timeout(12000)}).catch(e=>{throw Object.assign(Error('image_origin_unreachable'),{publicCode:'image_origin_'+category(e)});});if(!response.ok){await response.body?.cancel();throw Object.assign(Error('image_upstream_http'),{status:response.status});}let size=0,chunks=[];for await(const chunk of response.body){size+=chunk.length;if(size>524288)throw Error('image_too_large');chunks.push(chunk);}const bytes=Buffer.concat(chunks),type=mime(bytes);return {mime:type,bytes:size,base64:bytes.toString('base64')};}finally{active--; }},{ttl:21600000,swr:0,sie:0})).value;
};}
