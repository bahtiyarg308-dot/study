import {n,geometry} from './model.js';
import {shared,edge,drawable,joints,doorOffsets} from './flat.js';
import {esc} from './export.js';

const xy=([x,y])=>x+' '+y;
const line=(a,b,color,width,dash='')=>`<path d="M${xy(a)} L${xy(b)}" stroke="${color}" stroke-width="${width}" ${dash?'stroke-dasharray="'+dash+'"':''} fill="none"/>`;
const tag=(x,y,text,size=13,color='#294c40',bold=500)=>`<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" fill="${color}" font-size="${size}" font-weight="${bold}">${esc(text)}</text>`;
const hit=(act,id,title,body)=>`<g role="button" tabindex="0" aria-label="${esc(title)}" data-action="${act}" data-id="${esc(id)}">${body}</g>`;
export function floorPlan(p,drawOnly=false,ghost=null){
  const rs=p.rooms.filter(drawable), pairs=joints(rs);
  if(!rs.length)return '';
  const left=Math.min(...rs.map(r=>r.x)),top=Math.min(...rs.map(r=>r.y));
  const w=Math.max(...rs.map(r=>r.x+r.l))-left,h=Math.max(...rs.map(r=>r.y+r.w))-top;
  const scale=Math.min(264/w,284/h),H=Math.max(192,Math.ceil(h*scale)+64);
  const pos=([x,y])=>[180+(x-left-w/2)*scale,H/2+(y-top-h/2)*scale];
  let rooms='',marks='',openings='',walls='',contacts='',doors='',grip='';
  const entries=[];
  const wall='#344940',green='#13664e';
  for(const [index,r] of rs.entries()){
    const [x,y]=pos([r.x,r.y]),L=r.l*scale,W=r.w*scale,cx=x+L/2,cy=y+W/2;
    const floor=geometry(r).values.floor;
    const short=r.name.length*8>L-14?index+1:r.name;
    const label=W>38&&L>38?tag(cx,cy-10,short,15,'#223b31',650)+tag(cx,cy+10,n(floor)+' м²',13):tag(cx,cy,index+1);
    rooms+=hit('hit-room',r.id,'Открыть '+r.name,`<rect x="${x}" y="${y}" width="${L}" height="${W}" fill="${['#e1ede4','#f2eada','#dfe9eb'][index%3]}"/>${label}`);
    walls+=`<rect x="${x}" y="${y}" width="${L}" height="${W}" fill="none" stroke="${wall}" stroke-width="5"/>`;
    const ink='#7e9084';
    if(Math.abs(r.y-top)<1e-8||Math.abs(r.y+r.w-top-h)<1e-8){
      const py=Math.abs(r.y-top)<1e-8?y-13:y+W+13;
      marks+=line([x,py],[x+L,py],ink,.85)+line([x-3,py+3],[x+3,py-3],ink,1)+line([x+L-3,py+3],[x+L+3,py-3],ink,1);
      marks+=tag(cx,py+(py<y?-10:11),n(r.l)+' м');
    }
    if(Math.abs(r.x-left)<1e-8||Math.abs(r.x+r.l-left-w)<1e-8){
      const px=Math.abs(r.x-left)<1e-8?x-12:x+L+12;
      marks+=line([px,y],[px,y+W],ink,.85)+line([px-3,y+3],[px+3,y-3],ink,1)+line([px-3,y+W+3],[px+3,y+W-3],ink,1);
      marks+=`<g transform="translate(${px+(px<x?-12:12)} ${cy}) rotate(-90)">${tag(0,0,n(r.w)+' м')}</g>`;
    }
    for(const o of r.openings){
      if(o.linkId||o.wall==null)continue;
      if(o.entryId){
        entries.push({a:r.id,id:o.entryId,wall:o.wall,w:o.w,h:o.h,offset:o.x,opens:o.opens,hinge:o.hinge});
        continue;
      }
      const E=edge(r,o.wall),a=pos(E.point(o.x)),b=pos(E.point(o.x+o.w));
      openings+=line(a,b,'#fffefa',6)+line(a,b,o.type==='Окно'?'#4888a0':ink,o.type==='Окно'?2:1);
    }
  }
  for(const [i,j] of pairs.entries()){
    const A=pos(j.A.point(j.start)),B=pos(j.A.point(j.end)),mid=pos(j.A.point((j.start+j.end)/2));
    const has=p.doors.some(d=>d.a===j.A.r.id&&d.b===j.B.r.id||d.a===j.B.r.id&&d.b===j.A.r.id);
    const plus=has?'':`<circle cx="${mid[0]}" cy="${mid[1]}" r="14" fill="${green}" stroke="#fffefa" stroke-width="2"/>${tag(...mid,'+',21,'#fff',500)}`;
    contacts+=hit('joint',i,'Добавить дверь между комнатами '+j.A.r.name+' и '+j.B.r.name,
      line(A,B,green,6)+line(A,B,'transparent',42)+plus);
  }
  for(const d of [...p.doors,...entries]){
    const r=rs.find(r=>r.id===d.a),j=d.b?shared(r,rs.find(r=>r.id===d.b)):null;
    const x=j?doorOffsets(d,j)[0]:d.offset,E=j?j.A:edge(r,d.wall);
    const a=pos(E.point(x)),b=pos(E.point(x+d.w)),s=d.hinge==='start';
    const pivot=s?a:b,tip=s?b:a;
    const R=d.w*scale,dir=d.opens==='a'?1:-1;
    const end=[pivot[0]-E.dir[1]*R*dir,pivot[1]+E.dir[0]*R*dir];
    const sweep=(s?1:-1)*dir>0?1:0;
    const arc=`<path d="M${xy(tip)} A${R} ${R} 0 0 ${sweep} ${xy(end)}" fill="none" stroke="${green}" stroke-width="1.5" stroke-dasharray="3 2"/>`;
    let dimension='';
    if(p.doors.length===1&&E.i%2===0&&w*scale<170&&!drawOnly){
      const gap=(a[0]+b[0])/2, y=a[1];
      const noteX=180+w*scale/2+57;
      dimension=`<g pointer-events="none">${line([gap,y],[gap+14,y-14],green,1)}
        ${line([gap+14,y-14],[noteX+36,y-14],green,1)}
        ${tag(noteX,y-26,n(d.w)+' м',14,green,650)}
        ${tag(noteX,y,'Отступ',12)}${tag(noteX,y+16,n(d.offset)+' м',14,green,650)}</g>`;
    }
    const door=line(a,b,'#fffefa',8)+arc+line(pivot,end,green,2.4)+line(a,b,'transparent',44)+dimension;
    doors+=hit('door-hit',d.id,'Изменить дверь',door);
    if(d.id===ghost){
      const [x,y]=pos(E.point((j?doorOffsets(d,j)[0]:d.offset)+d.w/2));
      grip=`<g transform="translate(${x} ${y}) rotate(${E.i%2?90:0})">
        <circle data-grip="door" data-offset="${d.offset}" data-opens="${d.opens}" r="27" fill="transparent"/>
        <g pointer-events="none"><circle r="17" stroke="white" stroke-width="2" fill="#135943"/>
        <path d="M-10 0H10 M-5 -5L-10 0L-5 5 M5 -5L10 0L5 5" fill="none" stroke="white" stroke-width="2"/></g></g>`;
    }
  }
  return `<svg id="flat-plan" data-scale="${scale}" data-origin="${pos([0,0]).join(' ')}" ${drawOnly?'class="preview-only" aria-hidden="true"':''} viewBox="0 0 360 ${H}" xmlns="http://www.w3.org/2000/svg" aria-label="План квартиры, размеры в метрах">
    ${rooms+walls+marks+openings+contacts+doors+grip}</svg>`;
}

