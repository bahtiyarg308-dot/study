import {uid,clean,product,variant,bill} from './model.js';
export const remaining=b=>b.qty==null?null:Math.max(0,clean(b.qty-b.received+b.returned));
export const awaiting=b=>Math.max(0,clean((b.ordered||0)-(b.received||0)));
export const toOrder=b=>b.qty==null?null:Math.max(0,clean(remaining(b)-awaiting(b)));
export const spent=b=>product(b.actual,b.received-b.returned);
export function finances(p) {
  const b=p.versions.at(-1)||bill(p);
  const paid=p.payments.reduce((s,x)=>s+(x.type==='Расход'?0:x.type==='Возврат'?-x.amount:x.amount),0);
  const expenses=p.buys.reduce((s,x)=>s+(spent(x)||0),0)+p.payments.filter(x=>x.type==='Расход').reduce((s,x)=>s+x.amount,0);
  const costs=b.rows.filter(l=>!l.client).map(l=>product(l.cost,l.qty));
  const unknown=costs.some(x=>x==null);
  return {paid,expenses,balance:paid-expenses,debt:b.total-paid,profit:unknown?null:b.total-costs.reduce((s,x)=>s+x,0)};
}
export function shopping(p,combine=true){
  const groups=new Map();
  for(const l of bill(p).rows){
    if(l.kind!=='Материалы'||l.client||l.qty==null)continue;
    const canJoin=combine&&l.sku&&l.need!=null&&l.calc!=='roll';
    const key=canJoin?JSON.stringify([l.sku,l.pack,l.unit,l.calc,l.cost]):l.id;
    if(!groups.has(key))groups.set(key,{id:uid(),key,variant:variant(p).id,name:l.name,sku:l.sku,rooms:[],unit:l.unit,qty:0,
      need:0,pack:l.pack,plan:l.cost??null,actual:null,received:0,ordered:0,returned:0,stage:'',supplier:'',lines:[]});
    const item=groups.get(key);
    item.rooms.push(l.room);item.lines.push(l.id);item.qty+=l.qty;item.need+=l.need??0;
  }
  return [...groups.values()].map(item=>{
    const qty=item.lines.length>1?Math.ceil(clean(item.need/item.pack)):clean(item.qty);
    return {...item,qty,saved:clean(item.qty-qty),room:new Set(item.rooms).size===1?item.rooms[0]:''};
  });
}
export function collect(p,items){
  for(const item of items){
    const same=p.buys.find(b=>b.variant===p.active&&b.key===item.key);
    if(same){
      Object.assign(same,{qty:item.qty,lines:item.lines,room:item.room,rooms:item.rooms,name:item.name});
    }else if(!p.buys.some(b=>b.variant===p.active&&b.lines?.some(id=>item.lines.includes(id))))p.buys.push(item);
    else throw Error('Эти позиции уже есть в другом объединении. Проверьте закупки.');
  }
}
