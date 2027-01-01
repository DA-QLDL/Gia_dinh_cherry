const CACHE="gia-dinh-cherry-shell-v4";
const SHELL=["/","/manifest.webmanifest","/icon.svg","/app/logo.svg","/app/icon-192.png","/app/icon-512.png","/app/garden.webp","/app/nunito-400.woff","/app/nunito-700.woff","/app/style.css","/app/ui.js","/app/excel.js","/app/xlsx-template.js","/app/icons.js"];
self.addEventListener("install",event=>{
 event.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("gia-dinh-cherry-shell-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=="GET"||url.origin!==self.location.origin||(!SHELL.includes(url.pathname)&&request.mode!=="navigate"))return;
 event.respondWith(fetch(request).catch(async()=>{
  const cache=await caches.open(CACHE);
  return (await cache.match(request.mode==="navigate"?"/":url.pathname))||Response.error();
 }));
});
