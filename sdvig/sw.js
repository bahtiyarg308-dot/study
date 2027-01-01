// GitHub Pages only. The downloaded issue is completely self-contained.
const cacheName='sdvig-issue01-v1';
const page=new URL('index.html',self.registration.scope).href;
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const response=await fetch(page,{cache:'reload'});
 if(!response.ok||!(await response.clone().text()).includes('СДВИГ / 01'))throw Error('Missing issue');
 const store=await caches.open(cacheName);
 await store.put(page,response);
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 url.search='';url.hash='';
 if(event.request.method!=='GET'||![page,self.registration.scope].includes(url.href))return;
 event.respondWith((async()=>{
   const store=await caches.open(cacheName);
   const saved=await store.match(page);
   if(saved)return saved;
   const response=await fetch(page);
   if(response.ok)await store.put(page,response.clone());
   return response;
 })());
});
