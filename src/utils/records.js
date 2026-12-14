import { sourceRule } from './sources.js';
import { validDate } from './dates.js';
import { normalizeRichText } from './richText.js';
export function safeUrl(v) {
  try {
    const u = new URL(String(v));
    return ['https:', 'http:'].includes(u.protocol) ? u.href : '';
  } catch {
    return '';
  }
}
function list(v) {
  if (Array.isArray(v)) return v.map(String);
  if (!v) return [];
  try {
    const a = JSON.parse(v);
    if (Array.isArray(a)) return a.map(String);
  } catch {}
  return String(v)
    .split(/\r?\n|\||;(?=\s*https?:)|,(?=\s*https?:)/)
    .map((s) => s.trim())
    .filter(Boolean);
}
export function imageUrls(value) {
  return [...new Set(list(value).map(safeUrl).filter(Boolean))].slice(0, 9);
}
export function normalizeRecord(raw, index = 0, source = 'sheet') {
  const rule = sourceRule(raw.id);
  if (rule)
    raw = { ...raw, region: rule[1] || raw.region, isofficial: rule[2] };
  const date = String(raw.date || raw.start_date || '').slice(0, 10),
    end = String(raw.end_date || '').slice(0, 10),
    name = String(raw.name || '').trim();
  if (!validDate(date)) throw new Error(`Row ${index + 1}: invalid date`);
  if (end && (!validDate(end) || end < date))
    throw new Error(`Row ${index + 1}: invalid end_date`);
  if (!name) throw new Error(`Row ${index + 1}: missing name`);
  const map = {
    thai: 'thailand',
    thailand: 'thailand',
    china: 'china',
    oversea: 'oversea',
    overseas: 'oversea',
    泰国: 'thailand',
    中国: 'china',
    海外: 'oversea',
    'south korea': 'oversea',
    'republic of korea': 'oversea',
    korea: 'oversea',
    kr: 'oversea',
    韩国: 'oversea',
    韓國: 'oversea',
    เกาหลีใต้: 'oversea',
    ...Object.fromEntries(['西班牙','spain','es','越南','vietnam','vn','菲律宾','菲律賓','philippines','ph','巴西','brazil','br','中国香港','中國香港','香港','hong kong','hk','中国澳门','中國澳門','澳门','澳門','macau','macao','mo','中国台湾','中國台灣','台湾','台灣','taiwan','tw','日本','japan','jp','新加坡','singapore','sg','马来西亚','馬來西亞','malaysia','my','印度尼西亚','印尼','indonesia','id','美国','美國','united states','usa','us','英国','英國','united kingdom','uk','澳大利亚','澳洲','australia','au','加拿大','canada','ca'].map(value => [value, 'oversea'])),
  };
  const region =
    map[
      String(raw.region || '')
        .trim()
        .toLowerCase()
    ];
  if (!region) throw new Error(`Row ${index + 1}: invalid region`);
  const cats = [
      'bl',
      'gl',
      'band',
      'singer',
      'group',
      'idol',
      'actor',
      'music',
      'other',
    ],
    categoryValue = String(raw.category || '').trim().toLowerCase(),
    categoryAlias = ({ 男女团: 'idol', goup: 'idol', 组合: 'group', ensemble: 'group' })[categoryValue] || categoryValue,
    category = cats.includes(categoryAlias)
      ? categoryAlias
      : 'other';
  return {
    id: `${source}:${String(raw.id || `${region}-${date}-${index}`)}`,
    event_id: raw.event_id
      ? String(raw.event_id).startsWith(source + ':')
        ? String(raw.event_id)
        : source + ':' + raw.event_id
      : '',
    task_type: String(raw.task_type || 'other'),
    is_closed: raw.is_closed === true,
    field_states: { date: ['tba', 'missing'].includes(raw.field_states?.date) ? raw.field_states.date : '' },
    closure_reason: ['sold_out', 'results_published', 'ended', 'event_ended', 'task_ended', 'event_cancelled'].includes(raw.closure_reason) ? raw.closure_reason : '',
    auto_close_at: typeof raw.auto_close_at === 'string' ? raw.auto_close_at : '',
    auto_close_reason: ['event_ended', 'task_ended'].includes(raw.auto_close_reason) ? raw.auto_close_reason : '',
    result_url: safeUrl(raw.result_url),
    artist_types: Array.isArray(raw.artist_types) ? raw.artist_types : [],
    artist_selections: Array.isArray(raw.artist_selections)
      ? raw.artist_selections
      : [],
    artist_count: Number.isFinite(raw.artist_count)
      ? raw.artist_count
      : undefined,
    artist_ids: Array.isArray(raw.artist_ids) ? raw.artist_ids : [],
    artist_names: Array.isArray(raw.artist_names) ? raw.artist_names : [],
    cast_group: raw.cast_group&&typeof raw.cast_group.title==='string'&&Array.isArray(raw.cast_group.artist_ids)?{title:raw.cast_group.title,series_id:raw.cast_group.series_id,artist_ids:raw.cast_group.artist_ids}:null,
    participation_condition: String(raw.participation_condition || ''),
    spectator_status: ['allowed','not_allowed'].includes(raw.spectator_status || raw.field_states?.spectator_status) ? (raw.spectator_status || raw.field_states.spectator_status) : '',
    participation_label: String(raw.participation_label || ''),
    participation_rules: String(raw.participation_rules || ''),
    rich_text: {
      description: normalizeRichText(raw.rich_text?.description),
      note: normalizeRichText(raw.rich_text?.note),
    },
    user_task: raw.user_task && typeof raw.user_task === 'object' ? raw.user_task : null,
    action_url: safeUrl(raw.action_url),
    steps: String(raw.steps || ''),
    event_status: String(raw.event_status || raw.status || ''),
    cancelled_at: raw.cancelled_at || null,
    pending_verification: raw.pending_verification === true,
    pending_fields: Array.isArray(raw.pending_fields) ? raw.pending_fields : [],
    roll_call: raw.roll_call === true,
    recurring_daily: raw.recurring_daily === true,
    prefer_activity_name: raw.prefer_activity_name === true,
    event_title: String(raw.event_title || raw.activity || raw.title || ''),
    postponed_to_date: String(raw.postponed_to_date || ''),
    original_date: String(raw.original_date || ''),
    parent_event: raw.parent_event?.id ? {id:source+':'+raw.parent_event.id,title:raw.parent_event.title||''} : null,
    related_event_id: raw.related_event_id
      ? source + ':' + raw.related_event_id
      : '',
    updated_at: String(raw.updated_at || ''),
    kind: raw.kind === 'task' ? 'task' : 'event',
    name,
    region,
    category,
    date,
    end_date: end,
    activity: String(raw.activity || raw.title || ''),
    activity_type: String(raw.activity_type || 'other'),
    time: String(raw.time || raw.start_time || ''),
    end_time: String(raw.end_time || ''),
    time_status: ['private', 'tba', 'all_day'].includes(raw.time_status)
      ? raw.time_status
      : '',
    venue: String(raw.venue || ''),
    city: String(raw.city || ''),
    type: String(raw.type || ''),
    company: String(raw.company || ''),
    note: String(raw.note || raw.description || ''),
    contact: String(raw.contact || raw.contact_info || ''),
    contact_method: String(raw.contact_method || ''),
    link: safeUrl(raw.link || raw.ticket_url),
    images: imageUrls(
      raw.images || raw.image_url || raw.picture_url || raw.picture_urls,
    ),
    isofficial:
      raw.isofficial === true ||
      raw.isofficial === 1 ||
      String(raw.isofficial).toLowerCase() === 'true',
  };
}

// Keep malformed rows visible to diagnostics without discarding valid schedules.
export function normalizeFeedRecords(rows, source = 'supabase') {
  if (!Array.isArray(rows)) throw new Error('Invalid feed records');
  const records = [], issues = [];
  rows.forEach((row, index) => {
    try { records.push(normalizeRecord(row, index, source)); }
    catch (error) { issues.push({ id: String(row?.id || ''), row: index + 1, message: error.message }); }
  });
  if (rows.length && !records.length) {
    const error = new Error(issues.map(issue => issue.message).join('; '));
    error.name = 'FeedDataError';
    throw error;
  }
  return { records, issues };
}
