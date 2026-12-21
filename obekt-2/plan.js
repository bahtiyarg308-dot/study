import {geometry,n} from './model.js';
export function plan(r,selected='floor',zoom=1,pan=[0,0],angle=null,lines=[]) {
  const {pts,walls,values}=geometry(r);
  if(!pts.length)return '<p>Введите размеры для построения плана</p>';
  const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
  const w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);
  const center=[Math.min(...xs)+w/2,Math.min(...ys)+h/2];
  if(angle!=null)return volumeView(r,selected,angle,zoom,lines,walls,center,w,h);
  const scale=Math.min(328/w,258/h)*zoom;
  const xy=([x,y])=>[230+pan[0]+(x-center[0])*scale,200+pan[1]+(y-center[1])*scale];
  const path=pts.map(xy).join(' ');
  const action=(act,id)=>`data-do="${act}" data-id="${id}"`;
  const label=(x,y,text,attrs='',cls='')=>`<g transform="translate(${x} ${y})" ${attrs}><rect x="-32" y="-20" width="64" height="40" fill="transparent"/><text class="${cls}" y="5">${text}</text></g>`;
  const floor=`<polygon points="${path}" class="floor ${selected==='floor'?'active':''}" ${action('surface','floor')}/>`;
  const segments=walls.map(({a,b,len,holes},i)=>{
    const [x,y]=xy(a),d=len*scale,deg=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
    const source='wall'+i;
    const active=selected===source||selected==='walls';
    const flip=Math.abs(deg)>90?180:0;
    const opening=holes.map(o=>{
      const size=o.w*scale;
      const symbol=o.type==='Окно'?`<path d="M0 -4H${size} M0 4H${size}" class="window"/>`:o.type==='Проход'?'':
      `<path d="M0 0V${size} A${size} ${size} 0 0 0 ${size} 0" class="door"/>`;
      return `<g transform="translate(${o.x*scale} 0)" pointer-events="none"><rect y="-7" width="${size}" height="14" class="void"/>${symbol}</g>`;
    }).join('');
    return `<g transform="translate(${x} ${y}) rotate(${deg})">
      <path d="M0 -13V-40 M${d} -13V-40 M0 -32H${d} M-4 -28l8-8 M${d-4} -28l8-8" class="dim"/>
      <g ${action('surface',source)}>
        <path d="M0 0H${d}" class="wall ${active?'active':''}"/>
        <path d="M0 0H${d}" stroke="transparent" stroke-width="46"/>
        <g transform="rotate(${flip} ${d/2} 20)">${label(d/2,20,'С'+(i+1),'','num')}</g>
      </g>${opening}
      <g transform="rotate(${flip} ${d/2} -45)">${label(d/2,-45,n(len)+' м',action('dimension',i),'dimension')}</g></g>`;
  }).join('');
  return `<svg class="drawing" viewBox="0 0 460 400" aria-label="План комнаты">${floor}${segments}
    ${r.shape==='Прямоугольник'?label(230+pan[0],200+pan[1],n(values.floor)+' м²',action('surface','floor'),'area'):''}</svg>`;
}
function volumeView(r,selected,angle,zoom,lines,walls,center,width,height){
  if(!r.h)return '<p>Для объёма нужна высота комнаты.</p>';
  const cos=Math.cos(angle),sin=Math.sin(angle);
  const size=Math.hypot(width,height);
  const scale=Math.min(395/size,325/(size*.48+r.h*.86))*zoom;
  function rotate([x,y]) {
    x-=center[0];y-=center[1];
    return [x*cos-y*sin,y*cos+x*sin];
  }
  function project(pt,z=0){
    const [x,y]=rotate(pt);
    return [230+x*scale,200+(y*.48-(z-r.h/2)*.86)*scale];
  }
  const coating=source=>{
    const materials=lines.filter(x=>!x.off&&x.room===r.id&&(x.source===source||source.startsWith('wall')&&x.source==='walls'));
    const sets=materials.map(x=>x.set);
    if(sets.includes('Ламинат'))return 'url(#wood)';
    if(sets.includes('Плитка')||sets.includes('Ванная под ключ'))return 'url(#tile)';
    if(sets.includes('Обои'))return '#e7d4be';
    if(materials.length)return '#b4cfc8';
    return source==='floor'?'#d8d6cc':'#e0e5ef';
  };
  const path=pts=>'M'+pts.join('L')+'Z';
  const face=(id,d,front=false)=>{
    const active=selected===id||selected==='walls'&&id!=='floor';
    return `<path data-do="surface" data-id="${id}" d="${d}" fill-rule="evenodd"
      fill="${coating(id)}" fill-opacity="${front?.18:1}" stroke="${active?'#2457e6':'#72839c'}"
      stroke-width="${active?3:1.2}" pointer-events="${front?'stroke':'visiblePainted'}"/>`;
  };
  const floor=face('floor',path(walls.map(w=>project(w.a))));
  const orientation=Math.sign(walls.reduce((s,w)=>s+w.a[0]*w.b[1]-w.a[1]*w.b[0],0));
  const rendered=walls.map(({a,b,len,holes},i)=>{
    function at(u,z){return project([a[0]+u*(b[0]-a[0])/len,a[1]+u*(b[1]-a[1])/len],z)}
    const rect=(x,y,w,h)=>path([at(x,y),at(x+w,y),at(x+w,y+h),at(x,y+h)]);
    const d=rect(0,0,len,r.h)+holes.map(o=>rect(o.x,o.y,o.w,o.h)).join('');
    const front=(rotate(b)[0]-rotate(a)[0])*orientation<0;
    const [x,y]=at(len/2,r.h);
    const id='wall'+i;
    return {depth:rotate(a)[1]+rotate(b)[1],face:face(id,d,front),
      label:`<g data-do="surface" data-id="${id}"><circle cx="${x}" cy="${y}" r="16" fill="var(--plan)"/><text x="${x}" y="${y+5}">С${i+1}</text></g>`};
  }).sort((a,b)=>a.depth-b.depth);
  return `<svg class="drawing" viewBox="0 0 460 400" aria-label="Объём комнаты">
    <defs><pattern id="wood" width="70" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(${angle*180/Math.PI})">
    <rect width="70" height="12" fill="#dcbd93" stroke="#947958" stroke-width=".6"/></pattern>
    <pattern id="tile" width="18" height="18" patternUnits="userSpaceOnUse"><rect width="18" height="18" fill="#cfdae0" stroke="#839395"/></pattern></defs>
    ${floor}${rendered.map(x=>x.face).join('')}${rendered.map(x=>x.label).join('')}</svg>`;
}
