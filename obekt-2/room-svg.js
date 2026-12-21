// Offline cutaway for browsers without WebGL. Each face has its own local
// coordinates so the finish, openings and hit target turn together.
const round = value => Math.round(value * 10000) / 10000;
const path = pts => 'M' + pts.map(p => p.map(round).join(' ')).join('L') + 'Z';
const rect = (x,y,w,h) => path([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);
const add = ([x,y],[u,v]) => [x+u,y+v];
const limit = (v,lo,hi) => Math.min(hi,Math.max(lo,v));
const matrix = m => 'matrix(' + m.map(round).join(' ') + ')';
const green = '#1e6953';

function finishes(scale) {
  const k = round(limit(scale/100,.55,1.8));
  const boards = ['#dcb992','#d1aa80','#e0bf98','#d8b287','#d6ae81','#e3c09a'].map((color,i) => {
    const seam = [29,81,143,53,124,11][i];
    return `<g transform="translate(0 ${i*18})">
      <rect width="156" height="18" fill="${color}"/>
      <path d="M0 3 Q21 1 43 4 T85 4 T133 5 L156 3 M0 12 C30 14 49 6 79 11 S121 17 156 12
        M0 14 Q23 16 55 12 T100 14 L156 15" fill="none" stroke="#99643e" stroke-width=".64" opacity=".34"/>
      <path d="M0 7 Q35 5 78 7 T156 7 M0 1H156" fill="none" stroke="#fff4cc" opacity=".4"/>
      <path d="M${seam} 0v18M0 0H156" stroke="#976942" opacity=".66"/>
    </g>`;
  }).join('');
  return `<defs>
    <pattern id="rv-oak" patternUnits="userSpaceOnUse" width="156" height="108" patternTransform="scale(${k})">${boards}</pattern>
    <pattern id="rv-tile" patternUnits="userSpaceOnUse" width="120" height="120" patternTransform="scale(${k})">
      <rect width="120" height="120" fill="#e1dace"/>
      <path d="M0 0h60v60H0ZM60 60h60v60H60Z" fill="#efe9e0" opacity=".55"/>
      <path d="M-1 48Q24 38 39 15L56 0M75 100L97 85L120 55" stroke="#bcb19e" fill="none" opacity=".24"/>
      <path d="M0 1H120M1 0V120M61 0V120M0 61H120" stroke="#fffaf4"/>
      <path d="M0 0H120M0 0V120M60 0V120M0 60H120" stroke="#aba394" stroke-width="1.3"/>
    </pattern>
    <filter id="rv-shadow" x="-60%" y="-70%" width="220%" height="240%"><feGaussianBlur stdDeviation="7"/></filter>
  </defs>`;
}

// Use a single even-odd path both for the material and for picking. The
// decorative lighting and the outlines never intercept a tap through a door.
function face(id,d,material,active,shade,contact='',near=false,ghost=false) {
  const fill = material==='oak'||material==='tile' ? 'url(#rv-'+material+')' : '#f5f1e7';
  if(ghost)return `<g data-surface="${id}" data-near="true" data-transparent="true"
    fill-rule="evenodd" pointer-events="none">
    <path d="${d}" fill="${active?green:fill}" fill-opacity="${active?'.21':'.14'}"
      stroke="${active?green:'#46554e'}" stroke-linejoin="round" stroke-width="${active?2:1.15}"
      stroke-opacity="${active?'.94':'.62'}" vector-effect="non-scaling-stroke"/>
  </g>`;
  return `<g data-surface="${id}" ${near?'data-near="true" data-transparent="false"':''} fill-rule="evenodd">
    <path d="${d}" fill="${fill}" pointer-events="fill"/>
    <g pointer-events="none">
      <path d="${d}" fill="#463a2c" fill-opacity="${round(shade)}" stroke="#605645" stroke-opacity=".35"/>
      <clipPath id="rv-${id}"><path d="${d}" clip-rule="evenodd"/></clipPath>
      <g clip-path="url(#rv-${id})">
        ${contact}
        ${[20,10,5].map(w=>`<path d="${d}" stroke="#413626" stroke-opacity=".052" stroke-width="${w}" fill="none"/>`).join('')}
      </g>
      ${active?`<path d="${d}" fill="${green}" fill-opacity=".12" stroke="${green}" stroke-width="2.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`:''}
    </g>
  </g>`;
}

// Top-down wall strips are interrupted at doors. A pair of fine lines marks
// the glazing so an opening stays distinguishable from a solid wall.
function planWall(w,depth,active) {
  const {a,u,v,length,holes,id} = w;
  const strip = (x,end) => end<=x?'':`<path d="${rect(x,-depth,end-x,depth)}"/>`;
  let at=0, pieces='';
  for(const hole of [...holes].sort((a,b)=>a.x-b.x)) {
    pieces += strip(at,hole.x);
    if(hole.window)pieces += `<path d="${rect(hole.x,-depth*.7,hole.w,depth*.4)}" fill="#e2ecea"/>`;
    at = hole.x+hole.w;
  }
  return `<g data-surface="${id}" transform="${matrix([u,v,-v,u,...a])}" stroke="${active?green:'#686455'}" fill="${active?green:'#a29d8f'}">
    ${pieces}${strip(at,length)}</g>`;
}

export function roomSVG(g,h,camera={},selected='',materials={}) {
  const {pts,walls} = g;
  if(!pts.length || !(h>0))return '';
  const xs=pts.map(p=>p[0]), ys=pts.map(p=>p[1]);
  const l=Math.min(...xs), r=Math.max(...xs), t=Math.min(...ys), b=Math.max(...ys);
  const extent=Math.hypot(r-l,b-t);
  const top=camera.top, yaw=top?0:camera.yaw??-.7;
  const pitch=top?Math.PI/2:limit(camera.pitch??.62,.18,1.43);
  const cy=Math.cos(yaw), sy=Math.sin(yaw), cp=Math.cos(pitch), sp=Math.sin(pitch);
  const scale=top?Math.min(415/(r-l),350/(b-t)):Math.min(415/extent,350/(extent*sp+h*cp));
  const height=h*scale, depth=limit(.095*scale,3,12);
  const order=Math.sign(walls.reduce((sum,{a,b})=>sum+a[0]*b[1]-a[1]*b[0],0));
  const local=([x,y])=>[(x-(l+r)/2)*scale,(y-(t+b)/2)*scale];
  const view=([x,y])=>[x*cy-y*sy,(x*sy+y*cy)*sp];
  const base=[230,200+height*cp/2];
  const project=p=>add(base,view(local(p)));
  const edges=walls.map(({a,b,len,holes},index)=>{
    const u=(b[0]-a[0])/len,v=(b[1]-a[1])/len;
    const [dx,dy]=view([u,v]);
    const offset=view([order*v*depth,-order*u*depth]);
    return {
      id:'wall'+index, a:project(a), b:project(b), length:len*scale,
      u,v,dx,dy,offset,visible:dx*order>1e-6,
      holes:holes.map(o=>({x:o.x*scale,y:(h-o.h-o.y)*scale,w:o.w*scale,h:o.h*scale,window:o.type==='Окно'}))
    };
  });
  const active = id=>selected===id || (selected==='walls'&&id!=='floor');
  const floor = path(pts.map(project));
  const slab=depth*cp;
  let body=`<path d="${floor}" fill="#423c30" transform="translate(0 ${slab+5})" filter="url(#rv-shadow)" opacity=".25" pointer-events="none"/>`;
  if(!top)for(const {a,b,visible,u} of edges) {
    if(visible)continue;
    body+=`<path pointer-events="none" d="${path([a,b,add(b,[0,slab]),add(a,[0,slab])])}" fill="${Math.abs(u)>.5?'#b8b09f':'#999387'}"/>`;
  }
  const contact=top?'':walls.map(({a,b},i)=>edges[i].visible?
    `<path d="${path([local(a),local(b)])}" stroke="#453328" stroke-width="22" opacity=".08"/>`:'').join('');
  body+=`<g transform="${matrix([cy,sy*sp,-sy,cy*sp,...base])}">${face('floor',path(pts.map(local)),materials.floor||'oak',active('floor'),.015,contact)}</g>`;
  if(top)for(const w of edges)body+=planWall(w,depth*order,active(w.id));
  else {
    // Keep the front walls in the same scene. Only their opacity and hit
    // testing change. This keeps the actual openings on the same coordinates.
    const ordered=edges.slice().sort((a,b)=>a.a[1]+a.b[1]-b.a[1]-b.b[1]);
    const lift=[0,-height*cp];
    for(const {a,b,id,u,v,dx,dy,offset,length,holes,visible} of ordered) {
      const ghost=!visible&&!camera.allWalls;
      const A=add(a,lift),B=add(b,lift);
      const end=offset[0]*dx<0?a:b;
      const cap=path([A,B,add(B,offset),add(A,offset)]);
      const side=path([end,add(end,lift),add(add(end,lift),offset),add(end,offset)]);
      body+=`<g pointer-events="none" stroke="#958d7e" stroke-width=".72" opacity="${ghost?'.33':'1'}">
        <path d="${side}" fill="#c6bdab"/><path d="${cap}" fill="#fffdf5"/></g>`;
      let d=rect(0,0,length,height), jambs='';
      const across=Math.abs(dx)<1e-6?0:offset[0]/dx, down=(offset[1]-dy*across)/cp;
      for(const {x,y,w,h} of holes) {
        d+=rect(x,y,w,h);
        const revealX=limit(across,-w,w),revealY=limit(down,-h,h);
        jambs+=`<path d="${rect(revealX>0?x:x+w+revealX,y,Math.abs(revealX),h)}" fill="#b9af9f"/>
          <path d="${rect(x,revealY>0?y:y+h+revealY,w,Math.abs(revealY))}" fill="#e3daca"/>`;
      }
      const tint=.025+.155*Math.abs(.35*u+.94*v);
      body+=`<g transform="${matrix([dx,dy,0,cp,...A])}">
        <g pointer-events="none" opacity="${ghost?'.33':'1'}">${jambs}</g>
        ${face(id,d,materials[id]||materials.walls,active(id),tint,'',!visible,ghost)}
      </g>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" data-all-walls="${!!camera.allWalls}" viewBox="0 0 460 400" width="100%" height="100%" role="img" aria-label="Объём комнаты">${finishes(scale)}${body}</svg>`;
}
