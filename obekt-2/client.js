import {compare, kinds, n, rub} from './model.js';
import {esc} from './export.js';

const date = value => new Date(value ?? Date.now()).toLocaleDateString('ru-RU');
const signed = value => (value > 0 ? '+' : '') + rub(value);
const ready = row => !row.missing?.length && row.total != null;
const note = text => `<span class="cp-note">${esc(text)}</span>`;
const amount = value => value == null ? 'Уточнить' : n(value / 100);
const figure = text => `<td class="cp-figure${text.length > 15 ? ' cp-long' : ''}">${esc(text)}</td>`;

function title(row) {
  const wall = /^wall(\d+)$/.exec(row.source);
  return row.name + (wall ? ' · Стена ' + (Number(wall[1]) + 1) : '');
}

// Keep the room ID as the grouping key. Two rooms can have the same name.
function groupRows(rows) {
  const rooms = new Map();
  for (const row of rows) {
    const key = row.room || row.roomName;
    if (!rooms.has(key)) rooms.set(key, new Map());
    const sections = rooms.get(key);
    const kind = kinds.includes(row.kind) ? row.kind : 'Прочее';
    if (!sections.has(kind)) sections.set(kind, []);
    sections.get(kind).push(row);
  }
  return rooms;
}

function item(row, index) {
  const info = row.client ? note('Покупает заказчик · вне сметы') : row.demo ? note('Пример цены') : '';
  return `<tr>
    <td class="cp-index">${index}</td>
    <td>${esc(title(row))}${info}</td>
    <td class="cp-unit">${esc(row.unit)}</td>
    ${figure(row.qty == null ? 'Уточнить' : n(row.qty))}
    ${figure(row.client ? '—' : amount(row.price))}
    ${figure(row.client ? '—' : ready(row) ? amount(row.total) : 'Уточнить')}
  </tr>`;
}

function detail(rows) {
  let html = '', index = 0;
  for (const room of groupRows(rows).values()) {
    for (const kind of kinds) {
      const group = room.get(kind);
      if (!group) continue;
      const paid = group.filter(r => !r.client);
      const sum = paid.every(ready) ? paid.reduce((s,r) => s + r.total, 0) : null;
      html += `<table class="cp-items">
        <colgroup><col><col><col><col><col><col></colgroup>
        <thead>
          <tr class="cp-heading"><th colspan="4">${esc(group[0].roomName || 'Весь объект')}</th><th colspan="2">${esc(kind)}</th></tr>
          <tr><th>№</th><th>Наименование</th><th class="cp-unit">Ед.</th><th>Объём</th><th>Цена за ед., ₽</th><th>Сумма, ₽</th></tr>
        </thead>
        <tbody>
          ${group.map(row => item(row, ++index)).join('')}
          <tr class="cp-subtotal"><td colspan="5">${paid.length ? 'Итого по разделу' : 'В стоимость сметы не входит'}</td>
            ${figure(paid.length ? rub(sum) : '—')}</tr>
        </tbody>
      </table>`;
    }
  }
  return html;
}

function formerOrCurrent(row) {
  if (!row) return '—';
  const qty = n(row.qty) + ' ' + row.unit;
  return esc(qty) + (row.client ? note('Покупает заказчик') : ' × ' + esc(rub(row.price)));
}

function changes(q, before) {
  const delta = compare(before, q);
  const rows = delta.rows.map(({a,b,label,diff}) => {
    const description = row => (row.roomName || 'Весь объект') + ' · ' + title(row);
    const renamed = a && b && description(a) !== description(b);
    const known = !b || b.client || ready(b);
    return `<tr><td>${esc(description(b || a))}${note(renamed ? 'Ранее — ' + description(a) : label)}</td>
      <td>${formerOrCurrent(a)}</td><td>${formerOrCurrent(b)}</td>${figure(known ? signed(diff) : 'Уточнить')}</tr>`;
  });
  for (const [label,oldValue,newValue] of [['Наценка',before.extra,q.extra],['Скидка',-before.discount,-q.discount]]) {
    if (newValue !== oldValue) rows.push(`<tr><td>${label}</td>${figure(rub(oldValue))}${figure(rub(newValue))}${figure(signed(newValue-oldValue))}</tr>`);
  }
  if (!rows.length) rows.push('<tr><td colspan="4">Стоимость и объёмы работ не изменились.</td></tr>');
  return `<table class="cp-changes">
    <colgroup><col><col><col><col></colgroup>
    <thead>
      <tr class="cp-heading"><th colspan="4">Допработы и изменения к версии ${esc(before.number)} от ${date(before.date)}</th></tr>
      <tr><th>Позиция</th><th>Было</th><th>Стало</th><th>Разница, ₽</th></tr>
    </thead>
    <tbody>${rows.join('')}</tbody>
  </table>`;
}

function summary(q, before) {
  const line = (label,value,cls='') => `<div class="cp-pair ${cls}"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
  const lines = [];
  const total = value => q.complete ? rub(value) : 'Уточнить';
  const paid = q.rows.filter(r => !r.client);
  if (new Set(paid.map(r => r.kind)).size > 1 || q.extra || q.discount) {
    if (paid.some(r => r.kind === 'Работы')) lines.push(line('Работы',total(q.work)));
    if (paid.some(r => r.kind === 'Материалы')) lines.push(line('Материалы',total(q.materials)));
    if (q.other) lines.push(line('Прочие расходы',total(q.other)));
  }
  if (q.extra) lines.push(line('Наценка',total(q.extra)));
  if (q.discount) lines.push(line('Скидка',total(-q.discount)));
  if (before) {
    lines.push(line(q.date ? 'Согласовано ранее' : 'Согласовано',rub(before.total),'cp-prior'));
    lines.push(line(q.date ? 'Изменение суммы' : 'Допработы на согласовании',q.complete ? signed(q.total-before.total) : 'Уточнить'));
  }
  lines.push(line(before && !q.date ? 'После согласования' : 'Итого',total(q.total),'cp-total'));
  return `<div class="cp-summary">${lines.join('')}</div>`;
}

const paragraph = (label,text) => text?.trim() ?
  `<div class="cp-terms"><b>${label}</b><div>${esc(text.trim())}</div></div>` : '';

// Never serialize the object or a version. Only customer-facing fields enter
// the DOM, including when a previously approved version is being printed.
export function clientDocument(name, q, before=null) {
  const number = q.number ?? (before?.number || 0) + 1;
  return `<div id="client-print">
    <div class="cp-intro">
      <div class="cp-pair cp-title"><span>Смета на ремонт</span><b>№ ${esc(number)}</b></div>
      <div class="cp-pair cp-meta"><span>${date(q.date)} &nbsp; · &nbsp; Версия ${esc(number)}</span><b>${q.date ? 'Согласовано' : 'Черновик'}</b></div>
      <div class="cp-site"><span>Объект</span><b>${esc(name)}</b></div>
    </div>
    ${detail(q.rows)}
    ${before ? changes(q,before) : ''}
    ${summary(q,before)}
    ${paragraph('Условия',q.terms)}
    ${paragraph('Не входит',q.excluded)}
    <div class="cp-approval"><b>Согласование</b>
      <div><span>Заказчик</span><span>Исполнитель</span><span>Дата</span></div>
    </div>
  </div>`;
}
