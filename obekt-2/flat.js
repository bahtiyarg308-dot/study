import {clean,geometry,units,n} from './model.js';
export const sides=['top','right','bottom','left'];
const eps=1e-8;
const eq=(a,b)=>Math.abs(a-b)<eps;
const valid=(v,min=-1e6,max=1e6)=>Number.isFinite(v)&&v>=min&&v<=max;
const key=v=>typeof v==='string'&&/^[\w-]{1,128}$/.test(v);
function check(ok,msg){if(!ok)throw Error(msg)}
export const drawable=r=>r?.shape==='Прямоугольник'&&r.l>0&&r.w>0&&r.h>0;
const match=(a,b)=>Math.min(a[1],b[1])-Math.max(a[0],b[0])>eps;
const dot=([x,y],[u,v])=>x*u+y*v;
export function edge(r,i){
  const origin=[[0,0],[r.l,0],[r.l,r.w],[0,r.w]][i];
  const dir=[[1,0],[0,1],[-1,0],[0,-1]][i];
  const point=s=>[clean(r.x+origin[0]+s*dir[0]),clean(r.y+origin[1]+s*dir[1])];
  const at=([x,y])=>clean(dot([x-r.x-origin[0],y-r.y-origin[1]],dir));
  return {r,i,dir,point,at,len:i%2?r.w:r.l};
}
export function shared(a,b){
  for(let i=0;i<4;i++){
    const A=edge(a,i),B=edge(b,(i+2)%4);
    if(!eq(A.point(0)[i%2?0:1],B.point(0)[i%2?0:1]))continue;
    const start=Math.max(0,A.at(B.point(B.len))),end=Math.min(A.len,A.at(B.point(0)));
    if(end-start>eps)return {A,B,start,end,length:clean(end-start)};
  }
}
export function joints(rooms){
  const result=[];
  rooms.filter(drawable).forEach((a,i,list)=>{
    for(const b of list.slice(i+1)){
      const j=shared(a,b);
      if(j)result.push(j);
    }
  });
  return result;
}
// Resolve attachments in dependency order. A move of the parent also moves its children.
function layout(rooms,verify){
  const seen=new Set(),pending=new Set();
  const byId=new Map(rooms.map(r=>[r.id,r]));
  function visit(r){
    if(seen.has(r))return;
    check(!pending.has(r),'Нельзя пристыковать комнаты друг к другу по кругу.');
    pending.add(r);
    const anchor=r.anchor;
    check(anchor==null||typeof anchor==='object'&&!Array.isArray(anchor)&&key(anchor.id),'Неверная привязка комнаты.');
    if(anchor){
      const a=byId.get(anchor.id);
      check(drawable(a)&&drawable(r)&&sides.includes(anchor.side)&&valid(anchor.shift),'Проверьте комнату и сторону стыка.');
      visit(a);
      let x=a.x,y=a.y;
      if(anchor.side==='bottom'||anchor.side==='top'){
        x+=anchor.shift;y+=anchor.side==='bottom'?a.w:-r.w;
      }else{
        y+=anchor.shift;x+=anchor.side==='right'?a.l:-r.l;
      }
      if(verify)check(eq(r.x,x)&&eq(r.y,y),'Положение комнаты не совпадает с привязкой.');
      r.x=clean(x);r.y=clean(y);
      check(shared(a,r),'Из-за смещения общей стены не осталось. Уменьшите смещение.');
    }
    check(valid(r.x)&&valid(r.y),'Проверьте координаты на плане.');
    seen.add(r);pending.delete(r);
  }
  for(const r of rooms)visit(r);
  const rects=rooms.filter(drawable);
  for(const [i,r] of rects.entries())for(const s of rects.slice(i+1))
    check(!match([r.x,r.x+r.l],[s.x,s.x+s.l])||!match([r.y,r.y+r.w],[s.y,s.y+s.w]),
      'Комнаты «'+r.name+'» и «'+s.name+'» перекрываются. Выберите другую стену или смещение.');
}
export function doorOffsets(d,j){
  check(j&&j.A.i===d.wall,'У комнат нет прежней общей стены. Сначала перенесите или удалите дверь.');
  check(valid(d.w,.001)&&valid(d.h,.001)&&valid(d.offset,0),'Проверьте ширину, высоту и отступ двери.');
  check(['start','end'].includes(d.corner)&&['start','end'].includes(d.hinge)&&['a','b'].includes(d.opens),'Проверьте угол и открывание двери.');
  const {A,B,start,end}=j;
  const xA=d.corner==='end'?clean(A.len-d.offset-d.w):d.offset;
  const xB=B.at(A.point(clean(xA+d.w)));
  check(xA>=start-eps&&xA+d.w<=end+eps&&xB>=-eps&&xB+d.w<=B.len+eps,
    'Дверь выходит за общий участок стены. Он идёт от '+n(start)+' до '+n(end)+' м от начала стены.');
  check(d.h<=Math.min(A.r.h,B.r.h),'Дверь выше потолка одной из комнат.');
  check(d.w<=((d.opens==='a'?A:B).i%2?(d.opens==='a'?A:B).r.l:(d.opens==='a'?A:B).r.w),
    'Полотно не откроется в этой комнате. Смените направление.');
  return [clean(Math.max(xA,0)),clean(Math.max(xB,0))];
}
const sameOpening=(a,b)=>['type','wall','linkId','w','h','x','y'].every(k=>a[k]===b[k]);
export function rebuild(p,verify=false){
  check(Array.isArray(p.doors)&&Array.isArray(p.rooms)&&p.planVersion===1,'Неизвестный формат плана.');
  const byId=new Map(p.rooms.map(r=>[r.id,r]));
  check(byId.size===p.rooms.length,'Повтор комнаты.');
  const projections=new Map(),entryIds=new Set();
  for(const r of p.rooms){
    check(key(r.id)&&typeof r.name==='string'&&Array.isArray(r.openings),'Неверные данные комнаты.');
    check([r.l,r.w,r.h].every(v=>v==null||valid(v,0)),'Проверьте размеры комнаты.');
    if(r.finishes!=null)check(typeof r.finishes==='object'&&!Array.isArray(r.finishes)&&
      Object.entries(r.finishes).every(([k,v])=>/^(floor|wall\d+)$/.test(k)&&['plaster','oak','tile'].includes(v)),'Неизвестный вид отделки.');
    const linked=r.openings.filter(o=>Object.hasOwn(o,'linkId'));
    projections.set(r.id,linked);
    r.openings=r.openings.filter(o=>!Object.hasOwn(o,'linkId'));
    for(const o of r.openings){
      check([o.x,o.y,o.w,o.h].every(x=>valid(x,0))&&(o.wall===null||Number.isInteger(o.wall)&&o.wall>=0),'Неверные размеры проёма.');
      if('entryId' in o){
        check(key(o.entryId)&&!entryIds.has(o.entryId)&&o.type==='Дверь'&&o.wall!=null&&o.y===0&&
          ['a','b'].includes(o.opens)&&['start','end'].includes(o.hinge),'Неверная наружная дверь.');
        entryIds.add(o.entryId);
      }
    }
    geometry(r);
  }
  layout(p.rooms,verify);
  const pairs=joints(p.rooms);
  for(const {A,B,start,end} of pairs){
    for(const E of [A,B]){
      const interval=[E.at(A.point(start)),E.at(A.point(end))].sort((a,b)=>a-b);
      for(const o of E.r.openings)if(o.wall===E.i)
        check(!match(interval,[o.x,o.x+o.w]),'Наружный проём выходит на общую стену. Перенесите его или добавьте общую дверь на плане.');
    }
  }
  const ids=new Set(entryIds);
  for(const d of p.doors){
    check(key(d.id)&&!ids.has(d.id)&&Number.isInteger(d.wall)&&d.wall>=0&&d.wall<4,'Повтор или неверный номер двери.');
    ids.add(d.id);
    const a=byId.get(d.a),b=byId.get(d.b);
    check(a!==b&&drawable(a)&&drawable(b),'Дверь должна соединять две комнаты. Перед удалением комнаты удалите дверь.');
    const j=shared(a,b), offsets=doorOffsets(d,j);
    for(const [k,E] of [j.A,j.B].entries()){
      const x=offsets[k];
      check(!E.r.openings.some(o=>o.wall===E.i&&match([o.x,o.x+o.w],[x,x+d.w])),
        'Здесь уже есть проём. Измените отступ двери.');
      E.r.openings.push({type:'Дверь',wall:E.i,x,y:0,w:d.w,h:d.h,linkId:d.id});
    }
  }
  for(const r of p.rooms){
    if(verify){
      const items=projections.get(r.id), next=r.openings.filter(o=>o.linkId);
      check(items.length===next.length&&next.every(o=>items.some(t=>sameOpening(t,o))),
        'Проёмы не совпадают с дверью на плане. Сохранение отменено.');
    }
    geometry(r);
  }
  if(p.savedRates!==undefined){
    check(Array.isArray(p.savedRates)&&new Set(p.savedRates.map(x=>x.id)).size===p.savedRates.length,'Повтор расценки.');
    for(const x of p.savedRates)check(key(x.id)&&typeof x.name==='string'&&x.name.trim()&&x.name.length<=180&&
      ['floor','walls','ceiling','base','manual'].includes(x.source)&&units.includes(x.unit)&&
      Number.isSafeInteger(x.price)&&valid(x.price,0,1e11),'Проверьте сохранённую расценку.');
  }
  for(const v of p.variants){
    check(v.excluded==null||typeof v.excluded==='string'&&v.excluded.length<=500,'Проверьте поле «Не входит».');
    for(const l of v.lines)if(l.simple)check((l.price==null||Number.isSafeInteger(l.price)&&l.price>=0)&&
      (l.qty==null||valid(l.qty,0,1e9))&&units.includes(l.unit),'Проверьте цену, объём и единицу.');
  }
  return p;
}
export function preparePlan(p,importing=false){
  if(p.planVersion===undefined){
    check(!('doors' in p)&&!('savedRates' in p)&&p.rooms.every(r=>!('anchor' in r)&&!r.openings.some(o=>'linkId' in o)),
      'Отсутствует версия связанного плана.');
    p.planVersion=1;p.doors=[];p.savedRates=[];
    for(const r of p.rooms){delete r.x;delete r.y}
    importing=false;
  }
  if(!importing){
    let x=Math.max(0,...p.rooms.filter(r=>Number.isFinite(r.x)).map(r=>r.x+(r.l||0)+.5));
    for(const r of p.rooms)if(r.x===undefined&&r.y===undefined&&!r.anchor){
      r.x=clean(x);r.y=0;x+=(r.l||0)+.5;
    }
  }else for(const r of p.rooms)check(valid(r.x)&&valid(r.y),'Потеряны координаты комнаты.');
  return rebuild(p,true);
}
export function setPosition(p,r,anchor){
  r.anchor=anchor;
  if(!anchor){
    r.x=clean(Math.max(0,...p.rooms.filter(s=>s.id!==r.id&&drawable(s)).map(s=>s.x+s.l+.5)));
    r.y=0;
  }
}

