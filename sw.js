const CACHE="gia-dinh-cherry-shell-v1",SHELL=["/","/manifest.webmanifest","/icon.svg"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)));self.skipWaiting()});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(a=>Promise.all(a.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));self.clients.claim()});
self.addEventListener("fetch",e=>{const r=e.request;if(r.method!=="GET"||new URL(r.url).origin!==self.location.origin)return;e.respondWith(fetch(r).then(v=>{if(v.ok&&(r.mode==="navigate"||SHELL.includes(new URL(r.url).pathname)))caches.open(CACHE).then(c=>c.put(r,v.clone()));return v}).catch(()=>caches.match(r).then(v=>v||caches.match("/"))))});
