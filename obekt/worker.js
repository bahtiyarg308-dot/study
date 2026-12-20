const name = 'obekt-ui-v1';
const files = ['./','./index.html','./style.css','./app.js','./model.js','./storage.js','./view.js'];
self.addEventListener('install', event=>{
  event.waitUntil(caches.open(name).then(cache=>cache.addAll(files)));
});
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||!event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith(caches.open(name).then(async cache=>{
    const saved = await cache.match(event.request,{ignoreSearch:true});
    return saved || fetch(event.request);
  }));
});
