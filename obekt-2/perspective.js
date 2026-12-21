// Coordinates in the same space as a canvas: pixel (i,j) has its centre
// at (i+.5,j+.5), so a full image ends at [width,height].
const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const length = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const clamp = (x,hi) => Math.max(0,Math.min(x,hi));
const area = p => (cross(p[0],p[1],p[2])+cross(p[0],p[2],p[3]))/2;
const validImage = img => img && Number.isInteger(img.width) && Number.isInteger(img.height)
  && img.width>0 && img.height>0 && img.width<=1600 && img.height<=1600
  && img.data?.length===4*img.width*img.height;

export function validateCorners(points,width,height) {
  if (!Array.isArray(points) || points.length!==4 || ![0,1,2,3].every(i=>
    Array.isArray(points[i]) && points[i].length===2 &&
    Number.isFinite(points[i][0]) && Number.isFinite(points[i][1]))) {
    throw Error('Укажите четыре угла листа.');
  }
  if (!(Number.isFinite(width) && Number.isFinite(height) && width>0 && height>0)
    || points.some(([x,y])=>x<0 || y<0 || x>width || y>height)) {
    throw Error('Все углы должны находиться внутри фотографии.');
  }
  for (let i=0;i<4;i++) {
    const a=points[i], b=points[(i+1)%4], c=points[(i+2)%4];
    if (length(a,b)<Math.max(10,Math.min(width,height)*.02)) {
      throw Error('Углы слишком близки. Раздвиньте их по краям листа.');
    }
    if (cross(a,b,c)<.1*length(a,b)*length(b,c)) {
      throw Error('Расставьте углы по часовой стрелке, без перегибов и пересечений.');
    }
  }
  if (area(points)<Math.max(100,width*height*.002)) throw Error('Область листа слишком мала.');
}

// Exact projective map from the unit square into the measured quadrilateral.
// Inverse sampling gives each destination pixel a source, without holes.
export function rectify(imageData,points) {
  if (!validImage(imageData)) throw Error('Нужно фото до 1600 пикселей по длинной стороне.');
  const {data:src,width:w,height:h}=imageData;
  validateCorners(points,w,h);
  const [a,b,c,d]=points;
  const rw=(length(a,b)+length(c,d))/2, rh=(length(a,d)+length(b,c))/2;
  const scale=Math.min(1,1600/Math.max(rw,rh));
  const width=Math.round(rw*scale),height=Math.round(rh*scale);
  const data=new Uint8ClampedArray(width*height*4);
  const dx=b[0]-c[0], dy=b[1]-c[1], ex=d[0]-c[0], ey=d[1]-c[1];
  const sx=a[0]-b[0]+c[0]-d[0], sy=a[1]-b[1]+c[1]-d[1], det=dx*ey-dy*ex;
  const g=(sx*ey-sy*ex)/det, k=(dx*sy-dy*sx)/det;
  const ax=(1+g)*b[0]-a[0], ay=(1+g)*b[1]-a[1];
  const bx=(1+k)*d[0]-a[0], by=(1+k)*d[1]-a[1];
  for (let y=0,p=0;y<height;y++) {
    const v=(y+.5)/height, x0=bx*v+a[0], y0=by*v+a[1], z0=1+k*v;
    for (let x=0;x<width;x++,p+=4) {
      const u=(x+.5)/width, z=1/(z0+g*u);
      const X=clamp((ax*u+x0)*z-.5,w-1), Y=clamp((ay*u+y0)*z-.5,h-1);
      const i=Math.floor(X), j=Math.floor(Y), fx=X-i, fy=Y-j;
      const tl=4*(j*w+i), tr=i<w-1?tl+4:tl, bl=j<h-1?tl+4*w:tl, br=bl+tr-tl;
      const w0=(1-fx)*(1-fy), w1=fx*(1-fy), w2=(1-fx)*fy, w3=fx*fy;
      for (let ch=0;ch<4;ch++) {
        data[p+ch]=src[tl+ch]*w0+src[tr+ch]*w1+src[bl+ch]*w2+src[br+ch]*w3;
      }
    }
  }
  return {width,height,data};
}

function percentile(hist,target) {
  let i=0;
  while (i<255 && (target-=hist[i])>0) i++;
  return i;
}

// Fit a quadrilateral to the convex hull of scanline endpoints. Small
// staircase edges disappear first. Later we refit to the actual pixel edges.
function approximate(points) {
  points.sort((a,b)=>a[0]-b[0] || a[1]-b[1]);
  function half(seq) {
    const result=[];
    for (const p of seq) {
      while (result.length>=2 && cross(result.at(-2),result.at(-1),p)<=0) result.pop();
      result.push(p);
    }
    return result.slice(0,-1);
  }
  const poly=half(points).concat(half(points.reverse()));
  while (poly.length>4) {
    let min=Infinity,at=0;
    for (let i=0;i<poly.length;i++) {
      const a=poly.at(i-1),b=poly[i],c=poly[(i+1)%poly.length];
      const cost=cross(a,b,c)/length(a,c);
      if (cost<min) {min=cost;at=i;}
    }
    poly.splice(at,1);
  }
  if (poly.length!==4) return null;
  let order, best=-Infinity;
  for (let i=0;i<4;i++) {
    const q=poly.slice(i).concat(poly.slice(0,i));
    const score=q.reduce((s,p,j)=>{
      const r=q[(j+1)%4];
      return s+(j<2?1:-1)*(r[j%2]-p[j%2])/length(p,r);
    },0);
    if (score>best) {best=score;order=q;}
  }
  return order;
}

