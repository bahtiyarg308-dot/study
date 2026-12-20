import {num, money, measure, line, sum, changes} from './model.js';

export const e = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);

const paths = {
  plus:'M12 3v18M3 12h18',
  back:'M16 3 7 12l9 9',
  arrow:'M9 5l7 7-7 7',
  search:'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0',
  folder:'M2 7V5a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2H2Zm0 1h20v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z',
  rooms:'M2 15 15 2l7 7L9 22Zm4-4 3 3m0-6 2 2m1-5 3 3',
  estimate:'M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM14 2v6h6M8 12h8m-8 4h6',
  buys:'M2 3h3l3 13h11l3-10H6M10 20a1 1 0 1 1-2 0 1 1 0 0 1 2 0m9 0a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  stages:'M2 6l2 2 4-5m3 3h11M2 13l2 2 4-5m3 3h11M3 20h3m5 0h11',
  camera:'M3 6h4l2-3h6l2 3h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2ZM16.5 13a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0',
  share:'M12 15V2m-5 5 5-5 5 5M7 10H4v12h16V10h-3',
  note:'M15 4H4v16h16V9M9 15l1-4L19 2l3 3-9 9Z',
  restore:'M4 10a8.5 8.5 0 1 1 1 7M4 4v6h6m2-3v6l4 2',
  check:'M4 12l5 5L20 6',
  print:'M6 8V2h12v6M6 17H2V8h20v9h-4M6 13h12v9H6Z'
};
const icon = name => `<svg class="icon ${name}" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
export const btn = (act,label,id='',cls='') =>
  `<button type="button" class="${cls}" data-act="${act}" data-id="${e(id)}">${e(label)}</button>`;
const control = (act,label,symbol,id='') =>
  `<button type="button" aria-label="${e(label)}" data-act="${act}" data-id="${e(id)}">${icon(symbol)}</button>`;
export function field(key,label,value='',type='text',required=false) {
  const numeric = type === 'decimal';
  const display = numeric ? String(value ?? '').replace('.',',') : value;
  return `<label class="field"><span>${e(label)}</span>
    <input name="${e(key)}" value="${e(display)}" ${numeric?'inputmode="decimal"':'type="text"'} ${required?'required':''}>
  </label>`;
}
export function select(key,label,options,value) {
  return `<label class="field"><span>${e(label)}</span><select name="${e(key)}">
    ${options.map(([id,n])=>`<option value="${e(id)}" ${id===value?'selected':''}>${e(n)}</option>`).join('')}
  </select></label>`;
}
const date = value => new Date(value).toLocaleString('ru-RU');
const shortDate = value => value && Number.isFinite(Date.parse(value))
  ? new Date(value).toLocaleDateString('ru-RU',{day:'numeric', month:'short',year:'numeric'}).replace(' г.','')
  : 'Дата неизвестна';
const currentStage = p => p.stages.find(s=>s.status==='В работе') || p.stages.find(s=>s.status==='Не начат');
const stageName = p => currentStage(p)?.name || (p.stages.length?'Все этапы готовы':'Этап не выбран');
const sections = {rooms:'Замеры',estimate:'Смета',buys:'Закупки',stages:'Этапы и фото'};
const heading = text => `<h2 class="caption">${text}</h2>`;
const group = html => `<div class="group">${html}</div>`;
const empty = text => `<p class="empty">${text}</p>`;
const camera = control('photo','Добавить фото','camera');
const back = (action,name) => `<button data-act="${action}" class="back-link">${icon('back')}<span>${e(name)}</span></button>`;
const detail = (title,value) => `<div class="row"><span>${title}</span><strong>${value}</strong></div>`;

export function home(projects,selected) {
  const sorted = [...projects].sort((a,b)=>(Date.parse(b.updatedAt)||0)-(Date.parse(a.updatedAt)||0));
  return `<div class="title-row"><h1>Объекты</h1>${control('new','Новый объект','plus')}</div>
    <label class="search">${icon('search')}<input type="search" aria-label="Поиск объектов" placeholder="Поиск"></label>
    ${heading('По дате обновления')}
    <div class="group objects">${sorted.map(p=>`
      <button class="object" data-act="open" data-id="${e(p.id)}" aria-current="${p.id===selected}">
        ${icon('folder')}
        <span class="copy"><strong>${e(p.name)}</strong>
          <small>${e(stageName(p))}</small>
          <small>${shortDate(p.updatedAt)}${p.demo?' · Пример':''}</small>
        </span>${icon('arrow')}
      </button>`).join('')}</div>
    <p id="no-results" class="empty" hidden>Объекты не найдены</p>
    <button class="restore-link" data-act="restore">${icon('restore')}Восстановить из копии</button>`;
}

function nextStep(p,stage,todo,version) {
  const purchase = stage && todo.find(b=>b.stage===stage.id);
  if(purchase) return ['buys','К этапу «'+stage.name+'» купить: '+purchase.name];
  if(!p.rooms.length) return ['rooms','Добавить первый замер'];
  if(!p.lines.length) return ['estimate','Собрать смету по замерам'];
  const rows = p.lines.map(l=>line(p,l));
  if(sum(rows)==null) return ['estimate','Уточнить объём или цену в смете'];
  if(!version) return ['estimate','Проверить смету перед согласованием'];
  if(changes(version.rows,rows).length) return ['estimate','Проверить изменения сметы'];
  if(todo.length) return ['buys','Купить '+todo[0].name];
  if(stage) return ['stages','Проверить этап «'+stage.name+'»'];
  if(!p.stages.length) return ['stages','Добавить этап ремонта'];
  return null;
}
export function overview(p) {
  const stage = currentStage(p);
  const todo = p.buys.filter(b=>!b.done);
  const version = p.versions.at(-1);
  const next = nextStep(p,stage,todo,version);
  const counts = {
    rooms:p.rooms.length||'',
    estimate:version?'Согласовано':p.lines.length?'Черновик':'',
    buys:todo.length||'',
    stages:p.photos.length?p.photos.length+' фото':''
  };
  return `<div class="toolbar">${back('home','Объекты')}${camera}</div>
    <h1>${e(p.name)}</h1>
    ${heading('Обзор')}
    <div class="group">
      <div class="summary"><small>Текущий этап</small><h2>${e(stageName(p))}</h2></div>
      ${next?`<button class="row next" data-act="next" data-id="${next[0]}">
        <span><small>Дальше</small>${e(next[1])}</span>${icon('arrow')}</button>`:''}
      ${detail('Согласовано',version?money(version.total):'Пока нет')}
    </div>
    <nav class="group sections" aria-label="Разделы объекта">
      ${Object.entries(sections).map(([key,title])=>`<button class="row" data-act="tab" data-id="${key}">
        ${icon(key)}<span>${title}</span><small>${counts[key]}</small>${icon('arrow')}
      </button>`).join('')}
    </nav>
    <div class="group utilities">
      <button class="row" data-act="note">${icon('note')}<span>Внутренняя заметка${p.note?`<small>${e(p.note)}</small>`:''}</span>${icon('arrow')}</button>
      <button class="row" data-act="backup">${icon('share')}Скачать копию с фото</button>
    </div>`;
}

export function areas(r) {
  const values = measure(r);
  return `<div class="areas">${[['Пол','floor'],['Чистые стены','walls'],['Периметр','perimeter']].map(([label,key])=>{
    const value = values[key];
    return `<div><small>${label}</small><strong>${value==null?'—':num(value)+(key==='perimeter'?' м':' м²')}</strong>${r[key]!=null?'<small>Вручную</small>':''}</div>`;
  }).join('')}</div>`;
}
function rooms(p) {
  if(!p.rooms.length) return btn('room','Добавить замер','','primary');
  return group(p.rooms.map(r=>`<button class="measurement" data-act="room" data-id="${e(r.id)}">
    <span class="spread"><strong>${e(r.name)}</strong>${icon('arrow')}</span>
    <small>${[r.l,r.w,r.h].map(n=>n==null?'—':num(n)).join(' × ')} м · Проёмов: ${r.openings.length}</small>
    ${areas(r)}</button>`).join(''));
}

const signed = value => (value>0?'+':'')+money(value);
function estimate(p) {
  const rows = p.lines.map(l=>line(p,l));
  const version = p.versions.at(-1);
  const diff = version ? changes(version.rows,rows) : [];
  const delta = sum(diff.map(d=>({total:d.delta})));
  const toolbar = `<div class="actions">${btn('apply','Собрать по замерам')}${btn('template','Шаблон и цены')}</div>`;
  if(!rows.length) return btn('apply','Собрать черновик по замерам','','primary')+btn('template','Шаблон и расценки','','wide');
  const status = !version?'Черновик':diff.length?'С учётом изменений':'Согласовано';
  const totals = ['Работы','Материалы'].map(kind=>detail(kind,money(sum(rows.filter(x=>x.kind===kind))))).join('');
  const lines = rows.map(r=>`<article class="entry">
    <button class="spread" data-act="line" data-id="${e(r.id)}">
      <span class="copy"><small>${e(r.roomName)} · ${e(r.kind)}</small><b>${e(r.name)}</b></span>
      <strong>${money(r.total)}</strong>
    </button>
    <small>${e(r.formula)}</small>
    <div class="spread"><small>${money(r.rate)} за ${e(r.unit)}${r.example?' · пример':''}</small>
      ${btn('from','В закупки',r.id)}</div>
  </article>`).join('');
  const versions = [...p.versions].reverse().map(v=>`<div class="row">
    <span>Согласовано · ${money(v.total)}<small>${date(v.date)}</small></span>${btn('print','PDF',v.id)}
  </div>`).join('');
  return `<div class="group document">
    <div class="total"><small>${status}</small><div class="spread"><span>Итого</span><strong>${money(sum(rows))}</strong></div></div>
    ${totals}
    ${version?detail('Согласовано',money(version.total)):''}
    ${diff.length?detail('Допработы',signed(delta)):''}
    </div>
    ${diff.length?heading('Допработы · черновик')+group(diff.map(d=>`<div class="row">
      <span>${e(d.name)}<small>${d.previous?num(d.previous.qty)+' '+e(d.previous.unit)+' → ':'Новая позиция · '}${num(d.qty)} ${e(d.unit)}</small></span>
      <strong>${signed(d.delta)}</strong></div>`).join('')):''}
    ${toolbar}
    <div class="group">${lines}</div>
    ${!version||diff.length?btn('agree','Согласовать версию','','primary'):''}
    ${btn('print','Печать черновика','','wide')}
    ${versions?heading('Согласованные версии')+group(versions):''}`;
}

const ref = (p,key,id) => e(p[key].find(x=>x.id===id)?.name||'Весь объект');
function purchases(p) {
  if(!p.buys.length) return btn('buy','Добавить покупку','','primary');
  return [false,true].map(done=>{
    const list = p.buys.filter(b=>b.done===done);
    if(!list.length) return '';
    return heading(done?'Куплено':'Купить')+group(list.map(b=>`<div class="row purchase">
      <button data-act="toggle" data-id="${e(b.id)}" aria-label="${done?'Вернуть в покупки':'Отметить купленным'}" aria-pressed="${done}">
        <span>${done?icon('check'):''}</span>
      </button>
      <button data-act="buy" data-id="${e(b.id)}">
        <span class="spread"><b>${e(b.name)}</b><span>${num(b.qty)} ${e(b.unit)}</span></span>
        <small>${ref(p,'rooms',b.room)}${b.stage?' · '+ref(p,'stages',b.stage):''}</small>
        <small>За ед. · план ${money(b.plan)} · факт ${money(b.actual)}</small>
      </button></div>`).join(''));
  }).join('');
}
function journal(p,filter) {
  const options = [['','Все комнаты'],['general','Общие по объекту'],...p.rooms.map(r=>[r.id,r.name])];
  const photos = [...p.photos].reverse().filter(x=>!filter||x.room===(filter==='general'?'':filter));
  return `<div class="group">
    ${p.stages.map(s=>`<button class="row" data-act="stage" data-id="${e(s.id)}">
      <span>${e(s.name)}</span><small>${e(s.status)}</small>${icon('arrow')}</button>`).join('')}
    ${btn('stage','Добавить этап','','row')}
    </div>
    <div class="journal-head"><h2>Журнал работ</h2>${btn('photo','Добавить фото')}</div>
    ${group(select('filter','Комната',options,filter))}
    ${photos.map(ph=>`<figure>
      <button data-act="viewphoto" data-id="${e(ph.id)}"><img src="${ph.data}" alt="${e(ph.caption||'Фото объекта')}"></button>
      <figcaption><strong>${ref(p,'rooms',ph.room)}</strong>${ph.stage?' · '+ref(p,'stages',ph.stage):''}
        <p>${e(ph.caption)}</p></figcaption></figure>`).join('')||empty('Фотографий пока нет')}`;
}
export function page(p,tab,filter) {
  const actions = {rooms:['room','Добавить замер'],estimate:['line','Добавить позицию'],buys:['buy','Добавить покупку']};
  const action = tab==='stages'?camera:control(...actions[tab],'plus');
  const content = {rooms,estimate,buys:purchases,stages:journal};
  return `<div class="toolbar">${back('overview',p.name)}${action}</div>
    <h1>${sections[tab]}</h1>${content[tab](p,filter)}`;
}

export function paper(p,version,rows){
 return `<div>ОБЪЕКТ　/　СМЕТА</div><h1>${e(version?.projectName??p.name)}</h1><p>${version?'Согласовано · '+date(version.date):'Черновик · '+date(new Date())}</p>`+['Работы','Материалы'].map(k=>`<h2>${k}</h2><table><thead><tr><th>Наименование</th><th>Количество</th><th>Цена</th><th>Сумма</th></tr></thead><tbody>${rows.filter(x=>x.kind===k).map(x=>`<tr><td>${e(x.name)}<br><small>${e(x.roomName)}</small></td><td>${num(x.qty)} ${e(x.unit)}</td><td>${money(x.rate)}${x.example?' (пример)':''}</td><td>${money(x.total)}</td></tr>`).join('')}</tbody></table><p>Всего: ${money(sum(rows.filter(x=>x.kind===k)))}</p>`).join('')+'<h2>Итого: '+money(sum(rows))+'</h2>';
}

