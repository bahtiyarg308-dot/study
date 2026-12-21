import {geometry} from './model.js';
import {esc} from './export.js';

// The room geometry is always in metres. Only the local surface coordinates
// used for drawing the finish are in centimetres, so a tile stays 60 × 60 cm.
const tidy=x=>Math.round(x*1e7)/1e7;
const num=x=>Math.round(x*1e4)/1e4;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
const path=points=>'M'+points.map(p=>p.map(num).join(' ')).join('L')+'Z';
const rect=(x,y,w,h)=>path([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);
const matrix=values=>'matrix('+values.map(tidy).join(' ')+')';
const add=([x,y],[u,v])=>[x+u,y+v];
const at=(axis,fixed,t)=>axis===0?[t,fixed]:[fixed,t];
let instance=0;

// An interval may be the whole wall of one room and only part of its
// neighbour's wall. Split at every endpoint before choosing the visible side.
function floorPlan(rooms) {
  const floors=[], lines=new Map(), walls=[];
  for(const r of rooms){
    if(!(r.l>0&&r.w>0&&r.h>0))continue;
    const g=geometry(r), index=floors.length;
    const world=([x,y])=>[tidy((r.x??0)+x),tidy((r.y??0)+y)];
    const points=g.pts.map(world);
    floors.push({r,index,points,center:world([r.l/2,r.w/2])});
    g.walls.forEach(({a,b,holes},i)=>{
      const A=world(a), B=world(b), axis=A[0]===B[0]?1:0;
      const fixed=A[1-axis], u=A[axis], v=B[axis], sign=Math.sign(v-u);
      const key=axis+'@'+fixed;
      if(!lines.has(key))lines.set(key,[]);
      lines.get(key).push({
        index,axis,fixed,sign,lo:Math.min(u,v),hi:Math.max(u,v),
        finish:r.finishes?.['wall'+i]||'plaster',height:r.h,
        // On walls 2 and 3 the offset runs in the opposite direction.
        holes:holes.map(o=>{
          const x=tidy(u+sign*o.x), end=tidy(x+sign*o.w);
          return {lo:Math.min(x,end),hi:Math.max(x,end),z:o.y,h:o.h,
                  window:o.type==='Окно',link:o.linkId};
        })
      });
    });
  }
  for(const row of lines.values()){
    const {axis,fixed}=row[0];
    const breaks=[...new Set(row.flatMap(s=>[s.lo,s.hi]))].sort((a,b)=>a-b);
    for(let i=1;i<breaks.length;i++){
      const lo=breaks[i-1],hi=breaks[i];
      const sides=row.filter(s=>s.lo<=lo&&s.hi>=hi);
      if(!sides.length)continue;
      const holes=new Map();
      for(const side of sides)for(const opening of side.holes){
        const x=Math.max(lo,opening.lo),end=Math.min(hi,opening.hi);
        if(end<=x)continue;
        const key=opening.link||[x,end,opening.z,opening.h].join('/');
        if(!holes.has(key))holes.set(key,{...opening,x:x-lo,w:end-x});
      }
      walls.push({axis,a:at(axis,fixed,lo),b:at(axis,fixed,hi),len:hi-lo,
        sides,height:Math.max(...sides.map(s=>s.height)),holes:[...holes.values()].sort((a,b)=>a.x-b.x)});
    }
  }
  return {floors,walls};
}

function projection(floors,{yaw,pitch,top}) {
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const sp=top?1:Math.sin(pitch),cp=top?0:Math.cos(pitch);
  const depth=([x,y])=>x*s+y*c;
  const u=([x,y])=>x*c-y*s;
  const corners=floors.flatMap(f=>f.points);
  const xs=corners.map(u),ys=corners.map(p=>depth(p)*sp);
  const x0=Math.min(...xs),x1=Math.max(...xs),y1=Math.max(...ys);
  // Fit the completed room once. The rising walls must not rescale the floor.
  const y0=Math.min(...floors.flatMap(f=>f.points.map(p=>depth(p)*sp-f.r.h*cp)));
  const scale=Math.min(422/(x1-x0+.18),355/(y1-y0+.18));
  const project=(p,h=0)=>[230+(u(p)-(x0+x1)/2)*scale,198+(depth(p)*sp-h*cp-(y0+y1)/2)*scale];
  return {c,s,sp,cp,scale,depth,project,top};
}

// Two non-intersecting vertical wall faces have a constant depth order
// throughout their projected overlap. Only such pairs constrain paint order.
function depthOrder(faces){
  const graph=faces.map(()=>[]), count=faces.map(()=>0);
  const depthAt=(face,x)=>face.za+(face.zb-face.za)*(x-face.a[0])/(face.b[0]-face.a[0]);
  for(let i=0;i<faces.length;i++)for(let j=0;j<i;j++){
    const a=faces[i], b=faces[j];
    const left=Math.max(a.left,b.left),right=Math.min(a.right,b.right);
    if(right-left<.01)continue;
    const x=(left+right)/2;
    const [far,near]=depthAt(a,x)<depthAt(b,x)?[i,j]:[j,i];
    graph[far].push(near);count[near]++;
  }
  const queue=[], result=[];
  count.forEach((v,i)=>{if(!v)queue.push(i)});
  while(queue.length){
    const i=queue.pop();
    result.push(faces[i]);
    for(const j of graph[i])if(!--count[j])queue.push(j);
  }
  return result.length===faces.length?result:faces.sort((a,b)=>a.za+a.zb-b.za-b.zb);
}

// Small seamless material samples are generated once, in memory. Texture
// coordinates belong to the actual surfaces, not to the screen or the camera.
// The vector patterns below still work without a 2D canvas.
let samples;
function materialSamples(){
  if(samples)return samples;
  samples={};
  if(typeof document==='undefined')return samples;
  try {
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    if(!ctx)return samples;
    let seed=762319;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)-.5;
    const field=Float32Array.from({length:65536},random);
    function noise(x,y){
      const ix=Math.floor(x),iy=Math.floor(y);
      let u=x-ix,v=y-iy;
      u=u*u*(3-2*u);v=v*v*(3-2*v);
      const a=iy&255,b=(iy+1)&255,c=(ix&255)<<8,d=((ix+1)&255)<<8;
      return (field[c+a]*(1-u)+field[d+a]*u)*(1-v)+(field[c+b]*(1-u)+field[d+b]*u)*v;
    }
    function make(kind,w,h,paint){
      canvas.width=w;canvas.height=h;
      const image=ctx.createImageData(w,h);
      for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++){
        const [r,g,b]=paint(x,y);
        image.data[i++]=r;image.data[i++]=g;image.data[i++]=b;image.data[i++]=255;
      }
      ctx.putImageData(image,0,0);
      samples[kind]=canvas.toDataURL('image/jpeg',.93);
    }
    const seams=[38,136,68,16,104,158,78,126];
    make('oak',384,320,(x,y)=>{
      const board=Math.floor(y/40),v=y%40;
      const u=(x+384-2*seams[board])%384;
      const knot=Math.hypot((u-152)/76,(v-25)/15);
      const curl=board%3===0?Math.exp(-knot*knot):0;
      const grain=y+8*noise(x*.012,board)+3*noise(x*.021,y*.035)+9*curl;
      const bands=Math.sin(grain*1.6+noise(x*.04,y)*.8);
      const cut=22*noise(x*.016,grain*.13)+9*noise(x*.026,grain*1.7);
      const edge=u===0||v===0?-47:u===1||v===1?17:0;
      const light=[2,-9,5,-11,11,-4,8,-2][board]+7*random()+cut+edge+
        bands*3+curl*(Math.cos(knot*26)*8-8);
      return [211+light,174+light,131+light*.92];
    });
    make('tile',320,320,(x,y)=>{
      const u=x%160,v=y%160;
      const strata=noise(x*.015,y*.018)+.24*noise(x*.11,y*.1);
      const vein=Math.abs(noise(x*.013+strata*.55,y*.013)+.13*strata);
      const grout=!u||!v?-48:u===1||v===1?18:0;
      const light=strata*26-14*Math.exp(-vein*54)+random()*8+grout+
        [0,5,-5,2][Math.floor(x/160)+2*Math.floor(y/160)];
      return [226+light,220+light,209+light];
    });
    make('plaster',128,128,(x,y)=>{
      const light=random()*8+noise(x*.18,y*.18)*5+noise(x*.04,y*.04)*4;
      return [249+light,247+light,240+light];
    });
  }catch{samples={}}
  return samples;
}

