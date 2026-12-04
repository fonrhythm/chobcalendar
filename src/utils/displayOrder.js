import {ticketed} from './ticketPriority.js';
const names = new Intl.Collator('zh-CN-u-co-pinyin', {
  sensitivity: 'base', numeric: true, ignorePunctuation: true,
});
export function compareDisplayOrder(a, b, ticketIds) {
  return Number(ticketed(b,ticketIds))-Number(ticketed(a,ticketIds))
    || Number(b.prefer_activity_name === true) - Number(a.prefer_activity_name === true)
    || names.compare(String(a.name || '').trim(), String(b.name || '').trim())
    || String(a.time || '').localeCompare(String(b.time || ''))
    || String(a.id).localeCompare(String(b.id));
}
