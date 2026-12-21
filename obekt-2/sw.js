const key='obekt-release-v3.2.0';
const files=['./','./index.html','./simple.js','./simple.css','./room-svg.js','./workspace.html','./manifest.webmanifest','./app.js','./app.css','./model.js','./store.js','./legacy.js','./plan.js','./volume.js','./finance.js','./describe.js','./sheets.js','./export.js','./icon-192.png','./icon-512.png'];
files.push('./flat.js','./flat.css','./flat-volume.js','./flat-plan.js','./client.js','./client.css');
files.push('./touch.css','./touch.js','./scan.js','./scan-worker.js','./recognize.js');
files.push('./perspective.js','./crop.js','./welcome.js','./release.css','./logo.svg','./favicon.png','./apple-touch-icon.png');
self.addEventListener('install',event=>event.waitUntil(caches.open(key).then(cache=>cache.addAll(files)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||!event.request.url.startsWith(self.registration.scope))return;
  event.respondWith((async()=>{
    const cache=await caches.open(key);
    try{
      const response=await fetch(event.request);
      if(response.ok)await cache.put(event.request,response.clone());
      return response;
    }catch(error){
      const copy=await cache.match(event.request,{ignoreSearch:true});
      if(copy)return copy;
      throw error;
    }
  })());
});