function materialDefs(id){
  const maps=materialSamples();
  const pattern=(kind,width,height,bg)=>maps[kind]?`<pattern id="${id}-sample-${kind}" width="${width}" height="${height}" patternUnits="userSpaceOnUse">
    <rect width="${width}" height="${height}" fill="${bg}"/>
    <image href="${maps[kind]}" width="${width}" height="${height}" preserveAspectRatio="none"/>
  </pattern>`:'';
  return `${pattern('oak',192,152,'#d3ae83')}${pattern('tile',120,120,'#e2dcd1')}${pattern('plaster',64,64,'#f9f7f0')}
    <linearGradient id="${id}-bounce" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop stop-color="#fffcef" stop-opacity=".14"/>
      <stop offset=".58" stop-color="#8f7247" stop-opacity=".025"/>
      <stop offset=".94" stop-color="#3e3426" stop-opacity=".085"/>
      <stop offset="1" stop-color="#403729" stop-opacity=".21"/>
    </linearGradient>
    <linearGradient id="${id}-glass" x1="0%" y1="0%" x2="65%" y2="100%">
      <stop stop-color="#b0c9d2"/><stop offset="1" stop-color="#f8ffff"/>
    </linearGradient>
    <radialGradient id="${id}-light" cx="26%" cy="74%" r="94%">
      <stop stop-color="#ffebba" stop-opacity=".14"/>
      <stop offset=".47" stop-color="#ffefe3" stop-opacity=".036"/>
      <stop offset="1" stop-color="#322619" stop-opacity=".18"/>
    </radialGradient>`;
}

