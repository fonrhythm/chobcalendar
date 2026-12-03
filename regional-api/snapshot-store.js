import {mkdir,readFile,writeFile,rename,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
// Optional private, mounted-volume cache. It is NOT a shared object-store adapter.
export class SnapshotStore {
 constructor(directory){this.directory=resolve(directory);this.queue=Promise.resolve();}
 file(key){if(!['feed','drama'].includes(key))throw Error('invalid_snapshot_key');return join(this.directory,key+'.json');}
 async get(key){try{const data=JSON.parse(await readFile(this.file(key),'utf8'));if(data.key!==key||!Number.isFinite(data.at)||data.at>Date.now()+5000)return null;return data;}catch{return null;}}
 set(key,value,at){const run=async()=>{await mkdir(this.directory,{recursive:true});const file=this.file(key),tmp=file+'.'+crypto.randomUUID()+'.tmp';try{await writeFile(tmp,JSON.stringify({key,at,value}),{mode:0o600});await rename(tmp,file);}finally{await rm(tmp,{force:true});}};const task=this.queue.then(run);this.queue=task.catch(()=>{});return task;}
 clear(){const task=this.queue.then(()=>Promise.all(['feed','drama'].map(key=>rm(this.file(key),{force:true}))));this.queue=task.catch(()=>{});return task;}
}
