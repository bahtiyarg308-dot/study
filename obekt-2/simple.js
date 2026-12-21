import {
  uid, n, rub, parse, cents, project, room, geometry, calculate, variant, bill,
  approve, compare, units
} from './model.js';
import {open, save, backup, restore} from './store.js';
import {esc, download} from './export.js';
import {initialOrbit, moveOrbit, mountRoomVolume, updateRoomVolume, pickRoomVolume} from './volume.js';
import {roomSVG} from './room-svg.js';
import {drawable, joints, shared, rebuild, setPosition} from './flat.js';
import {floorPlan} from './flat-plan.js';
import {mountFlatVolume} from './flat-volume.js';
import {clientDocument} from './client.js';
import {connectPlan} from './touch.js';
import {mountScanner} from './scan.js';
import {welcome,getName,saveName,wallSwitch} from './welcome.js';
let allWalls=false;
let scanner=null,touch=null,undoPlan=null;
let flatView=null, doorJoint=null, activeRate=null;

const $ = selector => document.querySelector(selector);
const main = $('main');
const modal = $('dialog');
const find = (list, id) => list.find(item => item.id === id);
const options = {
  tile: ['Плитка на пол', 'Укладка плитки на пол', 'floor', 'tiles'],
  wallTile: ['Плитка на стену', 'Облицовка плиткой', 'walls', 'tiles'],
  laminate: ['Ламинат', 'Укладка ламината', 'floor', 'boards'],
  paint: ['Покраска стен', 'Покраска стен', 'walls', 'paint'],
  wallpaper: ['Обои', 'Поклейка обоев', 'walls', 'wallpaper'],
  ceiling: ['Потолок', 'Покраска потолка', 'ceiling', 'paint'],
  base: ['Плинтус', 'Установка плинтуса', 'base', 'ruler']
};
const labels = {floor:'Пол', walls:'Стены без проёмов', ceiling:'Потолок', base:'Плинтус'};
const icons = {
  house:'M3 10 12 3l9 7v11h-7v-7h-4v7H3Z',
  back:'M15 5l-7 7 7 7',
  next:'M9 5l7 7-7 7',
  plus:'M12 4v16M4 12h16',
  check:'m4 12 5 5L20 6',
  print:'M6 9V3h12v6M6 17H2V9h20v8h-4M6 14h12v7H6ZM18 11h1',
  room:'M9 21H3V3h18v18h-6v-6M3 9h6',
  tiles:'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
  boards:'M2 4h20v16H2ZM2 9h20M2 15h20M9 4v5m6 0v6m-8 0v5',
  paint:'M3 3h14v6H3ZM17 6h4v6H10v3M8 15h4v7H8Z',
  wallpaper:'M3 6a4 3 0 0 0 8 0 4 3 0 0 0-8 0v12a4 3 0 0 0 8 0V6m1 1h9v13h-9',
  ruler:'M2 15 15 2l7 7L9 22Zm4-4 3 3m0-6 2 2m1-5 3 3',
  pencil:'m4 16 13-13 4 4L8 20l-5 1Zm10-10 4 4',
  copy:'M9 8h12v13H9ZM5 16H3V3h12v1',
  file:'M5 2h10l4 4v16H5ZM14 2v5h5M9 12h6m-6 4h4',
  share:'M12 15V2m-5 5 5-5 5 5M6 10H4v12h16V10h-2',
  tools:'M4 6h16M4 12h16M4 18h16M9 4v4m7 2v4m-9 2v4',
  rotate:'M4 9a9 9 0 1 1 0 6M4 3v6h6',
  door:'M2 21h20M6 21V3h12v18M14 13h.5',
  cube:'M12 2 2 7v10l10 5 10-5V7ZM2 7l10 5 10-5M12 12v10',
  camera:'M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  orbit:'M12 3v4m0 10v4m-4-1-3-3 3-3M5 17C-1 14 2 7 12 7c13 0 13 10 1 10H5',
  more:'M5 12h.2M12 12h.2M19 12h.2',
};
function icon(key) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" class="i ${key}"><path d="${icons[key]}"/></svg>`;
}

const button = (action, text, glyph='', id='', style='plain') =>
  `<button type="button" class="${style}" data-action="${action}" data-id="${esc(id)}">${glyph?icon(glyph):''}${esc(text)}</button>`;
const primary = (action,text,glyph) => button(action,text,glyph,'','primary');
const link = (action,text,sub='',glyph='',id='') =>
  `<button class="item" type="button" data-action="${action}" data-id="${esc(id)}">
    ${glyph?icon(glyph):''}<span>${esc(text)}${sub?`<small>${esc(sub)}</small>`:''}</span>${icon('next')}</button>`;