// Project the wall and every real opening onto the receiving room's floor.
// A door lets light through underneath the lintel, even as the walls rise.
function castShadows(faces,floor,rise,id){
  const {index,points}=floor;
  const [x,y]=points[0];
  const dx=-.32,dy=.25;
  let shadows='';
  for(const {w,side} of faces){
    if(side.index!==index||side.sign*(w.axis?-dx:dy)<=0)continue;
    const origin=[(w.a[0]-x)*100,(w.a[1]-y)*100];
    const project=matrix([w.axis?0:1,w.axis?1:0,dx*rise,dy*rise,...origin]);
    const d=rect(0,0,w.len*100,w.height*100)+
      w.holes.map(o=>rect(o.x*100,o.z*100,o.w*100,o.h*100)).join('');
    shadows+=`<path d="${d}" transform="${project}" fill-rule="evenodd"/>`;
  }
  return `<g clip-path="url(#${id}-floor-${index})" fill="#473828" pointer-events="none" opacity="${num(.145*rise)}">${shadows}</g>`;
}

function textures(id){
  const boards=['#dcb889','#d3ac7f','#dfbc92','#d1a878','#e3bf92','#d7af80'].map((color,i)=>{
    const seam=[37,118,60,8,83,142][i];
    return `<g transform="translate(0 ${i*19})">
      <rect width="150" height="19" fill="${color}"/>
      <path d="M0 5 Q35 2 65 5 T150 6 M0 12 C30 16 70 7 110 12 T150 13 M0 14 Q35 19 75 13 T150 13"
        stroke="#997042" fill="none" stroke-width=".58" opacity=".38"/>
      <path d="M0 1H150M0 8Q55 4 100 8T150 7" fill="none" stroke="#fff4cc" opacity=".4"/>
      <path d="M0 0h150M${seam} 0v19" stroke="#8e653f" stroke-opacity=".65"/>
    </g>`;
  }).join('');
  return `<defs>${materialDefs(id)}
    <pattern id="${id}-oak" patternUnits="userSpaceOnUse" width="150" height="114">${boards}</pattern>
    <pattern id="${id}-tile" patternUnits="userSpaceOnUse" width="120" height="120">
      <rect width="120" height="120" fill="#ddd8cf"/>
      <path d="M0 0H60V60H0ZM60 60H120V120H60Z" fill="#ece7df"/>
      <path d="M-1 48Q24 38 39 15L56 0M75 100L97 85L120 55" stroke="#bcb19e" fill="none" opacity=".35"/>
      <path d="M1 0V120M61 0V120M0 1H120M0 61H120" stroke="#fffbf2" stroke-width="2"/>
      <path d="M0 0V120M60 0V120M0 0H120M0 60H120" stroke="#a19c90" stroke-width="1.5"/>
    </pattern>
    <filter id="${id}-shadow" x="-35%" y="-35%" width="170%" height="180%"><feGaussianBlur stdDeviation="7"/></filter>
  </defs>`;
}
function finish(id,kind){
  if(['oak','tile','plaster'].includes(kind)&&samples?.[kind])return 'url(#'+id+'-sample-'+kind+')';
  return kind==='tile'||kind==='oak'?'url(#'+id+'-'+kind+')':'#f6f3eb';
}
function face(d,color,shade,clip,light) {
  return `<path d="${d}" fill-rule="evenodd" fill="${color}"/>
    <path d="${d}" fill-rule="evenodd" fill="#3c372b" fill-opacity="${shade}" stroke="#60594c" stroke-opacity=".43"/>
    <path d="${d}" fill-rule="evenodd" fill="url(#${light})" pointer-events="none"/>
    <clipPath id="${clip}"><path d="${d}" clip-rule="evenodd"/></clipPath>
    <g pointer-events="none" clip-path="url(#${clip})" stroke="#392c1f" stroke-opacity=".05" fill="none">
      <path d="${d}" stroke-width="29"/><path d="${d}" stroke-width="13"/><path d="${d}" stroke-width="5"/>
    </g>`;
}

