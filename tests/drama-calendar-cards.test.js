import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarCards} from '../src/drama/calendarCards.js';

const airing = {id:'a',dramaId:'series',date:'2026-12-19',episode:1,status:'scheduled',platformId:'tv',time:'20:30'};
test('one calendar entry for one episode on two platforms; preserves both airings and source',()=>{
  const rows=[airing,{...airing,id:'b',platformId:'stream',time:'21:30'}];
  const before=structuredClone(rows);
  const cards=calendarCards(rows);
  assert.equal(cards.length,1);
  assert.deepEqual(cards[0].airings.map(s=>s.time),['20:30','21:30']);
  assert.deepEqual(rows,before);
});
test('different episodes, dates, dramas and changed notices stay separate',()=>{
  const rows=[airing,{...airing,episode:2},{...airing,date:'2026-12-20'},{...airing,dramaId:'other'},{...airing,status:'changed'}];
  assert.equal(calendarCards(rows).length,5);
});
