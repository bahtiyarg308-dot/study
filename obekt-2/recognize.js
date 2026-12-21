// Axis-aligned ink on light paper. Work in source pixels throughout. The
// returned rectangles run between wall centrelines, not the clear spans.
const H = 1, V = 2, VISITED = 4;

function inkMask(data, size) {
  const mask = new Uint8Array(size);
  const histogram = new Uint32Array(256);
  for (let i=0, p=0; i<size; i++, p+=4) {
    const gray = (77*data[p] + 150*data[p+1] + 29*data[p+2]) >>> 8;
    // Transparent pixels (for example a PNG export) are paper.
    const value = 255 - Math.round((255-gray)*data[p+3]/255);
    mask[i] = value;
    histogram[value]++;
  }
  let paper=0, cumulative=0;
  while (paper<255 && (cumulative+=histogram[paper]) < size*.65) paper++;
  if (paper < 155) return null;
  const threshold = Math.min(174, Math.round(paper*.68));
  let ink=0;
  for (let i=0; i<size; i++) {
    mask[i] = mask[i] < threshold ? 1 : 0;
    ink += mask[i];
  }
  return ink > size*.40 || ink < 48 ? null : mask;
}

// Keep long runs in one direction, bridge short collinear breaks only when
// adjoining ink supports them, then require parallel runs for thickness.
function trace(ink, lines, count, length, stride, step, bit, span, thick, gap) {
  for (let line=0; line<count; line++) {
    const base=line*step;
    let start=0, prevEnd=-gap-1, prevLength=0;
    while (start<length) {
      if (!ink[base+start*stride]) {start++;continue;}
      let end=start+1;
      while (end<length && (ink[base+end*stride] ||
        (end+1<length && ink[base+(end+1)*stride]))) end++;
      const lengthHere=end-start;
      if (lengthHere>=thick*2) {
        const missing=start-prevEnd;
        const bridge=missing<=gap && missing<=(lengthHere+prevLength)*.52 &&
          Math.max(lengthHere,prevLength)>=span;
        if (bridge || lengthHere>=span) {
          for (let j=bridge?prevEnd-prevLength:start; j<end; j++) lines[base+j*stride]|=bit;
        }
        prevEnd=end;
        prevLength=lengthHere;
      }
      start=end;
    }
  }
  for (let col=0;col<length;col++) {
    const offset=col*stride;
    for (let j=0;j<count;) {
      if (!(lines[offset+j*step]&bit)) {j++; continue;}
      const begin=j;
      while (j<count && lines[offset+j*step]&bit) j++;
      if (j-begin<thick) for(let k=begin;k<j;k++) lines[offset+k*step]&=~bit;
    }
  }
}

// Extract empty connected regions. Anything connected to a page edge is
// exterior, even if it is surrounded by a wall on three sides.
function interiors(lines,width,height,minSize) {
  const queue=new Int32Array(lines.length), boxes=[];
  for (let first=0; first<lines.length; first++) {
    if (lines[first]) continue;
    let left=width, right=-1, top=height, bottom=-1, end=1;
    queue[0]=first;
    lines[first]=VISITED;
    for (let j=0;j<end;j++) {
      const p=queue[j], x=p%width, y=(p/width)|0;
      left=Math.min(x,left);right=Math.max(x,right);
      top=Math.min(y,top);bottom=Math.max(y,bottom);
      if (x && !lines[p-1]) {lines[p-1]=VISITED;queue[end++]=p-1;}
      if (x+1<width && !lines[p+1]) {lines[p+1]=VISITED;queue[end++]=p+1;}
      if (y && !lines[p-width]) {lines[p-width]=VISITED;queue[end++]=p-width;}
      if (y+1<height && !lines[p+width]) {lines[p+width]=VISITED;queue[end++]=p+width;}
    }
    if (!left || !top || right===width-1 || bottom===height-1) continue;
    const w=right-left+1, h=bottom-top+1;
    if (Math.min(w,h)<minSize || Math.max(w,h)>7*Math.min(w,h) ||
        end<w*h*.86 || end<lines.length*.0025) continue;
    boxes.push({left,right,top,bottom});
  }
  return boxes;
}

const median = values => values.sort((a,b)=>a-b)[values.length>>1];

