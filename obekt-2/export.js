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
  let body=table(['Помещение','Наименование','Кол-во','Ед.','Цена','Сумма'],b.rows.map(l=>[l.roomName,l.name+(l.client?' (покупает заказчик)':'')+(l.demo?' (демо)':''),n(l.qty),l.unit,rub(l.price),l.client?'Отдельно':rub(l.total)]));
  if(type==='Краткая смета'){
    const rooms=[...new Set(b.rows.map(l=>l.roomName))];
    body=table(['Помещение','Работы','Материалы','Прочее'],rooms.map(name=>{
      const list=b.rows.filter(l=>l.roomName===name&&!l.client);
      const sum=rows=>rub(rows.reduce((s,l)=>s+(l.total||0),0));
      return [name,sum(list.filter(l=>l.kind==='Работы')),sum(list.filter(l=>l.kind==='Материалы')),sum(list.filter(l=>!['Материалы','Работы'].includes(l.kind)))];
    }))+b.rows.filter(l=>l.client).map(l=>'<p>Покупает заказчик · '+esc(l.name)+'</p>').join('');
    if(b.rows.some(l=>l.demo))body+='<p>Есть демонстрационные расценки</p>';
  }
  if(type==='Акт выполненных работ')body+='<p>Замечания _________________________________</p><p>Заказчик __________ Исполнитель __________</p>';
  return head+body+`<p>Работы ${rub(b.work)} · Материалы ${rub(b.materials)} · Прочее ${rub(b.other)}</p>
    <p>Наценка ${rub(b.extra)} · Скидка ${rub(b.discount)}</p>
    <h2>${b.complete?'Итого':'Известная сумма'} ${rub(b.total)}</h2><p>${esc(b.terms)}</p>`;
}
