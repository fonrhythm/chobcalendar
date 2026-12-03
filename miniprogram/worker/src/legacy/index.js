var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/auth.js
var __defProp2 = Object.defineProperty;
var __name2 = /* @__PURE__ */ __name((target, value) => __defProp2(target, "name", { value, configurable: true }), "__name");
var json = /* @__PURE__ */ __name2((data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } }), "json");
var authErrorCodes = /* @__PURE__ */ new Set(["unexpected_failure", "validation_failed", "email_address_invalid", "signup_disabled", "user_already_exists", "invalid_credentials", "email_not_confirmed", "bad_jwt", "over_request_rate_limit", "over_email_send_rate_limit", "user_not_found"]);
var internalErrors = /* @__PURE__ */ new Set(["Upstream request failed", "Missing identity email", "Identity mismatch", "Identity binding conflict", "Invalid session claims"]);
function safeUpstreamError(data) {
  const code = data?.code ?? data?.error_code;
  if (typeof code === "string" && (/^(PGRST[0-9]{3}|[0-9]{5})$/.test(code) || authErrorCodes.has(code))) return { error_code: code };
  if (Number.isSafeInteger(data?.errcode) && data.errcode !== 0) return { wechat_errcode: data.errcode };
  return {};
}
__name(safeUpstreamError, "safeUpstreamError");
__name2(safeUpstreamError, "safeUpstreamError");
async function remote(url, init, diagnostic) {
  let status;
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(15e3) });
    status = r.status;
    const data = r.ok && status === 204 ? null : await r.json();
    diagnostic?.({ event: "upstream_response", http_status: status, ...safeUpstreamError(data) });
    if (!r.ok) throw Error("Upstream request failed");
    return data;
  } catch (error) {
    diagnostic?.({ event: "upstream_failed", ...status === void 0 ? {} : { http_status: status }, error: internalErrors.has(error?.message) ? error.message : error?.name === "TimeoutError" ? "timeout" : error?.name === "SyntaxError" ? "invalid_json" : "upstream_exception" });
    throw error;
  }
}
__name(remote, "remote");
__name2(remote, "remote");
async function identityEmail(env, openid) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(env.IDENTITY_HMAC_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(env.WECHAT_APP_ID + ":" + openid));
  return "wx-" + Array.from(new Uint8Array(signature)).map((b) => b.toString(16).padStart(2, "0")).join("") + "@wechat.chob.invalid";
}
__name(identityEmail, "identityEmail");
__name2(identityEmail, "identityEmail");
var index_default = { async fetch(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/health") return json({ ok: true });
  if (!["/login", "/bind"].includes(url.pathname) || request.method !== "POST") return json({ error: "Not found" }, 404);
  if (!env.WECHAT_APP_ID || !env.WECHAT_APP_SECRET || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.IDENTITY_HMAC_SECRET) return json({ error: "\u767B\u5F55\u670D\u52A1\u5C1A\u672A\u914D\u7F6E" }, 503);
  const diagnosticId = url.pathname === "/login" ? crypto.randomUUID() : null;
  let stage = "request_validation";
  const log = /* @__PURE__ */ __name2((details) => {
    if (diagnosticId) console.log(JSON.stringify({ scope: "wechat_login", diagnostic_id: diagnosticId, stage, ...details }));
  }, "log");
  const begin = /* @__PURE__ */ __name2((name) => {
    stage = name;
    log({ event: "step_started" });
  }, "begin");
  const upstream = /* @__PURE__ */ __name2((name, target, init) => {
    begin(name);
    return remote(target, init, log);
  }, "upstream");
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (!env.LOGIN_LIMITER) return json({ error: "Login rate limiter unavailable" }, 503);
  if (!(await env.LOGIN_LIMITER.limit({ key: ip })).success) return json({ error: "\u8BF7\u6C42\u8FC7\u4E8E\u9891\u7E41\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5" }, 429);
  try {
    if (Number(request.headers.get("content-length")) > 2048) return json({ error: "Request too large" }, 413);
    const raw = await request.text();
    if (raw.length > 2048) return json({ error: "Request too large" }, 413);
    const { code, link_code } = JSON.parse(raw);
    if (url.pathname === "/bind" && (typeof link_code !== "string" || !/^[0-9a-f]{64}$/.test(link_code))) return json({ error: "\u7ED1\u5B9A\u7801\u683C\u5F0F\u65E0\u6548" }, 400);
    if (typeof code !== "string" || !code || code.length > 512) return json({ error: "Invalid login code" }, 400);
    const wxurl = new URL("https://api.weixin.qq.com/sns/jscode2session");
    wxurl.search = new URLSearchParams({ appid: env.WECHAT_APP_ID, secret: env.WECHAT_APP_SECRET, js_code: code, grant_type: "authorization_code" });
    const wechat = await upstream("code2Session", wxurl);
    if (wechat.errcode || !wechat.openid) {
      log({ event: "step_rejected", ...safeUpstreamError(wechat), error: "wechat_identity_unavailable" });
      return json({ error: "\u5FAE\u4FE1\u767B\u5F55\u51ED\u8BC1\u5931\u6548\uFF0C\u8BF7\u91CD\u8BD5" }, 401);
    }
    ;
    const headers = { "content-type": "application/json", apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY };
    const rpc = /* @__PURE__ */ __name2((args2) => upstream(args2.linked_user ? "supabase_identity_map" : "supabase_identity_query", env.SUPABASE_URL + "/rest/v1/rpc/chob_wechat_identity", { method: "POST", headers, body: JSON.stringify(args2) }), "rpc");
    const args = { app_id: env.WECHAT_APP_ID, open_id: wechat.openid };
    let uid, email;
    if (url.pathname === "/bind") {
      try {
        uid = await remote(env.SUPABASE_URL + "/rest/v1/rpc/chob_wechat_bind", { method: "POST", headers, body: JSON.stringify({ ...args, link_code }) });
        if (!uid) throw Error("Missing verified binding");
      } catch {
        return json({ error: "\u7ED1\u5B9A\u7801\u5931\u6548\u6216\u8D26\u53F7\u7ED1\u5B9A\u51B2\u7A81\uFF0C\u8BF7\u5728 Web \u91CD\u65B0\u751F\u6210\uFF1B\u5DF2\u7ED1\u5B9A\u5176\u4ED6\u8D26\u53F7\u7684\u5FAE\u4FE1\u4E0D\u80FD\u81EA\u52A8\u5408\u5E76" }, 409);
      }
    } else uid = await rpc(args);
    if (uid) {
      const user = await upstream("supabase_user_query", env.SUPABASE_URL + "/auth/v1/admin/users/" + uid, { headers });
      email = user.email;
      if (!email) throw Error("Missing identity email");
    } else {
      begin("identity_email");
      email = await identityEmail(env, wechat.openid);
      log({ event: "step_completed" });
    }
    ;
    const link = await upstream("supabase_session_generate", env.SUPABASE_URL + "/auth/v1/admin/generate_link", { method: "POST", headers, body: JSON.stringify({ type: "magiclink", email }) });
    const session = await upstream("supabase_session_verify", env.SUPABASE_URL + "/auth/v1/verify", { method: "POST", headers, body: JSON.stringify({ token_hash: link.hashed_token, type: link.verification_type }) });
    begin("session_identity_validation");
    if (uid && session.user?.id !== uid) throw Error("Identity mismatch");
    if (!uid) {
      uid = await rpc({ ...args, linked_user: session.user.id });
      if (uid !== session.user.id) throw Error("Identity binding conflict");
    }
    begin("session_claims_validation");
    const claims = JSON.parse(atob(session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (claims.sub !== session.user.id || !claims.session_id) throw Error("Invalid session claims");
    await upstream("supabase_session_register", env.SUPABASE_URL + "/rest/v1/rpc/chob_wechat_register_session", { method: "POST", headers, body: JSON.stringify({ ...args, session_id: claims.session_id, linked_user: session.user.id }) });
    log({ event: "login_completed" });
    return json({ access_token: session.access_token, refresh_token: session.refresh_token, expires_in: session.expires_in, expires_at: session.expires_at, user: { id: session.user.id } });
  } catch (error) {
    log({ event: "login_failed", error: internalErrors.has(error?.message) ? error.message : "login_exception" });
    return json({ error: "\u767B\u5F55\u6682\u65F6\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5" }, 502);
  }
} };

// src/region.js
function feedRegion(value) {
  const map = {
    thai: "thailand",
    thailand: "thailand",
    china: "china",
    oversea: "oversea",
    overseas: "oversea",
    \u6CF0\u56FD: "thailand",
    \u4E2D\u56FD: "china",
    \u6D77\u5916: "oversea",
    "south korea": "oversea",
    "republic of korea": "oversea",
    korea: "oversea",
    kr: "oversea",
    \u97E9\u56FD: "oversea",
    \u97D3\u570B: "oversea",
    \u0E40\u0E01\u0E32\u0E2B\u0E25\u0E35\u0E43\u0E15\u0E49: "oversea",
    ...Object.fromEntries(["\u897F\u73ED\u7259", "spain", "es", "\u8D8A\u5357", "vietnam", "vn", "\u83F2\u5F8B\u5BBE", "\u83F2\u5F8B\u8CD3", "philippines", "ph", "\u5DF4\u897F", "brazil", "br", "\u4E2D\u56FD\u9999\u6E2F", "\u4E2D\u570B\u9999\u6E2F", "\u9999\u6E2F", "hong kong", "hk", "\u4E2D\u56FD\u6FB3\u95E8", "\u4E2D\u570B\u6FB3\u9580", "\u6FB3\u95E8", "\u6FB3\u9580", "macau", "macao", "mo", "\u4E2D\u56FD\u53F0\u6E7E", "\u4E2D\u570B\u53F0\u7063", "\u53F0\u6E7E", "\u53F0\u7063", "taiwan", "tw", "\u65E5\u672C", "japan", "jp", "\u65B0\u52A0\u5761", "singapore", "sg", "\u9A6C\u6765\u897F\u4E9A", "\u99AC\u4F86\u897F\u4E9E", "malaysia", "my", "\u5370\u5EA6\u5C3C\u897F\u4E9A", "\u5370\u5C3C", "indonesia", "id", "\u7F8E\u56FD", "\u7F8E\u570B", "united states", "usa", "us", "\u82F1\u56FD", "\u82F1\u570B", "united kingdom", "uk", "\u6FB3\u5927\u5229\u4E9A", "\u6FB3\u6D32", "australia", "au", "\u52A0\u62FF\u5927", "canada", "ca"].map((value2) => [value2, "oversea"]))
  };
  const region = map[String(value || "").trim().toLowerCase()];
  return region || value;
}
__name(feedRegion, "feedRegion");

// src/feedQuery.js
var DAY = 864e5;
function date(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const n = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === value ? n : null;
}
__name(date, "date");
function parseQuery(args, now = /* @__PURE__ */ new Date()) {
  if (!args || typeof args !== "object" || Array.isArray(args)) throw Error("Invalid parameters");
  const keys = Object.keys(args);
  if ("artist_ids" in args) {
    if (keys.length !== 1 || !Array.isArray(args.artist_ids) || !args.artist_ids.length || args.artist_ids.length > 20 || args.artist_ids.some((id) => typeof id !== "string" || !/^(cp:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) throw Error("Invalid artist identifiers");
    return { mode: "artist_ids", ids: args.artist_ids };
  }
  if ("artist_query" in args) {
    if (keys.length !== 1 || typeof args.artist_query !== "string") throw Error("Invalid artist search");
    const q = args.artist_query.normalize("NFKC").trim().toLowerCase();
    if ([...q].length < 2 || q.length > 60) throw Error("\u8BF7\u8F93\u5165\u81F3\u5C11\u4E24\u4E2A\u5B57\u7B26\u641C\u7D22\u827A\u4EBA\u3002");
    return { mode: "artists", q };
  }
  if ("ids" in args) {
    if (keys.length !== 1 || !Array.isArray(args.ids) || !args.ids.length || args.ids.length > 20 || args.ids.some((id) => typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) throw Error("Invalid event identifiers");
    return { mode: "ids", ids: [...new Set(args.ids)] };
  }
  if (keys.some((k) => !["start", "end", "page"].includes(k))) throw Error("Invalid parameters");
  const m = new Date(now.getTime() + 8 * 36e5).toISOString().slice(0, 7);
  const start = args.start ?? m + "-01", end = args.end ?? new Date(Date.parse(m + "-01T00:00:00Z") + 31 * DAY).toISOString().slice(0, 10);
  const a = date(start), b = date(end), page = args.page ?? 0;
  if (a === null || b === null || b < a || b - a > 61 * DAY || !Number.isSafeInteger(page) || page < 0 || page > 19) throw Error("\u5355\u6B21\u67E5\u8BE2\u6700\u591A 62 \u5929\uFF0C\u8BF7\u7F29\u5C0F\u65E5\u671F\u8303\u56F4\u3002");
  return { mode: "range", start, end, page };
}
__name(parseQuery, "parseQuery");
var summaryKeys = "id parent_event rich_text field_states city date kind link name note time type venue images region company activity category end_date roll_call user_task artist_ids isofficial updated_at event_title artist_count artist_names artist_types event_status activity_type original_date pending_fields recurring_daily related_event_id artist_selections postponed_to_date participation_label participation_rules prefer_activity_name participation_condition steps end_time event_id is_closed closure_reason auto_close_at auto_close_reason task_type action_url result_url".split(" ");
var artistKeys = "id name en_name company categories group_kind group_member_ids member_ids aliases".split(" ");
var pick = /* @__PURE__ */ __name((row, keys) => Object.fromEntries(keys.filter((k) => k in row).map((k) => [k, row[k]])), "pick");
function linkedArtists(feed, rows) {
  const ids = new Set(rows.flatMap((r) => [...r.artist_ids || [], ...r.artist_selections || []]));
  const selected = feed.artists.filter((a) => ids.has(a.id) || (a.member_ids || a.group_member_ids || []).length && (a.member_ids || a.group_member_ids).every((id) => ids.has(id)));
  const memberIds = new Set(selected.flatMap((a) => a.member_ids || a.group_member_ids || []));
  return feed.artists.filter((a) => selected.includes(a) || memberIds.has(a.id)).map((a) => pick(a, artistKeys));
}
__name(linkedArtists, "linkedArtists");
function projectFeed(feed, q) {
  const metadata = { types: feed.types || [], conditions: feed.conditions || [] };
  if (q.mode === "artists" || q.mode === "artist_ids") {
    const matches = q.mode === "artist_ids" ? feed.artists.filter((a) => q.ids.includes(a.id)) : feed.artists.filter((a) => [a.name, a.en_name, ...Array.isArray(a.aliases) ? a.aliases : []].some((v) => String(v || "").normalize("NFKC").toLowerCase().includes(q.q))).slice(0, 40);
    const members = new Set(matches.flatMap((a) => a.member_ids || a.group_member_ids || []));
    return { ...metadata, records: [], announcements: [], artists: feed.artists.filter((a) => matches.includes(a) || members.has(a.id)).map((a) => pick(a, artistKeys)), search: q.q };
  }
  let rows, hasMore = false;
  if (q.mode === "ids") {
    const ids = new Set(q.ids);
    rows = feed.records.filter((r) => ids.has(r.id) || r.kind === "task" && ids.has(r.event_id));
    if (rows.length > 150) throw Error("\u6D3B\u52A8\u4E8B\u9879\u8FC7\u591A\uFF0C\u8BF7\u4E00\u6B21\u67E5\u8BE2\u66F4\u5C11\u7684\u6D3B\u52A8\u3002");
  } else {
    rows = feed.records.filter((r) => {
      if (!r.date) return true;
      const end = r.end_date || (r.kind === "task" && r.task_type === "ticketing" && !r.is_closed ? "9999-12-31" : r.date);
      return r.date <= q.end && end >= q.start;
    }).sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")) || a.id.localeCompare(b.id));
    hasMore = rows.length > (q.page + 1) * 150;
    rows = rows.slice(q.page * 150, (q.page + 1) * 150);
  }
  const keys = q.mode === "ids" ? [...summaryKeys, "sources", "changes", "field_states", "venue_entity", "parent_event", "companies", "last_verified_at"] : summaryKeys;
  const recordIds = new Set(rows.flatMap((r) => [r.id, r.event_id]));
  return { ...metadata, records: rows.map((r) => pick({ ...r, region: feedRegion(r.region) }, keys)), artists: linkedArtists(feed, rows), announcements: (feed.announcements || []).filter((a) => !a.event_id || recordIds.has(a.event_id)).slice(0, 20), ...q.mode === "range" ? { window: { start: q.start, end: q.end }, next_page: hasMore ? q.page + 1 : null } : {} };
}
__name(projectFeed, "projectFeed");

// src/clientIp.js
function normalizeClientIp(value) {
  if (typeof value !== "string" || !value.length || value.length > 45 || !/^[0-9a-fA-F:.]+$/.test(value)) return "";
  if (!value.includes(":")) {
    const parts = value.split(".");
    return parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255) ? parts.map(Number).join(".") : "";
  }
  try {
    const host = new URL("http://[" + value + "]/").hostname;
    return host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : "";
  } catch {
    return "";
  }
}
__name(normalizeClientIp, "normalizeClientIp");

// src/feed.js
var feed_default = {
  async fetch(request, env, _ctx, trustedClientIp) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((x) => x.trim()).filter(Boolean);
    const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Vary": "Origin" };
    if (origin && allowed.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
    const reply2 = /* @__PURE__ */ __name((body, status, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...headers, ...extra } }), "reply");
    if (url.pathname !== "/feed" || url.search) return reply2({ error: "Not found" }, 404);
    if (!allowed.length) return reply2({ error: "Feed temporarily unavailable" }, 503);
    if (origin && !allowed.includes(origin)) return reply2({ error: "Origin not allowed" }, 403);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600" } });
    if (request.method !== "POST") return reply2({ error: "Method not allowed" }, 405, { Allow: "POST" });
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.FEED_LIMITER || !allowed.length) return reply2({ error: "Feed temporarily unavailable" }, 503);
    const ip = normalizeClientIp(trustedClientIp === void 0 ? request.headers.get("CF-Connecting-IP") : trustedClientIp);
    if (!ip) return reply2({ error: "Feed temporarily unavailable" }, 503);
    try {
      const result = await env.FEED_LIMITER.limit({ key: "feed:" + ip });
      if (!result.success) return reply2({ error: "\u8BF7\u6C42\u8FC7\u4E8E\u9891\u7E41\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5\u3002" }, 429, { "Retry-After": "60" });
    } catch {
      return reply2({ error: "Feed temporarily unavailable" }, 503);
    }
    let args = {};
    if (request.body) {
      const reader = request.body.getReader();
      let bytes = 0, chunks = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 2048) {
          await reader.cancel();
          return reply2({ error: "Request too large" }, 413);
        }
        chunks.push(value);
      }
      try {
        const body = new Uint8Array(bytes);
        let offset = 0;
        for (const chunk of chunks) {
          body.set(chunk, offset);
          offset += chunk.length;
        }
        const raw = new TextDecoder().decode(body);
        args = raw ? JSON.parse(raw) : {};
      } catch {
        return reply2({ error: "Invalid JSON" }, 400);
      }
    }
    let query;
    try {
      query = parseQuery(args);
    } catch (error) {
      return reply2({ error: error.message }, 400);
    }
    try {
      const cache = typeof caches !== "undefined" ? caches.default : null;
      const cacheUrl = new URL("/__public_feed_cache_v1", request.url);
      cacheUrl.searchParams.set("project", env.SUPABASE_URL);
      const cacheKey = new Request(cacheUrl, { method: "GET" });
      if (cache) {
        try {
          const hit = await cache.match(cacheKey);
          if (hit) return reply2(projectFeed(await hit.json(), query), 200);
        } catch {
        }
      }
      const upstream = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/rpc/chob_public_feed", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY },
        body: "{}",
        signal: AbortSignal.timeout(15e3),
        redirect: "manual"
      });
      if (!upstream.ok) {
        let code;
        try {
          const error = await upstream.json();
          if (/^(PGRST[0-9]{3}|[0-9]{5})$/.test(error.code || "")) code = error.code;
        } catch {
        }
        console.log(JSON.stringify({ scope: "public_feed", event: "upstream_failed", status: upstream.status, ...code ? { code } : {} }));
        return reply2({ error: "Feed temporarily unavailable" }, 502);
      }
      const feed = await upstream.json();
      if (!feed || !Array.isArray(feed.records) || !Array.isArray(feed.artists)) return reply2({ error: "Invalid feed response" }, 502);
      if (cache) {
        try {
          await cache.put(cacheKey, new Response(JSON.stringify(feed), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=30" } }));
        } catch {
        }
      }
      return reply2(projectFeed(feed, query), 200);
    } catch (error) {
      console.log(JSON.stringify({ scope: "public_feed", event: "request_failed", kind: ["TimeoutError", "TypeError", "SyntaxError"].includes(error?.name) ? error.name : "upstream_exception", redirect_error: /redirect/i.test(error?.message || ""), header_error: /header/i.test(error?.message || ""), url_error: /url/i.test(error?.message || "") }));
      return reply2({ error: "Feed temporarily unavailable" }, 502);
    }
  }
};