// Recheck every side against the ORIGINAL bitmap, not the gap-filled mask.
// In particular, a missing wall must not turn into a plausible rectangle.
function wall(ink, lines, width, height, vertical, edge, from, to, dir, thick, maxThick) {
  const bit=vertical?V:H, step=vertical?1:width, stride=vertical?width:1;
  const limit=vertical?width:height, span=to-from+1;
  const centres=[], widths=[];
  let longest=0, gap=0;
  for (let pos=from;pos<=to;pos++) {
    const base=pos*stride;
    let a=edge+dir;
    // Reprojection can move an edge by a few pixels along the same wall.
    // Start from the actual inner face, not the most distant bounding pixel.
    for (let n=0;n<4 && (lines[base+(a-dir)*step]&bit);n++) a-=dir;
    let b=a;
    while (b>=0 && b<limit && (lines[base+b*step]&bit) && Math.abs(b-a)<=maxThick) b+=dir;
    const size=Math.abs(b-a);
    let dark=0;
    if (size>=thick && size<=maxThick) {
      for (let u=a;u!==b;u+=dir) dark+=ink[base+u*step];
    }
    if (dark>=thick && dark>=size*.68) {
      centres.push((a+b+1-dir)/2);
      widths.push(size);
      gap=0;
    } else longest=Math.max(longest,++gap);
  }
  if (centres.length<span*.66 || longest>span*.33) return null;
  const axis=median(centres), thickness=median(widths);
  if (centres.filter(c=>Math.abs(c-axis)<=Math.max(2,thickness*.2)).length<span*.59) return null;
  return {axis,thickness,support:centres.length};
}

// A long internal partition with an unclosed opening is not a single room.
function clearInside(box,ink,lines,width) {
  const {left,right,top,bottom}=box;
  const w=right-left+1,h=bottom-top+1;
  const rim=Math.min(4,Math.floor(Math.min(w,h)*.1));
  let dark=0;
  const columns=new Uint16Array(w);
  for (let y=top;y<=bottom;y++) {
    let row=0;
    for (let x=left;x<=right;x++) {
      const p=y*width+x;
      dark+=ink[p];
      if (y>=top+rim && y<=bottom-rim && lines[p]&H) row++;
      if (x>=left+rim && x<=right-rim && lines[p]&V) columns[x-left]++;
    }
    if (row>w*.46) return false;
  }
  return dark<w*h*.26 && !columns.some(count=>count>h*.46);
}

// Only reconcile opposite faces of the same, visibly overlapping wall. Never
// pull unrelated, nearly aligned room corners onto a common layout grid.
function join(rooms,lo,hi,along,end) {
  // A T-junction can have more than two readings of one wall. Choose the
  // longest measured run for the whole group, so all three ends agree.
  const links=new Map();
  function common(edge) {
    while (links.has(edge)) edge=links.get(edge);
    return edge;
  }
  for (const a of rooms) for (const b of rooms) {
    if (a===b) continue;
    const overlap=Math.min(a[end].axis,b[end].axis)-Math.max(a[along].axis,b[along].axis);
    const first=a[hi],second=b[lo];
    const tolerance=Math.min(2,Math.min(first.thickness,second.thickness)*.25);
    if (overlap>=Math.max(first.thickness,second.thickness) && Math.abs(first.axis-second.axis)<=tolerance) {
      const p=common(first),q=common(second);
      if (p===q) continue;
      if (p.support>=q.support) links.set(q,p);
      else links.set(p,q);
    }
  }
  for (const room of rooms) {
    room[lo]=common(room[lo]);
    room[hi]=common(room[hi]);
  }
}

export function recognize(imageData) {
  const {data,width,height}=imageData||{};
  if (!Number.isInteger(width) || !Number.isInteger(height) ||
      width<32 || height<32 || width>1600 || height>1600 || data?.length!==4*width*height) return [];
  const ink=inkMask(data,width*height);
  if (!ink) return [];
  const lines=new Uint8Array(ink.length);
  const scale=Math.min(width,height);
  const thick=Math.max(2, Math.round(scale*.0025));
  const span=Math.max(7, Math.round(scale*.026));
  const gap=Math.round(scale*.115);
  trace(ink,lines,height,width,1,width,H,span,thick,gap);
  trace(ink,lines,width,height,width,1,V,span,thick,gap);
  const rooms=[];
  for (const box of interiors(lines,width,height,Math.max(12,Math.round(scale*.055)))) {
    if (!clearInside(box,ink,lines,width)) continue;
    const {left,right,top,bottom}=box;
    const maxThick=Math.ceil(Math.min(right-left+1,bottom-top+1)*.38);
    const edge=(vertical,at,dir)=>wall(ink,lines,width,height,vertical,at,
      vertical?top:left,vertical?bottom:right,dir,thick,maxThick);
    const l=edge(true,left,-1),r=edge(true,right,1),t=edge(false,top,-1),b=edge(false,bottom,1);
    if (l&&r&&t&&b) rooms.push({l,r,t,b});
  }
  join(rooms,'l','r','t','b');
  join(rooms,'t','b','l','r');
  return rooms.map(({l,r,t,b})=>({x:l.axis,y:t.axis,w:r.axis-l.axis,h:b.axis-t.axis}))
    .sort((a,b)=>a.y-b.y || a.x-b.x);
}
