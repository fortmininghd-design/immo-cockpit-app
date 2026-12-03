/* Immo-Cockpit Service Worker: Offline-Shell + Web Push (Phase 5 sendet Pushes serverseitig) */
const CACHE = "immo-cockpit-v2";
// Pfade relativ zum Scope: funktioniert unter / (lokal) und unter /immo-cockpit-app/ (GitHub Pages, D-040)
const at = (p) => new URL(p, self.registration.scope).href;
const SHELL = ["", "deals", "markt", "recht", "finanzierung", "einstellungen", "icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map(at))).catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => undefined);
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match(at("")))),
  );
});

self.addEventListener("push", (e) => {
  const data = e.data ? e.data.json() : { title: "Immo-Cockpit", body: "Neue Meldung" };
  e.waitUntil(
    self.registration.showNotification(data.title || "Immo-Cockpit", {
      body: data.body,
      icon: at("icon.svg"),
      badge: at("icon.svg"),
      data: { url: data.url || at("") },
      actions: [
        { action: "open", title: "Ansehen" },
        { action: "read", title: "Als gelesen" },
      ],
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  if (e.action === "read") return;
  e.waitUntil(self.clients.openWindow(e.notification.data?.url || at("")));
});
