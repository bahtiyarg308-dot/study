const key='atlas-trust-01';
self.oninstall=e=>e.waitUntil(caches.open(key).then(c=>c.addAll(['./','./index.html','./app.webmanifest','./192.png','./512.png'])).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(self.clients.claim())
self.onfetch=e=>{if(e.request.url.startsWith(self.registration.scope))e.respondWith(caches.open(key).then(async c=>{try{let r=await fetch(e.request);if(r.ok)await c.put(e.request,r.clone());return r}catch{return await c.match(e.request,{ignoreSearch:true})||await c.match('./')}}))}
