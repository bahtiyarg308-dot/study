import {room,parse,clean} from './model.js';
export function describe(text){
  const s=text.toLowerCase().replace(/(\d),(\d)/g,'$1.$2');
  const factor=u=>u==='см'?100:u==='мм'?1000:1;
  const first=s.split(/двер|окн/)[0];
  const dims=first.match(/([\d.]+)\s*(мм|см|м)?\s*(?:на|[xх×*])\s*([\d.]+)\s*(мм|см|м)?/);
  const h=first.match(/высот[аы]?\s*(?:[:=])?\s*([\d.]+)\s*(мм|см|м)?/);
  const name=dims?text.slice(0,dims.index).trim().replace(/[,.:]$/,''):'';
  const r=room(name||'Комната',dims?parse(dims[1])/factor(dims[2]||dims[4]):null,dims?parse(dims[3])/factor(dims[4]||dims[2]):null,h?parse(h[1])/factor(h[2]):null);
  for(const [,type,w,height,unit] of s.matchAll(/(дверь|окно)\s*([\d.]+)\s*(?:на|[xх×*])\s*([\d.]+)\s*(мм|см|м)?/g)){
    r.openings.push({type:type==='окно'?'Окно':'Дверь',wall:null,w:clean(parse(w)/factor(unit)),h:clean(parse(height)/factor(unit)),x:0,y:0});
  }
  const sets=[];
  if(/крас/.test(s))sets.push('Подготовка и покраска');
  if(/ламинат/.test(s))sets.push('Ламинат');
  if(/обои/.test(s))sets.push('Обои');
  if(/плитк/.test(s))sets.push('Плитка');
  return {r,sets};
}
