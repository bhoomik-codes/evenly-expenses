const PREFIX='evenly:expense-queue:v1:';
const UUID=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const LIMIT=60;

const temporary=(error,online)=>{
 const status=Number(error?.status??0), code=String(error?.code??'');
 return !online() || status===401 || status===408 || status===425 || status===429 || status>=500 ||
  ['PGRST301','PGRST302','PGRST303','57014','40001','40P01'].includes(code) ||
  !code && !status ||
  /offline|fetch|network|aborted|timeout|jwt expired/i.test(error?.message??'');
};

export function createExpenseQueue({
 rpc,userId,online=()=>globalThis.navigator?.onLine!==false,onChange=()=>{},
 storage=globalThis.localStorage,uuid=()=>globalThis.crypto.randomUUID(),now=()=>Date.now()
}){
 const prefix=owner=>PREFIX+owner+':';
 const key=(owner,id)=>prefix(owner)+id;
 const active=()=>{const value=userId();return typeof value==='string'&&UUID.test(value)?value:null;};
 const notify=()=>{try{onChange();}catch(e){console.error('Expense queue display could not update',e);}};
 const inFlight=new Map(), syncing=new Map();
 function list(owner){
  if(!owner)return [];
  try{
   return Array.from({length:storage.length},(_,i)=>storage.key(i))
    .filter(k=>k?.startsWith(prefix(owner)))
    .flatMap(k=>{try{
     const item=JSON.parse(storage.getItem(k));
     return item&&UUID.test(item.id)&&key(owner,item.id)===k&&item.args?[item]:[];
    }catch{return [];}})
    .sort((a,b)=>a.created-b.created||a.id.localeCompare(b.id));
  }catch{return [];}
 }
 function persist(owner,item){
  storage.setItem(key(owner,item.id),JSON.stringify(item));
 }
 function update(owner,item){
  // A different tab may have synced or discarded the draft while a request ran.
  if(storage.getItem(key(owner,item.id))!==null)persist(owner,item);
 }
 function deliver(owner,item){
  const logicalKey=key(owner,item.id);
  if(inFlight.has(logicalKey))return inFlight.get(logicalKey);
  const task=(async()=>{
   if(active()!==owner||!online())return {status:'pending',id:item.id};
   try{
    const serverId=await rpc('save_offline',{...item.args,client_id:item.id,queue_owner:owner});
    storage.removeItem(logicalKey);
    notify();
    return {status:'synced',id:item.id,serverId};
   }catch(e){
    if(active()!==owner)return {status:'pending',id:item.id};
    const held=temporary(e,online);
    const attempts=(item.attempts??0)+1;
    const nextAt=now()+Math.min(120000,3000*2**Math.min(attempts-1,6));
    const error=held?null:String(e?.message??'Could not save this expense.').slice(0,220);
    try{update(owner,{...item,status:held?'pending':'failed',error,attempts,nextAt});}catch{}
    notify();
    return {status:held?'pending':'failed',id:item.id,error};
   }
  })();
  inFlight.set(logicalKey,task);
  void task.finally(()=>inFlight.delete(logicalKey));
  return task;
 }
 async function save(args){
  const owner=active();
  if(!owner)throw Error('Sign in before saving an expense on this device.');
  if(args.entry_kind!=='expense'||args.entry_id||args.entry_recipient)
   throw Error('Only new expenses can be queued. Edits and payments need internet.');
  if(list(owner).length>=LIMIT)throw Error('Too many unsynced expenses. Sync or discard one before adding more.');
  const {entry_id,...payload}=args;
  const item={id:uuid(),created:now(),status:'pending',error:null,args:payload,attempts:0,nextAt:0};
  try{persist(owner,item);}catch{throw Error('This browser can’t save offline drafts. Keep this form open and try again after freeing browser storage.');}
  notify();
  return deliver(owner,item);
 }
 function sync(){
  const owner=active();
  if(!owner||!online())return Promise.resolve(0);
  if(syncing.has(owner))return syncing.get(owner);
  const task=(async()=>{
   let synced=0;
   for(const item of list(owner)){
    if(active()!==owner||!online())break;
    if(item.status!=='pending'||(item.nextAt??0)>now())continue;
    if((await deliver(owner,item)).status==='synced')synced++;
   }
   return synced;
  })();
  syncing.set(owner,task);
  void task.finally(()=>syncing.delete(owner));
  return task;
 }
 return {
  entries:()=>list(active()),
  hasPending:()=>list(active()).length>0,
  save,sync,
  async retry(id){
   const owner=active(),item=list(owner).find(entry=>entry.id===id);
   if(!item)return null;
   if(!online())return {status:item.status,id:item.id,error:item.error};
   return deliver(owner,item);
  },
  remove(id){
   const owner=active();
   if(owner&&UUID.test(id)){storage.removeItem(key(owner,id));notify();}
  },
  clear(){
   const owner=active();
   if(owner){for(const item of list(owner))storage.removeItem(key(owner,item.id));notify();}
  }
 };
}
