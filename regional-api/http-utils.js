export function readJson(req,max=16384){return new Promise((resolve,reject)=>{let chunks=[],size=0,settled=false;const fail=message=>{if(!settled){settled=true;reject(Object.assign(Error(message),{status:message==='body_too_large'?413:400}));}};
 const timer=setTimeout(()=>fail('body_timeout'),5000);timer.unref();
 req.on('data',chunk=>{size+=chunk.length;if(size>max){chunks=[];fail('body_too_large');}else if(!settled)chunks.push(chunk);});
 req.on('error',()=>{clearTimeout(timer);fail('body_aborted');});req.on('aborted',()=>{clearTimeout(timer);fail('body_aborted');});req.on('end',()=>{clearTimeout(timer);if(settled)return;try{const data=JSON.parse(Buffer.concat(chunks).toString()||'{}');if(!data||Array.isArray(data)||typeof data!=='object')throw 0;settled=true;resolve(data);}catch{fail('invalid_json');}});
 });}
