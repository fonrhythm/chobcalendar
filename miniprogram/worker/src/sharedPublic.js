// One globally named object per public RPC. No user headers reach this cache.
export class SharedPublic {
  constructor(state, env) { this.state=state; this.env=env; this.pending=null; this.memory=null; }
  async fetch(request) {
    const path=new URL(request.url).pathname;
    const kind=path.slice(1);
    if(!['feed','drama'].includes(kind))return new Response(null,{status:404});
    if(!this.pending)this.pending=this.read(kind).finally(()=>{this.pending=null});
    const result=await this.pending;
    let etag='';if(result.version){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(result.version));etag='"'+Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')+'"';}
    const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Shared-Cache':result.cache,...(result.failureStage?{'X-Shared-Failure-Stage':result.failureStage}:{}),...(etag?{ETag:etag}:{})};
    // An internal conditional read avoids retransferring unchanged multi-MB data to a regional instance.
    if(result.status===200&&etag&&request.headers.get('X-Public-If-None-Match')?.replace(/^W\//,'')===etag)return new Response(null,{status:204,headers});
    return new Response(result.body,{status:result.status,headers});
  }
  async read(kind) {
    const storage=this.state.storage, saved=await storage.get('manifest');
    const restore=async()=>{if(this.memory?.version===saved.version)return this.memory.body;let body='';for(let i=0;i<saved.parts;i++)body+=await storage.get('part:'+i);this.memory={version:saved.version,body};return body;};

    if(Date.now()<(await storage.get('retryAt')||0))return saved?{body:await restore(),status:200,cache:'stale',version:saved.version}:{body:'{"error":"temporarily_unavailable"}',status:503,cache:'cooldown'};
    let stage='version';
    try {
      const key=this.env.SUPABASE_SERVICE_ROLE_KEY;
      const version=async()=>{const r=await fetch(this.env.SUPABASE_URL+'/rest/v1/rpc/chob_public_versions',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json','User-Agent':'ChobSharedPublic/1.0'},body:'{}',redirect:'manual',signal:AbortSignal.timeout(4000)});if(!r.ok)throw Error('version_unavailable');const versions=await r.json();if(typeof versions[kind]!=='string')throw Error('invalid_version');return versions[kind];};
      const before=await version();
      if(saved&&saved.version===before)return {body:await restore(),status:200,cache:'validated',version:saved.version};
      const bodyKey=kind==='drama'?this.env.SUPABASE_PUBLISHABLE_KEY:key;if(!bodyKey)throw Error('public_key_missing');
      stage='fetch_body';const response=await fetch(this.env.SUPABASE_URL+'/rest/v1/rpc/'+(kind==='drama'?'chob_drama_public_feed':'chob_public_feed'),{method:'POST',headers:{apikey:bodyKey,...(kind==='feed'?{Authorization:'Bearer '+bodyKey}:{}),'Content-Type':'application/json','User-Agent':'ChobSharedPublic/1.0'},body:'{}',redirect:'manual',signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw Error('upstream');
      const body=await response.text();if(new TextEncoder().encode(body).length>16*1024*1024)throw Error('oversize');
      stage='recheck_version';const after=await version();if(before!==after)throw Error('concurrent_update');
      stage='validate_body';const value=JSON.parse(body),fields=kind==='drama'?['dramas','changes','events','artists','platforms']:['records','artists'];
      if(fields.some(k=>!Array.isArray(value[k])))throw Error('invalid');
      // Bounded UTF-8 chunks, without expanding Chinese text into Unicode escapes.
      const chunks=[];
      for(let offset=0;offset<body.length;){let end=Math.min(offset+16000,body.length);const code=body.charCodeAt(end-1);if(end<body.length&&code>=0xd800&&code<=0xdbff)end--;chunks.push(body.slice(offset,end));offset=end;}
      const parts=chunks.length;
      stage='persist';await storage.transaction(async tx=>{
        for(let i=0;i<parts;i++)await tx.put('part:'+i,chunks[i]);
        for(let i=parts;i<(saved?.parts||0);i++)await tx.delete('part:'+i);
        await tx.put('manifest',{parts,at:Date.now(),version:after});await tx.delete('retryAt');
      });
      this.memory={version:after,body};console.log(JSON.stringify({scope:'shared_public',event:'refresh',kind,bytes:new TextEncoder().encode(body).length}));return {body,status:200,cache:'miss',version:after};
    } catch {
      console.log(JSON.stringify({scope:'shared_public',event:'refresh_failed',kind,hasLastValid:!!saved,stage}));
      await storage.put('retryAt',Date.now()+15000);
      return saved?{body:await restore(),status:200,cache:'stale',version:saved.version}:{body:'{"error":"temporarily_unavailable"}',status:503,cache:'error',failureStage:stage};
    }
  }
}

export function sharedStub(env,kind){return env.SHARED_PUBLIC.get(env.SHARED_PUBLIC.idFromName(kind));}
