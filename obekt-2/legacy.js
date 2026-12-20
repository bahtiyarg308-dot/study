export const uid = () => crypto.randomUUID();
export const num = n => n == null ? 'Уточнить' : n.toLocaleString('ru-RU',{maximumFractionDigits:6});
export const money = n => n == null ? 'Уточнить' : num(n)+' ₽';
export const round = n => Math.round((n+Number.EPSILON)*100)/100;
export const units = {floor:'м²',walls:'м²',perimeter:'пог. м',manual:'шт.'};
export const sources = {floor:'Площадь пола',walls:'Чистая площадь стен',perimeter:'Периметр комнаты',manual:'Ручной ввод'};
export function measure(r) {
  const clean = n => Number(n.toPrecision(14));
  const perimeter = r.l && r.w ? clean(2*(r.l+r.w)) : null;
  const openings = r.openings.reduce((a,x)=>a+x.w*x.h,0);
  return {floor:r.floor ?? (perimeter ? clean(r.l*r.w) : null),perimeter,
    walls:r.walls ?? (perimeter && r.h ? clean(perimeter*r.h-openings) : null)};
}
export function line(p,l) {
  const room=p.rooms.find(r=>r.id===l.room);
  const qty=l.override ?? (room ? measure(room)[l.source] : null) ?? null;
  const total=qty==null||l.rate==null?null:round(qty*l.rate);
  const manual=l.override!=null || (room && ['floor','walls'].includes(l.source)&&room[l.source]!=null);
  const explanation=manual?'введено вручную':({floor:'длина × ширина',walls:'периметр × высота − проёмы',perimeter:'2 × (длина + ширина)',manual:'укажите количество'})[l.source];
  return {...l,qty,total,roomName:room?.name||'Весь объект',formula:qty==null?'Уточнить объём':num(qty)+' '+l.unit+' = '+explanation};
}
export function sum(rows) { return rows.some(x=>x.total==null)?null:round(rows.reduce((s,x)=>s+x.total,0)); }
export function changes(old,rows){
  const before=new Map(old.map(x=>[x.id,x]));
  return rows.flatMap(x=>{
    const a=before.get(x.id);
    if(a && ['qty','rate','total','name','unit','kind','roomName'].every(k=>a[k]===x[k]))return [];
    return [{...x,previous:a,delta:x.total==null?null:round(x.total-(a?.total??0))}];
  });
}
export function project(name){
  return {id:uid(),name,rooms:[],lines:[],buys:[],photos:[],versions:[],stages:[],note:'',
    template:[{id:uid(),name:'Укладка плитки на пол',source:'floor',unit:'м²',rate:500,example:true}]};
}
export function applyTemplate(p,room){
  for(const t of p.template){
    if(p.lines.some(x=>x.templateId===t.id && x.room===room))continue;
    p.lines.push({id:uid(),templateId:t.id,name:t.name,source:t.source,unit:t.unit,rate:t.rate,example:t.example,room,override:null,kind:'Работы'});
  }
}
export function demo(){
  const p=project('Квартира на Лесной');
  p.rooms.push({id:uid(),name:'Ванная',l:4,w:3,h:2.7,floor:null,walls:null,openings:[{name:'Дверь',w:0.9,h:2}]});
  p.stages.push({id:uid(),name:'Укладка плитки',status:'В работе'});
  applyTemplate(p,p.rooms[0].id);
  p.buys.push({id:uid(),name:'Плиточный клей',qty:1,unit:'меш.',plan:null,actual:null,room:p.rooms[0].id,stage:p.stages[0].id,line:'',done:false});
  return p;
}
export async function checksum(value){
  const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,'0')).join('');
}
export function validate(p) {
 const fail=()=>{throw Error('Копия повреждена или имеет неподдерживаемый формат.')};
 const str=x=>typeof x==='string';
 const val=x=>x===null||Number.isFinite(x)&&x>=0;
 if(!p||!str(p.name)||!p.name.trim()||!str(p.note))fail();
 for(const key of ['rooms','lines','template','buys','photos','stages','versions']){
  if(!Array.isArray(p[key])||new Set(p[key].map(x=>x.id)).size!==p[key].length||p[key].some(x=>!str(x.id)||!/^[a-zA-Z0-9-]{1,80}$/.test(x.id)))fail();
 }
 const ref=(key,id)=>id===''||p[key].some(x=>x.id===id);
 for(const r of p.rooms)if(!str(r.name)||![r.l,r.w,r.h,r.floor,r.walls].every(val)||!Array.isArray(r.openings)||r.openings.some(x=>!str(x.name)||![x.w,x.h].every(n=>Number.isFinite(n)&&n>0)))fail();
 for(const l of [...p.template,...p.lines])if(!str(l.name)||!Object.hasOwn(units,l.source)||!str(l.unit)||!val(l.rate))fail();
 for(const l of p.lines)if(!ref('rooms',l.room)||!val(l.override)||!['Работы','Материалы'].includes(l.kind))fail();
 for(const s of p.stages)if(!str(s.name)||!['Готов','В работе','Не начат'].includes(s.status))fail();
 for(const b of p.buys)if(!str(b.name)||!str(b.unit)||!ref('rooms',b.room)||!ref('stages',b.stage)||!ref('lines',b.line)||![b.qty,b.plan,b.actual].every(val)||typeof b.done!=='boolean')fail();
 for(const ph of p.photos)if(!ref('rooms',ph.room)||!ref('stages',ph.stage)||!str(ph.caption)||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(ph.data))fail();
 for(const v of p.versions)if(!Array.isArray(v.rows)||!Number.isFinite(Date.parse(v.date))||v.rows.some(x=>!str(x.name)||!str(x.roomName)||!str(x.unit)||!['Работы','Материалы'].includes(x.kind)||![x.qty,x.rate,x.total].every(Number.isFinite)||round(x.qty*x.rate)!==x.total)||sum(v.rows)!==v.total)fail();
}

