import { createClient } from '@supabase/supabase-js';
const url=import.meta.env.VITE_SUPABASE_URL;
const key=import.meta.env.VITE_SUPABASE_KEY;
export const supabase=url&&key?createClient(url,key,{auth:{flowType:'pkce'}}):null;
export async function rpc(name,args={}) {
 if(globalThis.navigator?.onLine===false) throw Error('You’re offline. Reconnect and try again.');
 if(!supabase) throw Error('The live database is not configured. You can still try the demo.');
 const {data,error}=await supabase.rpc('evenly_'+name,args);
 if(error) throw Object.assign(new Error(error.message),{code:error.code,status:error.status});
 return data;
}
export function sample() {
 const people=[{id:'you',name:'You'},{id:'mira',name:'Mira Shah'},{id:'arjun',name:'Arjun Rao'},{id:'sana',name:'Sana Khan'}];
 const now=new Date(), d=n=>new Date(now-864e5*n).toISOString().slice(0,10);
 return [
 {id:'trip',name:'Goa weekend',kind:'Trip',currency:'INR',owner:'you',members:people,entries:[
  {id:'e1',kind:'expense',title:'Sunset dinner',category:'Food',amount:280000,payer:'you',shares:{you:70000,mira:70000,arjun:70000,sana:70000},entry_date:d(1),creator:'you',note:'The shack by the beach'},
  {id:'e2',kind:'expense',title:'Beachside stay',category:'Stay',amount:660000,payer:'mira',shares:{you:165000,mira:165000,arjun:165000,sana:165000},entry_date:d(2),creator:'mira',note:''},
  {id:'e3',kind:'expense',title:'Airport taxi',category:'Transport',amount:160000,payer:'arjun',shares:{you:40000,mira:40000,arjun:40000,sana:40000},entry_date:d(3),creator:'arjun',note:''},
  {id:'e4',kind:'settlement',title:'Payment recorded',category:'Settlement',amount:50000,payer:'sana',recipient:'you',shares:{},entry_date:d(0),creator:'sana',note:''}
 ]},
 {id:'home',name:'The flat',kind:'Home',currency:'INR',owner:'you',members:people.slice(0,2),entries:[
  {id:'e5',kind:'expense',title:'Groceries',category:'Shopping',amount:215000,payer:'you',shares:{you:107500,mira:107500},entry_date:d(2),creator:'you',note:''}
 ]}
 ];
}
