export class PublicCache {
 constructor({maxEntries=32,maxBytes=16*1024*1024,now=Date.now,snapshotStore=null,retryDelay=15000}={}){Object.assign(this,{maxEntries,maxBytes,now,snapshotStore,retryDelay});this.failures=new Map();this.entries=new Map();this.pending=new Map();this.generation=0;this.restoreTried=new Set();this.clearing=Promise.resolve();}
 invalidate(){this.failures.clear();this.generation++;this.entries.clear();this.pending.clear();this.restoreTried.clear();this.clearing=this.snapshotStore?this.snapshotStore.clear():Promise.resolve();return this.clearing;}
 async read(key,load,{ttl=30000,swr=60000,sie=300000}={}){
  await this.clearing;
  if(this.snapshotStore&&!this.entries.has(key)&&!this.restoreTried.has(key)){this.restoreTried.add(key);const generation=this.generation;const disk=await this.snapshotStore.get(key);if(disk&&generation===this.generation&&this.now()-disk.at<ttl+sie){const bytes=Buffer.byteLength(JSON.stringify(disk.value));if(bytes<=this.maxBytes)this.entries.set(key,{value:disk.value,at:disk.at,bytes});}}
  const saved=this.entries.get(key),age=saved?this.now()-saved.at:Infinity,readGeneration=this.generation;
  const refresh=()=>{const failed=this.failures.get(key);if(failed&&this.now()<failed.until)return Promise.reject(failed.error);if(this.pending.has(key))return this.pending.get(key);const generation=this.generation;const task=Promise.resolve().then(load).then(async value=>{this.failures.delete(key);const bytes=Buffer.byteLength(JSON.stringify(value));if(generation===this.generation&&bytes<=this.maxBytes){this.entries.delete(key);const at=this.now();this.entries.set(key,{value,bytes,at});if(this.snapshotStore)await this.snapshotStore.set(key,value,at).catch(()=>{});while(this.entries.size>this.maxEntries||[...this.entries.values()].reduce((n,x)=>n+x.bytes,0)>this.maxBytes)this.entries.delete(this.entries.keys().next().value);}return {value,state:'miss'};}).catch(error=>{if(generation===this.generation){this.failures.delete(key);this.failures.set(key,{error,until:this.now()+this.retryDelay});while(this.failures.size>this.maxEntries)this.failures.delete(this.failures.keys().next().value);}throw error;}).finally(()=>{if(this.pending.get(key)===task)this.pending.delete(key);});this.pending.set(key,task);return task;};
  if(age<ttl)return {value:saved.value,state:'fresh'};
  if(age<ttl+swr){refresh().catch(()=>{});return {value:saved.value,state:'swr'};}
  try{return await refresh();}catch(e){if(saved&&![401,403].includes(e.status)&&readGeneration===this.generation&&this.now()-saved.at<ttl+sie)return {value:saved.value,state:'stale_if_error'};throw e;}
 }
}

