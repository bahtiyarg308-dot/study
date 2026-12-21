const limit=(n,min,max)=>Math.min(max,Math.max(min,n));
const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

// Ear clipping for simple concave contours; keep original winding for wall visibility.
function floorFaces(points,extent) {
  const idx=points.map((_,i)=>i), out=[];
  const area=points.reduce((s,[x,y],i)=>{
    const [u,v]=points[(i+1)%points.length];return s+x*v-y*u;
  },0);
  if(area<0)idx.reverse();
  const eps=extent*extent*1e-12;
  while(idx.length>3) {
    let found=false;
    for(let i=0;i<idx.length;i++){
      const n=idx.length, ia=idx[(i+n-1)%n],ib=idx[i],ic=idx[(i+1)%n];
      const a=points[ia],b=points[ib],c=points[ic],area=turn(a,b,c);
      if(Math.abs(area)<=eps&&(b[0]-a[0])*(b[0]-c[0])+(b[1]-a[1])*(b[1]-c[1])<=eps) {
        idx.splice(i,1);found=true;break;
      }
      if(area<=eps)continue;
      if(idx.some(j=>j!==ia&&j!==ib&&j!==ic&&turn(a,b,points[j])>=-eps&&
        turn(b,c,points[j])>=-eps&&turn(c,a,points[j])>=-eps))continue;
      out.push(...a,...b,...c);idx.splice(i,1);found=true;break;
    }
    if(!found)return [];
  }
  out.push(...points[idx[0]],...points[idx[1]],...points[idx[2]]);
  return out;
}

export function createRoomMesh({pts,walls},height) {
  if(!(height>0)||pts.length<3)return null;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const [x,y] of pts){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)}
  const cx=(left+right)/2,cy=(top+bottom)/2,extent=Math.hypot(right-left,bottom-top);
  const local=(x,y,z)=>[x-cx,y-cy,z-height/2];
  const p=pts.map(([x,y])=>local(x,y,0));
  const order=Math.sign(p.reduce((s,a,i)=>s+a[0]*p[(i+1)%p.length][1]-a[1]*p[(i+1)%p.length][0],0));
  const floor=floorFaces(p,extent);
  if(!order||!floor.length)return null;
  const positions=floor.slice(),surfaces=[{id:'floor',first:0,count:floor.length/3,color:[.76,.77,.75]}];
  for(let i=0;i<walls.length;i++){
    const {a,b,len,holes}=walls[i],dx=b[0]-a[0],dy=b[1]-a[1],first=positions.length/3;
    const opening=holes.map(({x,y,w,h})=>[limit(x,0,len),limit(x+w,0,len),limit(y,0,height),limit(y+h,0,height)]);
    const xEdges=[...new Set([0,len,...opening.flatMap(o=>o.slice(0,2))])].sort((a,b)=>a-b);
    const at=(u,z)=>local(a[0]+dx*u/len,a[1]+dy*u/len,z);
    function quad(x0,x1,z0,z1){
      if(z1<=z0||x1<=x0)return;
      const a=at(x0,z0),b=at(x1,z0),c=at(x1,z1),d=at(x0,z1);
      positions.push(...a,...b,...c,...a,...c,...d);
    }
    for(let k=1;k<xEdges.length;k++){
      const lo=xEdges[k-1],hi=xEdges[k],mid=(lo+hi)/2;
      const gaps=opening.filter(o=>o[0]<mid&&mid<o[1]).sort((a,b)=>a[2]-b[2]);
      let z=0;
      for(const gap of gaps){quad(lo,hi,z,gap[2]);z=Math.max(z,gap[3])}
      quad(lo,hi,z,height);
    }
    const tone=Math.abs(dx+.48*dy)/Math.hypot(dx,dy);
    surfaces.push({id:'wall'+i,dx,dy,first,count:positions.length/3-first,
      color:[.87-.09*tone,.90-.09*tone,.94-.08*tone]});
  }
  return {positions:new Float32Array(positions),surfaces,order,extent,height,cx,cy,width:right-left,depth:bottom-top};
}

