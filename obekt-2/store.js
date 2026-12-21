import {clone,uid,project,room,variant,cents,bill,geometry} from './model.js';
import {checksum,validate as validateOld} from './legacy.js';
import {preparePlan} from './flat.js';
let db;
export function open() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('obekt-2',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('objects',{keyPath:'id'});
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      db=req.result;
      const all=db.transaction('objects').objectStore('objects').getAll();
      all.onerror=()=>reject(all.error);
      all.onsuccess=()=>{try{resolve(all.result.map(p=>preparePlan(p,true)).sort((a,b)=>b.time-a.time))}catch(e){reject(e)}};
    };
  });
}
export async function save(p) {
  preparePlan(p);
  bill(p);
  const updated={...p,rev:p.rev+1,time:Date.now()};
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('objects','readwrite');
    const store=tx.objectStore('objects'),read=store.get(p.id);
    tx.oncomplete=()=>resolve(updated);
    tx.onabort=()=>reject(tx.error||Error('Другая вкладка изменила объект. Скачайте черновик и обновите страницу.'));
    read.onsuccess=()=>{
      const old=read.result;
      if((old?.rev??0)!==p.rev||old?.versions.some((v,i)=>JSON.stringify(v)!==JSON.stringify(p.versions[i])))return tx.abort();
      store.put(updated);
    };
  });
}
export async function backup(p){
  return JSON.stringify({format:'obekt-2',project:p,checksum:await checksum(p)});
}
function migrate(old){
  validateOld(old);
  const p=project(old.name);
  p.note=old.note;
  p.rooms=old.rooms.map(r=>({...room(r.name,r.l,r.w,r.h),id:r.id,
    manual:Object.fromEntries(['floor','walls'].filter(k=>r[k]!=null).map(k=>[k,r[k]])),
    openings:r.openings.map(o=>({type:o.name,w:o.w,h:o.h,x:0,y:o.name==='Окно'?0.8:0,wall:null}))}));
  const convert=l=>({...l,price:cents(l.rate),qty:l.override??null,demo:l.example,catalogId:l.templateId,rate:undefined});
  variant(p).lines=old.lines.map(convert);
  p.catalog.push(...old.template.map(t=>({...convert(t),kind:'Работы',set:'Ванная · импорт'})));
  p.stages=old.stages;
  p.photos=old.photos;
  p.buys=old.buys.map(b=>({...b,plan:cents(b.plan),actual:cents(b.actual),received:b.done?b.qty:0,returned:0,ordered:0}));
  p.versions=old.versions.map((v,i)=>{
    const rows=v.rows.map(l=>({...convert(l),qty:l.qty,total:cents(l.total),missing:[]}));
    const work=rows.filter(l=>l.kind==='Работы').reduce((s,l)=>s+l.total,0);
    return {id:v.id,name:v.projectName||old.name,date:v.date,number:i+1,rows,work,materials:cents(v.total)-work,
      total:cents(v.total),base:cents(v.total),other:0,discount:0,extra:0,complete:true,terms:'',rooms:[],variant:'Импорт 1.0'};
  });
  return p;
}
export async function restore(text){
  const b=JSON.parse(text);
  if(!['obekt-1','obekt-2'].includes(b.format)||await checksum(b.project)!==b.checksum)throw Error('Повреждённая копия');
  const p=b.format==='obekt-1'?migrate(b.project):b.project;
  for(const key of ['rooms','variants','catalog','versions','stages','tasks','payments','photos','buys']){
    if(!Array.isArray(p[key])||p[key].some(x=>!/^[\w-]+$/.test(x.id))||new Set(p[key].map(x=>x.id)).size!==p[key].length)throw Error('Ошибка данных: '+key);
  }
  for(const r of p.rooms)geometry(r);
  for(const v of p.variants){
    if(v.lines.some(l=>!/^[-\w]+$/.test(l.id)||l.room&&!p.rooms.some(r=>r.id===l.room)))throw Error('Проверьте связи сметы');
    bill(p,v);
  }
  for(const photo of [...p.photos,...p.buys.filter(x=>x.receipt).map(x=>({data:x.receipt}))]){
    if(!/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(photo.data))throw Error('Неверный формат снимка');
    const img=new Image();img.src=photo.data;await img.decode();
  }
  preparePlan(p,true);
  return {...p,id:uid(),rev:0,name:p.name+' · копия',archived:false};
}
