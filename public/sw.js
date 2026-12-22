/*
  트립추얼 오프라인 보기 (3단계 10)
  - 화면(HTML) : 인터넷 먼저, 끊기면 전에 열어 본 화면을 보여 준다 (여행, 도장, 홈)
  - 앱 파일(/_next/static) : 한 번 받으면 저장해 두고 쓴다 (이름에 버전이 들어 있어 바뀌지 않음)
  - 저장은 하지 않는다 (서버 동작은 인터넷이 있어야 함)
  - 로그아웃, 로그인 화면, 탈퇴 뒤에는 저장한 화면을 모두 지운다 (같은 기기 다른 사람 대비)
*/
const PAGES = "kkuk-pages-v1";
const STATIC = "kkuk-static-v1";
const KEEP = /^\/($|trips(\/|$)|stamps$)/;
const OFFLINE_HTML = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>트립추얼</title>
<style>body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;background:#F5F3EE;color:#2D3139;font-family:system-ui,sans-serif;text-align:center;padding:24px}
@media (prefers-color-scheme:dark){body{background:#17181C;color:#F1EFEA}}h1{font-size:20px;margin:0 0 8px}p{margin:0;font-size:15px;opacity:.75}button{margin-top:20px;height:44px;padding:0 20px;border:0;border-radius:999px;background:#2D3139;color:#fff;font-size:15px;font-weight:700}</style></head>
<body><div><h1>인터넷이 끊겼어요</h1><p>이 화면은 아직 열어 본 적이 없어서 보여 드릴 수 없어요.<br>연결되면 다시 열어 주세요.</p><button onclick="location.reload()">다시 시도</button></div></body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== PAGES && k !== STATIC) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || /^\/(flags\/|icon-|logo\.png)/.test(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(STATIC);
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) {
        // 배포마다 새 파일이 쌓이므로 오래된 것부터 지워 400개까지만 둔다
        await c.put(req, res.clone());
        const keys = await c.keys();
        for (const k of keys.slice(0, Math.max(0, keys.length - 400))) await c.delete(k);
      }
      return res;
    })());
    return;
  }

  if (req.mode !== "navigate") return;
  const forget = url.pathname.startsWith("/login") || url.searchParams.has("out") || url.searchParams.has("bye");
  e.respondWith((async () => {
    if (forget) await caches.delete(PAGES);
    try {
      const res = await fetch(req);
      if (!forget && res.ok && !res.redirected && KEEP.test(url.pathname)) (await caches.open(PAGES)).put(req, res.clone());
      return res;
    } catch {
      const c = await caches.open(PAGES);
      // ?day=3 처럼 주소 뒤가 다르면 같은 화면의 다른 저장본이라도 보여 준다
      return (await c.match(req)) || (await c.match(url.pathname)) || (await c.match(req, { ignoreSearch: true })) ||
        new Response(OFFLINE_HTML, { headers: { "content-type": "text/html; charset=utf-8" } });
    }
  })());
});

/* 여행 통째로 저장 (2026-11-16, components/offline-saver.tsx) : 받은 주소들의 화면을 미리 받아 둔다. 끝나면 알려 준다 */
self.addEventListener("message", (e) => {
  if (e.data?.type !== "save-pages" || !Array.isArray(e.data.urls)) return;
  const urls = e.data.urls.filter((u) => typeof u === "string" && u.startsWith("/") && KEEP.test(u.split("?")[0])).slice(0, 40);
  e.waitUntil((async () => {
    const c = await caches.open(PAGES);
    let ok = 0;
    for (const u of urls) {
      try {
        const res = await fetch(u, { credentials: "same-origin", headers: { accept: "text/html" } });
        if (res.ok && !res.redirected) { await c.put(new Request(new URL(u, location.origin).href), res); ok++; }
      } catch {}
    }
    e.source?.postMessage({ type: "pages-saved", ok });
  })());
});

/* 휴대폰 푸시 (5단계 7번) : push 함수가 보낸 알림을 띄우고, 누르면 알림 화면으로 */
self.addEventListener("push", (e) => {
  let d = { title: "트립추얼", body: "새 알림이 있어요", url: "/notifications" };
  try { d = { ...d, ...e.data.json() }; } catch {}
  // tag 가 같으면 앞 알림을 소리 없이 바꿔 버린다. 내용마다 다른 tag 로 따로 쌓고, 같은 내용이 다시 와도 소리가 나게 (0.112.3)
  e.waitUntil(self.registration.showNotification(d.title, { body: d.body, icon: "/icon-192.png", badge: "/icon-192.png", data: { url: d.url }, tag: `kkuk:${d.title}:${d.body}`, renotify: true }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/notifications";
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of list) if (new URL(c.url).origin === location.origin) { await c.focus(); return c.navigate(url); }
    return self.clients.openWindow(url);
  })());
});
