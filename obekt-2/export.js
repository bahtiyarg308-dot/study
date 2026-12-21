import {rub,n,geometry,compare,variant} from './model.js';
import {plan} from './plan.js';
export const esc=x=>String(x??'').replace(/[<>"'&]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export function download(name,content,type='application/json'){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
export function table(head,rows){
  return '<table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
// Whitelist the client-facing information before rendering a brief estimate.
// Amounts remain integer kopecks until the output boundary.
export function briefEstimate(b){
  const groups=new Map();
  let supplied=0,demo=false;
  for(const row of b.rows){
    let group=groups.get(row.roomName);
    if(!group){group=[row.roomName,0,0,0];groups.set(row.roomName,group);}
    if(row.demo)demo=true;
    if(row.client){supplied++;continue;}
    const col=row.kind==='Работы'?1:row.kind==='Материалы'?2:3;
    group[col]+=row.total??0;
  }
  const notes=[];
  if(supplied)notes.push('Покупает заказчик: позиций '+supplied+' (не входят в итог)');
  if(demo)notes.push('Есть демонстрационные расценки');
  if(!b.complete)notes.push('Не все позиции рассчитаны. Показаны только известные суммы.');
  return {rooms:[...groups.values()],notes};
}
export function documentHTML(p,b,type='Подробная смета'){
  const date=new Date(b.date||Date.now()).toLocaleDateString('ru-RU');
  const head=`<h1>${esc(type)}</h1><h2>${esc(b.name||p.name)}</h2>
    <p>${date} · ${b.number?'Согласовано · версия '+b.number:'Черновик · '+esc(b.variant)}</p>`;
  if(type==='Лист замеров')return head+(b.rooms||p.rooms).map(r=>{
    const g=geometry(r);
    return `<figure><h2>${esc(r.name)}</h2>${plan(r)}
      <p>Высота ${n(r.h)} м · Пол ${n(g.values.floor)} м² · Стены ${n(g.values.walls)} м² · Плинтус ${n(g.values.base)} м</p>
      ${table(['Стена','Длина, м','До вычета, м²','Чистая, м²'],g.walls.map((w,i)=>[i+1,n(w.len),n(w.gross),n(g.values['wall'+i])]))}</figure>`;
  }).join('');
  if(type==='Закупки')return head+table(['Материал','Количество','Заказано','Получено','Возврат','Поставщик'],
    p.buys.filter(x=>!x.variant||x.variant===p.active).map(x=>[x.name,n(x.qty)+' '+x.unit,n(x.ordered),n(x.received),n(x.returned),x.supplier]));
  if(type==='Лист согласования'){
    const before=p.versions.at(-1),delta=compare(before,b);
    return head+'<p>К версии №'+before.number+' · '+esc(variant(p).reason)+'</p>'+table(['Изменение','Помещение','Позиция','Было','Стало','Разница'],delta.rows.map(({a,b,label,diff})=>[label,(b||a).roomName,(b||a).name,a?rub(a.total):'—',b?rub(b.total):'—',rub(diff)]))+
      '<h2>Изменение итога '+rub(delta.diff)+'</h2><p>Условия '+esc(b.terms)+'</p><p>Согласовано ____________________</p>';
  }
  let body;
  if(type==='Краткая смета'){
    const {rooms,notes}=briefEstimate(b);
    body=table(['Помещение','Работы','Материалы','Прочее'],rooms.map(([room,...amounts])=>[room,...amounts.map(rub)]))
      +notes.map(note=>'<p>'+esc(note)+'</p>').join('');
  }else body=table(['Помещение','Наименование','Кол-во','Ед.','Цена','Сумма'],b.rows.map(l=>[l.roomName,l.name+(l.client?' (покупает заказчик)':'')+(l.demo?' (демо)':''),n(l.qty),l.unit,rub(l.price),l.client?'Отдельно':rub(l.total)]));
  if(type==='Акт выполненных работ')body+='<p>Замечания _________________________________</p><p>Заказчик __________ Исполнитель __________</p>';
  return head+body+`<p>Работы ${rub(b.work)} · Материалы ${rub(b.materials)} · Прочее ${rub(b.other)}</p>
    <p>Наценка ${rub(b.extra)} · Скидка ${rub(b.discount)}</p>
    <h2>${b.complete?'Итого':'Известная сумма'} ${rub(b.total)}</h2><p>${esc(b.terms)}</p>`;
}
