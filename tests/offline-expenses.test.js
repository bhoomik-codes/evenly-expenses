import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createExpenseQueue} from '../web/offline-expenses.js';

const alice='10000000-0000-4000-8000-000000000000',bob='20000000-0000-4000-8000-000000000000';
const gid='30000000-0000-4000-8000-000000000000';
const expense={group_id:gid,entry_id:null,entry_kind:'expense',entry_title:'Lunch',entry_amount:1400,
 entry_payer:alice,entry_note:'',entry_category:'Food',entry_shares:{[alice]:1400},entry_recipient:null,on_date:'2026-12-03'};
const memory=()=>{
 const map=new Map();
 return {get length(){return map.size;},key:i=>[...map.keys()][i]??null,
  setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k)??null,removeItem:k=>map.delete(k)};
};
const clientId='a0000000-0000-4000-8000-000000000000';

test('offline draft survives reload; a lost save response retries with exactly the same id',async()=>{
 const storage=memory();let online=false,current=alice,clock=0;
 let committed=new Map(),calls=0;
 const opts={storage,userId:()=>current,online:()=>online,uuid:()=>clientId,now:()=>clock,rpc:async(name,args)=>{
  assert.equal(name,'save_offline');assert.equal(args.queue_owner,alice);assert.equal(args.client_id,clientId);
  assert.equal('entry_id' in args,false);
  committed.set(args.client_id,'entry-1');
  if(!calls++)throw Object.assign(new Error('network failure'),{status:0,code:''});
  return committed.get(args.client_id);
 }};
 const first=createExpenseQueue(opts);
 assert.equal((await first.save(expense)).status,'pending');assert.equal(calls,0);
 const reopened=createExpenseQueue(opts);
 current=bob;assert.deepEqual(reopened.entries(),[]);assert.equal(await reopened.sync(),0);
 current=alice;assert.equal(reopened.entries()[0].args.entry_title,'Lunch');
 online=true;assert.equal(await reopened.sync(),0);
 assert.equal(reopened.entries()[0].status,'pending');
 clock=5000;assert.equal(await reopened.sync(),1);
 assert.equal(reopened.hasPending(),false);assert.equal(committed.size,1);assert.equal(calls,2);
});

test('permanent errors are shown as failed and do not loop; retry and discard are explicit',async()=>{
 let calls=0;const queue=createExpenseQueue({storage:memory(),userId:()=>alice,uuid:()=>clientId,
  rpc:async()=>{calls++;throw Object.assign(new Error('This group is not available to you'),{code:'42501',status:403});}});
 assert.equal((await queue.save(expense)).status,'failed');
 assert.match(queue.entries()[0].error,/not available/);
 await queue.sync();assert.equal(calls,1);
 await queue.retry(clientId);assert.equal(calls,2);
 queue.remove(clientId);assert.deepEqual(queue.entries(),[]);
});

test('edits, repayments, and local storage failures never claim to be queued',async()=>{
 const queue=createExpenseQueue({storage:{length:0,setItem(){throw Error('quota');}},userId:()=>alice,uuid:()=>clientId,
  rpc:async()=>assert.fail('do not send without a persisted retry key')});
 await assert.rejects(queue.save({...expense,entry_kind:'settlement'}),/Only new expenses/);
 await assert.rejects(queue.save({...expense,entry_id:clientId}),/Only new expenses/);
 await assert.rejects(queue.save(expense),/can’t save offline drafts/);
});
