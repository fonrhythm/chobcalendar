# Regional public API

Production source for the existing CloudBase container express-0kb9. Uses the existing Pages /api/shared/feed and /api/shared/drama service-binding bridge into the same Cloudflare persistent public cache as Web.

No credentials belong in source. Preserve all existing environment flags, scaling and private route settings. SHARED_PUBLIC_URL is https://chobcalendar.pages.dev/api/shared/; SHARED_CACHE_TOKEN is server-only.

Run npm test. Deploy only to the existing service as a canary, validate public projection and private denial, then promote. Keep earlier images for rollback. The independent mini-program app is not the older miniprogram/client tree in this Web repository; do not replace its UI with that tree.

Public outbound TLS connections use IPv4 with certificate verification and a four-second connection deadline. A network connection failure may try the fixed existing 22c89f27.chobcalendar.pages.dev bridge once within the same total request deadline. Retain that deployment; HTTP authorization failures are never retried. Only on upstream failure, the existing public cache can retain valid feed data for five minutes and drama data for ten minutes; healthy requests still validate versions after the one-second local cache. Private requests do not use this transport.

