export const uid = ()=>crypto.randomUUID();
export const clone = structuredClone;
export const n = x=>x==null?'—':x.toLocaleString('ru-RU',{maximumFractionDigits:9});
export const rub = cents=>cents==null?'Уточнить':n(cents/100)+' ₽';
export const clean = x=>Number(x.toPrecision(14));
export function parse(s,required=false) {
  const text=String(s??'').trim().replace(',','.');
  if(!text&&!required)return null;
  if(!/^(?:\d+\.?\d*|\.\d+)$/.test(text)||Number(text)>1e9)throw Error('Введите неотрицательное число до 1 млрд.');
  return Number(text);
}
// Multiply decimal factors as integers, round half up once at the end.
export function product(...factors) {
  if(factors.some(x=>x==null))return null;
  let divisor=1n,value=1n;
  for(const x of factors) {
    if(!Number.isFinite(x))throw Error('Проверьте числа');
    const [digits,exp='0']=Math.abs(x).toString().split('e');
    const power=(digits.split('.')[1]?.length||0)-Number(exp);
    value*=BigInt(digits.replace('.',''))*10n**BigInt(Math.max(-power,0));
    divisor*=10n**BigInt(Math.max(power,0));
  }
  const result=Number((value+divisor/2n)/divisor);
  if(!Number.isSafeInteger(result))throw Error('Слишком большая сумма');
  return factors.filter(x=>x<0).length%2?-result:result;
}
export const cents=x=>product(x,100);
export const units=['м²','м³','пог. м','шт.','ч','л','кг','меш.','рул.','уп.','банка','планка'];
export const kinds=['Работы','Материалы','Доставка','Вывоз мусора','Аренда','Прочее'];
export const presets=['Ванная','Кухня','Спальня','Коридор','Студия','Квартира','Коммерческое помещение'];
export function room(name='Комната',l=null,w=null,h=null) {
  return {id:uid(),name,l,w,h,shape:'Прямоугольник',unit:'м',openings:[],manual:{},extras:[]};
}
export function points(r) {
  const {l,w,cutX,cutY}=r;
  if(r.shape==='Контур')return r.points;
  if(!l||!w)return [];
  if(r.shape==='Г-образная'){
    if(!(cutX>0&&cutX<l&&cutY>0&&cutY<w))throw Error('Вырез должен быть меньше комнаты.');
    return [[0,0],[l,0],[l,w-cutY],[l-cutX,w-cutY],[l-cutX,w],[0,w]];
  }
  return [[0,0],[l,0],[l,w],[0,w]];
}
const cross=([x,y],[a,b],[c,d])=>(a-x)*(d-y)-(b-y)*(c-x);
function intersect(a,b,c,d){
  if([0,1].some(i=>Math.max(a[i],b[i])<Math.min(c[i],d[i])||Math.max(c[i],d[i])<Math.min(a[i],b[i])))return false;
  return cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0;
}
export function geometry(r) {
  const pts=points(r);
  const walls=pts.map((a,i)=>{
    const b=pts[(i+1)%pts.length],len=clean(Math.hypot(b[0]-a[0],b[1]-a[1]));
    if(!len)throw Error('Две вершины совпадают.');
    return {a,b,len,gross:r.h?clean(len*r.h):null,holes:[]};
  });
  const area=clean(Math.abs(walls.reduce((sum,{a,b})=>sum+cross([0,0],a,b),0))/2);
  if(r.shape==='Контур'){
    if(pts.length<3||!area)throw Error('Укажите минимум три вершины с ненулевой площадью.');
    for(let i=0;i<walls.length;i++){
      const {a,b}=walls[i];
      for(let j=i+2;j<walls.length;j++){
        if(i===0&&j===walls.length-1)continue;
        if(intersect(a,b,walls[j].a,walls[j].b))throw Error('Самопересечение контура');
      }
    }
  }
  let holes=0,passages=0,unplaced=false;
  for(const o of r.openings){
    if(!(o.w>0&&o.h>0&&o.x>=0&&o.y>=0))throw Error('Проверьте размеры проёма.');
    holes+=o.w*o.h;
    if(!o.y&&o.type!=='Окно')passages+=o.w;
    if(o.wall==null){unplaced=true;continue}
    const wall=walls[o.wall];
    if(!wall||clean(o.x+o.w)>wall.len||r.h&&clean(o.y+o.h)>r.h)throw Error('Проём выходит за стену '+(o.wall+1));
    if(wall.holes.some(t=>clean(t.x+t.w)>o.x&&clean(o.x+o.w)>t.x&&clean(t.y+t.h)>o.y&&clean(o.y+o.h)>t.y))throw Error('Проёмы пересекаются');
    wall.holes.push(o);
  }
  const per=clean(walls.reduce((s,x)=>s+x.len,0));
  const gross=r.h&&per?clean(r.h*per):null;
  if(gross!=null&&clean(holes)>gross||per&&clean(passages)>per)throw Error('Проёмы превышают размер комнаты.');
  const raw={floor:area||null,ceiling:area||null,walls:gross==null?null:clean(gross-holes),perimeter:per||null,base:per?clean(per-passages):null,volume:area&&r.h?clean(area*r.h):null};
  walls.forEach((wall,i)=>{
    raw['wall'+i]=wall.gross==null||unplaced?null:clean(wall.gross-wall.holes.reduce((s,o)=>s+o.w*o.h,0));
  });
  for(const extra of r.extras) raw[extra.id]=clean(extra.w*extra.h*extra.count);
  const values={...raw,...r.manual};
  if(r.manual.walls==null&&!unplaced&&gross!=null)values.walls=clean(walls.reduce((s,w,i)=>s+values['wall'+i],0));
  return {pts,walls,raw,values,gross,unplaced};
}
export function surfaces(r){
  const names={walls:'Все стены',floor:'Пол',ceiling:'Потолок',base:'Плинтус',perimeter:'Периметр',volume:'Объём комнаты'};
  if(!r)return {manual:'Вручную'};
  points(r).forEach((_,i)=>names['wall'+i]='Стена '+(i+1));
  r.extras.forEach(x=>names[x.id]=x.name);
  return {...names,manual:'Вручную'};
}
export const measureUnit=s=>['base','perimeter'].includes(s)?'пог. м':s==='volume'?'м³':'м²';
export function catalog(demo=false) {
  const items=[];
  function item(set,name,source,price,calc='',params={}) {
    const unit=({cover:'уп.',paint:'банка',dry:'меш.',roll:'рул.',board:'планка',point:'шт.',trace:'пог. м'})[calc]||measureUnit(source);
    items.push({id:uid(),set,name,source,unit,price:demo?cents(price):null,demo,calc,kind:calc&&!['point','trace'].includes(calc)?'Материалы':'Работы',...params});
  }
  item('Подготовка и покраска','Подготовка и покраска стен','walls',350);
  item('Покраска стен','Покраска стен','walls',350);
  item('Покраска стен','Краска','walls',2900,'paint',{pack:9,rate:0.14,layers:2,waste:5});
  item('Покраска стен','Грунтовка','walls',820,'paint',{pack:5,rate:0.12,layers:1,waste:5});
  item('Обои','Оклейка обоями','walls',280);
  item('Обои','Обои','walls',1800,'roll',{width:1.06,pack:10.05,allowance:0.1,repeat:0});
  item('Ламинат','Укладка ламината','floor',600);
  item('Ламинат','Ламинат','floor',2250,'cover',{pack:2.2,waste:10});
  for(const set of ['Плитка','Ванная под ключ']){
    item(set,'Укладка плитки','floor',1400);
    item(set,'Плитка','floor',1800,'cover',{pack:1.44,waste:10});
    item(set,'Клей для плитки','floor',540,'dry',{rate:1.3,thickness:4,pack:25,waste:5});
  }
  item('Ванная под ключ','Облицовка стен','walls',1500);
  item('Потолок','Отделка потолка','ceiling',700);
  item('Плинтус','Установка плинтуса','base',220);
  item('Плинтус','Плинтус','base',350,'board',{pack:2.5,waste:5});
  for(const set of ['Электрика','Сантехника']){
    item(set,'Монтаж точек · '+set,'manual',700,'point');
    item(set,'Прокладка трасс · '+set,'manual',260,'trace');
  }
  return items;
}
export function project(name,demo=false) {
  const first={id:uid(),name:'Базовый',lines:[],discount:0,markup:0,terms:'',reason:''};
  return {id:uid(),name,demo,rooms:[],variants:[first],active:first.id,catalog:catalog(demo),versions:[],buys:[],payments:[],stages:[],photos:[],tasks:[],note:'',budget:null,rev:0};
}
export const variant=p=>p.variants.find(x=>x.id===p.active);
export function suggest(p,r,s,set) {
  return p.catalog.filter(t=>t.set===set).map(t=>{
    let source=t.source;
    if(source==='walls'&&/^wall\d+$/.test(s||'')&&Object.hasOwn(surfaces(r),s)&&set!=='Ванная под ключ')source=s;
    return {...clone(t),source,id:uid(),catalogId:t.id,room:r.id};
  });
}
export function apply(v,lines){
  for(const l of lines){
    if(!v.lines.some(x=>x.catalogId===l.catalogId&&x.room===l.room&&x.source===l.source))v.lines.push(l);
  }
}
const ceil=x=>Math.ceil(clean(x));
export function calculate(l,r,g=r&&geometry(r)) {
  const source=l.source;
  const volume=l.qty??g?.values[source]??null;
  let qty=volume,need=null,left=null;
  const missing=[];
  const surface=surfaces(r)[source]||'Уточнить поверхность';
  let formula=l.qty!=null?'Вручную':surface;
  if(l.qty==null&&g){
    if(r.manual[source]!=null)formula+=' · вручную';
    else if(source==='walls'&&g.gross!=null)formula=`${n(g.raw.perimeter)} × ${n(r.h)} − ${n(clean(g.gross-g.raw.walls))}${g.values.walls!==g.raw.walls?' с поправкой стен':''}`;
    else if(['floor','ceiling'].includes(source)&&r.shape==='Прямоугольник')formula=n(r.l)+' × '+n(r.w);
    else if(/^wall\d+$/.test(source)&&g.walls[+source.slice(4)]) {
      const wall=g.walls[+source.slice(4)];
      formula=n(wall.len)+' × '+n(r.h)+' − '+n(clean(wall.gross-g.raw[source]));
    }
  }
  if(volume==null)missing.push(source==='manual'?'количество':'замер поверхности');
  if(l.price==null)missing.push('цена');
  if(l.pack!==undefined||['roll','cover','dry','paint','board'].includes(l.calc)){
    const required={pack:'фасовка'};
    if(l.calc==='paint')Object.assign(required,{layers:'слои',rate:'расход'});
    if(l.calc==='dry')Object.assign(required,{thickness:'толщина',rate:'расход'});
    if(l.calc==='roll')required.width='ширина рулона';
    for(const [k,label] of Object.entries(required))if(!(l[k]>0))missing.push(label);
    if(l.calc==='roll'&&(!r?.h||!g.values.perimeter))missing.push('высота и периметр');
    if(missing.some(x=>x!=='цена'))qty=null;
    else if(l.calc==='roll'){
      const length=r.h+(l.allowance||0);
      const strip=l.repeat?ceil(length/l.repeat)*l.repeat:length;
      const strips=ceil((/^wall\d+$/.test(source)?g.walls[+source.slice(4)].len:g.values.perimeter)/l.width);
      const perRoll=Math.floor(clean(l.pack/strip));
      if(!perRoll){missing.push('длина рулона меньше полосы');qty=null}
      else {qty=ceil(strips/perRoll);need=clean(strips*strip);left=clean(qty*l.pack-need)}
      formula=`${strips} полос по ${n(strip)} м, из рулона ${perRoll}. Проёмы не вычитаются, обрезки не склеиваются.`;
    } else {
      const factor=(l.rate??1)*(l.layers??1)*(l.thickness??1);
      need=clean(volume*factor*(1+(l.waste||0)/100));
      qty=ceil(need/l.pack);
      left=clean(qty*l.pack-need);
      formula=`${n(volume)} × ${n(clean(factor))} + ${n(l.waste||0)}% = ${n(need)} · фасовка ${n(l.pack)} · остаток ${n(left)}`;
      if(l.calc==='board'&&g){
        const doors=r.openings.filter(o=>!o.y&&o.type!=='Окно').length;
        const joins=g.walls.reduce((sum,wall)=>{
          let start=0;
          for(const o of [...wall.holes].filter(x=>!x.y&&x.type!=='Окно').sort((a,b)=>a.x-b.x)){
            sum+=Math.max(0,ceil((o.x-start)/l.pack)-1);start=o.x+o.w;
          }
          return sum+Math.max(0,ceil((wall.len-start)/l.pack)-1);
        },0);
        formula+=` · углов ${g.walls.length}, заглушек ${doors*2}, соединителей от ${joins}`;
      }
    }
  }
  return {...l,volume,surface,roomName:r?.name||'Весь объект',qty,need,left,formula,missing,total:product(qty,l.price)};
}
export function bill(p,v=variant(p)) {
  const rooms=new Map(p.rooms.map(r=>[r.id,{r,g:geometry(r)}]));
  const rows=v.lines.filter(l=>!l.off).map(l=>{
    const ref=rooms.get(l.room);
    return calculate(l,ref?.r,ref?.g);
  });
  const sum=items=>items.reduce((s,l)=>s+(l.client?0:l.total??0),0);
  const work=sum(rows.filter(l=>l.kind==='Работы')),materials=sum(rows.filter(l=>l.kind==='Материалы'));
  const base=sum(rows);
  const extra=product(base,v.markup,0.01),discount=product(base+extra,v.discount,0.01);
  const total=base+extra-discount;
  if(!Number.isSafeInteger(total))throw Error('Превышен предел суммы');
  return {rows,work,materials,base,extra,discount,total,other:base-work-materials,complete:!!rows.length&&rows.every(x=>!x.missing.length),
    terms:v.terms,excluded:v.excluded||'',markupPct:v.markup,discountPct:v.discount,variant:v.name};
}
export function approve(p){
  const b=bill(p);
  if(!b.complete)throw Error('Нельзя согласовать неполную смету.');
  p.versions.push(clone({...b,id:uid(),rooms:p.rooms,date:new Date().toISOString(),name:p.name,number:p.versions.length+1,source:variant(p)}));
}
export function compare(before,after){
  const prev=new Map(before.rows.map(l=>[l.id,l])),next=new Map(after.rows.map(l=>[l.id,l]));
  const rows=[];
  for(const id of new Set([...prev.keys(),...next.keys()])){
    const a=prev.get(id),b=next.get(id);
    if(a&&b&&['name','roomName','qty','unit','price','total','source','client','kind'].every(k=>a[k]===b[k]))continue;
    rows.push({a,b,label:!b?'Удалено':!a?'Добавлено':'Изменено',diff:(b?.client?0:b?.total??0)-(a?.client?0:a?.total??0)});
  }
  return {rows,diff:after.total-before.total};
}

