import {eventSearchScore} from '../utils/eventSearch.js';
import {ticketEventIds} from '../utils/ticketPriority.js';
import {matchesScheduleRegion} from '../utils/scheduleRegion.js';
import { matchesArtistTypes, normalizeSearch } from '../utils/artistFilters';
import { compareDisplayOrder } from '../utils/displayOrder';
import { activityCategory } from '../utils/activityTypes';
import { call, useSupabaseFeed, demoMode } from '../api/supabase';
import { normalizeRecord, normalizeFeedRecords } from '../utils/records';
import { eventDisplayName, eventArtistDisplayName, prefersActivityTitle } from '../utils/cpDisplayName';
import { useAccountStore } from './account';
import { dateKey } from '../utils/dates';
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { feedWindow, createFeedPageLoader } from '../utils/feedWindow';
import { createFeedSync } from '../utils/feedSync';
import { endpoint, fetchRecords } from '../api/appsScriptService';
import { demoRecords } from '../data/demo';
import { useViewStore } from './view';
import { occursOn, intersectsMonth } from '../utils/dates';
import { sourceRule } from '../utils/sources';
import { companyOptions, matchesCompany } from '../utils/companyFilter';
import { isPendingItem } from '../utils/taskCompletion';
export const useEventsStore = defineStore('events', () => {
  const dramaPreviewEvents = ref([]);
  const artistCatalog = ref([]),
    typeCatalog = ref([]),
    conditionCatalog = ref([]),
    announcements = ref([]),
    personalError = ref(''),
    updates = ref([]);
  let previousVersions = {};
  try {
    previousVersions = JSON.parse(
      localStorage.getItem('chob-seen-versions') || '{}',
    );
  } catch {}
  const sourceKey = useSupabaseFeed ? 'supabase' : endpoint;
  const records = ref([]),
    status = ref('idle'),
    error = ref(''),
    updatedAt = ref(''),
    preview = ref(false),
    favorites = ref([]),
    myItems = ref([]),
    favoriteArtists = ref([]),
    completionNow = ref(Date.now());
  function refreshCompletionClock() { completionNow.value = Date.now(); }
  function isPending(record) { return isPendingItem(record, records.value, completionNow.value); }
  for (const [key, target] of [
    ['chob-my-items', myItems],
    ['chob-favorite-artists', favoriteArtists],
  ]) {
    try {
      const values = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(values))
        target.value = values.filter((v) => typeof v === 'string');
    } catch {}
  }
  try {
    const f = JSON.parse(localStorage.getItem('chob-favorites-v2') || '[]');
    if (Array.isArray(f))
      favorites.value = f.filter((x) => typeof x === 'string');
  } catch {}
  const view = useViewStore(),
    inRegion = computed(() =>
      (import.meta.env.DEV ? [...records.value,...dramaPreviewEvents.value] : records.value).filter((r) => matchesScheduleRegion(r,view.scheduleRegion)),
    );
  const companies = computed(() => companyOptions(inRegion.value, artistCatalog.value));
  const filtered = computed(() =>
    inRegion.value.filter((r) => {
      const q = normalizeSearch(view.query);
      return (
        matchesCompany(r, artistCatalog.value, view.companies) &&
        matchesArtistTypes(r, artistCatalog.value, view.categories) &&
        (!view.activityTypes.length ||
          view.activityTypes.includes(
            activityCategory(
              r.activity_type !== 'other' ? r.activity_type : r.type,
            ),
          )) &&
        (!view.onlyFavorites ||
          favorites.value.includes(r.id) ||
          r.artist_ids?.some((id) => favoriteArtists.value.includes(id)) ||
          artistCatalog.value.some(
            (a) =>
              a.member_ids?.length &&
              favoriteArtists.value.includes(a.id) &&
              a.member_ids.every((id) => r.artist_ids?.includes(id)),
          ) ||
          favoriteArtists.value.includes('name:' + r.name)) &&
        (!q || eventSearchScore(r,artistCatalog.value,q)>=0)
      );
    }),
  );
  const ticketIds = computed(()=>ticketEventIds(records.value));
  const orderEvents=(a,b)=>(view.query.trim()?eventSearchScore(a,artistCatalog.value,view.query)-eventSearchScore(b,artistCatalog.value,view.query):0)||compareDisplayOrder(a,b,ticketIds.value);
  const events = computed(() =>
      filtered.value.filter((r) => r.kind === 'event').sort(orderEvents),
    ),
    tasks = computed(() => filtered.value.filter((r) => r.kind === 'task' && isPending(r)));
  const monthEvents = computed(() =>
    events.value.filter((r) => intersectsMonth(r, view.month)),
  );
  function onDate(day, kind = 'event') {
    return (kind === 'task' ? tasks.value : events.value)
      .filter((r) => occursOn(r, day))
      .sort(orderEvents);
  }
  async function toggleFavorite(id) {
    const before = [...favorites.value];
    personalError.value = '';
    favorites.value = favorites.value.includes(id)
      ? favorites.value.filter((x) => x !== id)
      : [...favorites.value, id];
    try {
      await useAccountStore().save();
    } catch (e) {
      favorites.value = before;
      personalError.value = e.message;
      return;
    }
    try {
      if (!useAccountStore().user)
        localStorage.setItem(
          'chob-favorites-v2',
          JSON.stringify(favorites.value),
        );
    } catch {}
  }
  async function toggleMyItem(id) {
    const before = [...myItems.value];
    personalError.value = '';
    if (!records.value.some((r) => r.id === id)) return;
    myItems.value = myItems.value.includes(id)
      ? myItems.value.filter((x) => x !== id)
      : [...myItems.value, id];
    try {
      await useAccountStore().save();
    } catch (e) {
      myItems.value = before;
      personalError.value = e.message;
      return;
    }
    try {
      if (!useAccountStore().user)
        localStorage.setItem('chob-my-items', JSON.stringify(myItems.value));
    } catch {}
  }
  async function toggleArtist(id) {
    const before = [...favoriteArtists.value];
    personalError.value = '';
    favoriteArtists.value = favoriteArtists.value.includes(id)
      ? favoriteArtists.value.filter((x) => x !== id)
      : [...favoriteArtists.value, id];
    try {
      await useAccountStore().save();
    } catch (e) {
      favoriteArtists.value = before;
      personalError.value = e.message;
      return;
    }
    try {
      if (!useAccountStore().user)
        localStorage.setItem(
          'chob-favorite-artists',
          JSON.stringify(favoriteArtists.value),
        );
    } catch {}
  }
  function showDemo() {
    syncManager.cancel();
    retryAt.value = 0;
    syncMessageKey.value = '';
    records.value = demoRecords();
    artistCatalog.value = [
      {
        id: 'demo-a',
        name: '演示艺人 A',
        company: '演示公司',
        categories: ['演员'],
      },
      {
        id: 'demo-b',
        name: '演示艺人 B',
        company: '演示公司',
        categories: ['演员', '歌手'],
      },
    ];
    artistCatalog.value.push(
      {
        id: 'cp:demo-pair',
        name: '演示 CP',
        categories: ['CP'],
        member_ids: ['demo-a', 'demo-b'],
      },
      {
        id: 'demo-group',
        name: '演示组合',
        categories: ['group'],
        group_kind: 'group',
        group_member_ids: ['demo-a', 'demo-b'],
      },
      {
        id: 'demo-band',
        name: '演示乐队',
        categories: ['band'],
        group_kind: 'band',
      },
    );
    announcements.value = [
      {
        id: 'demo-notice',
        title: '演示消息 · 活动延期',
        body: '原定今日的演示活动延期至七天后。可点击原日期和新日期，查看关联说明。本条消息仅供样式预览。',
        source_url: 'https://example.com/',
        event_id: null,
      },
    ];
    conditionCatalog.value = [
      { code: 'unrestricted', name: '无限制' },
      { code: 'ticket', name: '购票' },
      { code: 'shopping', name: '购物名额' },
      { code: 'top_spender_lucky_fans', name: 'Top Spender/Lucky Fans' },
      { code: 'registration', name: '填报' },
    ];
    myItems.value = records.value
      .filter((r) => r.kind === 'event' && r.date === dateKey(new Date()))
      .filter((r, i) => i % 4 === 3)
      .map((r) => r.id);
    updates.value = records.value
      .filter((r) => r.kind === 'event' && r.roll_call)
      .map((r) => r.id);
    preview.value = true;
    status.value = 'demo';
    error.value = '';
    view.resetFilters();
    view.today();
  }
  const retryAt = ref(0), syncMessageKey = ref('');
  const pageLoader = createFeedPageLoader(call);
  const catalogError=ref('');
  const dataIssues=ref([]);
  function mergeArtists(artists){const all=new Map(artistCatalog.value.map(a=>[a.id,a]));for(const a of artists||[])all.set(a.id,a);artistCatalog.value=[...all.values()]}
  async function searchArtists(query){
    if(demoMode||!useSupabaseFeed||query.trim().length<2)return;
    catalogError.value='';
    try{const feed=await call('chob_public_feed',{artist_query:query.trim()});mergeArtists(feed.artists)}catch(e){catalogError.value=e.message}
  }
  async function ensureRecords(ids){
    if(demoMode||!useSupabaseFeed)return;
    const valid=[...new Set(ids.filter(id=>typeof id==='string'&&id.startsWith('supabase:')).map(id=>id.slice(9)))];
    for(let i=0;i<valid.length;i+=20){const feed=await call('chob_public_feed',{ids:valid.slice(i,i+20)});mergeArtists(feed.artists);const incoming=feed.records.map((r,index)=>{const e=normalizeRecord(r,index,'supabase');return {...e,attendee_names:eventArtistDisplayName(e,artistCatalog.value),prefer_activity_name:prefersActivityTitle(e,artistCatalog.value),name:eventDisplayName(e,artistCatalog.value)}});const all=new Map(records.value.map(r=>[r.id,r]));for(const r of incoming)all.set(r.id,r);records.value=[...all.values()]}
  }
  async function ensureArtists(ids){
    if(demoMode||!useSupabaseFeed)return;
    const valid=ids.filter(id=>typeof id==='string'&&/^(cp:)?[0-9a-f-]{36}$/i.test(id));
    for(let i=0;i<valid.length;i+=20){const feed=await call('chob_public_feed',{artist_ids:valid.slice(i,i+20)});mergeArtists(feed.artists)}
  }
  function applyFeed(feed, { args } = {}) {
    if (JSON.stringify(args) !== JSON.stringify(feedWindow(view.month))) return;
    error.value = '';
    retryAt.value = 0;
    syncMessageKey.value = '';
    let incoming;
    if (useSupabaseFeed) {
      const normalized = normalizeFeedRecords(feed.records);
      incoming = normalized.records;
      dataIssues.value = normalized.issues;
      mergeArtists(feed.artists);
      incoming = incoming.map(event => ({
        ...event,
        attendee_names: eventArtistDisplayName(event, feed.artists),
        prefer_activity_name: prefersActivityTitle(event, feed.artists),
        name: eventDisplayName(event, feed.artists),
      }));
      typeCatalog.value = feed.types;
      conditionCatalog.value = (feed.conditions || []).map(condition => condition.code === 'qualified_only' ? {...condition,name:'仅限获得资格者'} : condition);
      announcements.value = feed.announcements;
    } else incoming = feed.records;
    const baseline = Object.keys(previousVersions).length > 0;
    const existing=new Map(records.value.map(r=>[r.id,r]));
    incoming=incoming.map(r=>({...existing.get(r.id),...r}));
    updates.value = incoming
      .filter(
        (r) =>
          r.kind === 'event' &&
          (r.end_date || r.date) >= dateKey(new Date()) &&
          baseline &&
          previousVersions[r.id] !== version(r),
      )
      .map((r) => r.id);
    const saved=new Set([...favorites.value,...myItems.value]);
    const fresh=new Set(incoming.map(r=>r.id));
    records.value = [...incoming,...records.value.filter(r=>saved.has(r.id)&&!fresh.has(r.id))];
    for (const r of incoming)
      if (!updates.value.includes(r.id)) previousVersions[r.id] = version(r);
    persistSeen();
    preview.value = false;
    updatedAt.value = new Date().toISOString();
    status.value = 'synced';
    try {
      localStorage.setItem(
        'chob-cache-v4',
        JSON.stringify({
          endpoint: sourceKey,
          window:JSON.stringify(args),
          records: records.value,
          updatedAt: updatedAt.value,
        }),
      );
    } catch {}
  }
  const syncManager = createFeedSync({
    load: (window, signal) => useSupabaseFeed
      ? pageLoader.load(window, signal)
      : fetchRecords(signal).then(records => ({ records })),
    onStart() {
      status.value = 'loading';
      error.value = '';
      retryAt.value = 0;
      syncMessageKey.value = '';
    },
    onSuccess: applyFeed,
    onError(e) {
      retryAt.value = e.status === 429 ? Number(e.retryAt) || Date.now() + 60000 : 0;
      syncMessageKey.value = e.name === 'FeedDataError' ? 'syncDataError' : e.status === 429 ? 'syncCooldown'
        : ['TimeoutError', 'AbortError'].includes(e.name) ? 'syncTimeout' : 'syncUnavailable';
      error.value = String(e.message || '读取失败。');
      status.value = preview.value ? 'demo-error' : records.value.length ? 'stale' : 'error';
    },
  });
  function sync(options = {}) {
    if (demoMode) { showDemo(); return; }
    if (!sourceKey) {
      if (!preview.value) status.value = 'unconfigured';
      return;
    }
    return syncManager.sync(feedWindow(view.month), options);
  }
  function cancelSync() { syncManager.cancel(); }
  function version(r) {
    return (
      r.updated_at ||
      JSON.stringify([
        r.name,
        r.activity,
        r.date,
        r.time,
        r.venue,
        r.city,
        r.note,
        r.images,
        r.event_status,
      ])
    );
  }
  function persistSeen() {
    try {
      localStorage.setItem(
        'chob-seen-versions',
        JSON.stringify(previousVersions),
      );
    } catch {}
  }
  function markDateRead(day) {
    for (const r of onDate(day)) {
      previousVersions[r.id] = version(r);
      updates.value = updates.value.filter((id) => id !== r.id);
    }
    persistSeen();
  }
  function initialize() {
    if (demoMode) {
      showDemo();
      return;
    }
    if (sourceKey)
      try {
        const c = JSON.parse(localStorage.getItem('chob-cache-v4') || 'null');
        if (
          c?.endpoint === sourceKey &&
          c.window===JSON.stringify(feedWindow(view.month))&&
          Array.isArray(c.records) &&
          c.records.every(
            (r) =>
              r &&
              typeof r.id === 'string' &&
              typeof r.date === 'string' &&
              typeof r.name === 'string',
          )
        ) {
          records.value = c.records.map((record) => {
            const rule = sourceRule(record.id);
            return rule
              ? {
                  ...record,
                  region: rule[1] || record.region,
                  isofficial: rule[2],
                }
              : record;
          });
          updatedAt.value = c.updatedAt;
          status.value = 'stale';
        }
      } catch {}
    sync();
  }
  return {
    dramaPreviewEvents,
    completionNow, refreshCompletionClock, isPending,
    searchArtists,ensureRecords,ensureArtists,catalogError,
    retryAt, syncMessageKey, cancelSync, dataIssues,
    artistCatalog,
    typeCatalog,
    conditionCatalog,
    announcements,
    personalError,
    updates,
    markDateRead,
    records,
    status,
    error,
    updatedAt,
    preview,
    favorites,
    myItems,
    favoriteArtists,
    toggleMyItem,
    toggleArtist,
    companies,
    filtered,
    events,
    tasks,
    monthEvents,
    onDate,
    toggleFavorite,
    showDemo,
    sync,
    initialize,
  };
});

