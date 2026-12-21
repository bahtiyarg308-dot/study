import {describe} from './describe.js';
import {clientSheet,priceExport,readPrice,mapped} from './sheets.js';
import {finances,shopping,collect,remaining,awaiting,toOrder,spent} from './finance.js';
import {uid,clone,n,rub,parse,cents,product,room,project,variant,geometry,surfaces,measureUnit,bill,calculate,suggest,apply,approve,compare,presets,kinds,units,clean} from './model.js';
import {open,save,backup,restore} from './store.js';
import {esc as e,download,documentHTML} from './export.js';
import {plan} from './plan.js';
import {roomSVG} from './room-svg.js';
let allWalls=false;
import {initialOrbit,moveOrbit,mountRoomVolume,updateRoomVolume,pickRoomVolume} from './volume.js';

const $=q=>document.querySelector(q);
const sheet=$('#sheet'), form=$('#form'), body=$('#body');
let objects=[],p=null,rid='',surface='floor',tab='План',mode='Недавние',search='',filter='',group='Комната';
let zoom=1,pan=[0,0],angle=null,handler,preview,busy=false,timer,selectedLine=''; const errorDrafts=new Map();
let undo=[],redo=[];
const current=()=>p?.rooms.find(r=>r.id===rid);
const find=(list,id)=>list.find(x=>x.id===id);
const tabs=['План','Смета','Закупки','Ход работ'];
const btn=(a,t,id='',cls='')=>`<button type="button" class="${cls}" data-do="${a}" data-id="${e(id)}">${e(t)}</button>`;
const primary=(a,t,id)=>btn(a,t,id,'primary');
const pair=(...items)=>`<div class="pair">${items.join('')}</div>`;
const row=(a,b)=>`<div class="row"><span>${e(a)}</span><b>${e(b)}</b></div>`;
const input=(k,t,v='',type='text')=>`<label>${e(t)}<input name="${e(k)}" ${type==='num'?'inputmode="decimal"':'type="'+type+'"'} value="${e(v)}"></label>`;
const num=(k,t,v)=>input(k,t,v,'num');
const select=(k,t,items,v)=>`<label>${e(t)}<select name="${k}">${items.map(item=>{
  const [key,name]=Array.isArray(item)?item:[item,item];
  return `<option value="${e(key)}" ${String(key)===String(v)?'selected':''}>${e(name)}</option>`;
}).join('')}</select></label>`;
const opts=list=>list.map(x=>[x.id,x.name]);
const text=(d,k)=>String(d.get(k)??'').trim();
function required(d,k){
  const value=text(d,k);
  if(!value)throw Error('Заполните название.');
  return value;
}
const number=(d,k,req=false)=>parse(d.get(k),req);
const price=(d,k)=>cents(number(d,k));
const update=(list,x)=>{const index=list.findIndex(y=>y.id===x.id);if(index<0)list.push(x);else list[index]=x};
function message(t) {
  clearTimeout(timer);
  $('#toast').textContent=t;$('#toast').hidden=false;
  timer=setTimeout(()=>$('#toast').hidden=true,3200);
}
function dialog(title,html,fn=null,submit='Готово',live=null){
  handler=fn;preview=live;
  $('#title').textContent=title;body.innerHTML=html;$('#error').textContent='';
  $('#submit').hidden=!fn;$('#submit').textContent=submit;
  if(!sheet.open)sheet.showModal();
  body.scrollTop=0;refresh();
}
function refresh(){
  if(!preview)return;
  try {preview(new FormData(form));$('#error').textContent=''}
  catch(err){$('#error').textContent=err.message;const target=$('#live');if(target)target.textContent='Проверьте ввод'}
}
form.oninput=refresh;
form.onsubmit=async ev=>{
  ev.preventDefault();if(!handler||busy)return;
  busy=true;$('#submit').disabled=true;
  const previous=handler;
  try{await handler(new FormData(form));if(previous===handler)sheet.close()}
  catch(err){$('#error').textContent=err.message}
  finally{busy=false;$('#submit').disabled=false}
};
sheet.oncancel=ev=>{if(busy)ev.preventDefault()};
function fit(){
  if(!visualViewport)return;
  sheet.style.setProperty('--bottom',visualViewport.height+visualViewport.offsetTop+'px');
  sheet.style.setProperty('--height',Math.max(170,visualViewport.height-16)+'px');
}
window.visualViewport?.addEventListener('resize',fit);
window.visualViewport?.addEventListener('scroll',fit);
fit();
async function persist(next,history=true){
  if($('#status'))$('#status').textContent='Сохранение…';
  let saved;
  try {saved=await save(next)}
  catch(err){
    errorDrafts.set(next.id,next);
    if($('#status'))$('#status').textContent='Ошибка сохранения';
    if($('#status'))$('#status').classList.add('warn');
    throw err;
  }
  if(history&&p?.id===saved.id){
    if(p.versions.length!==saved.versions.length)undo=[];
    else {undo.push(p);if(undo.length>24)undo.shift()}
    redo=[];
  }
  errorDrafts.delete(saved.id);
  objects=[saved,...objects.filter(o=>o.id!==saved.id)];
  p=saved;
  if(!current())rid=p.rooms[0]?.id||'';
  if(!surfaces(current())[surface])surface='floor';
  render();
}
async function change(fn){const next=clone(p);fn(next);await persist(next)}
function choose(id,roomId){
  p=find(objects,id);
  rid=roomId||p.rooms[0]?.id||'';
  photoRoom='';dateFilter='';undo=[];redo=[];surface='floor';selectedLine='';tab='План';zoom=1;pan=[0,0];filter='';
  document.body.classList.remove('drawer');render();
}
function dialogNew(){
  dialog('Новый объект',input('name','Название объекта')+select('preset','Начать с',['Без комнаты',...presets],'Спальня'),async d=>{
    const obj=project(required(d,'name')),preset=text(d,'preset');
    if(preset!=='Без комнаты')obj.rooms.push(room(preset));
    await persist(obj);choose(obj.id);
    if(obj.rooms.length)editRoom(obj.rooms[0].id);
  },'Создать');
}
function example(){
  const obj=project('Квартира на Озёрной',true);
  obj.rooms=[room('Спальня',4,3,2.7),room('Кухня',3.6,3.2,2.7),room('Ванная',2.4,1.9,2.7)];
  const [bed,kitchen,bath]=obj.rooms;
  bed.openings=[{type:'Дверь',wall:2,w:.9,h:2,x:.4,y:0},{type:'Окно',wall:0,w:1.5,h:1.4,x:1.2,y:.8}];
  const base=variant(obj);
  apply(base,suggest(obj,bed,'walls','Подготовка и покраска'));
  apply(base,suggest(obj,bed,'floor','Ламинат'));
  apply(base,suggest(obj,kitchen,'walls','Покраска стен'));
  apply(base,suggest(obj,bath,'floor','Плитка'));
  approve(obj);
  const alt={...clone(base),id:uid(),name:'Оптимальный'};
  alt.lines=alt.lines.filter(l=>l.set!=='Ламинат');
  alt.lines.push({...suggest(obj,kitchen,'ceiling','Потолок')[0],price:null});
  obj.variants.push(alt);
  obj.payments.push({id:uid(),type:'Аванс',amount:1500000,date:today()});
  obj.stages.push({id:uid(),name:'Подготовка стен',status:'В работе'});
  return obj;
}
const today=()=>new Date().toLocaleDateString('sv-SE');
function library(){
  const list=objects.filter(o=>(mode==='Архив'?o.archived:!o.archived)&&(mode!=='Избранное'||o.star)&&o.name.toLowerCase().includes(search.toLowerCase()));
  return `<div class="brand"><i></i>Объект <small>2.1</small></div>
    ${primary('new','＋ Новый объект')}
    <input id="search" placeholder="Поиск объектов" aria-label="Поиск объектов" value="${e(search)}">
    ${select('mode','Фильтр объектов',['Недавние','Избранное','Архив'],mode)}
    <div class="tree">${list.map(o=>{
      const b=bill(o);
      return `<button type="button" data-do="choose" data-id="${o.id}" class="${p?.id===o.id?'chosen':''}">
        <b>${o.star?'★ ':''}${e(o.name)}</b><small>${rub(b.total)}${b.complete?'':' · черновик'}</small></button>`+
        (o.id===p?.id?o.rooms.map(r=>btn('selectRoom',r.name+' · '+rub(roomTotal(b,r.id)),r.id,'branch '+(r.id===rid?'current':''))).join('')+btn('addRoom','＋ Комната','','link'):'');
    }).join('')||'<small>Нет объектов</small>'}</div>
    ${btn('restore','Открыть копию','','link')}${btn('theme','Сменить тему','','link')}`;
}
const roomTotal=(b,id)=>b.rows.filter(x=>x.room===id&&!x.client).reduce((s,l)=>s+(l.total||0),0);
function metric(r,s) {
  const g=geometry(r);
  return n(g.values[s])+' '+measureUnit(s);
}
function inspector(r,b){
  if(!r)return btn('addRoom','Добавить комнату');
  const g=geometry(r);
  const rows=b.rows.filter(l=>l.room===rid&&l.source===surface);
  return `<h3>Свойства</h3>${select('surface','Поверхность',Object.entries(surfaces(r)).filter(([k])=>k!=='manual'),surface)}
    <h2>${metric(r,surface)}</h2>
    ${r.manual[surface]!=null?`<p class="warn">✎ Вручную · расчёт ${n(g.raw[surface])}</p>`+btn('auto','Вернуть автоматический расчёт'):''}
    ${btn('manual','Указать вручную','','link')}
    ${rows.map(l=>btn('line',l.name+' · '+rub(l.total),l.id,'plain')).join('')}
    ${primary('finish','Выбрать отделку')}
    <hr><h3>${e(r.name)}</h3>
    ${row('Пол',metric(r,'floor'))}${row('Потолок',metric(r,'ceiling'))}
    ${row('Стены до вычета',n(g.gross)+' м²')}${row('Чистые стены',metric(r,'walls'))}
    ${row('Периметр',metric(r,'perimeter'))}${row('Плинтус',metric(r,'base'))}
    ${g.walls.map((w,i)=>btn('surface','С'+(i+1)+' · '+n(w.gross)+' → '+n(g.values['wall'+i])+' м²','wall'+i,'plain')).join('')}
    ${btn('extra','＋ Отдельная поверхность','','link')}
    ${btn('deleteRoom','Удалить комнату','','danger')}`;
}
function canvas(r,b){
  if(!r)return `<div class="empty"><h2>Начните с помещения</h2>${primary('addRoom','Добавить комнату')}${btn('describe','Опиши комнату')}</div>`;
  const g=geometry(r);
  const amount=b.rows.filter(l=>l.room===rid&&l.source===surface&&!l.client).reduce((s,l)=>s+(l.total||0),0);
  return `<div class="tools">${btn('room','Замеры',rid)}${btn('describe','Опиши комнату')}${btn('addRoom','＋ Комната')}</div>
    ${g.unplaced?btn('room','⚠ Уточните расположение проёмов',rid,'warn'):''}
    <div class="board"><div class="canvasTools">${btn('volume',angle==null?'Объём':'2D')}${btn('undo','↶')}${btn('redo','↷')}${btn('zoom','−','0.8')}${btn('zoom','＋','1.25')}${btn('reset','Вписать')}</div>
      ${angle&&r.h?`<div class="wall-switch" role="group" aria-label="Видимость стен">
        <button data-do="walls-clear" aria-pressed="${!allWalls}">Прозрачные ближние</button>
        <button data-do="walls-solid" aria-pressed="${allWalls}">Все стены</button></div>`:''}
      <div id="canvas">${g.pts.length?roomDrawing(r):primary('room','Ввести размеры',rid)}</div>
      <div class="legend">${btn('finish',surfaces(r)[surface]+' · '+metric(r,surface),'','link')}<b>${rub(amount)}</b></div>
    </div>
    <div class="tools">${btn('surface','Все стены','walls')}${btn('surface','Пол','floor')}${btn('surface','Потолок','ceiling')}${btn('properties','Свойства')}</div>
    ${row('По комнате',rub(roomTotal(b,rid)))}${btn('finish','＋ Добавить работу','','link')}`;
}
function estimate(b){
  const groups=new Map();
  for(const l of b.rows){
    if(!l.name.toLowerCase().includes(filter.toLowerCase()))continue;
    const k=group==='Комната'?l.roomName:l.kind;
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(l);
  }
  return `<div class="tools">${primary('line','＋ Позиция')}${btn('catalog','Прайс')}${btn('variants','Варианты')}${btn('terms','Условия')}</div>
    ${p.budget!=null?row(b.total>p.budget?'Превышение бюджета':'В бюджете осталось',rub(Math.abs(p.budget-b.total))):''}
    ${p.versions.length?'<details><summary>Изменения к согласованной версии</summary>'+diffHTML(p.versions.at(-1),b)+'</details>':''}
    ${pair(input('filter','Поиск позиций',filter),select('group','Группировка',['Комната','Категория'],group))}
    ${[...groups].map(([title,rows])=>`<h3>${e(title)}</h3>
      ${rows.map(l=>`<article class="entry">
        <button data-do="line" data-id="${l.id}">${e(l.name)}<small>${e(l.kind)}${l.demo?' · демо':''}${l.client?' · заказчик':''}</small></button>
        <button class="link" data-do="formula" data-id="${l.id}">${n(l.qty)} ${e(l.unit)}</button>
        <label><span>Цена, ₽</span><input aria-label="Цена" inputmode="decimal" data-price="${l.id}" value="${l.price==null?'':l.price/100}" placeholder="Цена"></label>
        <b>${rub(l.total)}</b>
        ${l.missing.length?`<small class="warn">Уточнить: ${l.missing.join(', ')}</small>`:''}</article>`).join('')}`).join('')||'<p>Подходящих позиций пока нет.</p>'}
    ${variant(p).lines.filter(l=>l.off).map(l=>btn('toggle','Вернуть · '+l.name,l.id)).join('')}
    ${row('Работы',rub(b.work))}${row('Материалы',rub(b.materials))}${row('Прочее',rub(b.other))}
    ${row('Наценка',rub(b.extra))}${row('Скидка',rub(b.discount))}
    ${row(b.complete?'Итого':'Известная сумма',rub(b.total))}
    ${p.versions.map(v=>btn('version','✓ Согласовано №'+v.number+' · '+rub(v.total),v.id,'ok')).join('')}
    ${btn('client','Глазами клиента')}`;
}
function planStep(r,b){
  if(!r)return {title:'Добавьте первую комнату',caption:'Замеры, отделка и смета будут связаны с комнатой.',action:primary('addRoom','Добавить комнату')};
  const g=geometry(r);
  if(g.values.floor==null||!r.h||g.unplaced)return {title:'Уточните замеры',caption:'Проверьте размеры комнаты и положение проёмов.',action:primary('room','Открыть замеры',r.id)};
  const rows=b.rows.filter(l=>l.room===r.id);
  if(!rows.length)return {title:'Выберите отделку',caption:'Нажмите на стену или пол, чтобы подставить объём в смету.',action:primary('finish','Добавить работу')};
  if(rows.some(x=>x.missing.length))return {title:'Проверьте цены и объёмы',caption:'В этой комнате есть позиции, которые нужно уточнить.',action:primary('tab','Открыть смету','Смета')};
  return {title:'Замеры и позиции готовы',caption:'Откройте смету, чтобы сверить итог и показать его заказчику.',action:primary('tab','Посмотреть смету','Смета')};
}
function roomDrawing(r){
  if(angle)angle.allWalls=allWalls;
  const svg=angle&&r.h?roomSVG(geometry(r),r.h,angle,surface,r.finishes||{}):plan(r,surface,zoom,pan,null,variant(p).lines);
  return angle&&r.h?'<div class="room-volume" data-room-volume-host><div data-volume-fallback>'+svg+'</div><small class="room-volume-help">Перетащите для вращения · нажмите на стену или пол для выбора</small></div>':svg;
}
function hydrateRoomVolume(r){
  const host=$('[data-room-volume-host]');
  if(host&&r&&angle)mountRoomVolume(host,geometry(r),r.h,angle,zoom,surface,r.finishes||{});
}
function render(){
  const app=$('#app');
  if(!p){
    app.innerHTML=`<main class="welcome"><a class="simple-link" href="./">‹ Простой режим</a><h1>Объекты</h1>
      ${primary('new','Создать свой объект')}${btn('example','Открыть пример')}${btn('restore','Открыть копию')}</main>`;
    return;
  }
  const b=bill(p),r=current();
  const content=tab==='План'?canvas(r,b):tab==='Смета'?estimate(b):operations(tab,p,b);
  const side=tab==='План'?inspector(r,b):summary(b);
  const next=tab==='План'?planStep(r,b):null;
  const mainAction=next?next.action:tab==='Смета'?primary('approve','Согласовать'):tab==='Закупки'?primary('generate','Из сметы'):primary('stage','＋ Этап');
  app.innerHTML=`<aside id="left">${library()}</aside><div class="workspace">
    <header class="top">${btn('left','☰')}<div class="name">${btn('summary',p.name,'','plain')}<small id="status">${errorDrafts.has(p.id)?'Ошибка записи':'Сохранено на устройстве'}</small></div>
    ${btn('variants',variant(p).name,'','variant')}${btn('client','Для клиента','','link')}${btn('right','◫','','desktop')}</header>
    <a class="simple-link" href="./#object/${p.id}/${rid}">‹ Простой режим</a>
    <div class="roomPicker">${select('roomPicker','Комната',opts(p.rooms),rid)}${btn('variants',variant(p).name,'','mobile')}</div>
    <nav aria-label="Разделы объекта">${tabs.map(t=>`<button type="button" class="${t===tab?'active':''}" data-do="tab" data-id="${e(t)}"${t===tab?' aria-current="page"':''}>${e(t)}</button>`).join('')}</nav>
    <div class="work"><main>${next?`<section class="next-step"><small>Следующий шаг</small><strong>${e(next.title)}</strong><span>${e(next.caption)}</span></section>`:''}${p.demo?`<small class="demo">Пример · демонстрационные расценки ${btn('new','Создать свой объект','','link')}</small>`:''}${content}</main><aside id="right">${side}</aside></div>
    <footer><div class="desktop">Работы<b>${rub(b.work)}</b></div><div class="desktop">Материалы<b>${rub(b.materials)}</b></div>
    <div>${b.complete?'Итого':'Известная сумма'}<b>${rub(b.total)}</b></div>${mainAction}</footer></div>
    <button class="shade" data-do="left" aria-label="Закрыть дерево"></button>`;
  hydrateRoomVolume(r);
}
const refs=(k,title,list,value,empty='Не выбрано')=>select(k,title,[['',empty],...opts(list)],value);
const roomRef=value=>refs('room','Комната',p.rooms,value,'Весь объект');
const stageRef=value=>refs('stage','Этап',p.stages,value,'Без этапа');
const refName=(list,id)=>find(list,id)?.name||'';
let buyGroup='Этап',photoRoom='',dateFilter='';
const moneyInput=(key,label,v)=>num(key,label,v==null?'':v/100);
function operations(t,obj,b){
  if(t==='Закупки'){
    const list=p.buys.filter(x=>!x.variant||x.variant===p.active);
    const groups=new Map();
    for(const x of list){
      const k=(buyGroup==='Этап'?refName(p.stages,x.stage):buyGroup==='Поставщик'?x.supplier:refName(p.rooms,x.room))||'Общие';
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push(x);
    }
    return `<div class="tools">${btn('buy','＋ Покупка')}${btn('payment','＋ Платёж')}${btn('money','Деньги')}${btn('purchaseDoc','Список PDF')}</div>
      ${select('buyGroup','Группировать',['Этап','Помещение','Поставщик'],buyGroup)}
      ${[...groups].map(([groupName,items])=>'<h3>'+e(groupName)+'</h3>'+items.map(x=>`<article class="panel">
        ${row(x.name,n(x.qty)+' '+x.unit)}${row('Заказано / получено / возврат',[x.ordered,x.received,x.returned].map(n).join(' · '))}
        ${row('Дозаказать',n(toOrder(x)))}${row('Ожидается',n(awaiting(x)))}${row('План / факт за единицу',rub(x.plan)+' · '+rub(x.actual))}
        <small>${e([x.supplier,x.owner].filter(Boolean).join(' · '))}</small>
        ${btn('buy','Изменить',x.id,'link')}${x.receipt?btn('receipt','Чек',x.id):''}</article>`).join('')).join('')||'<p>Соберите материалы из сметы или добавьте покупку.</p>'}
      ${b.rows.filter(l=>l.client).map(l=>row('Покупает заказчик · '+l.name,n(l.qty)+' '+l.unit)).join('')}`;
  }
  const dated=[...p.stages,...p.tasks].sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'));
  const photos=p.photos.filter(x=>!photoRoom||x.room===photoRoom);
  return `<div class="tools">${btn('task','＋ Задача')}${btn('photo','＋ Фото')}${btn('payment','Платёж')}${btn('money','Деньги')}</div>
    <h3>Календарь этапов</h3>${input('dateFilter','Срок',dateFilter,'date')}
    ${dated.filter(s=>!dateFilter||s.date===dateFilter).map(s=>`<div class="panel">
      ${row(s.name,s.status)}<small>${e([s.date||'Без срока',s.owner,refName(p.stages,s.stage),refName(p.rooms,s.room)].filter(Boolean).join(' · '))}</small>
      ${(s.checks||[]).map((x,i)=>btn('check',(x.done?'☑ ':'☐ ')+x.name,s.id+':'+i,'plain')).join('')}
      <p>${e(s.issue)}</p>${btn(s.task?'task':'stage','Изменить',s.id,'link')}</div>`).join('')||'<p>На эту дату записей нет.</p>'}
    <h3>Журнал работ</h3>${refs('photoRoom','Помещение',p.rooms,photoRoom,'Все комнаты')}
    ${photos.length>1?btn('comparePhotos','Сравнить два снимка'):''}
    ${[...photos].reverse().map(x=>`<figure class="panel"><img src="${x.data}" alt="${e(x.caption)}">
      <figcaption>${e([x.phase,refName(p.rooms,x.room)||'Общие',refName(p.stages,x.stage)].filter(Boolean).join(' · '))}
      <p>${e(x.caption)}</p></figcaption></figure>`).join('')}`;
}
function financeHTML(){
  const f=finances(p);
  return row('Получено',rub(f.paid))+(p.versions.length?row(f.debt<0?'Переплата':'Остаток',rub(Math.abs(f.debt))):row('Остаток','После согласования'))+
    row('Плановая прибыль',rub(f.profit))+row('Фактические расходы',rub(f.expenses))+row('Денежный остаток',rub(f.balance))+
    (f.profit==null?'<small>Укажите себестоимость каждой позиции. Для собственных работ без затрат введите 0.</small>':'')+
    (p.buys.some(b=>b.received>b.returned&&b.actual==null)?'<small class="warn">В расходах учтены только известные цены.</small>':'');
}
function warnings(b){
  const next=[];
  for(const x of p.buys){
    if(x.variant&&x.variant!==p.active)continue;
    if(x.actual!=null&&x.plan!=null&&x.actual>x.plan)next.push(btn('buy','Выше плана · '+x.name,x.id,'warn'));
    if(toOrder(x)>0)next.push(btn('buy','Дозаказать '+n(toOrder(x))+' '+x.unit+' · '+x.name,x.id,'plain'));
  }
  for(const r of p.rooms)if(!r.h||!geometry(r).pts.length||geometry(r).unplaced)next.push(btn('room','Уточнить замер · '+r.name,r.id,'plain'));
  for(const l of b.rows)if(l.missing.length)next.push(btn('line','Уточнить '+l.missing.join(', ')+' · '+l.name,l.id,'warn'));
  if(b.rows.length&&(!p.versions.length||compare(p.versions.at(-1),b).rows.length))next.push(btn('variants','Требуется согласование','','link'));
  return next.join('')||'<small>Нет открытых предупреждений</small>';
}
async function photoData(file){
  if(!file?.size)throw Error('Выберите снимок');
  if(!['image/jpeg','image/webp','image/png'].includes(file.type))throw Error('Поддерживаются JPEG, PNG и WebP');
  const bitmap=await createImageBitmap(file);bitmap.close();
  return new Promise((ok,no)=>{
    const reader=new FileReader();
    reader.onload=()=>ok(reader.result);reader.onerror=()=>no(Error('Не удалось прочитать снимок'));
    reader.readAsDataURL(file);
  });
}
function editBuy(id){
  const b=find(p.buys,id)||{id:uid(),unit:'шт.',room:rid,variant:p.active};
  dialog('Покупка',input('name','Материал',b.name)+pair(num('qty','Нужно',b.qty),input('unit','Единица',b.unit))+
    pair(roomRef(b.room),stageRef(b.stage))+pair(input('supplier','Поставщик',b.supplier),input('owner','Ответственный',b.owner))+
    pair(num('ordered','Заказано',b.ordered||0),num('received','Получено',b.received||0),num('returned','Возврат',b.returned||0))+
    pair(moneyInput('plan','План за ед., ₽',b.plan),moneyInput('actual','Факт за ед., ₽',b.actual))+
    input('receipt','Фото чека','','file')+'<div id="live"></div>',async d=>{
      const item=read(d);item.name=required(d,'name');item.unit=required(d,'unit');
      if(d.get('receipt').size)item.receipt=await photoData(d.get('receipt'));
      await change(obj=>update(obj.buys,item));
    },'Готово',d=>{
      const item=read(d);
      $('#live').innerHTML=row('Дозаказать',n(toOrder(item)))+row('Ожидается',n(awaiting(item)))+row('Расход',rub(spent(item)));
    });
  function read(d){
    const x={...b,plan:price(d,'plan'),actual:price(d,'actual')};
    for(const k of ['room','stage','supplier','owner'])x[k]=text(d,k);
    for(const k of ['qty','ordered','received','returned'])x[k]=number(d,k,true);
    if(x.returned>x.received)throw Error('Возврат больше полученного количества.');
    return x;
  }
}
function generate(){
  const list=shopping(p);
  if(!list.length)return message('Нет материалов с известным количеством для мастера.');
  dialog('Из сметы',select('combine','Одинаковые артикулы',['Объединить','Отдельно'])+stageRef('')+input('supplier','Поставщик')+'<div id="live"></div>',d=>{
    const items=shopping(p,text(d,'combine')==='Объединить');
    for(const item of items){item.stage=text(d,'stage');item.supplier=text(d,'supplier')}
    return change(obj=>collect(obj,items));
  },'Собрать',d=>{
    $('#live').innerHTML=shopping(p,text(d,'combine')==='Объединить').map(x=>row(x.name,n(x.qty)+' '+x.unit)+
      (x.saved?row('Экономия',n(x.saved)+' '+x.unit+(x.plan!=null?' · '+rub(product(x.saved,x.plan)) :'')):'')).join('');
  });
}
function payment(){
  dialog('Движение денег',select('type','Операция',['Аванс','Оплата','Возврат','Расход'])+
    num('amount','Сумма, ₽')+input('date','Дата',today(),'date')+input('note','Пояснение'),d=>change(obj=>{
      obj.payments.push({id:uid(),type:text(d,'type'),date:text(d,'date'),amount:cents(number(d,'amount',true)),note:text(d,'note')});
    }));
}
function editStage(id,task){
  const key=task?'tasks':'stages';
  const s=find(p[key],id)||{id:uid(),task};
  dialog(task?'Задача':'Этап',input('name','Название',s.name)+(task?pair(stageRef(s.stage),roomRef(s.room)):'')+
    select('status','Состояние',['Не начат','В работе','Готов'],s.status)+pair(input('owner','Исполнитель',s.owner),input('date','Срок',s.date,'date'))+
    '<label>Приёмка · один пункт на строку<textarea name="checks">'+e(s.checks?.map(x=>x.name).join('\n'))+'</textarea></label>'+input('issue','Замечания',s.issue),
    d=>change(obj=>{
      const item={...s,name:required(d,'name')};
      for(const k of ['status','owner','date','issue','room','stage'])item[k]=text(d,k);
      item.checks=text(d,'checks').split('\n').map(x=>x.trim()).filter(Boolean).map(name=>({name,done:s.checks?.some(x=>x.name===name&&x.done)||false}));
      update(obj[key],item);
    }));
}
function photo(){
  dialog('Фото работ','<label>Галерея<input type="file" accept="image/*" name="file"></label><label>Камера<input type="file" capture="environment" accept="image/*" name="camera"></label>'+
    roomRef(rid)+stageRef('')+select('phase','Момент',['До','В процессе','После'])+input('caption','Подпись'),async d=>{
    const data=await photoData(d.get('camera').size?d.get('camera'):d.get('file'));
    photoRoom='';
    await change(obj=>obj.photos.push({id:uid(),data,room:text(d,'room'),stage:text(d,'stage'),phase:text(d,'phase'),caption:text(d,'caption')}));
  });
}
function comparePhotos(){
  const options=p.photos.map((x,i)=>[x.id,(i+1)+' · '+(x.phase||'')+' '+(x.caption||'')]);
  dialog('Сравнение',pair(select('a','Первый',options,options[0][0]),select('b','Второй',options,options[1][0]))+'<div id="live"></div>',null,'',d=>{
    $('#live').innerHTML=pair(...['a','b'].map(k=>'<img alt="Снимок" src="'+find(p.photos,text(d,k)).data+'">'));
  });
}
function summary(b){
  return `<h2>${e(p.name)}</h2>${row('Согласовано',rub(p.versions.at(-1)?.total))}
    ${row('Этап',p.stages.filter(s=>s.status==='В работе').map(s=>s.name).join(' · ')||'Не выбран')}
    ${financeHTML()}<h3>Требует внимания</h3>${warnings(b)}<hr>
    ${btn('star',p.star?'Убрать из избранного':'В избранное')}${btn('duplicate','Дублировать')}${btn('archive',p.archived?'Из архива':'В архив')}
    ${btn('backup','Скачать копию с фото')}${btn('restore','Открыть копию')}`;
}
function opening(o={},factor=1){
  const k=uid();
  return `<fieldset data-hole="${k}">${pair(select(k+'type','Проём',['Дверь','Окно','Проход'],o.type),num(k+'wall','№ стены',o.wall==null?'':o.wall+1))}
    ${pair(...['w','h','x','y'].map((a,i)=>num(k+a,['Ширина','Высота','От угла','От пола'][i],o[a]==null?(i>1?0:''):clean(o[a]*factor))))}
    ${btn('remove','Убрать проём','','danger')}</fieldset>`;
}
const factors={'м':1,'см':100,'мм':1000};
function editRoom(id,dim){
  if(p.rooms.some(x=>x.anchor?.id===id||x.id===id&&x.anchor)||p.doors?.some(d=>d.a===id||d.b===id))
    throw Error('Связанные размеры меняются на плане квартиры. Вернитесь в простой режим и выберите комнату → Размеры.');
  const draftKey='room:'+p.id+':'+(id||'new');
  const stored=sessionStorage.getItem(draftKey);
  const old=stored?JSON.parse(stored):find(p.rooms,id)||room('');
  
  let factor=factors[old.unit];
  const len=k=>old[k]==null?'':clean(old[k]*factor);
  const html=`<div id="live" class="mini"></div>${input('name','Комната',old.name)}
    ${pair(select('shape','Форма',['Прямоугольник','Г-образная','Контур'],old.shape),select('unit','Все размеры',Object.keys(factors),old.unit))}
    <div id="sizes">${pair(num('l','Длина',len('l')),num('w','Ширина',len('w')))}</div>
    <div id="cut">${pair(num('cutX','Вырез по длине',len('cutX')),num('cutY','Вырез по ширине',len('cutY')))}</div>
    <div id="points"><label>Вершины по порядку, X и Y через пробел. Контур замкнётся автоматически.
      <textarea name="points">${(old.points||[]).map(pt=>pt.map(x=>clean(x*factor)).join(' ')).join('\n')}</textarea></label>
      ${btn('snap','Привязать к ближайшим осям углов')}</div>
    ${num('h','Высота',len('h'))}<div id="holes">${old.openings.map(o=>opening(o,factor)).join('')}</div>
    ${btn('hole','＋ Дверь или окно','','link')}
    ${Object.keys(old.manual).length?'<p class="warn">Останутся ручными: '+Object.keys(old.manual).map(k=>e(surfaces(old)[k])).join(', ')+'</p>':''}`;
  function read(d){
    const unit=text(d,'unit'),scale=factors[unit],shape=text(d,'shape');
    const r={...old,name:text(d,'name'),shape,unit,openings:[]};
    for(const k of ['l','w','h','cutX','cutY'])r[k]=number(d,k)==null?null:clean(number(d,k)/scale);
    if(shape==='Контур')r.points=text(d,'points').split(/\n+/).map(s=>{
      const xy=s.trim().split(/\s+/);
      if(xy.length!==2)throw Error('Для каждой вершины нужны X и Y.');
      return xy.map(x=>clean(parse(x,true)/scale));
    });
    for(const el of body.querySelectorAll('[data-hole]')){
      const k=el.dataset.hole,wall=number(d,k+'wall');
      if(wall!=null&&(!Number.isInteger(wall)||wall<1))throw Error('Введите номер стены.');
      const o={wall:wall==null?null:wall-1,type:text(d,k+'type')};
      for(const a of ['w','h','x','y'])o[a]=clean(number(d,k+a,true)/scale);
      const prev=old.openings.find(item=>item.entryId&&item.wall===o.wall&&item.type===o.type&&item.x===o.x&&o.y===0);
      if(prev)Object.assign(o,{entryId:prev.entryId,opens:prev.opens,hinge:prev.hinge});
      r.openings.push(o);
    }
    return r;
  }
  dialog('Замер',html,async d=>{
    const r=read(d);required(d,'name');
    const g=geometry(r);
    if(!g.pts.length||!r.h)throw Error('Нужны размеры и высота.');
    if(p.variants.some(v=>v.lines.some(l=>l.room===r.id&&!surfaces(r)[l.source])))throw Error('Сначала перенесите строки с удаляемых стен.');
    await change(obj=>update(obj.rooms,r));sessionStorage.removeItem(draftKey);rid=r.id;tab='План';render();
  },'Готово',d=>{
    const shape=text(d,'shape');
    $('#sizes').hidden=shape==='Контур';$('#cut').hidden=shape!=='Г-образная';$('#points').hidden=shape!=='Контур';
    const newFactor=factors[text(d,'unit')];
    if(factor!==newFactor){
      for(const el of body.querySelectorAll('[inputmode=decimal],textarea')){
        if(el.name.endsWith('wall'))continue;
        el.value=el.value.replace(/\d+(?:[.,]\d+)?/g,x=>clean(parse(x)*newFactor/factor));
      }
      factor=newFactor;d=new FormData(form);
    }
    const r=read(d),g=geometry(r);
    if(JSON.stringify(r)!==JSON.stringify(old))sessionStorage.setItem(draftKey,JSON.stringify(r));
    $('#live').innerHTML=plan(r)+row('Пол · стены',n(g.values.floor)+' м² · '+n(g.values.walls)+' м²');
  });
  if(stored)body.insertAdjacentHTML('afterbegin','<p class="warn">Восстановлен черновик замера.</p>'+btn('resetDraft','Сбросить черновик',id));
  if(dim!=null){
    const target=form.elements[old.shape==='Контур'?'points':old.shape==='Г-образная'?['l','w','cutX','cutY','l','w'][dim]:dim%2?'w':'l'];
    target.focus();target.select();
  }
}
function describeDialog(){
  dialog('Опиши комнату','<label>Описание новой комнаты<textarea name="phrase" placeholder="Спальня 4 на 3, высота 2,7, дверь 90 на 200 см, стены покрасить"></textarea></label><div id="live"></div>',async d=>{
    const {r,sets}=describe(text(d,'phrase'));
    if(!r.l||!r.w||!r.h)throw Error('Уточните длину, ширину и высоту.');
    geometry(r);
    await change(obj=>{
      obj.rooms.push(r);
      for(const set of sets)if(d.has(set))apply(variant(obj),suggest(obj,r,null,set));
    });
    rid=r.id;surface='floor';render();
    if(r.openings.length)editRoom(rid);
  },'Добавить',d=>{
    const {r,sets}=describe(text(d,'phrase'));
    const g=geometry(r);
    $('#live').innerHTML=row(r.name,[r.l,r.w,r.h].map(n).join(' × ')+' м')+
      row('Пол / чистые стены',n(g.values.floor)+' / '+n(g.values.walls)+' м²')+
      r.openings.map(o=>row(o.type,n(o.w)+' × '+n(o.h)+' м')).join('')+
      (g.unplaced?'<p class="warn">Уточните стены, отступы и высоту окон от пола после добавления.</p>':'')+
      (!r.h||!r.l||!r.w?'<p class="warn">Уточните недостающие размеры.</p>':'')+
      sets.map(set=>'<label class="check"><input type="checkbox" checked name="'+e(set)+'">'+e(set)+'</label>').join('');
  });
  const live=preview;
  let previous='';
  preview=d=>{if(previous!==text(d,'phrase')){previous=text(d,'phrase');live(d)}};
}
function extra(){
  dialog('Отдельная поверхность',select('kind','Тип',['Откос','Ниша','Колонна','Участок'])+input('name','Название')+pair(num('w','Развёртка, м'),num('h','Высота, м'))+num('count','Количество',1),async d=>{
    const item={id:uid(),name:text(d,'kind')+' · '+required(d,'name'),w:number(d,'w',true),h:number(d,'h',true),count:number(d,'count',true)};
    await change(obj=>find(obj.rooms,rid).extras.push(item));surface=item.id;render();
  });
}
const parameters={pack:'Фасовка',waste:'Запас, %',rate:'Расход на м²',layers:'Слоёв',thickness:'Толщина, мм',width:'Ширина, м',allowance:'Припуск, м',repeat:'Раппорт, м'};
const params=(l,k='')=>pair(...Object.keys(parameters).filter(a=>l[a]!==undefined).map(a=>num(k+a,parameters[a],l[a])));
function readParams(l,d,k=''){
  for(const a of Object.keys(parameters))if(d.has(k+a))l[a]=number(d,k+a);
}
function details(l){
  return `<small>${e(l.surface)} · ${e(l.formula)}</small>${row(n(l.qty)+' '+l.unit+' × '+rub(l.price),rub(l.total))}
    ${l.missing.length?'<small class="warn">Уточнить: '+l.missing.join(', ')+'</small>':''}`;
}
function finish(){
  const r=current();
  if(!r)return editRoom();
  const sets=[...new Set(p.catalog.map(l=>l.set))];
  const first=surface==='floor'?'Ламинат':surface==='ceiling'?'Потолок':surface==='base'?'Плинтус':'Подготовка и покраска';
  const preferred=sets.includes(first)?first:sets[0];
  dialog(surfaces(r)[surface]+' · '+metric(r,surface),select('set','Набор',sets,preferred)+'<div id="items"></div>'+btn('line','Своя позиция','','link'),async d=>{
    const lines=read(d);
    if(!lines.length){message('Новых позиций нет');return}
    await change(obj=>apply(variant(obj),lines));
    message('Смета обновлена');
  },'Добавить');
  let list=[];
  function read(d){
    return list.flatMap((l,i)=>{
      if(!d.has('use'+i))return [];
      const line={...l,price:price(d,'price'+i)};
      if(l.source==='manual')line.qty=number(d,'qty'+i);
      if(line.price!==l.price)line.demo=false;
      readParams(line,d,i+'-');
      return [line];
    });
  }
  function show(){
    const set=form.elements.set.value;
    list=suggest(p,r,surface,set);
    const existing=bill(p).rows.filter(l=>l.room===rid&&(l.source===surface||surface.startsWith('wall')&&l.source==='walls'));
    $('#items').innerHTML=existing.map(l=>btn('line',l.name+' · '+rub(l.total),l.id,'plain')).join('')+list.map((l,i)=>{
      const duplicate=variant(p).lines.some(x=>x.catalogId===l.catalogId&&x.room===rid&&x.source===l.source);
      return `<fieldset><label class="check"><input type="checkbox" name="use${i}" ${duplicate?'disabled':'checked'}>${e(l.name)}${duplicate?' · уже добавлено':''}</label>
        ${l.source==='manual'?num('qty'+i,'Количество, '+l.unit):''}
        ${num('price'+i,'Цена, ₽ за '+l.unit+(l.demo?' · демо':''),l.price==null?'':l.price/100)}
        ${l.calc&&l.pack!==undefined?'<details><summary>Расход и фасовка</summary>'+params(l,i+'-')+'</details>':''}</fieldset>`;
    }).join('')+'<div id="live"></div>';
    refresh();
  }
  preview=d=>{
    const lines=read(d);
    const rows=lines.map(l=>calculate(l,r));
    const draft=clone(variant(p));
    apply(draft,lines);
    const total=bill(p,draft);
    $('#live').innerHTML=rows.map(details).join('')+row('По комнате',rub(roomTotal(total,r.id)))+
      row(total.complete?'Итого по объекту':'Известная сумма',rub(total.total));
  };
  form.elements.set.onchange=show;show();
}
function editLine(id,catalog=false){
  const list=catalog?p.catalog:variant(p).lines;
  const l=find(list,id)||{id:uid(),name:'',kind:kinds[0],source:current()?surface:'manual',room:rid,unit:current()?measureUnit(surface):'шт.',price:null};
  const r=find(p.rooms,l.room);
  const html=input('name','Наименование',l.name)+select('kind','Раздел',kinds,l.kind)+
    (catalog?input('set','Название набора',l.set||'Мои работы'):select('room','Помещение',[['','Весь объект'],...opts(p.rooms)],l.room))+
    select('source','Источник объёма',Object.entries(surfaces(catalog?room():r)),l.source)+
    pair(select('unit','Единица',units,l.unit),num('qty','Объём вручную',l.qty))+
    pair(num('price','Цена, ₽'+(l.demo?' · демо':''),l.price==null?'':l.price/100),num('cost','Себестоимость, ₽',l.cost==null?'':l.cost/100))+
    params(l)+input('sku','Артикул',l.sku)+input('note','Служебное примечание',l.note)+
    (catalog?'':select('client','Кто покупает',['Мастер','Заказчик'],l.client?'Заказчик':'Мастер'))+
    (id&&!catalog?select('operation','При сохранении',['Изменить / переместить','Копировать','Отключить','Удалить']):'');
  dialog(catalog?'Прайс':'Позиция',html,async d=>{
    const item={...l,name:required(d,'name'),source:text(d,'source'),unit:text(d,'unit'),kind:text(d,'kind'),price:price(d,'price'),cost:price(d,'cost'),note:text(d,'note'),sku:text(d,'sku'),qty:number(d,'qty')};
    if(item.price!==l.price)item.demo=false;
    readParams(item,d);
    if(catalog)item.set=required(d,'set');
    else {
      item.room=text(d,'room');item.client=text(d,'client')==='Заказчик';
      if(text(d,'operation')==='Копировать')item.id=uid();
      if(text(d,'operation')==='Отключить')item.off=true;
    }
    await change(obj=>{
      if(text(d,'operation')==='Удалить')variant(obj).lines=variant(obj).lines.filter(x=>x.id!==l.id);
      else update(catalog?obj.catalog:variant(obj).lines,item);
    });
  });
  if(!catalog)form.elements.room.onchange=()=>{
    const source=form.elements.source;
    const target=find(p.rooms,form.elements.room.value);
    source.closest('label').outerHTML=select('source','Источник объёма',Object.entries(surfaces(target)),source.value);
  };
}
let clientBill;
function client(b=bill(p),type='Подробная смета'){
  clientBill=b;
  const types=['Подробная смета','Краткая смета','Акт выполненных работ'];
  if(!b.number||b.rooms?.length)types.push('Лист замеров');
  if(!b.number&&p.versions.length)types.push('Лист согласования');
  if(type==='Закупки')types.splice(0,types.length,type);
  $('#paper').innerHTML=documentHTML(p,b,type);
  dialog(type==='Закупки'?'Для мастера':'Глазами клиента',select('documentType','Документ',types,type)+
    (type.includes('смета')?btn('xlsx','Смета XLSX'):'')+'<div class="preview">'+$('#paper').innerHTML+'</div>',()=>window.print(),'PDF');
  form.elements.documentType.onchange=()=>client(b,form.elements.documentType.value);
}
function diffHTML(before,after){
  const delta=compare(before,after);
  const describe=l=>l?n(l.qty)+' '+l.unit+' × '+rub(l.price)+' = '+rub(l.total)+(l.client?' · заказчик':''):'—';
  return row(delta.diff<0?'Экономия':'Разница',rub(Math.abs(delta.diff)))+
    delta.rows.map(({a,b,label,diff})=>`<div class="change">${row(label+' · '+(b||a).roomName+' · '+(b||a).name,rub(diff))}
    <small>${e(describe(a))} → ${e(describe(b))}</small></div>`).join('')+
    (before.terms!==after.terms?'<p>Изменены условия</p>':'');
}
function versions(){
  const v=variant(p),b=bill(p),last=p.versions.at(-1);
  const names=['Базовый','Оптимальный','Премиум'].filter(name=>!p.variants.some(x=>x.name===name));
  const options=p.variants.map(other=>{
    const alt=bill(p,other);
    return `<fieldset>${btn('chooseVariant',other.name+' · '+rub(alt.total)+(alt.complete?'':' · неполная'),other.id,other===v?'active':'')}
      ${other!==v?diffHTML(b,alt):'<small>Выбранный вариант</small>'}</fieldset>`;
  }).join('');
  const savings=b.rows.filter(l=>!l.client&&l.total>0).map(l=>{
    const copy={...v,lines:v.lines.filter(x=>x.id!==l.id)};
    return btn('exclude','Исключить · '+l.roomName+' · '+l.name+' · −'+rub(b.total-bill(p,copy).total),l.id,'plain');
  }).join('');
  dialog('Варианты',`<p>Сравнение с «${e(v.name)}»</p>${options}
    ${input('name','Копия выбранного варианта',names[0]||v.name+' · копия')}
    ${last?'<h3>От согласованной №'+last.number+'</h3>'+diffHTML(last,b)+btn('fromVersion','Создать черновик по версии',last.id):''}
    <details><summary>Что можно исключить</summary>${savings}</details>`,async d=>{
      const name=required(d,'name');
      if(p.variants.some(x=>x.name===name))throw Error('Это название занято.');
      await change(obj=>{
        const copy={...clone(variant(obj)),name,id:uid()};
        obj.variants.push(copy);obj.active=copy.id;
      });
    },'Создать');
}
function terms(){
  const v=variant(p);
  dialog('Условия',num('budget','Бюджет, ₽',p.budget==null?'':p.budget/100)+
    pair(num('markup','Наценка на строки, %',v.markup),num('discount','Скидка после наценки, %',v.discount))+
    input('terms','Условия для клиента',v.terms)+input('reason','Причина изменений',v.reason)+input('note','Служебная заметка',p.note)+
    '<div id="live"></div>',d=>change(obj=>{
      Object.assign(variant(obj),read(d));obj.budget=price(d,'budget');obj.note=text(d,'note');
    }),'Готово',d=>{
      const b=bill(p,{...v,...read(d)});
      $('#live').innerHTML=row('База',rub(b.base))+row('Наценка',rub(b.extra))+row('Скидка',rub(b.discount))+row('Итого',rub(b.total));
    });
  function read(d){
    const discount=number(d,'discount',true);
    if(discount>100)throw Error('Скидка больше 100%.');
    return {markup:number(d,'markup',true),discount,terms:text(d,'terms'),reason:text(d,'reason')};
  }
}
function refreshPrices(){
  const v=variant(p);
  const changes=v.lines.flatMap(l=>{
    const item=find(p.catalog,l.catalogId);
    return item&&item.price!==l.price?[{l,item}]:[];
  });
  dialog('Обновить цены',changes.map(({l,item})=>`<label class="check"><input type="checkbox" name="${l.id}" checked>
    ${e(l.name)} · ${rub(l.price)} → ${rub(item.price)}</label>`).join('')||'Все цены актуальны',changes.length?d=>change(obj=>{
      for(const {l,item} of changes)if(d.has(l.id))Object.assign(find(variant(obj).lines,l.id),{price:item.price,demo:item.demo});
    }):null);
}
function catalog(){
  dialog('Прайс',btn('price','＋ Позиция')+btn('updatePrices','Обновить смету')+
    btn('priceXlsx','XLSX')+btn('csv','CSV')+btn('import','Импорт')+input('catalogSearch','Поиск по названию')+'<div id="list"></div>');
  const show=()=>{
    $('#list').innerHTML=p.catalog.filter(l=>l.name.toLowerCase().includes(form.elements.catalogSearch.value.toLowerCase()))
      .map(l=>btn('price',l.set+' · '+l.name+' · '+rub(l.price)+(l.demo?' (демо)':''),l.id,'plain')).join('');
  };
  form.elements.catalogSearch.oninput=show;show();
}
function snap(){
  const el=form.elements.points;
  const axes=[[],[]],tol=.03*factors[form.elements.unit.value];
  el.value=el.value.trim().split(/\n+/).map(s=>s.trim().split(/\s+/).map((token,i)=>{
    const x=parse(token,true);
    if(!axes[i])throw Error('Для каждой вершины нужны X и Y');
    const near=axes[i].filter(y=>Math.abs(x-y)<=tol).sort((a,b)=>Math.abs(a-x)-Math.abs(b-x))[0];
    if(near==null)axes[i].push(x);
    return near??x;
  }).join(' ')).join('\n');
  refresh();
}
async function action(a,id){
  const r=current();
  if(a==='resetDraft'){sessionStorage.removeItem('room:'+p.id+':'+(id||'new'));return editRoom(id)}
  if(a==='walls-clear'||a==='walls-solid'){allWalls=a==='walls-solid';return render()}
  if(a==='volume'){angle=angle==null?initialOrbit():null;zoom=1;pan=[0,0];return render()}
  if(a==='describe')return describeDialog();
  if(a==='xlsx')return clientSheet(p,clientBill,form.elements.documentType?.value);
  if(a==='purchaseDoc')return client(bill(p),'Закупки');
  if(a==='priceXlsx'||a==='csv')return priceExport(p,a==='csv');
  if(a==='import')return dialog('Прайс',input('file','CSV или XLSX','','file'),async d=>{
    const rows=await readPrice(d.get('file'));
    if(rows.length<2)throw Error('Нет строк прайса');
    const columns=Array.from(rows[0],(x,i)=>[i,x||'Столбец '+(i+1)]);
    const fields=['nameCol','unitCol','priceCol','kindCol','setCol','skuCol','demoCol'];
    const labels=['Название','Единица','Цена','Категория','Набор','Артикул','Демо'];
    const html=fields.map((k,i)=>select(k,labels[i],i<3?columns:[['','Пропустить'],...columns],columns[i]?i:'')).join('');
    dialog('Сопоставление',html+'<div id="live"></div>',data=>change(obj=>{
      for(const {item} of mapped(p,rows,data))update(obj.catalog,item);
    }),'Применить',data=>{
      $('#live').innerHTML=mapped(p,rows,data).map(({old,item})=>row(item.name,(old?rub(old.price):'Новая')+' → '+rub(item.price))).join('');
    });
  },'Далее');
  if(a==='buy')return editBuy(id);
  if(a==='generate')return generate();
  if(a==='stage'||a==='task')return editStage(id,a==='task');
  if(a==='payment')return payment();
  if(a==='money')return dialog('Деньги',financeHTML()+p.payments.map(x=>row(x.date+' · '+x.type+' '+(x.note||''),rub(x.amount))).join('')+btn('payment','＋ Платёж'));
  if(a==='receipt')return dialog('Чек','<img alt="Чек" src="'+find(p.buys,id).receipt+'">');
  if(a==='photo')return photo();
  if(a==='comparePhotos')return comparePhotos();
  if(a==='check'){
    const [key,index]=id.split(':');
    return change(obj=>{
      const check=find([...obj.stages,...obj.tasks],key).checks[index];
      check.done=!check.done;
    });
  }
  if(a==='snap')return snap();
  if(a==='terms')return terms();
  if(a==='updatePrices')return refreshPrices();
  if(a==='exclude'){
    await change(obj=>find(variant(obj).lines,id).off=true);return versions();
  }
  if(a==='fromVersion'){
    const v=find(p.versions,id);
    if(!v.source)throw Error('В старой версии нет снимка замеров.');
    await change(obj=>{
      const copy={...clone(v.source),name:'По версии №'+v.number,id:uid()};
      if(copy.lines.some(l=>l.room&&!find(obj.rooms,l.room)))throw Error('Помещение этой версии удалено.');
      obj.variants.push(copy);obj.active=copy.id;
    });
    sheet.close();return;
  }
  if(a==='close')return sheet.close();
  if(a==='left')return document.body.classList.toggle(matchMedia('(max-width:980px)').matches?'drawer':'hideLeft');
  if(a==='right')return document.body.classList.toggle('hideRight');
  if(a==='theme')return document.body.classList.toggle('dark');
  if(a==='new'){document.body.classList.remove('drawer');return dialogNew()}
  if(a==='example'){const obj=example();await persist(obj);choose(obj.id);return}
  if(a==='choose')return choose(id);
  if(a==='selectRoom'){rid=id;surface='floor';zoom=1;pan=[0,0];tab='План';document.body.classList.remove('drawer');return render()}
  if(a==='tab'){tab=id;render();window.scrollTo(0,0);return}
  if(a==='summary')return dialog('Объект',summary(bill(p)));
  if(a==='properties')return dialog('Свойства',inspector(r,bill(p)));
  if(a==='room'||a==='addRoom'){document.body.classList.remove('drawer');return editRoom(id)}
  if(a==='dimension'&&!sheet.open)return editRoom(rid,+id);
  if(a==='hole'){
    $('#holes').insertAdjacentHTML('beforeend',opening({wall:0},factors[form.elements.unit.value]));
    $('#holes').lastElementChild.scrollIntoView();return;
  }
  if(a==='extra')return extra();
  if(a==='deleteRoom'&&(p.rooms.some(x=>x.anchor?.id===rid)||p.doors?.some(d=>d.a===rid||d.b===rid)))
    throw Error('Сначала удалите общую дверь и отсоедините соседние комнаты на плане квартиры.');
  if(a==='deleteRoom')return dialog('Удалить комнату?',`<p>${e(r.name)}. Удалятся связанные строки во всех черновиках. Фото и закупки станут общими.</p>`,async()=>change(obj=>{
    obj.rooms=obj.rooms.filter(x=>x.id!==rid);
    for(const v of obj.variants)v.lines=v.lines.filter(l=>l.room!==rid);
    for(const x of [...obj.photos,...obj.buys,...obj.tasks])if(x.room===rid)x.room='';
  }),'Удалить');
  if(a==='surface'&&(!sheet.open||!$('#live'))){
    surface=id;render();return finish();
  }
  if(a==='manual')return dialog('Ручное значение',num('value',surfaces(r)[surface]+', '+measureUnit(surface),geometry(r).values[surface]),async d=>change(obj=>find(obj.rooms,rid).manual[surface]=number(d,'value',true)));
  if(a==='auto'){await change(obj=>delete find(obj.rooms,rid).manual[surface]);sheet.close();return}
  if(a==='finish')return finish();
  if(a==='zoom'||a==='reset'){
    if(a==='reset'){zoom=1;pan=[0,0];if(angle)angle=initialOrbit()}else zoom=Math.min(5,Math.max(.3,zoom*Number(id)));
    return render();
  }
  if(a==='undo'||a==='redo'){
    const [from,to]=a==='undo'?[undo,redo]:[redo,undo];
    if(!from.length)return message('Нет действий');
    const before=p;
    await persist({...from.at(-1),rev:p.rev},false);
    from.pop();to.push(before);return;
  }
  if(a==='line'||a==='price')return editLine(id,a==='price');
  if(a==='formula')return dialog('Расчёт',details(find(bill(p).rows,id)));
  if(a==='catalog')return catalog();
  if(a==='toggle')return change(obj=>find(variant(obj).lines,id).off=false);
  if(a==='client')return client();
  if(a==='version')return client(find(p.versions,id));
  if(a==='approve')return dialog('Согласование',row('Итого',rub(bill(p).total)),()=>change(approve),'Подтвердить');
  if(a==='variants')return versions();
  if(a==='chooseVariant'){await change(obj=>obj.active=id);sheet.close();return}
  if(a==='backup')return download('Объект-2.json',await backup(errorDrafts.get(p.id)||p));
  if(a==='restore')return dialog('Восстановить',input('file','Копия JSON','','file'),async d=>{
    const obj=await restore(await d.get('file').text());await persist(obj);choose(obj.id);
  });
  if(a==='star'||a==='archive'){
    await change(obj=>{const key=a==='star'?'star':'archived';obj[key]=!obj[key]});
    sheet.close();return;
  }
  if(a==='duplicate'){
    const obj={...clone(p),id:uid(),rev:0,name:p.name+' · копия'};await persist(obj);choose(obj.id);sheet.close();return;
  }
}
document.addEventListener('click',async ev=>{
  const target=ev.target.closest('[data-do]');
  const volume=ev.target.closest('[data-room-volume]');
  const hit=volume?pickRoomVolume(volume,ev.clientX,ev.clientY):ev.target.closest('[data-volume-fallback] [data-surface]')?.dataset.surface;
  if((!target&&!hit)||busy)return;
  ev.preventDefault();
  if(target?.dataset.do==='remove'){target.closest('fieldset').remove();refresh();return}
  busy=true;
  try{await action(hit?'surface':target.dataset.do,hit||target.dataset.id||'')}
  catch(err){if(sheet.open)$('#error').textContent=err.message;else message(err.message)}
  finally{busy=false}
});
document.addEventListener('change',async ev=>{
  const t=ev.target;
  try{
    if(t.name==='roomPicker')return action('selectRoom',t.value);
    if(t.name==='surface'){surface=t.value;render();if(sheet.open)dialog('Свойства',inspector(current(),bill(p)))}
    if(t.name==='buyGroup'){buyGroup=t.value;render()}
    if(t.name==='dateFilter'){dateFilter=t.value;render()}
    if(t.name==='photoRoom'){photoRoom=t.value;render()}
    if(t.name==='mode'){mode=t.value;render()}
    if(t.name==='group'){group=t.value;render()}
    if(t.dataset.price){
      const amount=cents(parse(t.value));
      await change(obj=>{const l=find(variant(obj).lines,t.dataset.price);l.price=amount;l.demo=false});
    }
  }catch(err){message(err.message);render()}
});
document.addEventListener('input',ev=>{
  const el=ev.target;
  if(el.id==='search'||el.name==='filter'){
    const pos=el.selectionStart;
    if(el.id==='search')search=el.value;else filter=el.value;
    render();
    const next=$(el.id?'#search':'[name=filter]');next.focus();next.setSelectionRange(pos,pos);
  }
});
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>message('Автономный режим недоступен'));
open().then(list=>{
  objects=list;
  const [id,roomId,section]=location.hash.slice(1).split('/');
  const selected=find(list,id)||list.find(x=>!x.archived)||list[0];
  if(!selected)return render();
  choose(selected.id,find(selected.rooms,roomId)?.id);
  if(section==='volume'&&current()?.h)angle=initialOrbit();
  if(section==='progress')tab='Ход работ';
  if(section==='shopping')tab='Закупки';
  if(section==='estimate')tab='Смета';
  render();
}).catch(err=>$('#app').textContent='Ошибка хранилища: '+err.message);
let drag=null,suppress=false;
document.addEventListener('pointerdown',ev=>{
  const drawing=ev.target.closest('#canvas svg,#canvas [data-room-volume]');
  if(!drawing||!ev.isPrimary||ev.button!==0)return;
  const width=drawing.getBoundingClientRect().width;
  if(!width)return;
  suppress=false;
  drag={id:ev.pointerId,x:ev.clientX,y:ev.clientY,pan,angle,host:$('#canvas'),scale:460/width,moved:false};
});
document.addEventListener('pointermove',ev=>{
  if(!drag||drag.id!==ev.pointerId||!drag.host.isConnected)return;
  const dx=ev.clientX-drag.x,dy=ev.clientY-drag.y;
  if(!drag.moved&&Math.hypot(dx,dy)<5)return;
  if(!drag.moved){
    drag.moved=true;
    try {drag.host.setPointerCapture(ev.pointerId)} catch {}
  }
  suppress=true;
  const fallback=drag.host.querySelector('[data-volume-fallback]');
  if(drag.angle){
    angle=moveOrbit(drag.angle,dx,dy);
    if(updateRoomVolume(angle,zoom,surface))return;
    if(fallback){fallback.innerHTML=roomSVG(geometry(current()),current().h,angle,surface,current().finishes||{});return}
  } else pan=[drag.pan[0]+dx*drag.scale,drag.pan[1]+dy*drag.scale];
  drag.host.innerHTML=roomDrawing(current());
});
function endDrag(ev){
  if(!drag||drag.id!==ev.pointerId)return;
  drag=null;
  if(ev.type==='pointercancel')suppress=false;
}
document.addEventListener('pointerup',endDrag);
document.addEventListener('pointercancel',endDrag);
document.addEventListener('click',ev=>{
  if(suppress&&ev.target.closest('#canvas')){suppress=false;ev.stopImmediatePropagation()}
},true);