function planWall(w,v) {
  const {sides,axis,len,holes}=w, k=v.scale/100;
  const half=sides.length>1?5:0, edge=half?-half:sides[0].sign*(axis?10:-10);
  const a=v.project(w.a), local=axis?[0,k,k,0,...a]:[k,0,0,k,...a];
  const y=half?-5:Math.min(edge,0);
  let body='',start=0;
  const strip=(x,end)=>end>x?`<path d="${rect(x*100,y,(end-x)*100,10)}"/>`:'';
  for(const hole of holes){
    body+=strip(start,hole.x);
    if(hole.window)body+=`<path d="${rect(hole.x*100,y+3,hole.w*100,4)}" fill="#dbe9e9"/>`;
    start=hole.x+hole.w;
  }
  return `<g data-flat-room="${sides[0].index}" data-shared="${sides.length>1}" data-openings="${holes.length}"
    transform="${matrix(local)}" fill="#766f62" stroke="#675f53">
    ${body}${strip(start,len)}</g>`;
}

function wallFace(f,v,id,rise,allWalls) {
  const {w,a,b,side,ux,uy,offset,index,near}=f;
  const ghost=near&&!allWalls;
  const {cp,scale}=v,k=scale/100;
  const height=w.height*rise*100, lift=[0,-height*k*cp];
  const A=add(a,lift),B=add(b,lift);
  const end=offset[0]*ux>0?b:a;
  const cap=path([A,B,add(B,offset),add(A,offset)]);
  const cut=path([end,add(end,lift),add(add(end,lift),offset),add(end,offset)]);
  const cm=matrix([ux*k,uy*k,0,cp*k,...A]);
  const across=Math.abs(ux)<1e-6?0:offset[0]/(ux*k), down=(offset[1]/k-uy*across)/cp;
  let d=rect(0,0,w.len*100,height),reveals='';
  for(const o of w.holes){
    const x=o.x*100,y=height-(o.h+o.z)*rise*100,width=o.w*100,h=o.h*rise*100;
    d+=rect(x,y,width,h);
    const dx=clamp(across,-width,width),dy=clamp(down,-h,h);
    reveals+=`<path d="${rect(dx>0?x:x+width+dx,y,Math.abs(dx),h)}" fill="#ac9f8d"/>
      <path d="${rect(x,dy>0?y:y+h+dy,width,Math.abs(dy))}" fill="#ded6c9"/>`;
    if(o.window)reveals+=`<path d="${rect(x,y,width,h)}" fill="url(#${id}-glass)" opacity=".91"
      stroke="#fdfcf9" stroke-width="5"/><path d="M${x+width/2} ${y}v${h}" stroke="#fcfbf7" stroke-width="4"/>`;
  }
  const material=finish(id,side.finish);
  const pane=ghost?`<path d="${d}" fill-rule="evenodd" fill="${material}" fill-opacity=".12"
    stroke="#425349" stroke-width="1.05" stroke-linejoin="round" stroke-opacity=".62"
    vector-effect="non-scaling-stroke"/>`:
    face(d,material,w.axis ? .172 : .028,id+'-wall-'+index,id+'-bounce');
  return `<g data-flat-room="${side.index}" data-flat-wall="${index}" data-shared="${w.sides.length>1}" data-openings="${w.holes.length}"
    ${near?'data-near="true"':''} data-transparent="${ghost}" pointer-events="${ghost?'none':'visiblePainted'}">
    <g stroke="#766f64" stroke-width=".9" stroke-linejoin="round" opacity="${ghost?'.33':'1'}">
      <path d="${cut}" fill="#aea494"/><path d="${cap}" fill="#fffdf5"/>
    </g>
    <g transform="${cm}"><g opacity="${ghost?'.33':'1'}">${reveals}</g>${pane}</g>
  </g>`;
}

