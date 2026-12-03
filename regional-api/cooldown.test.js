import {test} from 'node:test';import assert from 'node:assert/strict';import {PublicCache} from './cache.js';
test('failed upstream is suppressed for 15s then recovers',async()=>{let now=0,calls=0;const c=new PublicCache({now:()=>now});const fail=async()=>{calls++;throw Error('offline')};for(let i=0;i<100;i++)await assert.rejects(c.read('feed',fail));assert.equal(calls,1);now=15001;await c.read('feed',async()=>{calls++;return {ok:true}});assert.equal(calls,2);await c.invalidate();await c.read('feed',async()=>{calls++;return {ok:true}});assert.equal(calls,3)});