// src/index.js
import { WorkerEntrypoint } from "cloudflare:workers";

// src/boundFeed.js
var reply = /* @__PURE__ */ __name((status, error) => Response.json({ error }, {
  status,
  headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
}), "reply");
async function getBoundFeed(rawBody, clientIp, env) {
  const ip = normalizeClientIp(clientIp);
  if (!ip) return reply(503, "Feed temporarily unavailable");
  if (typeof rawBody !== "string") return reply(400, "Invalid parameters");
  if (new TextEncoder().encode(rawBody).byteLength > 2048) return reply(413, "Request too large");
  try {
    const request = new Request("https://chobcalendar.pages.dev/feed", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://chobcalendar.pages.dev" },
      body: rawBody
    });
    return await feed_default.fetch(request, env, void 0, ip);
  } catch {
    return reply(503, "Feed temporarily unavailable");
  }
}
__name(getBoundFeed, "getBoundFeed");

// src/index.js
var CalendarFeed = class extends WorkerEntrypoint {
  static {
    __name(this, "CalendarFeed");
  }
  getFeed(rawBody, ip) {
    return getBoundFeed(rawBody, ip, this.env);
  }
};
var index_default2 = { fetch(request, env, ctx) {
  return new URL(request.url).pathname === "/feed" ? feed_default.fetch(request, env, ctx) : index_default.fetch(request, env, ctx);
} };
export {
  CalendarFeed,
  index_default2 as default,
  identityEmail
};
//# sourceMappingURL=index.js.map