function labels(floors,walls,v,labelScale) {
  // Keep the entire projected doorway clear, including the lintel. Use the
  // finished opening during the rise so the labels do not jump as walls grow.
  const doors=[];
  for(const w of walls)if(w.sides.length>1)for(const o of w.holes){
    const point=(u,z)=>v.project(at(w.axis,w.a[1-w.axis],w.a[w.axis]+u),z);
    const a=point(o.x,o.z),b=point(o.x+o.w,o.z),lift=o.h*v.cp*v.scale;
    doors.push({x:(a[0]+b[0])/2,y:(a[1]+b[1]-lift)/2,
      w:Math.abs(b[0]-a[0]),h:Math.abs(b[1]-a[1])+lift});
  }
  const placed=[];
  const dimension=value=>value.toLocaleString('ru-RU',{maximumFractionDigits:3});
  return floors.map(({r,index,center})=>{
    const name=String(r.name||'Комната');
    const text=name.length>13?name.slice(0,12)+'…':name;
    const size=dimension(r.l)+' × '+dimension(r.w)+' м';
    const width=clamp(20+Math.max(text.length*11.2,size.length*9.3),105,186);
    const w=width*labelScale, h=54*labelScale;
    const [x,y]=v.project(center);
    const xs=[clamp(x,w/2+4,456-w/2)],ys=[clamp(y,h/2+4,396-h/2)];
    for(const p of [...placed,...doors]){
      const dx=(p.w+w)/2+7,dy=(p.h+h)/2+7;
      xs.push(p.x-dx,p.x+dx);
      ys.push(p.y-dy,p.y+dy);
    }
    let cx=xs[0],cy=ys[0],best=Infinity;
    for(const u of xs)for(const t of ys){
      if(u<w/2+3||u>457-w/2||t<h/2+3||t>397-h/2)continue;
      const overlaps=p=>Math.abs(p.x-u)<(p.w+w)/2+5&&Math.abs(p.y-t)<(p.h+h)/2+5;
      const cost=Math.hypot(u-x,t-y)+(placed.some(overlaps)?1000:0)+(doors.some(overlaps)?160:0);
      if(cost<best){best=cost;cx=u;cy=t}
    }
    placed.push({x:cx,y:cy,w,h});
    const leader=Math.abs(cx-x)<w/2&&Math.abs(cy-y)<h/2?'':`<path d="M${num(cx)} ${num(cy)}L${num(x)} ${num(y)}" stroke="#384c42" stroke-width="1.5" pointer-events="none"/>`;
    return `${leader}<g data-flat-room="${index}" data-flat-label="${index}" role="button" tabindex="0"
     aria-label="${esc(name)} · ${size}" transform="translate(${num(cx)} ${num(cy)}) scale(${num(labelScale)})" style="cursor:pointer">
      <title>${esc(name)} · ${size} · высота ${dimension(r.h)} м</title>
      <rect x="${-width/2}" y="-27" width="${width}" height="54" fill="#fffdf7" fill-opacity=".955"
        stroke="#62594a" stroke-opacity=".22" rx="10"/>
      <g text-anchor="middle" font-family="system-ui,sans-serif">
        <text y="-4" fill="#1e3c31" font-size="19" font-weight="650"
         ${text.length>9?`textLength="${width-20}" lengthAdjust="spacingAndGlyphs"`:''}>${esc(text)}</text>
        <text data-flat-size="${index}" y="17" fill="#424f46" font-size="17" font-weight="500"
         ${size.length>16?`textLength="${width-16}" lengthAdjust="spacingAndGlyphs"`:''}>${size}</text>
      </g>
    </g>`;
  }).join('');
}

