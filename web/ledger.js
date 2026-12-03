export const currencies=['INR','USD','EUR','GBP','JPY','CAD','AUD','SGD','AED','NZD','CHF','CNY','KRW','THB','IDR','PHP','MYR','VND','BRL','MXN'];
export const categories=['Food','Transport','Stay','Shopping','Bills','Entertainment','Other'];
export const groupKinds=['Trip','Home','Couple','Friends','Other'];
export const scale=c=>new Intl.NumberFormat('en',{style:'currency',currency:c}).resolvedOptions().maximumFractionDigits;
export function minor(s,c){
  const raw=String(s).trim(), d=scale(c);
  if(!/^\d{1,13}(\.\d{1,3})?$/.test(raw)) throw Error('Enter a valid amount without commas.');
  const [whole,f='']=raw.split('.');
  if(f.length>d) throw Error('Use at most '+d+' decimal places for '+c+'.');
  const result=Number(whole+f.padEnd(d,'0'));
  if(!Number.isSafeInteger(result)||result>999999999999) throw Error('This amount is too large.');
  return result;
}
export const decimal=(m,c)=>(m/(10**scale(c))).toFixed(scale(c));
export const money=(m,c)=>new Intl.NumberFormat(c==='INR'?'en-IN':'en',{style:'currency',currency:c}).format(m/10**scale(c));
export function weighted(total,weights) {
 const den=weights.reduce((a,b)=>a+BigInt(b),0n);
 if(den===0n) throw Error('Choose at least one person with a positive share.');
 const parts=weights.map((w,i)=>{const p=BigInt(total)*BigInt(w);return {i,q:Number(p/den),r:p%den}});
 let left=total-parts.reduce((a,b)=>a+b.q,0);
 parts.sort((a,b)=>a.r===b.r?a.i-b.i:(a.r>b.r?-1:1));
 for(let i=0;i<left;i++) parts[i].q++;
 return parts.sort((a,b)=>a.i-b.i).map(x=>x.q);
}
export function split(total,ids,mode,raw,c) {
 if(total<=0) throw Error('The expense must be greater than zero.');
 if(!ids.length) throw Error('Choose at least one person.');
 let amounts;
 if(mode==='Equal') amounts=weighted(total,ids.map(()=>1));
 if(mode==='Exact') { amounts=ids.map(id=>minor(raw[id]||'0',c)); if(amounts.reduce((a,b)=>a+b,0)!==total) throw Error('Exact amounts must add up to the expense.'); }
 if(mode==='Percent'||mode==='Shares'){
  const w=ids.map(id=>minor(raw[id]||'0','USD'));
  if(mode==='Percent'&&w.reduce((a,b)=>a+b,0)!==10000) throw Error('Percentages must add up to 100%.');
  amounts=weighted(total,w);
 }
 if(!amounts) throw Error('Choose a split method.');
 return Object.fromEntries(ids.map((id,i)=>[id,amounts[i]]));
}
export function balances(members,entries) {
 const out=Object.fromEntries(members.map(m=>[m.id,0]));
 for(const e of entries) {
  const amount=Number(e.amount);
  out[e.payer]+=amount;
  if(e.kind==='settlement') out[e.recipient]-=amount;
  else for(const [id,share] of Object.entries(e.shares)) out[id]-=Number(share);
 }
 return out;
}
export function simplify(net) {
 const creditors=Object.entries(net).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
 const debtors=Object.entries(net).filter(x=>x[1]<0).map(([id,n])=>[id,-n]).sort((a,b)=>b[1]-a[1]);
 let i=0,j=0;const suggestions=[];
 while(i<debtors.length&&j<creditors.length) {
  const from=debtors[i],to=creditors[j],amount=Math.min(from[1],to[1]);
  suggestions.push({from:from[0],to:to[0],amount});from[1]-=amount;to[1]-=amount;
  if(from[1]===0)i++; if(to[1]===0)j++;
 }
 return suggestions;
}
export function csvCell(x) {
 let text=String(x??'');
 if(/^[\s\u0000-\u001f]*[=+\-@]|^[\t\r\n]/.test(text)) text="'"+text;
 return '"'+text.replaceAll('"','""')+'"';
}
