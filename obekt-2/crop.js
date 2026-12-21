import {validateCorners} from './perspective.js';

export function needsAdjustment(points,w,h){
  if(!points)return false;
  const [a,b,c,d]=points;
  const tolerance=Math.max(2,Math.min(w,h)*.006);
  return [a[1]-b[1],b[0]-c[0],c[1]-d[1],d[0]-a[0]].some(delta=>Math.abs(delta)>tolerance);
}

export function editCorners(host,{width:w,height:h,url,auto,initial}){
  const inset=.095;
  const defaults=auto||[[w*inset,h*inset],[w*(1-inset),h*inset],[w*(1-inset),h*(1-inset)],[w*inset,h*(1-inset)]];
  const points=structuredClone(initial||defaults);
  const title=['Верхний левый','Верхний правый','Нижний правый','Нижний левый'];
  host.innerHTML=`<section class="cropper" data-auto-corners="${!!auto}">
    <h2>${auto?'Проверьте углы листа':'Укажите углы листа'}</h2>
    <p>Совместите четыре метки с углами бумаги. Тяните за круги по одному.</p>
    <div class="crop-pad">
      <svg id="crop-map" viewBox="0 0 ${w} ${h}" aria-label="Границы листа на снимке" role="group">
        <image width="${w}" height="${h}" href="${url}"/>
        <path class="shade" fill-rule="evenodd" fill="#102b24" opacity=".58"/>
        <polygon fill="none" stroke="#fff" vector-effect="non-scaling-stroke" stroke-width="4"/>
        <polygon class="outline" fill="none" stroke="#12664a" vector-effect="non-scaling-stroke" stroke-width="2.5"/>
        ${points.map((_,i)=>`<g class="handle"><circle data-corner="${i}" tabindex="0" role="button" aria-label="${title[i]} угол" fill="transparent"/>
          <circle class="knob" fill="#145a43" stroke="white" vector-effect="non-scaling-stroke" stroke-width="2.5"/>
          <circle class="center" fill="#ffcc75"/></g>`).join('')}
      </svg>
    </div>
    <div id="scan-error" role="alert"></div>
    <button class="primary" data-action="rectify" type="button">Выпрямить</button>
    <div class="small-actions"><button type="button" data-action="reset-crop">Сбросить углы</button><button type="button" data-action="skip-crop">Пропустить</button></div>
    <small>Без выравнивания останется исходный снимок. Метры задаются после проверки контуров.</small>
  </section>`;
  const svg=host.querySelector('#crop-map'),controls=Array.from(svg.querySelectorAll('[data-corner]'));
  const rectify=host.querySelector('[data-action=rectify]');
  let drag=null;
  function paint(){
    const coords=points.map(p=>p.join(',')).join(' ');
    svg.querySelector('.shade').setAttribute('d',`M0 0H${w}V${h}H0Z M${coords}Z`);
    for(const shape of svg.querySelectorAll('polygon'))shape.setAttribute('points',coords);
    const scale=1/(svg.getScreenCTM()?.a||1);
    points.forEach(([x,y],i)=>{
      const target=controls[i],parent=target.parentNode;
      for(const c of parent.children){
        c.setAttribute('cx',x);c.setAttribute('cy',y);
        c.setAttribute('r',scale*(c===target?23:c.classList.contains('center')?3:11));
      }
    });
    let issue='';
    try{validateCorners(points,w,h)}catch(e){issue=e.message}
    rectify.disabled=!!issue;
    host.querySelector('#scan-error').textContent=issue;
    svg.classList.toggle('invalid',!!issue);
  }
  function change(i,x,y){
    points[i]=[Math.min(w,Math.max(0,x)),Math.min(h,Math.max(0,y))];paint();
  }
  function move(e){
    if(drag?.id!==e.pointerId)return;
    const {index,x,y,from,scale}=drag;
    change(index,from[0]+(e.clientX-x)*scale,from[1]+(e.clientY-y)*scale);
  }
  svg.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    const handle=e.target.closest('[data-corner]');
    if(!handle)return;
    const index=Number(handle.dataset.corner);
    drag={index,id:e.pointerId,x:e.clientX,y:e.clientY,from:points[index],scale:svg.getScreenCTM().inverse().a};
    svg.setPointerCapture(e.pointerId);
    handle.parentNode.classList.add('moving');
    e.preventDefault();
  };
  svg.onpointermove=move;
  svg.onpointerup=svg.onlostpointercapture=svg.onpointercancel=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    if(e.type==='pointerup')move(e);
    else change(drag.index,...drag.from);
    controls[drag.index].parentNode.classList.remove('moving');
    drag=null;
  };
  svg.onkeydown=e=>{
    const v={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!v||!e.target.hasAttribute('data-corner'))return;
    e.preventDefault();
    const i=+e.target.dataset.corner,step=e.shiftKey?10:1;
    change(i,points[i][0]+step*v[0],points[i][1]+step*v[1]);
  };
  const observer=new ResizeObserver(paint);
  observer.observe(svg);paint();
  return {
    value(){validateCorners(points,w,h);return structuredClone(points)},
    reset(){points.splice(0,4,...structuredClone(defaults));paint()},
    destroy(){observer.disconnect();drag=null}
  };
}