const group = html => `<div class="list">${html}</div>`;
const total = (label,value,cls='') => `<div class="amount ${cls}"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
const formatInput = value => String(value??'').replace('.',',');
const signed = value => (value>0?'+':'')+rub(value);
const qtyLabel = (qty,unit) => n(qty)+' '+unit;
const day = value => new Date(value).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
const amountFor = (r,source) => geometry(r).values[source];
const unitFor = source => source==='base'?'пог. м':'м²';

let records=[], route, obj, selected, editing, working=false, timer, currentQuote;
let activeDraftKey='', draft={};
const draftPrefix='simple-form:';
const pages = new Set(['home','new','object','detail','room','work',...Object.keys(options),'manual','edit','estimate','version','more','flat','door','settings','rate','supply','scan']);
function go(page,id=obj?.id,roomId=selected?.id,detail='',replace=false){
  const hash=[page,id||'',roomId||'',detail].join('/').replace(/\/+$/,'');
  history[replace?'replaceState':'pushState'](null,'','#'+hash);
  render();
}
function fullLink(label,section=''){
  return `<a class="item" href="./workspace.html#${obj?.id||''}/${selected?.id||''}/${section}"><span>${esc(label)}</span>${icon('next')}</a>`;
}
function inform(text) {
  clearTimeout(timer);
  $('#notice').hidden=false;
  $('#notice').textContent=text;
  timer=setTimeout(()=>$('#notice').hidden=true,2400);
}
function report(error) {
  const box=$('#error');
  const message=error.name==='QuotaExceededError'?'Недостаточно места. Сохраните резервную копию.':error.message;
  if(!box)return inform(message);
  box.textContent=message;
  box.hidden=false;
  box.scrollIntoView({block:'nearest'});
}
function closeError(){
  if($('#error'))$('#error').hidden=true;
}
function status(text){
  if($('#saved'))$('#saved').textContent=text;
}
function page(title,content,backLabel='Назад',caption=''){
  const top=route.page==='home'?welcome():
    `<header>${button('back',backLabel,'back')}<span id="saved" role="status">${obj?'Сохранено':''}</span></header>`;
  return `${top}
    ${caption?`<p class="caption">${esc(caption)}</p>`:''}<h1>${esc(title)}</h1>
    <div id="error" role="alert" hidden></div>${content}`;
}
function field(name,title,initial='',suffix='',placeholder='',numeric=false){
  const value=draft[name]??initial;
  return `<label><span>${esc(title)}</span><span class="field">
    <input name="${name}" type="text" ${numeric?'inputmode="decimal"':'maxlength="180"'}
      placeholder="${esc(placeholder)}" value="${esc(numeric?formatInput(value):value)}" autocomplete="off">
    ${suffix?`<span>${esc(suffix)}</span>`:''}</span></label>`;
}
const numeric = (k,title,value,unit,placeholder='')=>field(k,title,value,unit,placeholder,true);
function select(k,title,items,initial) {
  return `<label>${esc(title)}<select name="${k}">${items.map(([id,text])=>
    `<option value="${esc(id)}" ${String(draft[k]??initial)===String(id)?'selected':''}>${esc(text)}</option>`
  ).join('')}</select></label>`;
}
function form(content,action,text){
  return `<form novalidate>${content}<p id="validation" role="alert"></p>
    <button class="primary" type="submit" data-action="${action}">${text}</button></form>`;
}
function readDraft(key){
  activeDraftKey=draftPrefix+key;
  try {
    const saved=JSON.parse(localStorage.getItem(activeDraftKey));
    if(saved && saved.rev===(obj?.rev||0))draft=saved.values;
  }catch{draft={}}
}
function remember(){
  if(!activeDraftKey)return;
  draft=Object.fromEntries(new FormData($('form')));
  try{
    localStorage.setItem(activeDraftKey,JSON.stringify({rev:obj?.rev||0,values:draft}));
    localStorage.setItem('simple-current',location.hash);
    status('Черновик сохранён');
  }catch{status('Черновик не сохранён')}
}
function clearDraft(){
  if(activeDraftKey)localStorage.removeItem(activeDraftKey);
  activeDraftKey='';
}
function finishForm() {
  const el=document.activeElement;
  if(el instanceof HTMLInputElement)el.blur();
  clearDraft();
}
function draftLink(){
  const url=localStorage.getItem('simple-current');
  if(!url?.startsWith('#')||!localStorage.getItem(draftPrefix+url.slice(1)))return '';
  return button('resume','Продолжить черновик','pencil',url.slice(1));
}
function home(){
  const list=records.filter(x=>!x.archived).map(p=>{
    const b=bill(p);
    const desc=b.rows.length?(b.complete?rub(b.total):'Уточнить смету'):'Нет работ';
    return link('open',p.name,desc+' · '+day(p.time),'house',p.id);
  }).join('');
  return page('Мои объекты',`${list?group(list):'<p>Начните с названия квартиры. Комнаты и работы добавите дальше.</p>'}
    ${primary('new','Новый объект','plus')}${draftLink()}
    <div class="after">${button('restore','Открыть резервную копию','file')}
      <a class="full-link" href="./workspace.html">${icon('tools')}Полный режим</a></div>`);
}
function newProject(){
  return page('Новый объект',form(field('name','Название','','','Например, квартира на Лесной'),'create','Создать объект'),'Объекты');
}
function scanPage(){
  return page('План по фото','<section id="scanner"></section>','К объекту');
}
async function saveVisual(next,roomId){
  const before=obj;
  await persist(next);
  undoPlan={before,rev:obj.rev};
  if(roomId)go('object',obj.id,roomId,'',true);
  else render();
}
function objectPage(){
  const b=bill(obj), volume=route.page==='flat',rooms=obj.rooms.filter(drawable);
  const items=obj.rooms.map(r=>{
    const g=geometry(r);
    const rows=b.rows.filter(l=>l.room===r.id&&!l.client);
    const cost=rows.some(x=>x.total==null)?'Уточнить цену':rub(rows.reduce((s,l)=>s+l.total,0));
    const sub=[g.values.floor==null?'Без замеров':'Пол '+n(g.values.floor)+' м²',g.values.walls==null?'':'Стены '+n(g.values.walls)+' м²',rows.length?cost:''];
    return link('choose-room',r.name,sub.filter(Boolean).join(' · '),'cube',r.id);
  });
  const mainAction=b.rows.length?primary('estimate','Смета для клиента','file'):primary('add-room','Добавить комнату','plus');
  const extra=button('more','Ещё возможности','tools');
  const scan=button('scan','Сфотографировать план','camera');
  if(!items.length)return page(obj.name,'<p>Начните с замера или загрузите снимок плана.</p>'+mainAction+scan+extra,'Объекты');
  const pairs=joints(rooms);
  const edits=obj.doors.map(d=>button('edit-door','Дверь · '+n(d.w)+' × '+n(d.h)+' м','door',d.id)).join('');
  const undo=undoPlan?.before.id===obj.id&&undoPlan.rev===obj.rev?button('undo-plan','Отменить','rotate'):'';
  const figure=volume?`<div id="flat-volume"></div>${wallSwitch(allWalls)}<div class="viewbar">${button('top-flat','Вид сверху','room')}${button('reset-flat','Вернуть вид','rotate')}</div>
    <p class="guide">Поверните модель или выберите комнату</p>`:
    `<div id="board">${floorPlan(obj)}</div>
     <p id="move-tip" class="guide" role="status"></p>
     <div id="gesture-tools"></div>`;
  const nav=`<nav class="tabs">${button('plan-flat','План квартиры','room','',volume?'plain':'chosen')}
    ${button('volume-flat','Объём','cube','',volume?'chosen':'plain')}</nav>`;
  const others=items.length>rooms.length?'<p class="guide">Сложные контуры и неполные замеры доступны отдельно в списке комнат.</p>':'';
  const precise=pairs.length?`<details class="precise"><summary>Точная установка двери</summary>${edits}${button('another-door','Добавить по размерам','plus')}</details>`:'';
  const editList=!volume&&rooms.length?`<div class="plan-bar">${button('add-door','Добавить дверь','door')}${button('zoom-plan','Крупнее')}${undo}</div>`:'';
  return page(obj.name,`<div class="apartment"><section>${rooms.length?nav+figure:''}${others}</section>
    <section id="plan-commands">${editList}${group(items.join(''))}${mainAction}
    ${b.rows.length?button('add-room','Добавить комнату','plus'):''}
    ${button('add-work','Добавить работу','plus')}${!volume?precise+scan:''}${extra}</section></div>`,'Объекты');
}
function placement(r){
  if(r&&r.shape!=='Прямоугольник')return '';
  const candidates=obj.rooms.filter(s=>drawable(s)&&s.id!==r?.id);
  if(!candidates.length)return '';
  const a=r?.anchor;
  if(r&&!a&&candidates.some(s=>s.anchor?.id===r.id))return '<p>Соседние комнаты останутся пристыкованными при изменении размеров.</p>';
  const list=candidates.map(s=>[s.id,s.name]);
  list.push(['','Отдельно']);
  const first=a?.id??(r?'':candidates.at(-1).id);
  return `<fieldset class="connection"><legend>Пристыковать к стене</legend>
    ${select('anchor','Комната',list,first)}
    <div class="dimensions" id="placement" ${!(draft.anchor??first)?'hidden':''}>
      ${select('side','Сторона',[['bottom','Снизу'],['top','Сверху'],['right','Справа'],['left','Слева']],a?.side||'bottom')}
      ${numeric('shift','Смещение',a?.shift??0,'м')}
    </div><small id="shift-hint">От левого или верхнего края.</small>
    ${button('reverse','Сменить направление сдвига','rotate')}
  </fieldset>`;
}
function roomPage(){
  const r=editing;
  const openings=Object.keys(draft).filter(k=>k.startsWith('opening-'));
  const holes=openings.length?openings.map(key=>opening(key.slice(8),r?.openings[key.slice(8)])):
    draft.holesChanged?[]:(r?.openings||[]).map((o,i)=>o.linkId?'':opening(i,o));
  return page(r?'Замеры комнаты':'Добавить комнату',
    form(field('name','Название комнаты',r?.name,'','Например, ванная')+
      `<div class="dimensions">
        ${numeric('l','Длина',r?.l,'м')}${numeric('w','Ширина',r?.w,'м')}${numeric('h','Высота',r?.h,'м')}
      </div>
      <div id="areas" aria-live="polite"></div>
      ${placement(r)}
      ${r?.openings.some(o=>o.linkId)?'<small>Общая дверь учтена. Её размеры меняются на плане квартиры.</small>':''}
      <div id="holes">${holes.join('')}</div>
      <input type="hidden" name="holesChanged" value="1">
      ${button('opening','Добавить дверь или окно','plus')}
      ${r&&Object.keys(r.manual).length?'<p>Вручную заданные площади сохранятся. Изменить их можно в полном режиме.</p>':''}`,
    'save-room',r?'Сохранить замеры':'Сохранить комнату'),'Назад',obj.name);
}
function opening(key,o={}) {
  const walls=Array.from({length:editing?.shape==='Г-образная'?6:4},(_,i)=>[i,'Стена '+(i+1)]);
  if(o.wall===null)walls.unshift(['','Не выбрана']);
  return `<fieldset data-hole="${Number(key)}">
    <div class="dimensions">
    ${select('opening-'+key,'Проём',[['Дверь','Дверь'],['Окно','Окно'],['Проход','Проход']],o.type)}
    ${select('wall-'+key,'Где',walls,o.wall===null?'':o.wall??(surface.startsWith('wall')&&surface!=='walls'?Number(surface.slice(4)):0))}</div>
    <div class="dimensions">
      ${numeric('width-'+key,'Ширина',o.w,'м')}${numeric('height-'+key,'Высота',o.h,'м')}
    </div>
    <div class="dimensions">${numeric('left-'+key,'От угла',o.x,'м','Авто')}${numeric('bottom-'+key,'От пола',o.y,'м','Авто')}</div>
    <small>Нумерация стен по часовой стрелке, начиная с верхней. Для двери между комнатами нажмите общую стену на плане.</small>
    ${button('remove-hole','Убрать проём','','','remove')}
  </fieldset>`;
}
function doorPage(){
  const {A,B,start,end}=doorJoint, d=editing;
  const corners=[['левого','правого'],['верхнего','нижнего'],['правого','левого'],['нижнего','верхнего']][A.i];
  const hinge={левого:'Слева',правого:'Справа',верхнего:'Сверху',нижнего:'Снизу'};
  const into=[['a',A.r.name],['b',B.r.name]];
  return page(d?'Изменить дверь':'Общая дверь',form(`
    <div id="door-sketch" aria-hidden="true"></div>
    <div class="dimensions">${numeric('width','Ширина',d?.w,'м')}${numeric('height','Высота',d?.h,'м')}</div>
    <div class="dimensions">${numeric('offset','Отступ',d?.offset??0,'м')}
      ${select('corner','От угла',[['start',corners[0]],['end',corners[1]]],d?.corner||'start')}</div>
    <small>Стена ${A.i+1} · ${esc(A.r.name)}. Общий участок от ${n(start)} до ${n(end)} м от ${corners[0]} угла.</small>
    <div class="dimensions swing">${select('hinge','Петли на плане',[['start',hinge[corners[0]]],['end',hinge[corners[1]]]],d?.hinge||'start')}
    ${select('opens','Открывать в',into,d?.opens||'b')}</div>`,'save-door','Сохранить дверь')+
    (d?button('delete-door','Удалить дверь','','','remove'):''),'К плану',A.r.name+' · '+B.r.name);
}
function readDoor(fields){
  const {A,B}=doorJoint;
  const item={id:editing?.id||uid(),a:A.r.id,b:B.r.id,wall:A.i,
    w:positive(fields.width,'ширину двери'),h:positive(fields.height,'высоту двери'),offset:parse(fields.offset,true),
    corner:fields.corner,hinge:fields.hinge,opens:fields.opens};
  const next=structuredClone(obj);
  if(editing)next.doors[next.doors.findIndex(d=>d.id===item.id)]=item;
  else next.doors.push(item);
  return rebuild(next);
}
function settingsPage(){
  const v=variant(obj);
  return page('Условия сметы',form(`<label>Не входит в стоимость
    <textarea name="excluded" maxlength="500" rows="3" placeholder="Например, вывоз мусора">${esc(draft.excluded??v.excluded??'')}</textarea></label>
    <label>Условия для клиента<textarea name="terms" rows="3">${esc(draft.terms??v.terms)}</textarea></label>
    <label>Внутренняя заметка<textarea name="note" rows="3">${esc(draft.note??obj.note)}</textarea></label><small>Заметка не попадёт в смету для клиента.</small>`,
    'save-settings','Сохранить условия'),'К смете');
}
function workList(){
  const wall=surface.startsWith('wall');
  const choices=Object.entries(options).filter(([,v])=>wall?v[2]==='walls':v[2]!=='walls').map(([key,[title,,source,glyph]])=>{
    const qty=amountFor(selected,source==='walls'?surface:source);
    return link(key,title,qty==null?'Нужны замеры':qtyLabel(qty,unitFor(source)),glyph);
  });
  const picker=obj.rooms.length>1?select('choose','Комната',obj.rooms.map(r=>[r.id,r.name]),selected.id):'';
  const rates=(obj.savedRates||[]).filter(r=>r.source==='manual'||(r.source==='walls')===wall).map(r=>
    link('rate',r.name,rub(r.price)+' за '+r.unit,'file',r.id)).join('');
  return page('Добавить работу',picker+surfacePicker()+(rates?'<h3>Мои расценки</h3>'+group(rates)+'<h3>Другие работы</h3>':'')+
    group(choices.join('')+link('manual','Своя работа','Название и количество','pencil')+link('supply','Материал','Количество и цена для клиента','boards')),'К комнате',selected.name);
}
function workSource(){
  const key=activeRate?.source??options[route.page]?.[2]??'manual';
  return editing?.source??(key==='walls'?surface:key);
}
function workPage(){
  const manual=workSource()==='manual';
  const supply=route.page==='supply'||editing?.kind==='Материалы';
  const preset=options[route.page];
  const source=workSource();
  const name=editing?.name||activeRate?.name||preset?.[1]||'';
  const unit=editing?.unit||activeRate?.unit||(manual?'шт.':unitFor(source));
  const price=editing?.price!=null?editing.price/100:activeRate?activeRate.price/100:'';
  const specs=manual?field('name',supply?'Название материала':'Название работы',name,'',supply?'Например, плитка':'Например, установка зеркала')+
    `<div class="dimensions">${numeric('qty','Количество',editing?.qty??1,'')}
      ${select('unit','Единица',units.map(u=>[u,u]),unit)}</div>`:
    `<div class="measures">${total(surfaceName(source),qtyLabel(amountFor(selected,source),unit))}</div>`;
  const existing=editing?button('remove-work','Убрать из сметы','','','remove'):'';
  const saveRate=supply?'':`<label class="save-rate"><input type="checkbox" name="rememberRate" ${draft.price===undefined||draft.rememberRate?'checked':''}>Сохранить в «Мои расценки»</label>`;
  return page(supply?'Материал':manual?'Своя работа':name,form(specs+
    numeric('price','Цена за '+(draft.unit||unit),price,'₽','Введите цену')+
    '<div id="line-total" aria-live="polite"></div>'+saveRate,'save-work',editing?'Сохранить':'Добавить в смету')+existing,
    editing?'К смете':'К работам',selected.name);
}

let surface='floor', camera=initialOrbit(), orbitRoom='', useGL=false;
const materials={oak:'Дуб',plaster:'Штукатурка',tile:'Плитка'};
const m2 = x => x==null?'Уточнить':x.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:4})+' м²';
const surfaceName=k=>labels[k]||'Стена '+(Number(k.slice(4))+1);
function surfacePicker(){
  const keys=['floor',...geometry(selected).walls.map((_,i)=>'wall'+i),'walls'];
  return select('surface','Поверхность',keys.map(k=>[k,k==='walls'?'Все стены':surfaceName(k)]),surface);
}
function getMaterials(){
  const targets=['floor',...geometry(selected).walls.map((_,i)=>'wall'+i)];
  return Object.fromEntries(targets.map(id=>[id,selected.finishes?.[id]||(id==='floor'?'oak':'plaster')]));
}
function surfaceInfo(g){
  const choice=getMaterials();
  const active=surface==='walls'?Object.values(choice).slice(1).every(v=>v===choice.wall0)&&choice.wall0:choice[surface];
  const row=surface.startsWith('wall')&&surface!=='walls'?g.walls[Number(surface.slice(4))]:null;
  const cut=row?row.holes.length>0:surface==='walls'&&selected.openings.length>0;
  const hint=[selected.manual[surface]!=null?'Вручную':cut?'Проёмы вычтены':'','Все стены '+m2(g.values.walls)].filter(Boolean).join(' · ');
  return `<div class="picked" data-active="${surface}">
    <label>${surfacePicker().replace('<label>Поверхность','').replace('</label>','')
      .replace('<select','<select aria-label="Поверхность"')}</label>
    <strong>${m2(g.values[surface])}</strong>
    </div>
    <div class="wallinfo">${esc(hint)}</div>
    <h3>Примерить отделку <span>Без изменения сметы</span></h3>
    <div class="samples">${Object.entries(materials).map(([k,name])=>`<button type="button" aria-pressed="${k===active}" data-action="material" data-id="${k}"><i class="swatch ${k}"></i>${name}</button>`).join('')}</div>
    ${primary('add-work','Добавить работу','plus')}
    ${bill(obj).rows.length?button('estimate','Смета для клиента','file'):''}`;
}
function roomDetail(){
  const g=geometry(selected);
  const title=page(selected.name,'','К объекту');
  const controls=selected.shape==='Контур'?group(fullLink('Изменить контур комнаты')):
    `<div class="adjust">${button('change-room','Размеры','pencil')}${button('add-hole','Дверь или окно','door')}</div>`;
  if(!selected.h||!g.pts.length)return title+'<p>Для 3D нужны длина, ширина и высота.</p>'+controls+primary('add-work','Добавить работу','plus');
  return title+`<div class="studio"><section class="stage">
    <div class="canvas" id="scene"><div data-volume-fallback></div></div>
    <div id="viewhint">${icon('orbit')}<span>Вращайте пальцем · Нажмите на пол или стену</span></div>
    ${wallSwitch(allWalls)}
    <div class="viewbar">${button('top','Вид сверху','room')}${button('reset','Вернуть вид','rotate')}</div>
    </section>
    <section class="inspector"><div id="selection">${surfaceInfo(g)}</div>${controls}</section></div>`;
}
function setSurface(id){
  if(!id||!['floor','walls',...geometry(selected).walls.map((_,i)=>'wall'+i)].includes(id))return;
  surface=id;
  history.replaceState(null,'','#'+[route.page,obj.id,selected.id,id].join('/'));
  if(route.page==='work')return render();
  $('#selection').innerHTML=surfaceInfo(geometry(selected));
  redraw();
}
function redraw(start=false){
  const host=$('#scene');
  if(!host)return;
  const g=geometry(selected), m=getMaterials(), fallback=host.querySelector('[data-volume-fallback]');
  camera.allWalls=allWalls;
  if(start)useGL=mountRoomVolume(host,g,selected.h,camera,1.05,surface,m);
  else if(useGL)useGL=updateRoomVolume(camera,1.05,surface,m);
  if(!useGL){
    fallback.hidden=false;
    fallback.innerHTML=roomSVG(g,selected.h,camera,surface,m);
  }
  host.dataset.engine=useGL?'webgl':'svg';
  $('#viewhint span').textContent=camera.top?'Вид сверху · Потяните для вращения':
    (matchMedia('(pointer:coarse)').matches?'Вращайте пальцем':'Вращайте мышью')+' · Выберите пол или стену';
}
function connectScene(){
  const host=$('#scene');
  if(!host)return;
  let drag=null;
  redraw(true);
  host.querySelector('canvas')?.addEventListener('webglcontextlost',()=>{useGL=false;redraw()},{once:true});
  host.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:camera,moved:false};
    host.setPointerCapture(e.pointerId);
  };
  host.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)<6)return;
    drag.moved=true;
    camera=moveOrbit(drag.start,dx,dy);
    redraw();
  };
  host.onpointerup=e=>{
    if(e.pointerId!==drag?.id)return;
    const click=!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6;
    drag=null;
    if(!click)return;
    const hit=useGL?pickRoomVolume(host.querySelector('canvas'),e.clientX,e.clientY):
      document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-surface]')?.dataset.surface;
    if(hit)setSurface(hit);
  };
  host.onpointercancel=host.onlostpointercapture=()=>{drag=null};
}

function more(){
  return page('Ещё возможности',
    group(fullLink('Этапы и фото','progress')+fullLink('Закупки','shopping')+fullLink('Полный режим'))+
    group(link('backup','Скачать резервную копию','Весь объект с фото','file')+link('restore','Открыть копию','Создаст отдельный объект','copy')),
    'К объекту',obj.name);
}
function estimatePage(){
  const snapshot=route.page==='version'?find(obj.versions,route.detail):null;
  const last=obj.versions.at(-1), now=bill(obj), delta=last&&compare(last,now);
  const changed=last&&(delta.rows.length||delta.diff||last.terms!==now.terms||(last.excluded||'')!==now.excluded||
    last.discount!==now.discount||last.extra!==now.extra);
  const signedCopy=snapshot||(!changed&&last);
  const q=signedCopy||now;
  const extra=!signedCopy&&!!last;
  const stamp=signedCopy?'Согласовано · № '+q.number+' · '+day(q.date):
    (extra?'Изменения к смете № '+last.number:'Черновик')+' · '+day(Date.now());
  const name=q.name||obj.name;
  const text=['Смета · '+name,stamp];
  let rows='', roomId;
  for(const l of q.rows){
    if(l.room!==roomId||!rows){
      roomId=l.room;
      text.push('',l.roomName);
      rows+=`<h3>${esc(l.roomName)}</h3>`;
    }
    const original=find(variant(obj).lines,l.id);
    const editable=!snapshot&&canEdit(original);
    const detail=l.client?'Покупает заказчик':qtyLabel(l.qty,l.unit)+' × '+rub(l.price);
    const sum=l.client?'Отдельно':rub(l.total);
    const which=/^wall\d+$/.test(l.source)?' · '+surfaceName(l.source):'';
    const title=l.name+which+(l.demo?' · пример':'');
    const change=extra&&delta.rows.find(x=>x.b?.id===l.id);
    const changeNote=change?(change.a?'Было '+qtyLabel(change.a.qty,change.a.unit)+' · '+rub(change.a.total):'Добавлено'):'';
    const content=`<span>${esc(title)}<small>${esc(detail)}</small>${changeNote?`<em>${esc(changeNote)}</em>`:''}</span><b>${esc(sum)}</b>`;
    rows+=editable?`<button class="line" data-action="edit" data-id="${esc(l.id)}">${content}</button>`:`<div class="line">${content}</div>`;
    text.push(title+' · '+detail+' · '+sum+(changeNote?' ('+changeNote+')':''));
  }
  if(extra)for(const {a,b} of delta.rows)if(!b){
    const removed='Убрано · '+a.roomName+' · '+a.name+' · '+(a.client?'Заказчик':rub(a.total));
    rows+=`<p>${esc(removed)}</p>`;
    text.push(removed);
  }
  const lines=[];
  if(q.rows.some(x=>x.kind!=='Работы')){
    lines.push(['Работы',rub(q.work)],['Материалы',rub(q.materials)]);
    if(q.other)lines.push(['Прочее',rub(q.other)]);
  }
  if(q.extra)lines.push(['Наценка',rub(q.extra)]);
  if(q.discount)lines.push(['Скидка',rub(-q.discount)]);
  if(extra)lines.push(['Согласовано',rub(last.total)],['Допработы на согласовании',q.complete?signed(delta.diff):'Уточнить','change']);
  lines.push([extra?'После согласования':'Итого',q.complete?rub(q.total):'Уточнить','grand']);
  text.push('',...lines.map(([k,v])=>k+' '+v),q.terms||'',q.excluded?'Не входит · '+q.excluded:'');
  currentQuote=text.join('\n').trim();
  const paper=`<article><h2>${esc(name)}</h2><p>${esc(stamp)}</p>
    ${rows}<div class="totals">${lines.map(args=>total(...args)).join('')}</div>
    ${q.terms?`<p>${esc(q.terms)}</p>`:''}${q.excluded?`<p>Не входит · ${esc(q.excluded)}</p>`:''}</article>`;
  const print=q.complete?primary('print','Печать или PDF','print')+
    (navigator.share?button('share','Поделиться текстом','share'):button('copy','Скопировать текст','copy')):
    '<p>Уточните количество и цену перед печатью.</p>'+group(fullLink('Уточнить в полном режиме','estimate'));
  const actions=snapshot?button('estimate','К текущей смете','back'):
    (extra?button('version','Открыть согласованную смету','file',last.id):'')+
    (q.complete&&!signedCopy?button('approve',extra?'Согласовать изменения':'Согласовать смету','check'):'')+
    button('add-work','Добавить работу','plus')+
    button('supply','Добавить материал','boards')+button('settings','Условия и заметка','pencil')+
    (obj.versions.length>1?`<details><summary>Согласованные версии</summary>${group(obj.versions.map(v=>
      link('version','№ '+v.number+' · '+day(v.date),rub(v.total),'file',v.id)).join(''))}</details>`:'');
  const printable=q.complete?clientDocument(name,q,extra?last:null):'';
  return page(snapshot?'Согласованная смета':'Смета на ремонт',paper+`<div class="actions">${print+actions}</div>`+printable,snapshot?'К смете':'К объекту');
}
function canEdit(l){
  return l?.simple&&!l.calc&&['Работы','Материалы'].includes(l.kind)&&!l.client&&l.room&&
    (l.source==='manual'||(l.qty==null&&(/^(floor|walls|ceiling|base|wall\d+)$/.test(l.source))));
}


function render(){
  scanner?.destroy();scanner=null;touch=null;
  flatView?.destroy();flatView=null;
  $('#notice').hidden=true;
  const hash=location.hash.slice(1);
  const [name,id,roomId,detail]=hash.split('/');
  route={page:pages.has(name)?name:'home',detail};
  if(modal.open)modal.close();
  obj=['new','home'].includes(route.page)?null:find(records,id);
  if(!obj&&route.page!=='new')route.page='home';
  selected=obj&&(find(obj.rooms,roomId)||obj.rooms[0]);
  if(orbitRoom!==selected?.id){
    orbitRoom=selected?.id;camera=initialOrbit();surface='floor';
  }
  if(!selected&&obj&&!['object','room','more','estimate','version','scan'].includes(route.page))route.page='object';
  if(route.page==='version'&&!find(obj.versions,detail))route.page='estimate';
  if(route.page==='edit'&&!canEdit(find(variant(obj).lines,detail)))route.page='estimate';
  editing=route.page==='edit'?find(variant(obj).lines,detail):
    route.page==='room'&&detail==='change'&&selected?.shape!=='Контур'?selected:null;
  activeRate=route.page==='rate'?find(obj.savedRates||[],detail):null;
  if(route.page==='rate'&&!activeRate)route.page='work';
  if(route.page==='door'){
    editing=find(obj.doors,detail);
    doorJoint=editing?shared(find(obj.rooms,editing.a),find(obj.rooms,editing.b)):joints(obj.rooms)[Number(detail)];
    if(!doorJoint)route.page='object';
  }
  if(['detail','work',...Object.keys(options),'manual','rate'].includes(route.page)){
    const target=activeRate?hash.split('/')[4]:detail;
    surface=['floor','walls',...geometry(selected).walls.map((_,i)=>'wall'+i)].includes(target)?target:'floor';
    if(options[route.page]?.[2]==='walls'&&surface==='floor')surface='walls';
  }
  draft={};activeDraftKey='';currentQuote='';
  if(['room','new','manual','edit','door','settings','rate','supply',...Object.keys(options)].includes(route.page))readDraft(hash);
  const renderer={home,new:newProject,object:objectPage,detail:roomDetail,room:roomPage,work:workList,
    flat:objectPage,settings:settingsPage,door:doorPage,scan:scanPage,more,estimate:estimatePage,version:estimatePage}[route.page]||workPage;
  main.dataset.page=route.page;
  main.innerHTML=renderer();
  document.title=$('h1').textContent+' · Объект';
  if(Object.keys(draft).length)status('Черновик сохранён');
  if(route.page==='detail')connectScene();
  if($('#scanner')){
    status('');
    scanner=mountScanner($('#scanner'),obj,saveVisual);
  }
  if($('#board'))touch=connectPlan($('.apartment'),obj,{commit:saveVisual,openRoom:id=>go('detail',obj.id,id,'floor')});
  if(route.page==='flat'&&$('#flat-volume')){
    flatView=mountFlatVolume($('#flat-volume'),obj.rooms.filter(drawable),id=>go('detail',obj.id,id,'floor'));
    if(allWalls)flatView.setWalls(true);
  }
  preview();
  scrollTo(0,0);
}

function required(text,msg){
  if(!text?.trim())throw Error(msg);
  return text.trim();
}
function positive(value,label){
  const x=parse(value);
  if(!x)throw Error('Укажите '+label+' больше нуля.');
  return x;
}
function readRoom(d,live=false){
  const r={...(editing||room()),name:live?'':required(d.name,'Как называется комната?'),openings:[]};
  for(const [k,label] of [['l','длину'],['w','ширину'],['h','высоту']])r[k]=positive(d[k],label);
  const walls=geometry(r).walls;
  for(const el of document.querySelectorAll('[data-hole]')){
    const i=el.dataset.hole, old=editing?.openings[i];
    const type=d['opening-'+i], wall=parse(d['wall-'+i]);
    const w=positive(d['width-'+i],'ширину проёма'),h=positive(d['height-'+i],'высоту проёма');
    const y=parse(d['bottom-'+i])??(type==='Окно'?Math.max(0,Math.min(.85,r.h-h)):0);
    let x=parse(d['left-'+i]);
    if(wall!=null&&x==null){
      const onWall=r.openings.filter(o=>o.wall===wall).sort((a,b)=>a.x-b.x);
      let end=0;
      const spaces=[];
      for(const o of onWall){
        if(o.x-end>=w)spaces.push([end,o.x]);
        end=Math.max(end,o.x+o.w);
      }
      const len=walls[wall].len;
      if(len-end>=w)spaces.push([end,len]);
      const space=spaces.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0];
      if(!space)throw Error('Проём не помещается. Выберите другую стену или уточните размеры.');
      x=Number(((space[0]+space[1]-w)/2).toPrecision(12));
    }
    const meta=type==='Дверь'&&old?.entryId&&wall!=null&&y===0?{entryId:old.entryId,opens:old.opens,hinge:old.hinge}:{};
    r.openings.push({type,wall,x:x??0,y,w,h,...meta});
  }
  geometry(r);
  const next={rooms:structuredClone(obj.rooms),doors:obj.doors,variants:[],planVersion:1};
  if(editing)next.rooms[next.rooms.findIndex(item=>item.id===r.id)]=r;
  else next.rooms.push(r);
  if(d.anchor){
    const str=d.shift.trim();
    const shift=str.startsWith('-')?-parse(str.slice(1),true):parse(str,true);
    setPosition(next,r,{id:d.anchor,side:d.side,shift});
  }else if(!editing||editing.anchor&&d.anchor==='')setPosition(next,r,null);
  rebuild(next);
  return r;
}
function readLine(d){
  const preset=options[route.page];
  const source=workSource();
  const manual=source==='manual';
  const price=cents(parse(d.price));
  if(price==null)throw Error('Введите цену за единицу.');
  const name=manual?required(d.name,'Введите название позиции.'):editing?.name||activeRate?.name||preset[1];
  const qty=manual?positive(d.qty,'количество'):null;
  const unit=manual?d.unit:unitFor(source);
  const kind=editing?.kind||(route.page==='supply'?'Материалы':'Работы');
  const line={id:uid(),...editing,name,kind,source,room:selected.id,qty,unit,price,demo:false,simple:true};
  if(calculate(line,selected).missing.length)throw Error('Сначала уточните размеры комнаты и положение проёмов.');
  return line;
}
function preview(){
  const form=$('form');
  if(!form)return;
  const d=Object.fromEntries(new FormData(form));
  if($('#placement')){
    $('#placement').hidden=!d.anchor;
    $('#shift-hint').hidden=!d.anchor;
    $('[data-action=reverse]').hidden=!d.anchor;
    $('#shift-hint').textContent=['bottom','top'].includes(d.side)?'От левого края. Минус сдвигает влево.':'От верхнего края. Минус сдвигает вверх.';
  }
  if($('#door-sketch')){
    let preview=obj;
    try{preview=readDoor(d)}catch{}
    $('#door-sketch').innerHTML=floorPlan(preview,true);
  }
  if($('#areas')){
    let floor=null,walls=null;
    try{
      const g=geometry(readRoom(d,true));
      floor=g.values.floor;walls=g.values.walls;
    }catch{
      try{floor=geometry(room('',parse(d.l),parse(d.w))).values.floor}catch{}
    }
    $('#areas').innerHTML=total('Пол',qtyLabel(floor,'м²'))+total('Стены без проёмов',qtyLabel(walls,'м²'));
  }
  if($('#line-total')){
    let sum=null;
    try{sum=calculate(readLine(d),selected).total}catch{}
    $('#line-total').innerHTML=total('Стоимость',rub(sum));
  }
}
function addHole(){
  const keys=Array.from(document.querySelectorAll('[data-hole]'),el=>+el.dataset.hole);
  const i=Math.max((editing?.openings.length||0)-1,-1,...keys)+1;
  $('#holes').insertAdjacentHTML('beforeend',opening(i));
  remember();preview();
  $('#holes').lastElementChild.scrollIntoView({block:'center'});
}
async function persist(next){
  const updated=await save(next);
  records=[updated,...records.filter(p=>p.id!==updated.id)];
  obj=updated;
  if(selected)selected=find(obj.rooms,selected.id);
  return updated;
}
async function submit(){
  const d=Object.fromEntries(new FormData($('form')));
  if(route.page==='new'){
    await persist(project(required(d.name,'Укажите название объекта.')));
    finishForm();go('object',obj.id,'','',true);
  }else if(route.page==='room'){
    const r=readRoom(d),next=structuredClone(obj);
    if(editing)next.rooms[next.rooms.findIndex(item=>item.id===r.id)]=r;
    else next.rooms.push(r);
    rebuild(next);
    await persist(next);
    finishForm();go('object',obj.id,r.id,'',true);
  }else if(route.page==='door'){
    const next=readDoor(d);
    await persist(next);
    finishForm();go('object',obj.id,selected.id,'',true);
  }else if(route.page==='settings'){
    const next=structuredClone(obj);
    variant(next).terms=d.terms.trim();
    variant(next).excluded=d.excluded.trim();
    next.note=d.note;
    await persist(next);
    finishForm();go('estimate',obj.id,selected?.id,'',true);
  }else{
    const line=readLine(d),next=structuredClone(obj),list=variant(next).lines;
    if(editing)list[list.findIndex(x=>x.id===line.id)]=line;
    else list.push(line);
    if(d.rememberRate&&line.kind==='Работы'){
      const source=/^wall\d+$/.test(line.source)?'walls':line.source;
      const rates=next.savedRates??=[];
      const existing=rates.find(r=>r.name===line.name&&r.source===source&&r.unit===line.unit);
      if(existing)existing.price=line.price;
      else rates.push({id:uid(),name:line.name,unit:line.unit,price:line.price,source});
    }
    await persist(next);
    finishForm();go(editing?'estimate':'object',obj.id,selected.id,'',true);
  }
  status('Сохранено');
}
function ask(title,body,action,label){
  $('#dialog-title').textContent=title;
  $('#question').textContent=body;
  $('#choices').innerHTML=primary(action,label)+button('cancel','Отмена');
  modal.showModal();
}
async function copyText(){
  try{
    await navigator.clipboard.writeText(currentQuote);
    inform('Текст сметы скопирован');
  }catch{
    $('#dialog-title').textContent='Скопируйте текст';
    $('#question').innerHTML='<textarea rows="8" readonly></textarea>';
    $('#question textarea').value=currentQuote;
    $('#choices').innerHTML=button('cancel','Закрыть');
    modal.showModal();
    $('#question textarea').select();
  }
}
function back(){
  if(scanner?.back()||touch?.cancel())return;
  const p=route.page;
  if(p==='new'||p==='object')return go('home','','');
  if(p==='version'||p==='edit'||p==='settings')return go('estimate');
  if(p==='work'||p==='room'&&editing)return go('detail',obj.id,selected.id,surface);
  if(Object.hasOwn(options,p)||['manual','rate','supply'].includes(p))return go('work',obj.id,selected.id,surface);
  return go('object');
}
async function handle(a,id,el){
  if(a==='profile'){
    $('#dialog-title').textContent='Приветствие';
    $('#question').innerHTML=`<label>Как к вам обращаться?<span class="field"><input id="local-name" maxlength="40" type="text" autocomplete="off" value="${esc(getName())}"></span></label>
      <small>Имя хранится только в этом браузере и видно на главном экране. В смету и копии объектов оно не попадёт. Оставьте поле пустым для приветствия без имени.</small>`;
    $('#choices').innerHTML=primary('save-name','Сохранить')+button('cancel','Отмена');
    modal.showModal();return;
  }
  if(a==='save-name'){
    try{saveName($('#local-name').value)}catch{inform('В браузере нет места для настройки.');return}
    modal.close();render();inform('Сохранено');return;
  }
  if(a==='walls-solid'||a==='walls-clear'){
    allWalls=a==='walls-solid';
    for(const option of document.querySelectorAll('.wall-switch button'))option.setAttribute('aria-pressed',String(option.dataset.action===a));
    if(flatView)flatView.setWalls(allWalls);
    else redraw();
    return;
  }
  if(a==='cancel')return modal.close();
  if(a==='back')return back();
  if(a==='resume'&&/^[\w/-]+$/.test(id)){location.hash=id;return}
  if(a==='open')return go('object',id,'');
  if(a==='new')return go('new','','');
  if(['more','estimate','settings','scan'].includes(a))return go(a);
  if(a==='undo-plan'&&undoPlan?.before.id===obj.id&&undoPlan.rev===obj.rev){
    await persist({...undoPlan.before,rev:obj.rev});undoPlan=null;render();inform('Изменение отменено');return;
  }
  if(a==='choose-room'||a==='hit-room')return go('detail',obj.id,id,'floor');
  if(a==='volume-flat'&&route.page!=='flat')return go('flat');
  if(a==='plan-flat'&&route.page!=='object')return go('object');
  if(a==='top-flat')return flatView?.top();
  if(a==='reset-flat')return flatView?.reset();
  if(a==='joint'||a==='edit-door'||a==='door-hit')return go('door',obj.id,selected.id,id);
  if(a==='another-door'){
    const pairs=joints(obj.rooms);
    if(pairs.length===1)return go('door',obj.id,selected.id,'0');
    $('#dialog-title').textContent='Выберите общую стену';
    $('#question').textContent='';
    $('#choices').innerHTML=pairs.map((j,i)=>button('joint',j.A.r.name+' · '+j.B.r.name,'door',i)).join('')+button('cancel','Отмена');
    return modal.showModal();
  }
  if(a==='delete-door')return ask('Удалить дверь?','Проём исчезнет в обеих комнатах. Согласованные сметы сохранятся.','confirm-delete-door','Удалить');
  if(a==='confirm-delete-door'){
    modal.close();
    const next=structuredClone(obj);
    next.doors=next.doors.filter(d=>d.id!==editing.id);
    await persist(rebuild(next));
    clearDraft();go('object');return;
  }
  if(a==='reverse'){
    const shift=$('[name=shift]');
    shift.value=shift.value.startsWith('-')?shift.value.slice(1):'-'+(shift.value==='0'?'':shift.value);
    shift.focus();remember();preview();return;
  }
  if(a==='rate'){
    const rate=find(obj.savedRates,id),source=rate.source==='walls'?surface:rate.source;
    const previous=source!=='manual'&&variant(obj).lines.find(l=>canEdit(l)&&!l.off&&l.room===selected.id&&l.source===source&&l.name===rate.name&&l.kind==='Работы');
    return previous?go('edit',obj.id,selected.id,previous.id):go('rate',obj.id,selected.id,id+'/'+surface);
  }
  if(a==='supply')return selected?go('supply'):go('room',obj.id,'');
  if(a==='add-room')return go('room',obj.id,'');
  if(a==='change-room'||a==='add-hole'){
    go('room',obj.id,selected.id,'change');
    if(a==='add-hole')addHole();
    return;
  }
  if(a==='opening')return addHole();
  if(a==='remove-hole'){
    el.closest('fieldset').remove();remember();preview();return;
  }
  if(a==='top'||a==='reset'){
    camera=a==='top'&&!camera.top?{...initialOrbit(),top:true}:initialOrbit();
    redraw();return;
  }
  if(a==='material'){
    const next=structuredClone(obj), r=find(next.rooms,selected.id);
    r.finishes??={};
    const keys=surface==='walls'?geometry(r).walls.map((_,i)=>'wall'+i):[surface];
    for(const key of keys)r.finishes[key]=id;
    const before=bill(obj).total;
    if(bill(next).total!==before)throw Error('Отделка не должна менять смету');
    await persist(next);
    $('#selection').innerHTML=surfaceInfo(geometry(selected));
    redraw();inform('Вид сохранён · Смета без изменений');return;
  }
  if(a==='add-work'){
    if(!selected)return go('room',obj.id,'');
    return go('work',obj.id,selected.id,surface);
  }
  if(Object.hasOwn(options,a)||a==='manual'){
    const source=options[a]?.[2]==='walls'?surface:options[a]?.[2];
    const existing=source&&variant(obj).lines.find(l=>canEdit(l)&&!l.off&&l.room===selected.id&&l.source===source&&l.name===options[a][1]);
    return existing?go('edit',obj.id,selected.id,existing.id):go(a,obj.id,selected.id,surface);
  }
  if(a==='edit')return go('edit',obj.id,find(variant(obj).lines,id).room,id);
  if(a==='remove-work')return ask('Убрать работу?',editing.name+'. Согласованные версии останутся без изменений.','confirm-remove','Убрать');
  if(a==='confirm-remove'){
    modal.close();
    const next=structuredClone(obj);
    variant(next).lines.find(l=>l.id===editing.id).off=true;
    await persist(next);clearDraft();go(bill(obj).rows.length?'estimate':'object');inform('Сохранено');return;
  }
  if(a==='approve')return ask('Зафиксировать смету?',rub(bill(obj).total)+'. Сохранится отдельная версия с сегодняшней датой. Клиенту ничего не отправится.','confirm-approve','Согласовано');
  if(a==='confirm-approve'){
    modal.close();
    const next=structuredClone(obj);
    approve(next);await persist(next);
    render();inform('Согласованная смета сохранена');return;
  }
  if(a==='version')return go('version',obj.id,selected?.id,id);
  if(a==='print')return window.print();
  if(a==='copy')return copyText();
  if(a==='share'){
    try{await navigator.share({text:currentQuote})}catch(err){if(err.name!=='AbortError')await copyText()}
    return;
  }
  if(a==='backup')return download('Объект-копия.json',await backup(obj));
  if(a==='restore')$('#restore').click();
}
async function run(action){
  if(working)return;
  working=true;
  closeError();
  try{await action()}catch(error){
    const validation=$('#validation');
    if(validation){
      validation.textContent=error.message;
      validation.scrollIntoView({block:'nearest'});
    }else report(error);
  }finally{working=false}
}
main.addEventListener('submit',e=>{e.preventDefault();run(submit)});
main.addEventListener('input',e=>{
  if(!e.target.form)return;
  $('#validation').textContent='';
  if(e.target.name==='unit')$('[name=price]').closest('label').firstElementChild.textContent='Цена за '+e.target.value;
  remember();preview();
});
main.addEventListener('change',e=>{
  const {name,value}=e.target;
  if(name==='surface')setSurface(value);
  if(name==='choose')go('work',obj.id,value,'floor',true);
});
document.addEventListener('click',e=>{
  const control=e.target.closest('[data-action]');
  if(!control||control.type==='submit'||control.closest('.preview-only'))return;
  e.preventDefault();
  run(()=>handle(control.dataset.action,control.dataset.id,control));
});
main.addEventListener('keydown',e=>{
  if((e.key==='Enter'||e.key===' ')&&e.target.matches('svg g[data-action]')){
    e.preventDefault();
    const {action,id}=e.target.dataset;
    run(()=>handle(action,id,e.target));
  }
});
$('#restore').onchange=e=>run(async()=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  const copy=await restore(await file.text());
  await persist(copy);
  go('object',copy.id,'');
  inform('Копия восстановлена');
});
window.addEventListener('hashchange',()=>run(render));
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>inform('Не удалось сохранить приложение для автономной работы'));
open().then(all=>{records=all;render()}).catch(error=>{main.textContent='Не удалось открыть приложение. '+error.message});

