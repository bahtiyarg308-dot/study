import {esc,download,briefEstimate} from './export.js';
import {parse,cents,units,uid,kinds} from './model.js';
const encode=s=>new TextEncoder().encode(s);
const decode=b=>new TextDecoder().decode(b);
function crc(bytes){
  let x=-1;
  for(const byte of bytes){
    x^=byte;
    for(let i=0;i<8;i++)x=(x>>>1)^((x&1)?0xedb88320:0);
  }
  return (x^-1)>>>0;
}
function header(size,fields){
  const buf=new DataView(new ArrayBuffer(size));
  for(const [offset,value,wide] of fields){
    if(wide)buf.setUint32(offset,value,true);
    else buf.setUint16(offset,value,true);
  }
  return buf.buffer;
}
// Store UTF-8 OOXML parts without compression. No macros or external links.
function archive(parts){
  const local=[],central=[];
  let offset=0,dirSize=0;
  for(const [path,xml] of Object.entries(parts)){
    const name=encode(path),data=encode(xml);
    const shared=[[4,20],[12,33],[14,crc(data),true],[18,data.length,true],[22,data.length,true],[26,name.length]];
    local.push(header(30,[[0,0x04034b50,true],...shared]),name,data);
    central.push(header(46,[[0,0x02014b50,true],[4,20],...shared.map(([i,...r])=>[i+2,...r]),[42,offset,true]]),name);
    offset+=30+name.length+data.length;dirSize+=46+name.length;
  }
  const count=Object.keys(parts).length;
  return new Blob([...local,...central,header(22,[[0,0x06054b50,true],[8,count],[10,count],[12,dirSize,true],[16,offset,true]])]);
}
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const link=(type,path)=>`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${path}"/></Relationships>`;
function workbook(rows){
  const data=rows.map((row,i)=>`<row r="${i+1}">${row.map((x,j)=>{
    const address=String.fromCharCode(65+j)+(i+1);
    if(typeof x==='number')return `<c r="${address}"><v>${x}</v></c>`;
    if(x?.formula)return `<c r="${address}"><f>${x.formula}</f><v>${x.value}</v></c>`;
    return `<c r="${address}" t="inlineStr"><is><t>${esc(x)}</t></is></c>`;
  }).join('')}</row>`).join('');
  return archive({
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels':link('officeDocument','xl/workbook.xml'),
    'xl/workbook.xml':`<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="Объект" sheetId="1" r:id="rId1"/></sheets><calcPr fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels':link('worksheet','worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml':`<worksheet xmlns="${ns}"><cols><col min="1" max="2" width="36" customWidth="1"/><col min="3" max="7" width="19" customWidth="1"/></cols><sheetData>${data}</sheetData></worksheet>`
  });
}
function xlsx(name,rows){
  download(name+'.xlsx',workbook(rows),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
export function clientSheet(p,b,type){
  if(type==='Краткая смета'){
    const {rooms,notes}=briefEstimate(b);
    const rows=[['Краткая смета',b.name||p.name],
      [b.number?'Согласовано · версия '+b.number:'Черновик · '+(b.variant||''),new Date(b.date||Date.now()).toLocaleDateString('ru-RU')],
      ['Помещение','Работы, ₽','Материалы, ₽','Прочее, ₽'],
      ...rooms.map(([room,...amounts])=>[room,...amounts.map(k=>k/100)]),
      ['По помещениям',b.work/100,b.materials/100,b.other/100],
      ['Наценка, ₽',b.extra/100],['Скидка, ₽',b.discount/100],
      [b.complete?'Итого, ₽':'Известная сумма, ₽',b.total/100],
      ...notes.map(note=>[note]),['Условия',b.terms]];
    return xlsx('Краткая смета',rows);
  }
  if(type!=='Подробная смета')throw Error('Выберите краткую или подробную смету для экспорта в Excel.');
  const rows=[[b.name||p.name,b.number?'Согласовано №'+b.number:'Черновик',new Date(b.date||Date.now()).toLocaleDateString('ru-RU')],
    ['Помещение','Наименование','Кол-во','Ед.','Цена, ₽','Сумма, ₽','Покупает']];
  for(const x of b.rows){
    const i=rows.length+1;
    rows.push([x.roomName,x.name+(x.demo?' (демо)':''),x.qty,x.unit,x.price==null?'':x.price/100,x.total==null?'Уточнить':x.client?'Отдельно':{formula:`ROUND(C${i}*E${i},2)`,value:x.total/100},x.client?'Заказчик':'']);
  }
  const i=rows.length+1;
  const total=(label,formula,value)=>rows.push([label,'','','','',{formula,value:value/100}]);
  total('По строкам',i>3?`SUM(F3:F${i-1})`:'0',b.base);
  total('Наценка',`ROUND(F${i}*${b.markupPct||0}/100,2)`,b.extra);
  total('Скидка',`ROUND((F${i}+F${i+1})*${b.discountPct||0}/100,2)`,b.discount);
  total(b.complete?'Итого':'Известная сумма',`ROUND(F${i}+F${i+1}-F${i+2},2)`,b.total);
  rows.push(['Условия',b.terms]);xlsx('Смета',rows);
}
export function priceExport(p,csv){
  const rows=[['Наименование','Единица','Цена','Категория','Набор','Артикул','Демо'],...p.catalog.map(l=>[l.name,l.unit,l.price==null?'':l.price/100,l.kind,l.set,l.sku||'',l.demo?'да':''])];
  if(!csv)return xlsx('Прайс',rows);
  const quote=x=>'"'+(typeof x==='number'?String(x).replace('.',','):String(x).replace(/^[=+@-]/,"'$&").replaceAll('"','""'))+'"';
  download('Прайс.csv','\ufeff'+rows.map(row=>row.map(quote).join(';')).join('\r\n'),'text/csv;charset=utf-8');
}
async function readXlsx(buffer){
  const view=new DataView(buffer);
  const word=i=>view.getUint16(i,true),long=i=>view.getUint32(i,true);
  let end=buffer.byteLength-22;
  while(end>=0&&long(end)!==0x06054b50)end--;
  if(end<0)throw Error('Повреждён XLSX');
  let i=long(end+16),size=0;
  const parts={};
  for(let j=0;j<word(end+10);j++){
    const name=decode(buffer.slice(i+46,i+46+word(i+28)));
    if(['xl/sharedStrings.xml','xl/worksheets/sheet1.xml'].includes(name)){
      const local=long(i+42),start=local+30+word(local+26)+word(local+28);
      size+=long(i+24);if(size>16000000)throw Error('Слишком большой лист');
      let bytes=new Uint8Array(buffer,start,long(i+20));
      if(word(i+10)===8){
        const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        bytes=new Uint8Array(await new Response(stream).arrayBuffer());
      }
      if(crc(bytes)!==long(i+16))throw Error('Проверьте файл XLSX');
      parts[name]=new DOMParser().parseFromString(decode(bytes),'application/xml');
    }
    i+=46+word(i+28)+word(i+30)+word(i+32);
  }
  const strings=Array.from(parts['xl/sharedStrings.xml']?.querySelectorAll('si')||[],x=>x.textContent);
  const sheet=parts['xl/worksheets/sheet1.xml'];
  if(!sheet)throw Error('Отсутствует первый лист XLSX');
  return Array.from(sheet.querySelectorAll('row'),r=>{
    const row=[];
    for(const c of r.querySelectorAll('c')){
      const col=c.getAttribute('r').match(/[A-Z]+/)[0];
      const index=[...col].reduce((s,x)=>s*26+x.charCodeAt(0)-64,0)-1;
      const val=c.querySelector('v')?.textContent??'';
      row[index]=c.getAttribute('t')==='s'?strings[+val]:c.querySelector('is')?.textContent??val;
    }
    return row;
  });
}
export async function readPrice(file){
  if(!file?.size||file.size>10000000)throw Error('Выберите таблицу до 10 МБ');
  if(/\.xlsx$/i.test(file.name))return readXlsx(await file.arrayBuffer());
  const s=(await file.text()).replace(/\r/g,'').trim();
  const sep=s.split('\n')[0].includes(';')?';':',';
  const rows=[];let row=[],cell='',quote=false;
  for(let i=0;i<=s.length;i++){
    const c=s[i]??'\n';
    if(c==='"'){
      if(quote&&s[i+1]==='"'){cell+='"';i++}else quote=!quote;
    }else if(!quote&&(c===sep||c==='\n')){
      row.push(cell.trim());cell='';
      if(c==='\n'){rows.push(row);row=[]}
    }else cell+=c;
  }
  if(quote)throw Error('Не закрыты кавычки CSV');
  return rows;
}
export function mapped(p,rows,d){
  const seen=new Set();
  return rows.slice(1).filter(row=>row.some(Boolean)).map(row=>{
    const get=k=>String(row[d.get(k)]??'').trim();
    const name=get('nameCol'),unit=get('unitCol'),key=name.toLowerCase()+'|'+unit+'|'+get('setCol');
    if(!name||!units.includes(unit)||seen.has(key))throw Error('Повтор, пустое имя или неизвестная единица: '+name+' '+unit);
    seen.add(key);
    const old=p.catalog.find(l=>l.name.toLowerCase()===name.toLowerCase()&&l.unit===unit&&(!get('setCol')||l.set===get('setCol')));
    const price=cents(parse(get('priceCol')));
    const kind=get('kindCol')||old?.kind||'Работы';
    if(!kinds.includes(kind))throw Error('Неизвестный раздел: '+kind);
    const item={id:uid(),source:'manual',...old,kind,name,unit,price,set:get('setCol')||old?.set||'Импорт',sku:get('skuCol')||old?.sku||'',demo:get('demoCol')==='да'};
    return {item,old};
  });
}
