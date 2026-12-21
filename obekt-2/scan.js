import {room,clean,n,parse} from './model.js';
import {shared,sides,rebuild,drawable} from './flat.js';
import {esc} from './export.js';
import {floorPlan} from './flat-plan.js';
import {needsAdjustment,editCorners} from './crop.js';
const button=(key,title,css='')=>`<button type="button" class="${css}" data-action="${key}">${title}</button>`;
const num=(name,label,value='',unit='м')=>`<label>${label}<span class="field"><input autocomplete="off" name="${name}" inputmode="decimal" value="${String(value).replace('.',',')}"><span>${unit}</span></span></label>`;
const positive=(v,msg)=>{const a=parse(v);if(!a||a<.001||a>10000)throw Error(msg);return a};
const mm=x=>Math.round(x*1000)/1000;
const overlap=(a,b)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>.01&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>.01;
const axes=(rects,k,size)=>rects.flatMap(b=>[b[k],b[k]+b[size]]);
function simplify(v,options,margin){
  const best=options.slice().sort((x,y)=>Math.abs(x-v)-Math.abs(y-v))[0];
  return Math.abs(v-best)<=margin?best:v;
}
function toRooms(p,rects,scale,height){
  const x0=Math.min(...rects.map(b=>b.x)),y0=Math.min(...rects.map(b=>b.y));
  const insert=p.rooms.length?Math.max(0,...p.rooms.filter(drawable).map(r=>r.x+r.l+.5)):0;
  const list=[];
  for(const [i,b] of rects.entries()){
    const x=mm((b.x-x0)*scale),y=mm((b.y-y0)*scale);
    const l=mm(mm((b.x+b.w-x0)*scale)-x),w=mm(mm((b.y+b.h-y0)*scale)-y);
    if(!(l>0&&w>0))throw Error('Проверьте масштаб. Получился слишком маленький размер.');
    const r={...room('Комната '+(p.rooms.length+i+1),l,w,height),x:clean(insert+x),y};
    for(const a of list){
      const j=shared(a,r);
      if(!j)continue;
      r.anchor={id:a.id,side:sides[j.A.i],shift:clean(j.A.i%2?r.y-a.y:r.x-a.x)};
      break;
    }
    list.push(r);
  }
  return list;
}
async function decode(file){
  if(file.size>24*1024*1024)throw Error('Файл больше 24 МБ. Выберите снимок меньшего размера.');
  if(!file.type.startsWith('image/')||file.type==='image/svg+xml')throw Error('Нужен снимок плана в формате JPEG, WebP или PNG.');
  const url=URL.createObjectURL(file);
  const image=new Image();
  try{
    image.src=url;
    try{await image.decode()}catch{throw Error('Не удалось прочитать снимок. Попробуйте JPEG или PNG.')}
    if(image.naturalWidth*image.naturalHeight>50000000||Math.max(image.naturalWidth,image.naturalHeight)>16384)
      throw Error('Снимок слишком большой. Уменьшите разрешение до 50 Мп.');
    const k=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(k*image.naturalWidth);canvas.height=Math.round(k*image.naturalHeight);
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    image.removeAttribute('src');
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw Error('Не удалось открыть снимок.');
    return {blob,pixels:ctx.getImageData(0,0,canvas.width,canvas.height)};
  }finally{image.removeAttribute('src');URL.revokeObjectURL(url)}
}
export function mountScanner(host,p,commit){
  let worker=null,photo='',epoch=0,W,H,boxes=[],points=[],manual=false,first=null,distance='',height='',review=null,busy=false;
  let original=null,corrected='',auto=null,cornerEdit=null,lastCorners=null,baseBoxes=[];
  const get=sel=>host.querySelector(sel);
  const named=k=>get('[name="'+k+'"]');
  function discard(){
    epoch++;
    worker?.terminate();worker=null;
    cornerEdit?.destroy();cornerEdit=null;
    if(original)URL.revokeObjectURL(original.url);
    if(corrected)URL.revokeObjectURL(corrected);
    original=auto=lastCorners=null;corrected='';baseBoxes=[];
    photo='';points=[];boxes=[];first=null;distance='';height='';review=null;manual=false;
  }
  function entry(){
    discard();
    host.innerHTML=`<p>Снимите лист целиком на контрастном фоне. Подойдут чёткие планы с прямыми горизонтальными и вертикальными стенами.</p>
      <input type="file" id="scan-camera" accept="image/*" capture="environment" hidden>
      <input type="file" id="scan-gallery" accept="image/*" hidden>
      ${button('camera','Сфотографировать план','primary')}${button('gallery','Выбрать из галереи')}
      <p class="guide">Снимок обрабатывается на устройстве. После проверки сохранятся только замеры и расположение комнат.</p>
      <div id="scan-error" role="alert"></div>`;
  }
  function error(text){
    const box=get('#scan-error');
    if(box){box.textContent=text;box.scrollIntoView({block:'nearest'})}
  }
  function processImage(corners){
    return new Promise((resolve,reject)=>{
      worker=new Worker(new URL('./scan-worker.js',import.meta.url),{type:'module'});
      const finish=()=>{worker?.terminate();worker=null};
      worker.onmessage=e=>{finish();resolve(e.data)};
      worker.onerror=e=>{e.preventDefault();finish();reject(Error('Не удалось обработать фото. Можно обвести комнаты вручную.'))};
      worker.postMessage({pixels:original.pixels,points:corners});
    });
  }
  function crop(){
    cornerEdit?.destroy();
    cornerEdit=editCorners(host,{width:original.pixels.width,height:original.pixels.height,
      url:original.url,auto,initial:lastCorners});
    window.scrollTo(0,0);
  }
  function showImage(url,pixels,found){
    cornerEdit?.destroy();cornerEdit=null;
    photo=url;W=pixels.width;H=pixels.height;
    boxes=structuredClone(found);points=[];first=null;manual=false;distance='';
    editor();
    window.scrollTo(0,0);
  }
  function skipCrop(){
    if(corrected)URL.revokeObjectURL(corrected);
    corrected='';lastCorners=null;
    showImage(original.url,original.pixels,baseBoxes);
  }
  async function straighten(){
    const seq=epoch,corners=cornerEdit.value();
    busy=true;
    const pane=get('.cropper');
    pane.inert=true;
    get('[data-action=rectify]').textContent='Выпрямляем…';
    try{
      const result=await processImage(corners);
      if(seq!==epoch)return;
      if(result.error||!result.out)throw Error(result.error||'Не получилось выровнять лист. Проверьте углы.');
      const {out}=result;
      const canvas=document.createElement('canvas');
      canvas.width=out.width;canvas.height=out.height;
      canvas.getContext('2d').putImageData(new ImageData(out.data,out.width,out.height),0,0);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      canvas.width=canvas.height=1;
      if(seq!==epoch)return;
      if(!blob)throw Error('Не удалось показать выровненный лист.');
      if(corrected)URL.revokeObjectURL(corrected);
      lastCorners=corners;corrected=URL.createObjectURL(blob);
      showImage(corrected,out,result.boxes);
    }finally{
      busy=false;
      if(pane.isConnected){
        pane.inert=false;
        get('[data-action=rectify]').textContent='Выпрямить';
      }
    }
  }
  async function load(file){
    discard();const seq=epoch;
    host.innerHTML='<p role="status">Ищем замкнутые стены…</p>'+button('restart','Отмена');
    try{
      const data=await decode(file);
      if(epoch!==seq)return;
      original={url:URL.createObjectURL(data.blob),pixels:data.pixels};
      const result=await processImage(null).catch(e=>({boxes:[],error:e.message}));
      if(seq!==epoch)return;
      auto=result.corners||null;baseBoxes=result.boxes||[];
      if(needsAdjustment(auto,data.pixels.width,data.pixels.height))return crop();
      skipCrop();
      if(result.error)error('Автоматическое распознавание недоступно. Обведите комнаты вручную.');
    }catch(err){
      if(epoch!==seq)return;
      entry();error(err.message);
    }
  }
  const image=()=>`<svg id="scan-map" viewBox="0 0 ${W} ${H}" role="img" aria-label="Снимок плана и контуры комнат">
    <image width="${W}" height="${H}" href="${photo}"/><g id="annotations"></g></svg>`;
  function paint(){
    const map=get('#scan-map');
    const scale=Math.max(W/340,H/325);
    const circle=([x,y])=>`<circle cx="${x}" cy="${y}" r="${6*scale}" fill="#b14b16" stroke="white" stroke-width="${1.7*scale}"/>`;
    const rects=boxes.map((b,i)=>`<rect data-box="${i}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="${i%2?'#1f99c7':'#178252'}" fill-opacity="0.22" stroke="#11825e" stroke-width="${2.8*scale}"/>
      <g transform="translate(${b.x+b.w/2} ${b.y+b.h/2})"><circle r="${11*scale}" fill="#144f3d"/><text fill="white" dominant-baseline="central" text-anchor="middle" font-size="${13*scale}">${i+1}</text></g>`).join('');
    const segment=!manual&&points.length===2?`<line x1="${points[0][0]}" y1="${points[0][1]}" x2="${points[1][0]}" y2="${points[1][1]}" stroke="#cc5e23" stroke-width="${3*scale}"/>`:'';
    map.querySelector('#annotations').innerHTML=rects+segment+(manual?(first?circle(first):''):points.map(circle).join(''));
    if(!get('#scan-help'))return;
    get('#scan-help').textContent=manual?(first?'Нажмите на противоположный угол':'Нажмите на первый угол комнаты'):
      !boxes.length?'Замкнутые комнаты не найдены. Обведите их на фото.':
        ['Отметьте начало известного отрезка','Теперь отметьте конец отрезка','Укажите длину отмеченного отрезка и высоту комнат.'][points.length];
    get('#found').textContent='Комнат на плане · '+boxes.length;
    get('#calibration').hidden=manual||!boxes.length;
    get('[data-action=manual-scan]').hidden=manual;
    get('[data-action=calibrate-scan]').hidden=!manual||!boxes.length;
    get('[data-action=undo-box]').hidden=!boxes.length&&!first;
  }
  function editor(){
    review=null;
    host.innerHTML=`<div data-scan-ready="true" data-corrected="${!!corrected}">
      <div class="scan-title"><b id="found"></b>${button('restart','Сменить фото')}</div>
      <div class="scan-image">${image()}</div>
      <div class="crop-link"><small>${corrected?'Лист выровнен':'Исходный снимок'}</small>
        ${button('crop',corrected?'Поправить углы':'Выпрямить по углам')}</div>
      ${corrected?'<div class="approx">Размеры примерные. После выравнивания проверьте длину и ширину каждой комнаты.</div>':''}
      <p id="scan-help" aria-live="polite"></p>
      <div id="calibration">
        <div class="dimensions">${num('distance','Длина отрезка',distance)}${num('height','Высота',height)}</div>
        ${button('review-scan','Проверить размеры','primary')}
      </div>
      <div id="scan-error" role="alert"></div>
      ${button('calibrate-scan','Задать масштаб','primary')}
      <div class="small-actions">${button('manual-scan','Обвести вручную')}${button('undo-box','Убрать контур')}</div>
      <small>Размеры считаются по осям стен. Сверьте их с замером. Двери и окна добавьте на плане после проверки.</small></div>`;
    paint();
    const map=get('#scan-map');
    map.onpointerup=e=>{
      if(!e.isPrimary||e.button!==0)return;
      const mat=map.getScreenCTM().inverse();
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(mat);
      if(p.x<0||p.y<0||p.x>W||p.y>H)return;
      const x=simplify(p.x,axes(boxes,'x','w'),10*mat.a),y=simplify(p.y,axes(boxes,'y','h'),10*mat.a);
      get('#scan-error').textContent='';
      if(manual){
        if(!first){first=[x,y];paint();return}
        const b={x:Math.min(x,first[0]),y:Math.min(y,first[1]),w:Math.abs(x-first[0]),h:Math.abs(y-first[1])};
        first=null;
        if(Math.min(b.w,b.h)<6*mat.a)error('Слишком близкие углы. Отметьте комнату ещё раз.');
        else if(boxes.some(t=>overlap(t,b)))error('Контуры пересекаются. Выберите другие углы.');
        else boxes.push(b);
      }else if(boxes.length){
        if(points.length===2)points=[];
        points.push([x,y]);
      }
      paint();
    };
  }
  function reviewPage(){
    if(!boxes.length||points.length!==2)throw Error('Отметьте две точки известного отрезка на снимке.');
    distance=named('distance').value;height=named('height').value;
    const h=positive(height,'Введите высоту комнат.');
    const len=positive(distance,'Укажите известную длину в метрах.');
    const span=Math.hypot(points[0][0]-points[1][0],points[0][1]-points[1][1]);
    if(span<Math.max(W,H)*.03)throw Error('Точки слишком близко. Выберите отрезок подлиннее.');
    review=toRooms(p,boxes,len/span,h);
    host.innerHTML=`<h2>Проверьте замеры</h2>
      ${corrected?'<div class="approx"><b>Размеры примерные</b><br>После выравнивания один отрезок задаёт масштаб только в одном направлении. Сверьте обе стороны каждой комнаты на месте.</div>':''}
      <p>Замените размеры по осям стен на фактические, если они отличаются. Высота ${n(h)} м. Проёмы ещё не вычтены.</p>
      ${review.map((r,i)=>`<div data-review-room>
        <label>Комната ${i+1}<span class="field"><input maxlength="180" name="room-${i}" value="${esc(r.name)}"></span></label>
        <div class="dimensions">${num('length-'+i,'Длина',r.l)}${num('width-'+i,'Ширина',r.w)}</div></div>`).join('')}
      <div id="verify-map"></div><div id="scan-error" role="alert"></div>
      ${corrected?'<label class="save-rate checked-size"><input type="checkbox" name="verified">Сверил размеры</label>':''}
      ${button('import-scan','Подтвердить и добавить','primary')}${button('back-scan','К снимку и масштабу')}`;
    host.oninput=e=>{
      if(!review)return;
      if(corrected&&e.target.name!=='verified')named('verified').checked=false;
      preview();
    };
    preview();scrollTo(0,0);
  }
  function preview(){
    const next={...p,rooms:structuredClone(p.rooms),doors:structuredClone(p.doors)};
    const btn=get('[data-action=import-scan]');
    try{
      const proposed=review.map((r,i)=>{
        const name=named('room-'+i).value.trim();
        if(!name)throw Error('Заполните названия комнат.');
        return {...r,name,l:positive(named('length-'+i).value,'Уточните длину.'),w:positive(named('width-'+i).value,'Уточните ширину.')};
      });
      next.rooms.push(...proposed);
      rebuild(next);
      get('#verify-map').innerHTML=floorPlan(next,true);
      get('#scan-error').textContent='';
      btn.disabled=!!corrected&&!named('verified').checked;
      if(btn.disabled)return;
      return next;
    }catch(e){get('#verify-map').textContent='';get('#scan-error').textContent=e.message;btn.disabled=true}
  }
  host.onchange=e=>{if(e.target.files?.[0])load(e.target.files[0])};
  host.onclick=async e=>{
    e.stopPropagation();
    if(busy)return;
    const action=e.target.closest('button')?.dataset.action;
    try{
      if(action==='camera')return get('#scan-camera').click();
      if(action==='gallery')return get('#scan-gallery').click();
      if(action==='restart')return entry();
      if(action==='crop')return crop();
      if(action==='reset-crop')return cornerEdit.reset();
      if(action==='skip-crop')return skipCrop();
      if(action==='rectify'){await straighten();return}
      if(action==='manual-scan'||action==='calibrate-scan'){
        manual=action==='manual-scan';first=null;points=[];paint();
      }
      if(action==='undo-box'){if(first)first=null;else boxes.pop();points=[];paint()}
      if(action==='review-scan')reviewPage();
      if(action==='back-scan')editor();
      if(action==='import-scan'){
        const project=preview();
        if(!project)return;
        busy=true;
        await commit(project,review[0].id);
      }
    }catch(err){error(err.message)}finally{busy=false}
  };
  entry();
  return {destroy:discard,back(){
    if(busy)return true;
    if(cornerEdit){
      cornerEdit.destroy();cornerEdit=null;
      if(photo)editor();else skipCrop();
      return true;
    }
    if(review){editor();return true}
    return false;
  }};
}