function scene({floors,walls},camera,rise,id,labelScale,allWalls) {
  const v=projection(floors,camera), k=v.scale/100;
  let slabs='',model='',plan='';
  const faces=[];
  for(const [index,w] of walls.entries()){
    if(v.top){plan+=planWall(w,v);continue}
    const a=v.project(w.a), b=v.project(w.b);
    const ux=w.axis?-v.s:v.c, uy=(w.axis?v.c:v.s)*v.sp;
    // A partition has a room on either side. Use the facing finish and
    // keep the single wall and its linked doorway opaque in both modes.
    const side=w.sides.find(s=>ux*s.sign>0)||w.sides[0];
    const near=w.sides.length===1&&ux*side.sign<=0;
    if(near){
      const offset=[0,12*k*v.cp];
      slabs+=`<path data-flat-room="${w.sides[0].index}" d="${path([a,b,add(b,offset),add(a,offset)])}" fill="${w.axis?'#979084':'#bcb3a4'}"/>`;
    }
    const thickness=k*10*side.sign;
    const offset=w.axis?[v.c*thickness,v.s*v.sp*thickness]:[v.s*thickness,-v.c*v.sp*thickness];
    faces.push({index,w,a,b,side,near,ux,uy,offset,za:v.depth(w.a),zb:v.depth(w.b),
      left:Math.min(a[0],b[0]),right:Math.max(a[0],b[0])});
  }
  const silhouette=floors.map(f=>path(f.points.map(p=>v.project(p)))).join('');
  const shadow=`<path d="${silhouette}" fill="#453e32" opacity=".27" pointer-events="none"
    filter="url(#${id}-shadow)" transform="translate(-2 ${num(9+12*k*v.cp)})"/>
    <path d="${silhouette}" fill="#41372a" opacity=".22" pointer-events="none"
    filter="url(#${id}-shadow)" transform="translate(0 ${num(4+12*k*v.cp)})"/>`;
  for(const {r,index,points} of floors){
    const origin=points[0];
    const d=path(points.map(([x,y])=>[(x-origin[0])*100,(y-origin[1])*100]));
    const plane=matrix([v.c*k,v.s*v.sp*k,-v.s*k,v.c*v.sp*k,...v.project(origin)]);
    const floor=finish(id,r.finishes?.floor||'oak');
    model+=`<g data-flat-room="${index}" data-flat-floor="${index}" transform="${plane}">
      ${face(d,floor,.005,id+'-floor-'+index,id+'-light')}
      ${v.top||!rise?'':castShadows(faces,floors[index],rise,id)}</g>`;
  }
  if(!v.top&&rise>0)for(const f of depthOrder(faces))model+=wallFace(f,v,id,rise,allWalls);
  return shadow+slabs+model+plan+labels(floors,walls,v,labelScale);
}

