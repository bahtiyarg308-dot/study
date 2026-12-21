import {uid, n, parse, clean} from './model.js';
import {shared, edge, drawable, joints, rebuild, sides, doorOffsets} from './flat.js';
import {floorPlan} from './flat-plan.js';
import {esc} from './export.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const round=v=>Math.round(v*100)/100;
const get=(p,id)=>p.rooms.find(r=>r.id===id);
const clonePlan=p=>({...p,rooms:structuredClone(p.rooms),doors:structuredClone(p.doors)});
function detach(p,r){
  for(const s of p.rooms)if(s.anchor?.id===r.id)s.anchor=null;
  r.anchor=null;
}
function snapChoices(p,r,x,y,dist){
  const list=[];
  for(const a of p.rooms){
    if(a.id===r.id||!drawable(a))continue;
    const dx=x-a.x,dy=y-a.y;
    for(const [i,gap] of [dy+r.w,dx-a.l,dy-a.w,dx+r.l].entries()){
      if(Math.abs(gap)>dist)continue;
      let shift=i%2?dy:dx;
      const len=i%2?a.w:a.l,len2=i%2?r.w:r.l;
      if(Math.abs(shift)<dist*.55)shift=0;
      else if(Math.abs(shift+len2-len)<dist*.55)shift=len-len2;
      if(Math.min(len,shift+len2)-Math.max(0,shift)<.08)continue;
      list.push({anchor:{id:a.id,side:sides[i],shift:clean(shift)},gap:Math.abs(gap)});
    }
  }
  return list.sort((a,b)=>a.gap-b.gap);
}
export function moveRoom(p,id,x,y,dist){
  const next=clonePlan(p),r=get(next,id);
  const choices=snapChoices(p,r,round(x),round(y),dist);
  detach(next,r);
  r.x=round(x);r.y=round(y);
  let error;
  for(const {anchor} of choices.length?choices:[{anchor:null}]){
    const test=clonePlan(next);
    const placed=get(test,id);
    placed.anchor=anchor;
    try{
      rebuild(test);
      const joint=anchor&&shared(get(test,anchor.id),placed);
      return {p:test,joint,room:placed};
    }catch(err){error=err}
  }
  throw error;
}
function wallAt(p,point,threshold){
  const near=[];
  function consider(A,B,start,end){
    const u=A.at(point),s=clamp(u,start,end),v=A.point(s);
    const dist=Math.hypot(point[0]-v[0],point[1]-v[1]);
    if(dist<=threshold)near.push({A,B,start,end,u:s,dist});
  }
  for(const j of joints(p.rooms))consider(j.A,j.B,j.start,j.end);
  for(const r of p.rooms.filter(drawable))for(let i=0;i<4;i++){
    const E=edge(r,i);
    consider(E,null,0,E.len);
  }
  const picked=near.sort((a,b)=>a.dist-b.dist)[0];
  if(!picked)throw Error('Нажмите ближе к стене.');
  return picked;
}
function projected(p,id){
  const d=p.doors.find(o=>o.id===id);
  if(d)return {...d,offset:doorOffsets(d,shared(get(p,d.a),get(p,d.b)))[0],corner:'start'};
  for(const r of p.rooms){
    const o=r.openings.find(t=>t.entryId===id);
    if(o)return {a:r.id,id,wall:o.wall,w:o.w,h:o.h,offset:o.x,opens:o.opens,hinge:o.hinge};
  }
}
function applyDraft(p,d,remove=false){
  const next=clonePlan(p);
  next.doors=next.doors.filter(o=>o.id!==d.id);
  const r=get(next,d.a);
  r.openings=r.openings.filter(o=>o.entryId!==d.id);
  if(!remove){
    if(d.b)next.doors.push({...d});
    else r.openings.push({type:'Дверь',wall:d.wall,x:d.offset,y:0,w:d.w,h:d.h,entryId:d.id,opens:d.opens,hinge:d.hinge});
  }
  return rebuild(next);
}
function limits(p,d){
  if(!d.b)return [0,edge(get(p,d.a),d.wall).len-d.w];
  const j=shared(get(p,d.a),get(p,d.b));
  return [j.start,j.end-d.w];
}
function newDoor(p,point,threshold){
  const {A,B,start,end,u}=wallAt(p,point,threshold);
  if(end-start<.8-1e-8)throw Error('Этот участок уже 80 см. Задайте ширину в точной форме.');
  return {id:uid(),a:A.r.id,b:B?.r.id,wall:A.i,corner:'start',offset:clamp(round(u-.4),start,clean(end-.8)),
    w:.8,h:2,hinge:'start',opens:B?'b':'a'};
}
const control=(key,label,style='plain')=>`<button type="button" class="${style}" data-action="${key}">${label}</button>`;
function coords(svg){
  const inv=svg.getScreenCTM().inverse(),scale=+svg.dataset.scale;
  const [ox,oy]=svg.dataset.origin.split(' ').map(Number);
  return {point:e=>{const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(inv);
    return [(pt.x-ox)/scale,(pt.y-oy)/scale]},
    screen:([x,y])=>[x*scale+ox,y*scale+oy],scale,unit:inv.a/scale};
}
export function connectPlan(container,p,{commit,openRoom,exact,notify}){
  const board=container.querySelector('#board'),tools=container.querySelector('#gesture-tools');
  const message=container.querySelector('#move-tip'),commands=container.querySelector('#plan-commands');
  let drag=null,placing=false,d=null,test=null,original=false,busy=false;
  const svg=()=>board.querySelector('svg');
  const draw=()=>board.innerHTML=floorPlan(test||p,false,d?.id);
  function tell(text,problem=false){message.textContent=text;message.classList.toggle('warn',problem)}
  const tip='Тяните комнату, чтобы переместить. Нажмите, чтобы открыть.';
  function controls(){
    commands.hidden=placing;
    const saved=document.querySelector('#saved');
    if(saved)saved.hidden=placing;
    container.classList.toggle('placing',placing);
    if(!placing){
      tools.innerHTML='';tell(tip);return;
    }
    const precision=`<div class="dimensions">
      <label>Ширина, м<input inputmode="decimal" name="door-w" value="${n(d?.w||.8)}"></label>
      <label>Высота, м<input inputmode="decimal" name="door-h" value="${n(d?.h||2)}"></label>
      <label>Отступ, м<input inputmode="decimal" name="door-x" value="${n(d?.offset||0)}"></label></div>`;
    tell(d?'Передвиньте дверь вдоль стены':'Коснитесь стены там, где будет дверь.');
    tools.innerHTML=d?`<div class="door-caption">${esc(get(p,d.a).name)} ${d.b?'↔ '+esc(get(p,d.b).name):'· наружная стена'}</div>
      <div id="door-stats"></div>
      ${control('flip-door','Открывать в другую сторону')}
      <details><summary>Размеры, отступ и петли</summary>${precision}${control('hinges','Переставить петли')}</details>
      ${control('apply-door',original?'Сохранить дверь':'Поставить дверь','primary')}
      <div class="small-actions">${control('cancel-door','Отмена')}${original?control('remove-visual','Убрать дверь','remove'):''}</div>`:
      control('cancel-door','Отмена');
    stats();
  }
  function stats(){
    if(!d)return;
    const stats=tools.querySelector('#door-stats');
    if(stats)stats.textContent=n(d.w)+' × '+n(d.h)+' м · отступ '+n(d.offset)+' м';
    const offset=tools.querySelector('[name=door-x]');
    if(offset&&document.activeElement!==offset)offset.value=String(d.offset).replace('.',',');
  }
  function preview(item,init=false){
    try{
      if(!(item.w>0&&item.h>0&&item.offset>=0))throw Error('Проверьте размеры и отступ.');
      const proposed=applyDraft(p,item);
      d=item;test=proposed;
      draw();
      if(init)controls();
      else{stats();tell('Передвиньте дверь вдоль стены')}
      tools.querySelector('[data-action=apply-door]').disabled=false;
      return true;
    }catch(err){tell(err.message,true);return false}
  }
  function begin(item,exists=false){
    original=exists;placing=true;
    if(!d)controls();
    preview(item,true);
  }
  function exit(){
    d=test=null;placing=false;original=false;draw();controls();
  }
  async function save(next){
    if(busy)return;
    busy=true;
    try{await commit(next)}catch(e){exit();tell(e.message,true)}
    finally{busy=false}
  }
  function drawer(e){
    if(!d||!e.target.matches('input'))return;
    const read=k=>parse(tools.querySelector('[name=door-'+k+']').value,true);
    const apply=tools.querySelector('[data-action=apply-door]');
    try{
      const changed={...d,w:read('w'),h:read('h'),offset:read('x')};
      apply.disabled=!preview(changed);
    }catch{apply.disabled=true;tell('Проверьте размеры и отступ.',true)}
  }
  tools.oninput=drawer;
  container.addEventListener('click',e=>{
    if(e.target.closest('#board')){e.stopPropagation();e.preventDefault();return}
    const a=e.target.closest('button')?.dataset.action;
    if(!['add-door','cancel-door','apply-door','flip-door','hinges','remove-visual','zoom-plan'].includes(a))return;
    e.stopPropagation();e.preventDefault();
    if(busy)return;
    if(a==='zoom-plan'){
      const expanded=board.classList.toggle('large');
      e.target.closest('button').textContent=expanded?'Вписать':'Крупнее';
      if(expanded){board.scrollLeft=(board.scrollWidth-board.clientWidth)/2;board.scrollTop=(board.scrollHeight-board.clientHeight)/2}
      return;
    }
    if(a==='add-door'){placing=true;controls();return}
    if(a==='cancel-door')return exit();
    if(!d)return;
    if(a==='apply-door'&&test)return save(test);
    if(a==='remove-visual')return save(applyDraft(p,d,true));
    if(a==='flip-door'||a==='hinges'){
      const toggle=a==='hinges'?{hinge:d.hinge==='start'?'end':'start'}:{opens:d.opens==='a'?'b':'a'};
      if(preview({...d,...toggle})){
        drawer({target:tools.querySelector('input')});
        tell(a==='hinges'?'Петли переставлены':'Открывается '+(d.b?'в «'+get(p,d[d.opens]).name+'»':d.opens==='a'?'внутрь':'наружу'));
      }
    }
  });
  board.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||busy)return;
    const target=e.target.closest('[data-action]');
    if(!target&&!placing&&!e.target.closest('[data-grip]'))return;
    const map=coords(svg()),point=map.point(e);
    const action=target?.dataset.action,id=target?.dataset.id;
    if(!placing&&action==='door-hit')begin(projected(p,id),true);
    if(!placing&&action==='joint'||placing&&!d){
      try{begin(newDoor(p,point,26*map.unit))}catch(err){tell(err.message,true)}
    }
    if(placing&&!d)return;
    if(!d&&action!=='hit-room')return;
    drag={id:e.pointerId,map,x:e.clientX,y:e.clientY,point,room:get(p,id),door:d,moved:false};
    board.setPointerCapture(e.pointerId);
  };
  function roomPreview(result,raw,map,err){
    svg().querySelector('[data-moving]')?.remove();
    const r=result?.room||raw,s=map.scale;
    const [x,y]=map.screen([r.x,r.y]),j=result?.joint;
    const stroke=err?'#ac4533':'#177553';
    let marker='';
    if(j){
      const a=map.screen(j.A.point(j.start)),b=map.screen(j.A.point(j.end));
      marker=`<path d="M${a.join(' ')}L${b.join(' ')}" stroke="${stroke}" stroke-linecap="round" stroke-width="8"/>`;
    }
    svg().insertAdjacentHTML('beforeend',`<g data-moving="" pointer-events="none">
      <rect x="${x}" y="${y}" width="${r.l*s}" height="${r.w*s}" stroke="${stroke}" stroke-width="3" stroke-dasharray="6 3" fill="${stroke}" fill-opacity=".26"/>${marker}</g>`);
    tell(err|| (j?'Стык с комнатой «'+j.A.r.name+'»':'Отпустите, чтобы поставить комнату.'),!!err);
  }
  function move(e){
    if(drag?.id!==e.pointerId)return;
    if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
    drag.moved=true;
    const m=drag.map,point=m.point(e);
    if(drag.door){
      const E=edge(get(p,d.a),d.wall),[lo,hi]=limits(p,d);
      const offset=clamp(round(drag.door.offset+E.at(point)-E.at(drag.point)),lo,clean(hi));
      if(preview({...d,offset}))drawer({target:tools.querySelector('input')});
      return;
    }
    const raw={...drag.room,x:drag.room.x+point[0]-drag.point[0],y:drag.room.y+point[1]-drag.point[1]};
    try{
      drag.result=moveRoom(p,raw.id,raw.x,raw.y,m.unit*22);
      roomPreview(drag.result,raw,m);
    }catch(err){drag.result=null;roomPreview(null,raw,m,err.message)}
  }
  board.onpointermove=move;
  board.onpointerup=e=>{
    if(e.pointerId!==drag?.id)return;
    move(e);
    const end=drag;drag=null;
    if(end.door)return;
    if(!end.moved)return openRoom(end.room.id);
    draw();
    if(end.result)return save(end.result.p);
    tell(message.textContent+' Комната осталась на месте.',true);
  };
  board.onlostpointercapture=board.onpointercancel=e=>{
    if(e.pointerId!==drag?.id)return;
    const before=drag;drag=null;
    if(before.door)preview(before.door);
    else{draw();tell(tip)}
  };
  controls();
  return {cancel(){if(placing){exit();return true}return false}};
}
