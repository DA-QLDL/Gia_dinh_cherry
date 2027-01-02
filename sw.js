const CACHE="gia-dinh-cherry-shell-v21";
const SHELL=["/","/manifest.webmanifest","/icon.svg","/app/logo.svg","/app/icon-192.png","/app/icon-512.png","/app/garden.webp","/app/nunito-400.woff","/app/nunito-700.woff","/app/style.css","/app/ui.js","/app/voice.js","/app/receipt.js","/app/push-key.js","/app/push.js","/app/excel.js","/app/xlsx-template.js","/app/icons.js"];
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
self.addEventListener("push",e=>{
 let test=false;
 try{test=e.data?.json().type==="test"}catch{}
 e.waitUntil(self.registration.showNotification("Gia Đình Cherry",{
  body:test?"Thông báo thử: Cherry đã kết nối với thiết bị này.":"Đến giờ nhập chi tiêu hôm nay. Chạm để ghi khoản chi.",
  tag:test?"cherry-test":"cherry-daily",icon:"/app/icon-192.png",data:{test}
 }));
});
self.addEventListener("notificationclick",e=>{
 e.notification.close();
 const test=e.notification.data?.test;
 e.waitUntil((async()=>{
  const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});
  const existing=clients.find(c=>new URL(c.url).origin===self.location.origin);
  if(existing){
   await existing.focus();
   if(!test)existing.postMessage({type:"cherry-expense"});
  }else await self.clients.openWindow(test?"/":"/?entry=expense");
 })());
});
