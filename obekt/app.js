import {uid,num,money,units,sources,measure,line,sum,changes,project,applyTemplate,demo,checksum,validate,round} from './model.js';
import {e,btn,field,select,areas,home,overview,page,paper} from './view.js';
import {loadRecords,commit} from './storage.js';

const $ = q=>document.querySelector(q);
const modal = $('#modal'), form = $('#form'), fields = $('#fields');
const desktop = matchMedia('(min-width:850px)');
let records=[], id='', tab='', filter='', handler=null, busy=false, timer;
const current = ()=>records.find(x=>x.project.id===id)?.project;

function toast(msg,duration=2300) {
  clearTimeout(timer);
  $('#toast').textContent=msg;
  $('#toast').hidden=false;
  timer=setTimeout(()=>$('#toast').hidden=true,duration);
}
function filterObjects(query) {
  const rows = [...document.querySelectorAll('.object')];
  for(const row of rows) row.hidden=!row.textContent.toLowerCase().includes(query.trim().toLowerCase());
  $('#no-results').hidden=rows.some(row=>!row.hidden);
}
function render() {
  const p = current();
  const search = $('.search input')?.value || '';
  const position = $('aside')?.scrollTop || 0;
  $('#app').classList.toggle('selected',!!p);
  $('#app').innerHTML = `<aside>${home(records.map(x=>x.project),id)}</aside>`+
    (p?`<section class="detail">${tab?page(p,tab,filter):overview(p)}</section>`:'');
  $('.search input').value=search;
  if(search) filterObjects(search);
  $('aside').scrollTop=position;
  const version=p?.versions.at(-1);
  $('#paper').innerHTML=p?paper(p,version,version?.rows||p.lines.map(l=>line(p,l))):'';
}
function navigate(i='',t='',push=true) {
  id=i || (desktop.matches?records[0]?.project.id:'');
  tab=t;
  filter='';
  if(push) history.pushState({id,tab},'');
  render();
  window.scrollTo(0,0);
}
desktop.addEventListener('change',()=>{if(!id && desktop.matches) navigate('','',false)});
window.addEventListener('popstate',event=>{
  if(modal.open) closeSheet();
  navigate(event.state?.id,event.state?.tab,false);
});
async function save(p) {
  validate(p);
  const index=records.findIndex(x=>x.project.id===p.id);
  p.updatedAt=new Date().toISOString();
  const rev=await commit(p,records[index]?.rev||0);
  const entry={rev,project:p};
  if(index<0)records.push(entry);
  else records[index]=entry;
  render();
  toast('Сохранено',1150);
}