// The quantities and selectable wall faces always come from geometry(). The
// extra cut faces below only give thickness to the model shown on screen.
function finishMesh(mesh,g) {
  const {height:h,extent,order,surfaces,cx,cy}=mesh;
  const vertices=Array.from(mesh.positions);
  const slices=[];
  const thickness=Math.min(.095,extent*.035,h*.075);
  const edgeData=new Float32Array(8*4);
  for(let i=0;i<g.walls.length;i++){
    const {a,b,len,holes}=g.walls[i],wall=surfaces[i+1];
    const ux=wall.dx/len,uy=wall.dy/len;
    wall.frame=[a[0]-cx,a[1]-cy,ux,uy];
    wall.light=.925+order*(ux*.066-uy*.07);
    wall.apertures=new Float32Array(16);
    wall.shadedHoles=Math.min(holes.length,4);
    for(let j=0;j<wall.shadedHoles;j++){
      const {x,y,w,h:rise}=holes[j];
      wall.apertures.set([x,y,x+w,y+rise],4*j);
    }
    if(i<8)edgeData.set([a[0]-cx,a[1]-cy,b[0]-cx,b[1]-cy],i*4);
    const at=(u,z,out=0)=>[a[0]-cx+ux*u+order*uy*out,a[1]-cy+uy*u-order*ux*out,z-h/2];
    function strip(A,B,C,D,tone,side='wall'){
      const id=side==='slab'?'floor':wall.id;
      slices.push({id,dx:wall.dx,dy:wall.dy,first:vertices.length/3,count:6,tone,side});
      vertices.push(...A,...B,...C,...A,...C,...D);
    }
    const d=thickness;
    strip(at(0,0),at(len,0),at(len,-d),at(0,-d),.62+.1*uy,'slab');
    // Keep the open doorway visible in plan view.
    let start=0;
    const cap=(lo,hi,horizontal=false)=>{
      if(hi<=lo)return;
      strip(at(lo,h),at(hi,h),at(hi,h,d),at(lo,h,d),.72,horizontal?'plan':'cap');
    };
    // Close the outside corner only where two visible walls meet.
    const prev=surfaces[1+(i+g.walls.length-1)%g.walls.length];
    const pl=Math.hypot(prev.dx,prev.dy);
    const px=prev.dx/pl,py=prev.dy/pl;
    if(order*(px*uy-py*ux)>0){
      const m=d/Math.max(.5,1+px*ux+py*uy);
      const [x,y,z]=at(0,h);
      strip([x,y,z],[x+order*py*d,y-order*px*d,z],
        [x+order*(py+uy)*m,y-order*(px+ux)*m,z],at(0,h,d),.72,'joint');
      slices.at(-1).prev=prev;
    }
    cap(0,len);
    for(const o of holes.filter(o=>o.y===0).sort((a,b)=>a.x-b.x)){
      cap(start,o.x,true);start=o.x+o.w;
    }
    cap(start,len,true);
    for(const end of [0,len]){
      strip(at(end,0),at(end,h),at(end,h,d),at(end,0,d),.65);
    }
    for(const {x,y,w,h:rise} of holes){
      for(const u of [x,x+w]){
        strip(at(u,y),at(u,y+rise),at(u,y+rise,d),at(u,y,d),.64);
      }
      strip(at(x,y+rise),at(x+w,y+rise),at(x+w,y+rise,d),at(x,y+rise,d),.56);
      strip(at(x,y),at(x+w,y),at(x+w,y,d),at(x,y,d),.84);
    }
  }
  return {...mesh,positions:new Float32Array(vertices),slices,edgeData};
}

const VERTEX=`
attribute vec3 a;
uniform vec3 x,y,z;
uniform float lens;
varying vec3 point;
void main(){
  point=a;
  float depth=dot(a,z);
  gl_Position=vec4(dot(a,x),dot(a,y),depth,1.+lens*depth);
}`;

const PIXEL=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 point;
uniform vec4 edges[8],frame,apertures[4];
uniform vec3 extent;  // wall length, wall height, pixel footprint in metres
// y packs selection (1) and translucent pass (2). Keep within WebGL 1's
// minimum fragment uniform budget even on mobile GPUs.
uniform vec4 finish;
uniform int edgeCount;

