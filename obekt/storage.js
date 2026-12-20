// The Python launcher serves the UI at /. Static hosting uses the ui/ directory.
const standalone = new URL('.',import.meta.url).pathname !== '/';
let db;
function openDatabase() {
  return new Promise((resolve,reject)=>{
    const request = indexedDB.open('obekt:'+new URL('.',import.meta.url).pathname,1);
    request.onupgradeneeded = () => request.result.createObjectStore('projects');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export async function loadRecords() {
  if(!standalone) {
    const res = await fetch('/api/objects');
    if(!res.ok) throw Error('Локальная база недоступна.');
    return res.json();
  }
  if('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./worker.js').catch(console.error);
  }
  db = await openDatabase();
  return new Promise((resolve,reject)=>{
    const request = db.transaction('projects').objectStore('projects').getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function commit(project,rev) {
  const body = JSON.stringify({rev,project});
  if(new Blob([body]).size>100*1024*1024) throw Error('Объект превышает лимит 100 МБ.');
  if(!standalone) {
    const res = await fetch('/api/objects',{method:'POST',headers:{'Content-Type':'application/json'},body});
    if(!res.ok) throw Error(await res.json());
    return (await res.json()).rev;
  }
  return new Promise((resolve,reject)=>{
    const tx = db.transaction('projects','readwrite');
    const store = tx.objectStore('projects');
    const read = store.get(project.id);
    tx.oncomplete = () => resolve(rev+1);
    tx.onabort = () => reject(tx.error || Error('Объект изменился в другой вкладке. Обновите страницу.'));
    read.onsuccess = () => {
      const current = read.result;
      const versions = current?.project.versions || [];
      if((current?.rev??0)!==rev || JSON.stringify(versions)!==JSON.stringify(project.versions.slice(0,versions.length))) {
        tx.abort();
        return;
      }
      store.put({project,rev:rev+1},project.id);
    };
  });
}