// Use the measured boundary rather than a single extreme pixel at a corner.
// Fit in the direction along which the line is least steep, discard outliers.
function fit(a,b,samples) {
  const major=Math.abs(b[0]-a[0])>=Math.abs(b[1]-a[1])?0:1, minor=1-major;
  const extent=b[major]-a[major];
  let m=(b[minor]-a[minor])/extent, k=a[minor]-m*a[major];
  for (const tolerance of [Math.max(4,Math.abs(extent)*.014),1.6]) {
    let xx=0,xy=0,x=0,y=0,n=0;
    for (const p of samples) {
      const u=p[major],v=p[minor],t=(u-a[major])/extent;
      if (t<.04 || t>.96 || Math.abs(v-m*u-k)>tolerance) continue;
      x+=u;y+=v;xx+=u*u;xy+=u*v;n++;
    }
    if (n<Math.abs(extent)*.68 || n*xx<=x*x) return null;
    m=(n*xy-x*y)/(n*xx-x*x);
    k=(y-m*x)/n;
  }
  return major?[1,-m,k]:[-m,1,k];
}

function refine(samples,size,gray,w,h,threshold) {
  const rough=approximate(samples);
  if (!rough || Math.abs(size-area(rough))>size*.085) return null;
  const lines=rough.map((a,i)=>fit(a,rough[(i+1)%4],samples));
  if (lines.some(l=>!l)) return null;
  const corners=lines.map(([a,b,c],i)=>{
    const [d,e,f]=lines.at(i-1), den=a*e-b*d;
    return [clamp((c*e-b*f)/den,w),clamp((a*f-c*d)/den,h)];
  });
  try { validateCorners(corners,w,h); } catch { return null; }
  if (Math.abs(size-area(corners))>size*.045) return null;
  const sample=(x,y)=>x>=0&&x<w&&y>=0&&y<h?gray[Math.floor(y)*w+Math.floor(x)]:NaN;
  const step=Math.max(2,Math.min(w,h)*.009);
  for (let i=0;i<4;i++) {
    const a=corners[i], b=corners[(i+1)%4];
    const dx=b[0]-a[0], dy=b[1]-a[1], scale=step/length(a,b);
    let good=0;
    for (let j=1;j<=60;j++) {
      const x=a[0]+dx*j/61, y=a[1]+dy*j/61;
      const inside=sample(x-dy*scale,y+dx*scale), outside=sample(x+dy*scale,y-dx*scale);
      if (inside>threshold && outside<threshold && inside-outside>45) good++;
    }
    if (good<46) return null;
  }
  return corners;
}

export function detectSheet(imageData) {
  if (!validImage(imageData)) return null;
  const {width:w,height:h,data}=imageData;
  if (Math.min(w,h)<40) return null;
  const size=w*h, gray=new Uint8Array(size);
  const all=new Uint32Array(256), border=new Uint32Array(256);
  const margin=Math.max(1,Math.floor(Math.min(w,h)*.025));
  let count=0;
  for (let y=0,i=0;y<h;y++) for (let x=0;x<w;x++,i++) {
    const p=i*4;
    const value=(77*data[p]+150*data[p+1]+29*data[p+2])>>>8;
    const v=255-Math.round((255-value)*data[p+3]/255);
    gray[i]=v;all[v]++;
    if (x<margin || y<margin || x>=w-margin || y>=h-margin) {border[v]++;count++;}
  }
  const surface=percentile(border,count*.7), white=percentile(all,size*.94);
  if (white<175 || surface>160 || white-surface<60) return null;
  const threshold=(surface+white)/2;
  const mask=new Uint8Array(size), queue=new Int32Array(size);
  // Majority filter removes isolated reflections, dust and single-pixel gaps.
  for (let y=1;y<h-1;y++) for (let x=1;x<w-1;x++) {
    const i=y*w+x;
    mask[i]=(gray[i]>threshold)+(gray[i-1]>threshold)+(gray[i+1]>threshold)+
      (gray[i-w]>threshold)+(gray[i+w]>threshold)>=3?1:0;
  }
  // Flood the dark surround from the frame, then treat the entire paper,
  // including walls and labels enclosed inside it, as one component.
  function flood(start,exterior) {
    let end=1;
    queue[0]=start;mask[start]=2;
    function visit(i) {
      if (mask[i]===2 || (exterior && mask[i])) return;
      mask[i]=2;queue[end++]=i;
    }
    for (let j=0;j<end;j++) {
      const i=queue[j], x=i%w;
      if (x>0) visit(i-1);
      if (x+1<w) visit(i+1);
      if (i>=w) visit(i-w);
      if (i<size-w) visit(i+w);
    }
    return end;
  }
  flood(0,true);
  let found=null;
  for (let i=0;i<size;i++) {
    if (mask[i]===2) continue;
    const n=flood(i,false);
    if (n<size*.11) continue;
    const left=new Int32Array(h).fill(w),right=new Int32Array(h).fill(-1);
    const top=new Int32Array(w).fill(h),bottom=new Int32Array(w).fill(-1);
    let bright=0;
    for (let j=0;j<n;j++) {
      const p=queue[j], x=p%w, y=(p/w)|0;
      if (gray[p]>threshold) bright++;
      left[y]=Math.min(left[y],x);right[y]=Math.max(right[y],x);
      top[x]=Math.min(top[x],y);bottom[x]=Math.max(bottom[x],y);
    }
    if (bright<n*.55) continue;
    const samples=[];
    for (let y=0;y<h;y++) if (right[y]>=0) samples.push([left[y],y+.5],[right[y]+1,y+.5]);
    for (let x=0;x<w;x++) if (bottom[x]>=0) samples.push([x+.5,top[x]],[x+.5,bottom[x]+1]);
    const corners=refine(samples,n,gray,w,h,threshold);
    if (!corners) continue;
    if (found) return null; // Two convincing sheets: ask for manual corners.
    found=corners;
  }
  return found;
}