float seed(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise2(vec2 uv) {
  vec2 i=floor(uv), f=fract(uv);
  f=f*f*(3.-2.*f);
  return mix(mix(seed(i),seed(i+vec2(1.,0.)),f.x),
             mix(seed(i+vec2(0.,1.)),seed(i+1.),f.x),f.y);
}
float edgeDistance(vec2 p,vec4 seg) {
  vec2 ab=seg.zw-seg.xy;
  vec2 ap=p-seg.xy;
  return length(ap-ab*clamp(dot(ab,ap)/max(.000001,dot(ab,ab)),0.,1.));
}
float seam(vec2 uv,vec2 repeatSize,float gap){
  vec2 cell=(.5-abs(fract(uv)-.5))*repeatSize;
  return 1.-smoothstep(gap*.4,gap*.6+extent.z*.95,min(cell.x,cell.y));
}

vec3 ceramic(vec2 p) {
  vec2 uv=p/.60;
  float tone=(seed(floor(uv))-.5)*.064+(noise2(p*8.)-.5)*.037;
  vec3 tile=vec3(.896,.859,.79)+tone;
  return mix(tile,vec3(.55,.53,.49),seam(uv,vec2(.6),.007));
}
vec3 oak(vec2 p) {
  vec2 size=vec2(.19,1.25);
  vec2 uv=p/size;
  uv.y+=seed(vec2(floor(uv.x),5.));
  float slat=seed(floor(uv));
  float grain=uv.x+slat+.21*noise2(p*vec2(9.,2.))+.11*sin(p.y*6.+slat);
  float flecks=noise2(vec2(grain*18.,uv.y*9.));
  float tone=(slat-.5)*.135+(flecks-.5)*.087+.015*sin(grain*153.);
  vec3 board=vec3(.835,.682,.487)+tone;
  return mix(board,vec3(.46,.34,.22),seam(uv,size,.003));
}

void main() {
  vec3 accent=vec3(.085,.405,.306);
  bool ghost=finish.y>1.5;
  float selection=mod(finish.y,2.);
  if(finish.x<0.) {
    vec3 cut=vec3(1.,.992,.938)*finish.z;
    gl_FragColor=vec4(mix(cut,accent,selection*.55),ghost ? .24 : 1.);
    return;
  }
  bool horizontal=finish.w>.5;
  vec2 p;
  float distanceToEdge;
  float light=finish.z;
  if(horizontal) {
    p=point.xy-frame.xy;
    distanceToEdge=1.e4;
    for(int i=0;i<8;i++){
      if(i>=edgeCount)break;
      distanceToEdge=min(distanceToEdge,edgeDistance(point.xy,edges[i]));
    }
    light*=.96+.06*smoothstep(-1.,1.,point.y-point.x*.4);
    light*=1.-.20*exp(-distanceToEdge*12.);
  }else{
    p=vec2(dot(point.xy-frame.xy,frame.zw),point.z+extent.y*.5);
    float corner=min(p.x,extent.x-p.x);
    distanceToEdge=min(corner,min(p.y,extent.y-p.y));
    light*=.94+.08*(p.y/extent.y);
    light*=(1.-.125*exp(-corner*8.))*(1.-.12*exp(-p.y*11.));
    for(int i=0;i<4;i++){
      if(float(i)>=-finish.w)break;
      vec4 box=apertures[i];
      float recess=length(max(max(box.xy-p,p-box.zw),vec2(0.)));
      distanceToEdge=min(distanceToEdge,recess);
      light*=1.-.13*exp(-recess*42.);
    }
  }
  vec3 base=finish.x>1.5 ? oak(p) : finish.x>.5 ? ceramic(p)
                      : vec3(.982,.965,.919)+.016*(noise2(p*5.)-.5);
  base+=.024*(seed(floor(p*152.))-.5);
  base*=light;
  float outline=1.-smoothstep(0.,extent.z*1.1,distanceToEdge);
  base*=1.-outline*.30;
  if(ghost) {
    float rim=1.-smoothstep(extent.z*.68,extent.z*2.15,distanceToEdge);
    vec3 contour=mix(vec3(.24,.30,.27),accent,selection);
    vec3 surface=mix(base,accent,.07+.27*selection);
    gl_FragColor=vec4(mix(surface,contour,rim),mix(.13+.09*selection,.72+.22*selection,rim));
    return;
  }
  if (selection>.5) {
    float border=1.-smoothstep(extent.z*1.4,extent.z*2.7,distanceToEdge);
    base=mix(base,accent,.127+.84*border);
  }
  gl_FragColor=vec4(base,1.);
}`;
let viewport,ctx,program,vertex,xAxis,yAxis,zAxis,aPos,roomState;
let frame,finish,extentParam,lens,edges,edgeCount,apertures;
function shader(type,source){
  const shader=ctx.createShader(type);
  ctx.shaderSource(shader,source);ctx.compileShader(shader);
  if(!ctx.getShaderParameter(shader,ctx.COMPILE_STATUS))throw Error('3D shader failed: '+ctx.getShaderInfoLog(shader));
  return shader;
}
function setup(gl){
  ctx=gl;ctx.clearColor(0,0,0,0);ctx.enable(ctx.DEPTH_TEST);
  program=ctx.createProgram();
  const vs=shader(ctx.VERTEX_SHADER,VERTEX),fs=shader(ctx.FRAGMENT_SHADER,PIXEL);
  ctx.attachShader(program,vs);ctx.attachShader(program,fs);ctx.linkProgram(program);
  ctx.deleteShader(vs);ctx.deleteShader(fs);
  if(!ctx.getProgramParameter(program,ctx.LINK_STATUS))throw Error('3D program failed: '+ctx.getProgramInfoLog(program));
  ctx.useProgram(program);
  vertex=ctx.createBuffer();ctx.bindBuffer(ctx.ARRAY_BUFFER,vertex);
  aPos=ctx.getAttribLocation(program,'a');
  xAxis=ctx.getUniformLocation(program,'x');yAxis=ctx.getUniformLocation(program,'y');
  zAxis=ctx.getUniformLocation(program,'z');
  frame=ctx.getUniformLocation(program,'frame');
  finish=ctx.getUniformLocation(program,'finish');
  extentParam=ctx.getUniformLocation(program,'extent');
  lens=ctx.getUniformLocation(program,'lens');
  edges=ctx.getUniformLocation(program,'edges[0]');
  apertures=ctx.getUniformLocation(program,'apertures[0]');
  edgeCount=ctx.getUniformLocation(program,'edgeCount');
  ctx.enableVertexAttribArray(aPos);ctx.vertexAttribPointer(aPos,3,ctx.FLOAT,false,0,0);
}

export const initialOrbit=()=>({yaw:-.70,pitch:.62});
export function moveOrbit(camera,dx,dy){
  return {yaw:(camera?.yaw??0)+dx*.012,pitch:limit((camera?.pitch??.62)+dy*.009,.18,1.43),
    allWalls:!!camera?.allWalls};
}
function basis(mesh,camera,zoom) {
  const top=!!camera?.top;
  const yaw=top?0:Number.isFinite(camera?.yaw)?camera.yaw:-.70;
  const pitch=top?Math.PI/2:limit(Number.isFinite(camera?.pitch)?camera.pitch:.62,.18,1.43);
  const cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);
  const pixels=(top?Math.min(415/mesh.width,350/mesh.depth):
    Math.min(415/mesh.extent,350/(mesh.extent*sp+mesh.height*cp)))*zoom;
  const x=pixels/230,y=pixels/200,z=1/Math.hypot(mesh.extent,mesh.height);
  return {x:[cy*x,-sy*x,0],y:[-sy*sp*y,-cy*sp*y,cp*y],z:[-sy*cp*z,-cy*cp*z,-sp*z],cy,sy,top,pixels,lens:top?0:.16,allWalls:!!camera?.allWalls};
}
function project(view,v){
  const depth=dot(view.z,v),w=1+depth*view.lens;
  return [dot(view.x,v)/w,dot(view.y,v)/w,depth/w];
}
export function projectVolume(x,y,z){
  if(!roomState?.view||!viewport?.isConnected||viewport.hidden)return null;
  const {mesh,view}=roomState;
  const [u,v]=project(view,[x-mesh.cx,y-mesh.cy,z-mesh.height/2]);
  return [(1+u)*50,(1-v)*50];
}
// Picking uses only the opaque pass. Front outlines remain visible in the
// transparent mode, but a tap reaches the measured floor or wall behind.
function opaque(mesh,view,surface){
  if(view.top)return surface.side==='plan'||surface.side==='joint'||surface.id==='floor'&&!surface.side;
  if(surface.side==='plan')return false;
  if(view.allWalls)return true;
  if(surface.prev&&!opaque(mesh,view,surface.prev))return false;
  return surface.id==='floor'||mesh.order*(surface.dx*view.cy-surface.dy*view.sy)>1e-7;
}
export function updateRoomVolume(camera,zoom,selected,materials){
  if(!roomState||!viewport?.isConnected||!ctx||ctx.isContextLost())return false;
  const {mesh}=roomState, view=basis(mesh,camera,zoom);
  roomState.view=view;
  viewport.dataset.allWalls=String(view.allWalls);
  if(materials)roomState.materials=materials;
  ctx.viewport(0,0,viewport.width,viewport.height);
  ctx.clear(ctx.COLOR_BUFFER_BIT|ctx.DEPTH_BUFFER_BIT);
  ctx.uniform3fv(xAxis,view.x);ctx.uniform3fv(yAxis,view.y);ctx.uniform3fv(zAxis,view.z);
  ctx.uniform1f(lens,view.lens);
  ctx.uniform4fv(edges,mesh.edgeData);
  ctx.uniform1i(edgeCount,Math.min(mesh.surfaces.length-1,8));
  function draw(face,ghost=false){
    const floor=face.id==='floor';
    const chosen=face.id===selected||selected==='walls'&&!floor;
    const flags=Number(chosen)+(ghost?2:0);
    if(face.side){
      ctx.uniform4f(finish,-1,flags,face.tone,0);
    }else{
      const material=roomState.materials?.[face.id]??(floor?'oak':'plaster');
      const code=material==='oak'?2:material==='tile'?1:0;
      ctx.uniform4f(finish,code,flags,face.light??1,floor?1:-face.shadedHoles);
      if(floor)ctx.uniform4f(frame,-mesh.width/2,-mesh.depth/2,1,0);
      else {
        ctx.uniform4fv(frame,face.frame);
        if(face.shadedHoles)ctx.uniform4fv(apertures,face.apertures);
      }
      ctx.uniform3f(extentParam,floor?mesh.width:Math.hypot(face.dx,face.dy),mesh.height,1/view.pixels);
    }
    ctx.drawArrays(ctx.TRIANGLES,face.first,face.count);
  }
  const translucent=[];
  for(const face of mesh.parts){
    if(opaque(mesh,view,face))draw(face);
    else if(!view.top&&face.side!=='plan')translucent.push(face);
  }
  if(translucent.length){
    // Keep the solid depth buffer intact. Composite over it and preserve the
    // canvas alpha for the parts of the silhouette above the background.
    ctx.enable(ctx.BLEND);
    ctx.blendFuncSeparate(ctx.SRC_ALPHA,ctx.ONE_MINUS_SRC_ALPHA,ctx.ONE,ctx.ONE_MINUS_SRC_ALPHA);
    ctx.depthMask(false);
    try {for(const face of translucent)draw(face,true)}
    finally {ctx.depthMask(true);ctx.disable(ctx.BLEND)}
  }
  return true;
}
export function mountRoomVolume(host,g,height,camera,zoom,selected,materials){
  const fallback=host?.querySelector('[data-volume-fallback]');
  if(!fallback)return false;
  const geometry=createRoomMesh(g,height);
  if(!geometry)return false;
  const mesh=finishMesh(geometry,g);
  mesh.parts=mesh.surfaces.concat(mesh.slices);
  try {
    if(!viewport){
      const canvas=document.createElement('canvas');
      canvas.width=920;canvas.height=800;canvas.dataset.roomVolume='';canvas.className='room-volume-view';
      canvas.setAttribute('role','img');
      canvas.setAttribute('aria-label','Разрез комнаты. Потяните для вращения, нажмите на стену для выбора.');
      const gl=canvas.getContext('webgl',{antialias:true});
      if(!gl)return false;
      setup(gl);viewport=canvas;
      canvas.addEventListener('webglcontextlost',event=>{
        event.preventDefault();
        const fallback=canvas.parentElement?.querySelector('[data-volume-fallback]');
        if(fallback)fallback.hidden=false;
        canvas.hidden=true;
      });
      canvas.addEventListener('webglcontextrestored',()=>{
        if(canvas!==viewport)return;
        viewport.remove();viewport=null;ctx=null;roomState=null;
      });
    }
    if(ctx.isContextLost())return false;
    host.append(viewport); viewport.hidden=false;
    ctx.bufferData(ctx.ARRAY_BUFFER,mesh.positions,ctx.STATIC_DRAW);
    roomState={mesh,view:null,materials};
    if(updateRoomVolume(camera,zoom,selected)){fallback.hidden=true;return true}
  } catch (error) { if(viewport)viewport.hidden=true; console.warn(error.message) }
  return false;
}
export function pickRoomVolume(element,x,y){
  if(element!==viewport||viewport.hidden||!roomState?.view)return '';
  const {mesh,view}=roomState,rect=viewport.getBoundingClientRect();
  const test=[2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height];
  if(test.some(n=>Math.abs(n)>1))return '';
  const p=mesh.positions;
  let id='',nearest=Infinity;
  for(const s of mesh.parts)if(opaque(mesh,view,s)){
    for(let i=s.first*3;i<(s.first+s.count)*3;i+=9){
      const tri=[i,i+3,i+6].map(j=>{
        const v=p.subarray(j,j+3);return project(view,v);
      });
      const [a,b,c]=tri,t=turn(a,b,c);
      if(Math.abs(t)<1e-10)continue;
      const u=turn(b,c,test)/t,v=turn(c,a,test)/t,w=1-u-v;
      if(Math.min(u,v,w)<-1e-6)continue;
      const depth=u*a[2]+v*b[2]+w*c[2];
      if(depth<nearest){nearest=depth;id=s.id}
    }
  }
  return id;
}