// A dismissed measurement or purchase stays in memory until submitted or discarded.
const drafts=new Map();
let draftKey='';
function closeSheet() {
  if(busy) return;
  if(draftKey) {
    drafts.set(draftKey,{
      html:fields.innerHTML,
      values:Object.fromEntries(new FormData(form)),
      expanded:[...fields.querySelectorAll('details')].map(el=>el.open)
    });
  }
  modal.close();
}
modal.oncancel=ev=>{ev.preventDefault();closeSheet()};
function layoutSheet() {
  const viewport=window.visualViewport;
  if(!viewport||!modal.open) return;
  modal.style.setProperty('--sheet-height',Math.max(160,viewport.height-16)+'px');
  modal.style.setProperty('--sheet-bottom',viewport.offsetTop+viewport.height+'px');
  const focus=document.activeElement;
  if(fields.contains(focus)) focus.scrollIntoView({block:'nearest'});
}
window.visualViewport?.addEventListener('resize',layoutSheet);
window.visualViewport?.addEventListener('scroll',layoutSheet);
function dialog(title,html,fn,label='Готово',key='') {
  draftKey=key?id+':'+key:'';
  const draft=drafts.get(draftKey);
  $('#title').textContent=title;
  fields.innerHTML=draft?.html??html;
  if(draft) {
    for(const [name,value] of Object.entries(draft.values)) {
      const field=form.elements.namedItem(name);
      if(field) field.value=value;
    }
    fields.querySelectorAll('details').forEach((el,i)=>el.open=draft.expanded[i]);
  }
  $('#error').textContent='';
  $('#submit').textContent=label;
  $('#submit').hidden=!fn;
  handler=fn;
  updatePreview();
  modal.showModal();
  fields.scrollTop=0;
  layoutSheet();
}
form.onsubmit=async ev=>{
  ev.preventDefault();
  if(busy||!handler)return;
  busy=true;
  $('#submit').disabled=true;
  try {
    await handler(new FormData(form));
    drafts.delete(draftKey);
    modal.close();
  } catch(err) {
    $('#error').textContent=err.message;
  } finally {
    busy=false;
    $('#submit').disabled=false;
  }
};
const txt=(d,k)=>String(d.get(k)??'').trim();
function number(d,k,positive=false){
 const s=txt(d,k).replace(',','.');if(!s)return null;
 const n=Number(s);if(!/^\d*\.?\d+$/.test(s)||!Number.isFinite(n)||n>1e9||(positive&&n<=0))throw Error('Проверьте число. Можно вводить дроби с запятой.');
 return n;
}
const pair=(a,b)=>'<div class="pair">'+a+b+'</div>';
const decimal=(k,n,v)=>field(k,n,v??'','decimal');
const opts=(p,k)=>p[k].map(x=>[x.id,x.name]);
const refs=(p,k,label,v)=>select(k,label,[['',k==='rooms'?'Весь объект':'Без этапа'],...opts(p,k)],v);
const nameField=(n,v)=>field('name',n,v,'text',true);
const addOrEdit=(list,item)=>{const i=list.findIndex(x=>x.id===item.id);if(i<0)list.push(item);else list[i]=item};
function nonempty(d,k){const v=txt(d,k);if(!v)throw Error('Заполните название.');return v}
function opening(o={name:'Дверь'}) {
  const k=uid();
  return `<fieldset data-opening="${k}">
    ${select(k+'name','Проём',[['Дверь','Дверь'],['Окно','Окно']],o.name)}
    ${pair(decimal(k+'w','Ширина, м',o.w),decimal(k+'h','Высота, м',o.h))}
    ${btn('removefield','Убрать проём')}</fieldset>`;
}
function dimensions(d) {
  const room={openings:[]};
  for(const k of ['l','w','h','floor','walls']) room[k]=number(d,k,true);
  for(const el of fields.querySelectorAll('[data-opening]')) {
    const k=el.dataset.opening, w=number(d,k+'w',true), h=number(d,k+'h',true);
    if(!w||!h) throw Error('Введите оба размера проёма.');
    room.openings.push({name:txt(d,k+'name'),w,h});
  }
  if(measure(room).walls<0) throw Error('Проёмы превышают площадь стен.');
  return room;
}
function updatePreview() {
  const result=$('#preview');
  if(!result)return;
  const d=new FormData(form);
  try {
    if(result.dataset.type==='room') result.innerHTML=areas(dimensions(d));
    else {
      const qty=number(d,'qty',true);
      const total=k=>{
        const rate=number(d,k);
        return qty==null||rate==null?'—':money(round(qty*rate));
      };
      result.textContent='План '+total('plan')+' · Факт '+total('actual');
    }
  } catch(err) {
    result.textContent=err.message;
  }
}
fields.addEventListener('input',updatePreview);
function room(p,key) {
  const r=p.rooms.find(x=>x.id===key)||{id:uid(),openings:[]};
  const html=`<div class="group">
    ${nameField('Комната',r.name)}
    ${decimal('l','Длина, м',r.l)}
    ${decimal('w','Ширина, м',r.w)}
    ${decimal('h','Высота, м',r.h)}
    </div>
    <div id="preview" data-type="room" aria-live="polite"></div>
    <div id="openings">${r.openings.map(opening).join('')}</div>
    ${btn('opening','＋ Дверь или окно')}
    <details ${r.floor!=null||r.walls!=null?'open':''}>
      <summary>Площадь вручную</summary>
      ${pair(decimal('floor','Пол, м²',r.floor),decimal('walls','Стены, м²',r.walls))}
    </details>`;
  dialog('Замер комнаты',html,async d=>{
    addOrEdit(p.rooms,{id:r.id,name:nonempty(d,'name'),...dimensions(d)});
    await save(p);
  },'Готово','room:'+key);
}
const unitOpts=['м²','пог. м','шт.'].map(x=>[x,x]);
function workFields(t,prefix=''){
 const k=prefix;
 return field(k+'name','Наименование',t.name,'text',true)+select(k+'source','Источник объёма',Object.entries(sources),t.source)+select(k+'unit','Единица ручного объёма',unitOpts,t.unit)+decimal(k+'rate',t.example?'Цена за единицу, ₽ · пример':'Цена за единицу, ₽',t.rate);
}
function getWork(d,k,t){
 const source=txt(d,k+'source'),rate=number(d,k+'rate');
 return {id:t.id,name:nonempty(d,k+'name'),source,rate,unit:source==='manual'?txt(d,k+'unit'):units[source],example:!!t.example&&rate===t.rate};
}
function templateRow(t){const k=t.id;return `<fieldset data-template="${e(k)}">${workFields(t,k)}${btn('removefield','Убрать работу')}</fieldset>`;}
function template(p){
 dialog('Ванная под ключ','<div id="templates">'+p.template.map(templateRow).join('')+'</div>'+btn('newtemplate','＋ Работа'),async d=>{
 p.template=Array.from(fields.querySelectorAll('[data-template]'),el=>{const k=el.dataset.template;return getWork(d,k,p.template.find(t=>t.id===k)||{id:k})});await save(p);});
}
function editLine(p,key){
 const l=p.lines.find(x=>x.id===key)||{id:uid(),kind:'Работы',source:'manual',unit:'шт.'};
 dialog(key?'Позиция сметы':'Новая позиция',select('kind','Раздел',[['Работы','Работы'],['Материалы','Материалы']],l.kind)+refs(p,'rooms','Комната',l.room)+workFields(l)+decimal('override','Количество вручную (если нужно)',l.override),async d=>{
 addOrEdit(p.lines,{...l,...getWork(d,'',l),kind:txt(d,'kind'),room:txt(d,'rooms'),override:number(d,'override')});await save(p);});
}
function buy(p,key,from){
 const src=from&&line(p,p.lines.find(x=>x.id===from));
 const b=p.buys.find(x=>x.id===key)||{id:uid(),name:src?.name,unit:src?.unit||'шт.',qty:src?.qty,room:src?.room,line:from||'',done:false};
 dialog('Пункт закупки',nameField('Что купить',b.name)+pair(decimal('qty','Количество',b.qty),field('unit','Единица',b.unit,'text',true))+refs(p,'rooms','Комната',b.room)+refs(p,'stages','К какому этапу',b.stage)+pair(decimal('plan','План за ед., ₽',b.plan),decimal('actual','Факт за ед., ₽',b.actual))+'<p class="sub" id="preview" aria-live="polite"></p>',async d=>{
 addOrEdit(p.buys,{...b,name:nonempty(d,'name'),unit:nonempty(d,'unit'),qty:number(d,'qty',true),room:txt(d,'rooms'),stage:txt(d,'stages'),plan:number(d,'plan'),actual:number(d,'actual')});await save(p);},'Готово','buy:'+key+':'+from);
}
async function readPhoto(file){
 if(!file?.size)throw Error('Выберите снимок.');
 if(!['image/jpeg','image/webp','image/png'].includes(file.type))throw Error('Выберите JPEG, PNG или WebP.');
 if(file.size>15*1024*1024)throw Error('Максимальный размер снимка — 15 МБ.');
 const bitmap=await createImageBitmap(file);bitmap.close();
 return new Promise((ok,no)=>{const r=new FileReader;r.onload=()=>ok(r.result);r.onerror=()=>no(Error('Не удалось прочитать фото.'));r.readAsDataURL(file)});
}
function download(name,data){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)}
async function action(act,key){
 const p=current()?structuredClone(current()):null;
 if(act==='home')return navigate();
 if(act==='overview')return navigate(id);
 if(act==='open')return navigate(key);
 if(act==='tab'||act==='next')return navigate(id,key);

 if(act==='new')return dialog('Новый объект',nameField('Название объекта',''),async d=>{const obj=project(nonempty(d,'name'));await save(obj);navigate(obj.id)},'Создать');
 if(act==='restore')return dialog('Восстановить объект','<p class="sub">Копия откроется отдельным объектом. Проверим контрольную сумму и связи записей.</p><label class="field">Файл резервной копии<input name="file" type="file" accept=".json" required></label>',async d=>{
 const file=d.get('file');if(file.size>100*1024*1024)throw Error('Файл превышает лимит 100 МБ.');
 const b=JSON.parse(await file.text());if(b.format!=='obekt-1'||await checksum(b.project)!==b.checksum)throw Error('Контрольная сумма или формат копии не совпадает.');validate(b.project);
 for(const ph of b.project.photos){const img=new Image();img.src=ph.data;await img.decode()}
 const restored={...b.project,id:uid(),name:b.project.name+' (копия)'};await save(restored);navigate(restored.id);toast('Копия проверена и восстановлена');},'Загрузить');
 if(act==='room')return room(p,key);
 if(act==='opening'){
   $('#openings').insertAdjacentHTML('beforeend',opening());
   updatePreview();
   $('#openings').lastElementChild.querySelector('input').focus();
   return;
 }
 if(act==='newtemplate')return $('#templates').insertAdjacentHTML('beforeend',templateRow({id:uid(),source:'manual',unit:'шт.'}));
 if(act==='template')return template(p);
 if(act==='line')return editLine(p,key);
 if(act==='apply'){
 if(!p.rooms.length)return toast('Сначала добавьте комнату в замерах.');
 if(!p.template.length)return toast('Сначала добавьте работу в шаблон.');
 return dialog('Ванная под ключ',select('room','Для какой комнаты',opts(p,'rooms'))+'<p class="sub">Количество берём из замеров. Каждую работу добавляем один раз на комнату.</p>',async d=>{const count=p.lines.length;applyTemplate(p,txt(d,'room'));await save(p);toast('Добавлено позиций: '+(p.lines.length-count))},'Собрать');
 }
 if(act==='agree'){
 const rows=p.lines.map(l=>line(p,l)),total=sum(rows);if(total==null||!rows.length)return toast('Уточните количество и цену каждой позиции.');
 if(p.versions.length&&!changes(p.versions.at(-1).rows,rows).length)return toast('Эта версия уже согласована.');
 return dialog('Согласовать смету','<p>Итого: <b>'+money(total)+'</b></p><p class="sub">Сохраним строки и цены отдельной версией с сегодняшней датой.</p>',async()=>{p.versions.push({id:uid(),date:new Date().toISOString(),projectName:p.name,rows,total});await save(p)},'Готово');
 }
 if(act==='print'){const v=p.versions.find(x=>x.id===key);$('#paper').innerHTML=paper(p,v,v?.rows||p.lines.map(l=>line(p,l)));window.print();return}
 if(act==='buy'||act==='from')return buy(p,act==='buy'?key:'',act==='from'?key:'');
 if(act==='toggle'){const b=p.buys.find(x=>x.id===key);b.done=!b.done;return save(p)}
 if(act==='stage'){const s=p.stages.find(x=>x.id===key)||{id:uid()};return dialog('Этап ремонта',nameField('Название этапа',s.name)+select('status','Статус',['Не начат','В работе','Готов'].map(x=>[x,x]),s.status),async d=>{
 addOrEdit(p.stages,{id:s.id,name:nonempty(d,'name'),status:txt(d,'status')});await save(p)});}
 if(act==='photo')return dialog('Добавить фото','<label class="field">Из галереи<input type="file" name="file" accept="image/jpeg,image/png,image/webp"></label><details><summary>Снять камерой</summary><label class="field">Снимок<input type="file" name="camera" capture="environment" accept="image/*"></label></details>'+refs(p,'rooms','Комната','')+refs(p,'stages','Этап','')+field('caption','Подпись',''),async d=>{
 const camera=d.get('camera'),file=d.get('file');if(camera.size&&file.size)throw Error('Оставьте один снимок.');
 p.photos.push({id:uid(),room:txt(d,'rooms'),stage:txt(d,'stages'),caption:txt(d,'caption'),data:await readPhoto(camera.size?camera:file)});filter='';await save(p);});
 if(act==='viewphoto'){const ph=p.photos.find(x=>x.id===key);return dialog(ph.caption||'Фото объекта',`<img style="width:100%" src="${ph.data}" alt="${e(ph.caption)}">`,null)}
 if(act==='note')return dialog('Внутренняя заметка','<label class="field">Заметка мастера<textarea name="note">'+e(p.note)+'</textarea></label>',async d=>{p.note=txt(d,'note');await save(p)});
 if(act==='backup'){download('Объект-'+p.name.replace(/[<>:"/\\|?*]/g,'_')+'.json',JSON.stringify({format:'obekt-1',checksum:await checksum(p),project:p}));toast('Копия подготовлена')}
}
document.addEventListener('click',async ev=>{
  const button=ev.target.closest('[data-act]');
  if(!button||busy)return;
  ev.preventDefault();
  const act=button.dataset.act;
  if(act==='close') return closeSheet();
  if(act==='removefield') {
    button.closest('fieldset').remove();
    updatePreview();
    return;
  }
  busy=true;
  try {
    await action(act,button.dataset.id||'');
  } catch(err) {
    toast(err.message);
  } finally {
    busy=false;
  }
});
document.addEventListener('input',ev=>{
  if(ev.target.type==='search') filterObjects(ev.target.value);
});
document.addEventListener('change',ev=>{
  if(ev.target.name==='filter') {
    filter=ev.target.value;
    render();
  }
});
async function start() {
  records=await loadRecords();
  if(!records.length) {
    const p=demo();
    p.demo=true;
    await save(p);
    $('#toast').hidden=true;
  }
  navigate('','',false);
}
start().catch(err=>$('#app').textContent=err.message);