export function mountFlatVolume(host,rooms,onRoom,animate=true) {
  const plan=floorPlan(rooms);
  if(!plan.floors.length){
    host.replaceChildren();
    return {top(){},reset(){},setWalls(){},destroy(){}};
  }
  const id='flat-'+(++instance);
  const pts=plan.floors.flatMap(f=>f.points);
  const range=i=>Math.max(...pts.map(p=>p[i]))-Math.min(...pts.map(p=>p[i]));
  const start={yaw:range(1)>range(0)?-.98:-.59,pitch:.91,top:false};
  const previous={touchAction:host.style.touchAction,cursor:host.style.cursor,userSelect:host.style.userSelect};
  Object.assign(host.style,{touchAction:'none',cursor:'grab',userSelect:'none'});
  host.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"
      viewBox="0 0 460 400" data-flat-volume="" role="group"
      aria-label="Объёмный план. Потяните для вращения, нажмите на комнату для открытия."
      style="display:block;touch-action:none;pointer-events:auto">
    ${textures(id)}<g data-flat-scene=""></g></svg>`;
  const svg=host.querySelector('[data-flat-volume]'),drawing=svg.querySelector('[data-flat-scene]');
  let camera=start,drag=null,frame=0,destroyed=false,allWalls=false;
  const entry=performance.now();
  let rising=animate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function paint(){
    if(destroyed)return;
    cancelAnimationFrame(frame);
    const t=rising?clamp((performance.now()-entry)/450,0,1):1;
    const labelScale=clamp(335/(host.clientWidth||335),.81,1.08);
    svg.setAttribute?.('data-all-walls',String(allWalls));
    drawing.innerHTML=scene(plan,camera,1-(1-t)**3,id,labelScale,allWalls);
    if(t<1)frame=requestAnimationFrame(paint);
    else {frame=0;rising=false}
  }
  function changeView(next){
    if(destroyed)return;
    camera=next;
    rising=false;
    drag=null;
    host.style.cursor='grab';
    paint();
  }
  function roomAt(target){
    const value=target.closest?.('[data-flat-room]')?.dataset.flatRoom;
    return plan.floors[value]?.r;
  }
  function down(e){
    if(!e.isPrimary||e.button!==0||drag)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,camera,room:roomAt(e.target),moved:false};
    host.setPointerCapture(e.pointerId);
  }
  function move(e){
    if(!drag||drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)<6)return;
    drag.moved=true;
    host.style.cursor='grabbing';
    const c=drag.camera;
    camera={yaw:c.yaw+dx*.012,pitch:clamp((c.top?1.32:c.pitch)+dy*.008,.34,1.39),top:false};
    if(!frame)frame=requestAnimationFrame(paint);
  }
  function up(e){
    if(!drag||drag.id!==e.pointerId)return;
    const prev=drag;
    drag=null;
    host.style.cursor='grab';
    if(e.type==='pointerup'&&prev.room&&!prev.moved&&Math.hypot(e.clientX-prev.x,e.clientY-prev.y)<6){
      onRoom(prev.room.id);
    }
  }
  // Keyboard activation and the synthetic click generated by screen readers.
  // Physical taps are handled only by pointerup after testing drag distance.
  function activate(e){
    if(e.type==='click'?e.detail!==0:!['Enter',' '].includes(e.key))return;
    const room=roomAt(e.target);
    if(room){e.preventDefault();onRoom(room.id)}
  }
  const handlers={pointerdown:down,pointermove:move,pointerup:up,pointercancel:up,
    lostpointercapture:up,keydown:activate,click:activate};
  for(const [event,handler] of Object.entries(handlers))host.addEventListener(event,handler);
  paint();
  return {
    top(){changeView({yaw:0,pitch:Math.PI/2,top:true})},
    reset(){changeView(start)},
    setWalls(value){
      if(destroyed||allWalls===!!value)return;
      allWalls=!!value;
      paint();
    },
    destroy(){
      if(destroyed)return;
      destroyed=true;
      cancelAnimationFrame(frame);
      for(const [event,handler] of Object.entries(handlers))host.removeEventListener(event,handler);
      Object.assign(host.style,previous);
      svg.remove();
      drag=null;
    }
  };
}
