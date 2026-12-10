import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
function setup(){
 const source=fs.readFileSync(new URL('../src/stores/account.js',import.meta.url),'utf8');
 const start=source.indexOf('async function refreshDramaSubmissions()'),end=source.indexOf('  async function refresh()',start);
 const calls=[],filters=[];
 const state={user:{value:{id:'first'}},sequence:1,dramaSubmissions:{value:[]},dramaHistoryError:{value:''}};
 state.supabase={from(table){return {select(){return {eq(key,value){filters.push([table,key,value]);return {order(){return {limit(){return new Promise((resolve,reject)=>calls.push({resolve,reject}));}};}};}};}};}};
 vm.createContext(state);vm.runInContext(source.slice(start,end)+'\nthis.refresh=refreshDramaSubmissions;',state);return {state,calls,filters};
}
test('history is restricted to the current owner and late results cannot cross account changes',async()=>{const {state,calls,filters}=setup();const pending=state.refresh();assert.deepEqual(filters,[['drama_submissions','owner_id','first']]);state.user.value={id:'second'};state.sequence++;calls[0].resolve({data:[{reply:'private first user reply'}]});await pending;assert.equal(state.dramaSubmissions.value.length,0);});
test('transient history errors stay visible and an authenticated reply can be displayed',async()=>{const {state,calls}=setup();const first=state.refresh();calls[0].reject(Error('offline'));await first;assert.equal(state.dramaHistoryError.value,'offline');const next=state.refresh();calls[1].resolve({data:[{id:'mine',reply:'已修正',status:'approved'}]});await next;assert.equal(state.dramaHistoryError.value,'');assert.equal(state.dramaSubmissions.value[0].reply,'已修正');});
