import './ui.css';
import './landing.css';
import {androidApk,renderLanding} from './landing.js';
import {liveGroups} from './live.js';
import {upiPaymentURI} from './upi.js';
import {createExpenseQueue} from './offline-expenses.js';
import {supabase,rpc,sample} from './backend.js';
import {balances, categories, csvCell, currencies, decimal, groupKinds, minor, money, scale, simplify, split} from './ledger.js';

const root=document.querySelector('#root'), overlay=document.querySelector('#overlay'), status=document.querySelector('#toast');
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const h=escape, $=(s,p=document)=>p.querySelector(s), $$=(s,p=document)=>[...p.querySelectorAll(s)];
const icons={
 plus:'<path d="M12 5v14M5 12h14"/>', back:'<path d="m12 5-7 7 7 7M5 12h14"/>', arrow:'<path d="M5 12h14m-7-7 7 7-7 7"/>',
 group:'<path d="M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m19 0v-2a4 4 0 0 0-3-3.9"/><circle cx="9.5" cy="7" r="4"/><path d="M16 3.2a4 4 0 0 1 0 7.7"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
 close:'<path d="m18 6-12 12M6 6l12 12"/>', check:'<path d="m5 12 4 4L19 6"/>',
 download:'<path d="M12 3v12m-4-4 4 4 4-4M5 17v4h14v-4"/>',
 invite:'<path d="M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2"/>',
 wallet:'<path d="M3 7h17v13H3zM3 7l14-4v4m3 5h-5v4h5"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
 trip:'<path d="m3 12 7 1 4 8 2-1-1-7 5-5c1-1 1-3 0-4s-3-1-4 0l-5 5-7-1z"/>',
 home:'<path d="m3 10 9-7 9 7M5 9v12h14V9m-9 12v-6h4v6"/>',
 heart:'<path d="M20 5a5 5 0 0 0-8 2 5 5 0 0 0-8-2c-4 3-1 8 8 15 9-7 12-12 8-15z"/>',
 diamond:'<path d="m12 3 9 9-9 9-9-9z"/>',
 food:'<path d="M5 4v5a3 3 0 0 0 6 0V4M8 4v16m10-16c-3 3-3 7-3 9h4m0-9v16"/>',
 car:'<path d="m4 11 2-5h12l2 5M3 11h18v7H3zM5 18v2m14-2v2"/><path d="M6 14h2m8 0h2"/>',
 bag:'<path d="M4 9h16l1 12H3L4 9zm5 0V6a3 3 0 0 1 6 0v3"/>',
 receipt:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6m-6 4h6"/>',
 spark:'<path d="M12 2v20M2 12h20M5 5l14 14M5 19 19 5"/>',
 exchange:'<path d="M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4"/>',
 reload:'<path d="M20 8a8 8 0 1 0 .9 7M20 4v4h-4"/>',
 edit:'<path d="m13 6 5 5M4 20l4-1L20 7l-3-3L5 16z"/>',
 globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>'
};
const icon=(n,size=18)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[n]||icons.wallet)+'</svg>';
const brand='<img class="mark" src="/brand.svg" alt="" width="34" height="34"><span>evenly<span class="brand-dot">.</span></span>';
const groupIcon={Trip:'trip',Home:'home',Couple:'heart',Friends:'group',Other:'diamond'};
const categoryIcon={Food:'food',Transport:'car',Stay:'home',Shopping:'bag',Bills:'receipt',Entertainment:'spark',Other:'diamond',Settlement:'exchange'};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let session=null,demo=false,groupId=null,groups=[],details=null,demoGroups=sample(),registry=0,tab='Expenses',query='',category='',timer;
const groupSnapshots=new Map(), feedSnapshots=new Map();
let workspaceActivity=false,feed=[],syncTimer,syncRunning=false,syncDirty=false,foreground=0;
let undoExpense=null,chatView=null,chatLease=0,extraTimer=null,showArchived=false;
let unread=new Map(), unreadTimer, unreadGeneration=0, chatModule, returnChatTab='Expenses';
const live=supabase?liveGroups(supabase,group=>{
 scheduleSync();
 if(!group||group===groupId)scheduleExtras();
},(group,event)=>{
 if(event==='chat_changed'){
  scheduleUnread();if(tab==='Chat'&&group===groupId)scheduleExtras();
 }else if(event==='chat_read_changed'){
  scheduleUnread();if(tab==='Chat'&&group===groupId)void chatView?.refreshState();
 }else if(tab==='Chat'&&group===groupId)void chatView?.refreshState();
}):null;
const expenseQueue=createExpenseQueue({rpc,userId:()=>demo?null:session?.user?.id,online:()=>navigator.onLine!==false,onChange:()=>updateQueue()});
function scheduleExtras(){
 if(extraTimer||!details||!session||demo||document.hidden||navigator.onLine===false)return;
 extraTimer=setTimeout(()=>{
  extraTimer=null;
  if(tab==='Payments')void refreshPayments();
  if(tab==='Chat')void chatView?.refresh(details);
 },120);
}
function scheduleUnread(){
 if(unreadTimer||!session||demo||document.hidden||navigator.onLine===false)return;
 unreadTimer=setTimeout(()=>{unreadTimer=null;void refreshUnread();},130);
}
async function refreshUnread(){
 const u=who(), lease=++unreadGeneration;
 try{
  const rows=await rpc('chat_unread');
  if(lease!==unreadGeneration||who()!==u||demo||!Array.isArray(rows))return;
  unread=new Map(rows.map(({group_id,count})=>[group_id,Number(count)]));
  for(const el of $$('[data-chat-unread]')){
   const n=unread.get(el.dataset.chatUnread)||0;el.hidden=n<1;el.textContent=n>99?'99+':String(n);
   el.setAttribute('aria-label',n+' unread '+(n===1?'message':'messages'));
  }
 }catch{}
}
function unreadBadge(id){
 const n=unread.get(id)||0;
 return '<span class="chat-badge" data-chat-unread="'+h(id)+'"'+(n?'':' hidden')+' aria-label="'+n+' unread '+(n===1?'message':'messages')+'">'+(n>99?'99+':n)+'</span>';
}
function resetUnread(){unreadGeneration++;unread=new Map();if(unreadTimer)clearTimeout(unreadTimer);unreadTimer=null;}
const initialQuery=new URL(location.href).searchParams;
let sharedGroup=initialQuery.get('group'),sharedPayment=initialQuery.get('payment');
if(!uuid.test(sharedGroup??'')||!uuid.test(sharedPayment??'')){sharedGroup=null;sharedPayment=null;}
let invite=initialQuery.get('join');
if(!uuid.test(invite??'')) invite=null;
const who=()=>demo?'you':session?.user?.id;
const name=()=>demo?'You':(session?.user?.user_metadata?.display_name||session?.user?.email?.split('@')[0]||'Member').slice(0,60);
const dateToday=()=>{let d=new Date(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');return d.getFullYear()+'-'+m+'-'+day;};
const opts=(a,v)=>a.map(o=>'<option'+(o===v?' selected':'')+'>'+h(o)+'</option>').join('');
const memberOpts=(a,v)=>a.map(m=>'<option value="'+h(m.id)+'"'+(m.id===v?' selected':'')+'>'+h(m.name)+(m.id===who()&&m.name!=='You'?' (you)':'')+'</option>').join('');
const fmtDate=d=>new Intl.DateTimeFormat('en',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
const msg=e=>navigator.onLine===false?'You’re offline. Reconnect and try again.':/fetch|network/i.test(e.message)?'Couldn’t connect. Check your connection and try again.':e.message;
function toast(text){clearTimeout(timer);status.textContent=text;status.classList.add('visible');timer=setTimeout(()=>status.classList.remove('visible'),4200);}
function nav(btn,fn){const e=$(btn);if(e)e.addEventListener('click',fn);}
function pop(title,inside,onSubmit,{wide=false,submit='Save',close='Cancel',onOpen}={}){
 if(overlay.open) overlay.close();
 overlay.innerHTML='<section class="dialog-wrap'+(wide?' wide':'')+'"><header><h2 id="dialog-title">'+h(title)+'</h2><button type="button" class="icon-btn" aria-label="Close">'+icon('close')+'</button></header><form><div class="dialog-body">'+inside+'<p class="error" role="alert"></p></div><footer><button type="button" class="button ghost cancel">'+h(close)+'</button>'+(onSubmit?'<button class="button primary" type="submit">'+h(submit)+'</button>':'')+'</footer></form></section>';
 $('.icon-btn',overlay).onclick=$('.cancel',overlay).onclick=()=>overlay.close();
 if(onSubmit) $('form',overlay).onsubmit=async e=>{
  e.preventDefault();const form=e.currentTarget,b=$('[type=submit]',form),err=$('.error',form);if(b.disabled)return;
  b.disabled=true;err.textContent='';
  try{await onSubmit(new FormData(form),form)}catch(e){err.textContent=msg(e)}finally{b.disabled=false}
 };
 overlay.showModal(); if(onOpen)onOpen();
}
function auth(mode='signin'){
 const locked=!supabase,create=mode==='signup', recover=mode==='recover', reset=mode==='reset';
 const label=create?'Create free account':recover?'Send reset link':reset?'Save password':'Sign in';
 pop(label,
  '<p class="helper">'+(invite?'Sign in or create an account to accept your group invitation.':sharedGroup?'Sign in to see this group’s payment.':create?'Start sharing expenses. No subscription or card needed.':recover?'We’ll send a password reset link if email delivery is available.':reset?'Use a new password with at least 8 characters.':'Pick up where you left off.')+'</p>'+
  (locked?'<p class="notice">Live accounts are not configured on this build. The demo is available without an account.</p>':'')+
  (invite&&mode==='signin'?'<p class="helper">Or <a class="link" href="'+h(androidApk)+'">download Evenly for Android</a> and scan your invite again after installing.</p>':'')+
  (create?'<label>Display name<input name="display" required maxlength="60" autocomplete="name" placeholder="e.g. Mira Shah"></label>':'')+
  (!reset?'<label>Email<input name="email" type="email" required autocomplete="email" placeholder="you@example.com"></label>':'')+
  (!recover?'<label>Password<input name="password" type="password" required minlength="'+(create||reset?'8':'1')+'" autocomplete="'+(create||reset?'new-password':'current-password')+'"></label>':'')+
  (!reset?'<div class="auth-links"><button type="button" class="link" id="auth-mode">'+(create||recover?'Back to sign in':'Create an account')+'</button>'+(!create&&!recover?'<button type="button" class="link" id="forgot">Forgot password?</button>':'')+'</div>':''),
  async data=>{
   if(!supabase)throw Error('Try the demo for now.');
   if(recover){
    const {error}=await supabase.auth.resetPasswordForEmail(data.get('email').trim(),{redirectTo:location.origin+'/?reset=1'});
    if(error)throw error;overlay.close();toast('If the account exists, check your email.');
   }else if(reset){
    const {error}=await supabase.auth.updateUser({password:data.get('password')});if(error)throw error;overlay.close();history.replaceState(null,'',location.pathname);toast('Password updated.');refresh();
   }else if(create){
    const redirect=new URL('/',location.origin);if(invite)redirect.searchParams.set('join',invite);else if(sharedGroup){redirect.searchParams.set('group',sharedGroup);redirect.searchParams.set('payment',sharedPayment);}
    const {data:resp,error}=await supabase.auth.signUp({email:data.get('email').trim(),password:data.get('password'),options:{data:{display_name:data.get('display').trim()},emailRedirectTo:redirect.href}});
    if(error)throw error;overlay.close();
    if(!resp.session)toast('Check your inbox to confirm your account.');else await enter(resp.session);
   }else{
    const {data:resp,error}=await supabase.auth.signInWithPassword({email:data.get('email').trim(),password:data.get('password')});if(error)throw error;
    overlay.close();await enter(resp.session);
   }
 },{submit:label,onOpen:()=>{nav('#auth-mode',()=>auth(create||recover?'signin':'signup'));nav('#forgot',()=>auth('recover'));}});
}
function landing(){++registry;unmountChat();resetUnread();showArchived=false;undoExpense=null;demo=false;session=null;details=null;groupId=null;groups=[];feed=[];workspaceActivity=false;groupSnapshots.clear();feedSnapshots.clear();void live?.watch([]);renderLanding(root,{onStart:mode=>auth(mode),onDemo:startDemo});}
function startDemo(){scrollTo(0,0);demo=true;workspaceActivity=false;feed=[];void live?.watch([]);groupId='trip';details=null;demoGroups=sample();tab='Expenses';query='';category='';void refresh();}
async function enter(next){
 const same=session?.user?.id===next?.user?.id&&!demo;
 session=next;if(!session)return;
 demo=false;
 if(!same){groupId=null;details=null;groups=[];feed=[];workspaceActivity=false;groupSnapshots.clear();feedSnapshots.clear();tab='Expenses';query='';category='';}
 void flushQueue();scheduleUnread();
 if(invite){joinDialog(invite);return;}
 if(sharedGroup){await openSharedGroup();return;}
 const routeChat=new URL(location.href).searchParams.get('chat');
 if(uuid.test(routeChat??'')){setGroup(routeChat,'Chat');return;}
 await refresh();
}
async function openSharedGroup(){
 try{
  const memberGroups=await rpc('list_groups');
  if(!memberGroups.some(g=>g.id===sharedGroup))throw Error('This payment link is only open to members of the group.');
  setGroup(sharedGroup,'Payments');
 }catch(e){sharedGroup=null;sharedPayment=null;history.replaceState(null,'',location.pathname);await refresh();toast(msg(e));}
}
function watchGroups(){
 if(!live||demo||!session)return;
 const ids=groups.map(g=>g.id);
 void live.watch(groupId?[groupId,...ids.filter(id=>id!==groupId)]:ids);
}
function scheduleSync(){
 if(demo||!session||document.hidden||navigator.onLine===false)return;
 syncDirty=true;
 if(!syncRunning&&!syncTimer&&!foreground)syncTimer=setTimeout(async()=>{
  syncTimer=null;if(foreground||document.hidden||navigator.onLine===false)return;
  syncRunning=true;syncDirty=false;
  try{await refresh({silent:true});}finally{syncRunning=false;if(syncDirty)scheduleSync();}
 },90);
}
async function refresh({silent=false}={}){
 const snapshot={groupId,tab,workspaceActivity,sessionId:who(),demo};
 const wantFeed=workspaceActivity||(groupId&&tab==='Activity');
 if(!silent)foreground++;
 const req=silent?registry:++registry;
 const valid=()=>req===registry&&snapshot.groupId===groupId&&snapshot.tab===tab
  &&snapshot.workspaceActivity===workspaceActivity&&snapshot.sessionId===who()&&snapshot.demo===demo;
 try{
  if(!demo&&!session){landing();return;}
  if(!silent&&!details&&!$('.app-shell'))root.innerHTML='<div class="load-screen" role="status"><img class="mark" src="/brand.svg" alt="" width="34" height="34"><p>Opening your groups…</p></div>';
  const [all,item,history]=demo
   ?[demoGroups.map(g=>({...g,member_count:g.members.length,balance:balances(g.members,g.entries).you})),demoGroups.find(g=>g.id===groupId)??null,
     wantFeed?demoGroups.filter(g=>!groupId||g.id===groupId).flatMap(g=>(g.events??[]).map(e=>({...e,group_id:g.id,group_name:g.name,currency:g.currency}))).sort((a,b)=>b.created_at.localeCompare(a.created_at)):null]
   :await Promise.all([rpc('list_groups'),groupId?rpc('group',{group_id:groupId}):null,wantFeed?rpc('activity',groupId?{group_id:groupId}:{}):null]);
  if(!valid())return;
  const groupChanged=JSON.stringify(groups)!==JSON.stringify(all);
  const detailsChanged=JSON.stringify(details)!==JSON.stringify(item);
  const historyChanged=history!==null&&JSON.stringify(feed)!==JSON.stringify(history);
  groups=all;details=item;
  if(!demo&&item){groupSnapshots.set(item.id,item);if(groupSnapshots.size>8)groupSnapshots.delete(groupSnapshots.keys().next().value);}
  if(history!==null){
   feed=history;
   if(!demo){feedSnapshots.set(groupId??'workspace',history);if(feedSnapshots.size>8)feedSnapshots.delete(feedSnapshots.keys().next().value);}
  }
  watchGroups();
  if(!silent||!$('.app-shell,.chat-route'))renderApp();
  else if(groupChanged||detailsChanged||historyChanged)patchView({groupChanged,detailsChanged,historyChanged});
 }catch(e){
  if(!valid())return;
  if(snapshot.groupId&&e.code==='42501'){
   try{
    const current=await rpc('list_groups');if(!valid())return;
    if(!current.some(g=>g.id===snapshot.groupId)){
     forgetGroup(snapshot.groupId);groups=current;
     if(overlay.open)overlay.close();
     clearChatRoute();
     setGroup(null);toast('This group is no longer available.');return;
    }
   }catch{}
  }
  if(!silent){renderApp();toast(msg(e));}
 }
 finally{if(!silent){foreground--;if(syncDirty)scheduleSync();}}
}
function setGroup(id,nextTab='Expenses'){
 const cached=!demo&&groupSnapshots.get(id);
 if(!demo&&id&&!cached&&navigator.onLine===false){toast('This group hasn’t loaded yet. Reconnect to open it.');return;}
 groupId=id;details=cached||null;workspaceActivity=false;tab=nextTab;query='';category='';feed=[];
 if(cached||!id){renderApp();void refresh({silent:true});}
 else void refresh();
}
function openActivity(){
 groupId=null;details=null;workspaceActivity=true;feed=!demo?(feedSnapshots.get('workspace')??[]):[];
 renderApp();if(navigator.onLine!==false||demo)void refresh();
}
function clearChatRoute(){
 const url=new URL(location.href);
 if(!url.searchParams.has('chat'))return;
 url.searchParams.delete('chat');history.replaceState(null,'',url);
}
function closeChat(){
 if(history.state?.evenlyChat){history.back();return;}
 clearChatRoute();openGroupTab(returnChatTab,false);
}
window.addEventListener('popstate',()=>{
 if(!session||demo)return;
 const id=new URL(location.href).searchParams.get('chat');
 if(uuid.test(id??'')){
  if(details?.id===id)openGroupTab('Chat',false);else setGroup(id,'Chat');
 }else if(tab==='Chat'&&details)openGroupTab(returnChatTab,false);
});
function openGroupTab(value,writeHistory=true){
 if(!details)return;
 if(value==='Chat'&&writeHistory){
  returnChatTab=tab==='Chat'?'Expenses':tab;
  const url=new URL(location.href);url.searchParams.set('chat',groupId);
  history.pushState({evenlyChat:true},'',url);
 }
 tab=value;
 feed=tab==='Activity'&&!demo?(feedSnapshots.get(groupId)??[]):[];
 renderApp();
 $('[data-tab="'+tab+'"]')?.focus({preventScroll:true});
 if(tab==='Activity'&&(navigator.onLine!==false||demo))void refresh({silent:true});
}
function unmountChat(){++chatLease;chatView?.destroy();chatView=null;}
function loadChat(){
 return chatModule??=(import('./group-chat.js').catch(e=>{chatModule=null;throw e;}));
}
function mountChat(){
 const el=$('#group-chat');if(!el||demo||!details)return;
 const lease=++chatLease, g=details;
 void loadChat().then(({mountGroupChat})=>{
  if(lease!==chatLease||!el.isConnected)return;
  chatView=mountGroupChat(el,{group:g,who:who(),rpc,supabase,onBack:closeChat,onProfile:id=>void memberProfile(g.id,id),onRead:scheduleUnread});
 }).catch(()=>{if(el.isConnected){el.innerHTML='<p class="notice">Chat could not open. Reconnect, then try again.</p><button id="chat-load-back" class="button ghost">Back to group</button>';nav('#chat-load-back',closeChat);}});
}
function railGroups(){
 return groups.filter(g=>!g.archived).map(g=>'<button class="rail-item '+(g.id===groupId?'active':'')+'" data-group="'+h(g.id)+'"><span class="rail-symbol">'+icon(groupIcon[g.kind]||'diamond')+'</span><span>'+h(g.name)+'</span>'+unreadBadge(g.id)+'</button>').join('');
}
function navRail(){return '<aside class="rail"><button id="overview" class="brand link" aria-label="Evenly overview">'+brand+'</button><div class="rail-title">WORKSPACE</div>'+
 '<button class="rail-item '+(!groupId&&!workspaceActivity?'active':'')+'" data-group="">'+icon('wallet')+' Overview</button><button id="workspace-activity" class="rail-item '+(workspaceActivity?'active':'')+'">'+icon('clock')+' Activity</button>'+(!demo?'<button id="upi-profile" class="rail-item">'+icon('wallet')+' Profile & UPI</button>':'')+'<div class="rail-title rail-groups">YOUR GROUPS <button id="rail-add" class="icon-btn" aria-label="Create group">'+icon('plus',16)+'</button></div>'+
 '<div id="rail-groups">'+railGroups()+'</div>'+
 '<div class="rail-foot"><span class="person-avatar">'+h(name().slice(0,1).toUpperCase())+'</span><div><strong>'+h(name())+'</strong><button class="link" id="signout">'+(demo?'Exit demo':'Sign out')+'</button></div></div></aside>';}
function overview(){
 const summary={}, shown=groups.filter(g=>!!g.archived===showArchived);
 for(const g of groups){const s=summary[g.currency]??={plus:0,minus:0};if(g.balance>=0)s.plus+=Number(g.balance);else s.minus-=Number(g.balance);}
 const lines=(k)=>Object.entries(summary).map(([c,a])=>'<strong>'+money(a[k],c)+'</strong>').join('')||'<strong>—</strong>';
 return '<div class="workspace-head"><div><h1>Overview<span>.</span></h1><p>Every shared expense, in one place.</p></div><div class="actions"><button id="join" class="button ghost">'+icon('invite')+' Join group</button><button id="new-group" class="button primary">'+icon('plus')+' New group</button></div></div>'+
 '<div class="stats" id="overview-stats"><article><p>You are owed</p><div class="positive">'+lines('plus')+'</div></article><article><p>You owe</p><div class="negative">'+lines('minus')+'</div></article><article><p>Groups</p><div><strong>'+groups.length+'</strong></div></article></div>'+
 '<div class="groups-heading"><h2 class="section-title">Your groups</h2>'+(!demo?'<nav class="group-switch" aria-label="Group lists"><button type="button" class="link" id="show-active" aria-pressed="'+String(!showArchived)+'">Active</button><button type="button" class="link" id="show-archived" aria-pressed="'+String(showArchived)+'">Archived</button></nav>':'')+'</div><div class="group-grid" id="overview-groups">'+(shown.length?shown.map(g=>'<button class="group-tile" data-group="'+h(g.id)+'"><span class="group-symbol">'+icon(groupIcon[g.kind]||'diamond')+'</span><div><strong>'+h(g.name)+'</strong>'+unreadBadge(g.id)+'<small>'+h(g.kind)+' · '+g.member_count+' '+(g.member_count===1?'member':'members')+' · '+h(g.currency)+'</small></div><span class="tile-balance '+(g.balance>=0?'positive':'negative')+'">'+(g.balance?money(Math.abs(g.balance),g.currency):'Settled')+'<small>'+(g.balance>0?'you get back':g.balance<0?'you owe':'')+'</small></span>'+icon('arrow')+'</button>').join(''):showArchived?'<div class="empty"><h3>No archived groups</h3><p>Groups you archive stay here. Your balances remain part of your overview.</p></div>':'<div class="empty"><span class="group-symbol">'+icon("group")+'</span><h3>Make room for your first group.</h3><p>Create a group for a trip, a flat, or a night out. Share the invite link with the people you’re splitting with.</p></div>')+'</div>';
}
function detail(){
 const g=details, net=balances(g.members,g.entries), own=net[who()]??0, total=g.entries.filter(e=>e.kind==='expense').reduce((a,e)=>a+Number(e.amount),0);
 const refreshBtn='<button id="refresh" class="button ghost" aria-label="Refresh group">'+icon('reload')+'</button>';
 const inviteBtn=g.owner===who()?'<button id="invite" class="button ghost">'+icon('invite')+' Invite</button>':'';
 return '<button class="link back-link" id="back">'+icon('back',15)+' All groups</button><div class="workspace-head group-head"><div><h1>'+h(g.name)+'<span>.</span></h1><p id="group-meta">'+h(g.kind)+' / '+h(g.currency)+' / '+g.members.length+' '+(g.members.length===1?'member':'members')+' <span aria-hidden="true">·</span> '+g.entries.filter(e=>e.kind==='expense').length+' '+(g.entries.filter(e=>e.kind==='expense').length===1?'expense':'expenses')+'</p></div><div class="actions">'+refreshBtn+inviteBtn+(!demo?'<button id="group-settings" class="button ghost" aria-label="Group settings">Settings</button>':'')+'<button id="add-expense" class="button primary">'+icon('plus')+' Add expense</button></div></div>'+
 '<div class="stats"><article class="balance-card" id="own-balance"><p>Your balance</p><div class="'+(own<0?'negative':'positive')+'"><strong>'+money(Math.abs(own),g.currency)+'</strong></div><small>'+(own===0?'All settled':own>0?'You are owed':'You owe')+'</small></article><article id="group-spending"><p>Group spending</p><div><strong>'+money(total,g.currency)+'</strong></div><small>Payments excluded</small></article><article class="shortcuts"><p>Quick actions</p><button class="link" id="settle">'+icon('wallet')+' Record payment</button><button class="link" id="export">'+icon('download')+' Export CSV</button></article></div>'+
 '<nav aria-label="Group details" class="tabs">'+(demo?['Expenses','Balances','Members','Activity']:['Expenses','Chat','Payments','Balances','Members','Activity']).map(t=>'<button data-tab="'+t+'" class="'+(t===tab?'active':'')+'" aria-current="'+(t===tab?'page':'false')+'">'+t+(t==='Chat'?unreadBadge(g.id):'')+'</button>').join('')+'</nav>'+
 '<div id="tab-content">'+(tab==='Expenses'?activityPanel(g):tab==='Activity'?historyPanel():tab==='Balances'?balancePanel(g,net):tab==='Payments'?paymentsPanel(g):tab==='Chat'?'<div id="group-chat" role="region" aria-label="Group chat">Opening group chat…</div>':membersPanel(g))+'</div>';
}
const memberName=(g,id)=>g.members.find(x=>x.id===id)?.name??'Member';
function activityPanel(g){
 return '<div class="filter-bar"><label class="search-box">'+icon('search')+'<input id="search" type="search" placeholder="Find an expense" aria-label="Find an expense" value="'+h(query)+'"></label><select id="filter" aria-label="Filter by category"><option value="">All categories</option>'+opts([...categories,'Settlement'],category)+'</select></div><div id="activity-rows">'+activityRows(g)+'</div>';
}
function activityRows(g){
 const q=query.toLowerCase().trim();
 const list=g.entries.filter(e=>(!category||category===e.category)&&(!q||[e.title,e.note,memberName(g,e.payer),e.category].join(' ').toLowerCase().includes(q)));
 if(!list.length)return '<div class="empty"><span class="group-symbol">'+icon("receipt")+'</span><h3>'+(g.entries.length?'No matching entries':'Nothing to split yet')+'</h3><p>'+(g.entries.length?'Try a different search or category.':'Add the first shared expense when you’re ready.')+'</p></div>';
 return '<ul class="entry-list">'+list.map(e=>{
  const n=who(),mine=e.kind==='expense'?(e.payer===n?Number(e.amount):0)-(Number(e.shares[n])||0):null;
  return '<li><button class="entry" data-entry="'+h(e.id)+'"><span class="entry-symbol">'+icon(categoryIcon[e.category]||'diamond')+'</span><span class="entry-info"><strong>'+h(e.title)+'</strong><small>'+h(memberName(g,e.payer))+(e.kind==='settlement'?' paid '+h(memberName(g,e.recipient)):' paid')+' · '+fmtDate(e.entry_date)+'</small></span><span class="entry-amount"><strong>'+money(Number(e.amount),g.currency)+'</strong><small class="'+(mine<0?'negative':mine>0?'positive':'')+'">'+(mine===null?'Payment':mine===0?'No change':(mine<0?'Your share ':'You covered ')+money(Math.abs(mine),g.currency))+'</small></span>'+icon('arrow',16)+'</button></li>';
 }).join('')+'</ul>';
}
function balancePanel(g,net){
 const suggestions=simplify(net);
 return '<div class="balance-lists"><section><h3>Member balances</h3>'+g.members.map((m,i)=>'<div class="member-line"><span class="person-avatar tone-'+i%4+'">'+h(m.name[0].toUpperCase())+'</span><strong>'+h(m.name)+'</strong><span class="'+(net[m.id]<0?'negative':'positive')+'">'+(net[m.id]===0?'Settled':money(Math.abs(net[m.id]),g.currency)+(net[m.id]<0?' owes':' owed'))+'</span></div>').join('')+'</section><section><h3>Suggested payments</h3><p class="helper">Settle balances with fewer payments. Evenly does not move money.</p>'+
 (suggestions.length?suggestions.map((s,i)=>'<div class="suggest"><span><strong>'+h(memberName(g,s.from))+'</strong> → '+h(memberName(g,s.to))+'<small>'+money(s.amount,g.currency)+'</small></span>'+((s.from===who()||g.owner===who())?'<button class="button ghost small" data-settle="'+i+'">Record</button>':'')+'</div>').join(''):'<p class="notice">Everything is settled.</p>')+'</section></div>';
}
function membersPanel(g){
 return '<div class="member-box"><p class="helper">Only group members can view this ledger. Open a member’s profile for their shared UPI QR.</p>'+g.members.map((m,i)=>'<div class="member-line"><span class="person-avatar tone-'+i%4+'">'+h(m.name[0].toUpperCase())+'</span>'+
  (demo?'<strong>'+h(m.name)+'</strong>':'<button class="link member-profile" type="button" data-member-profile="'+h(m.id)+'">'+h(m.name)+(m.id===who()?' (you)':'')+'</button>')+'<span>'+(m.id===g.owner?'Owner':'Member')+'</span></div>').join('')+'</div>';
}
function bindMemberProfiles(){
 for(const b of $$('[data-member-profile]'))b.onclick=()=>void memberProfile(groupId,b.dataset.memberProfile);
}
const actionLabels={
 group_created:['created the group','group'],member_joined:['joined the group','group'],
 expense_added:['added an expense','receipt'],expense_edited:['edited an expense','edit'],expense_deleted:['deleted an expense','receipt'],expense_restored:['restored an expense','receipt'],
 payment_requested:['created a payment request','exchange'],payment_sent:['marked a payment sent','exchange'],payment_rejected:['marked a payment not received','exchange'],payment_cancelled:['cancelled a payment request','exchange'],
 payment_recorded:['recorded a payment','exchange'],payment_edited:['edited a payment','edit'],payment_deleted:['deleted a payment','exchange']
};
const eventDate=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
function historyRows(){
 if(!feed.length)return '<div class="empty"><span class="group-symbol">'+icon('clock')+'</span><h3>No activity yet</h3><p>New expenses, payments and group changes will appear here.</p></div>';
 return '<ul class="entry-list history-list">'+feed.map(e=>{
  const [label,symbol]=actionLabels[e.action]??['updated the group','clock'];
  const actor=e.actor_id===who()?'You':e.actor_name??'Member',payment=e.action.startsWith('payment_');
  const note=payment?[e.title&&e.title!=='Payment recorded'?e.title:null,e.payer_name&&e.recipient_name?e.payer_name+' → '+e.recipient_name:null].filter(Boolean).join(' · '):e.title?(e.title+(e.payer_name?' · Paid by '+e.payer_name:'')):'';
  return '<li class="entry history-entry"><span class="entry-symbol">'+icon(symbol)+'</span><span class="entry-info"><strong>'+h(actor)+' '+label+'</strong><small>'+h([workspaceActivity?e.group_name:null,note,eventDate.format(new Date(e.created_at))].filter(Boolean).join(' · '))+'</small></span>'+
   (e.amount!=null?'<span class="entry-amount"><strong>'+money(Number(e.amount),e.currency)+'</strong></span>':'')+'</li>';
 }).join('')+'</ul>';
}
function historyPanel(){return '<p class="helper">Recent changes in '+(workspaceActivity?'your groups':'this group')+'.</p><div id="history-rows">'+historyRows()+'</div>';}
function workspaceHTML(){return details?detail():workspaceActivity?'<div class="workspace-head"><div><h1>Activity<span>.</span></h1><p>What’s changed across your shared groups.</p></div></div>'+historyPanel():overview();}
function bindGroupButtons(scope){for(const b of $$('[data-group]',scope))b.onclick=()=>setGroup(b.dataset.group||null);}
function bindSettlements(){
 const s=simplify(balances(details.members,details.entries));
 for(const b of $$('[data-settle]'))b.onclick=()=>paymentDialog(null,s[Number(b.dataset.settle)]);
}
function patchView({groupChanged,detailsChanged,historyChanged}){
 const template=document.createElement('template');template.innerHTML=workspaceHTML();
 const active=document.activeElement;
 const patch=(selector,focusAttr)=>{
  const current=$(selector),next=$(selector,template.content);
  if(!current||!next||current.innerHTML===next.innerHTML)return;
  const key=focusAttr&&current.contains(active)?active.getAttribute(focusAttr):null;
  current.innerHTML=next.innerHTML;
  if(key!==null)[...current.querySelectorAll('['+focusAttr+']')].find(el=>el.getAttribute(focusAttr)===key)?.focus({preventScroll:true});
 };
 if(details&&detailsChanged){
  for(const id of ['#group-meta','#own-balance','#group-spending'])patch(id);
  if(tab==='Expenses'){patch('#activity-rows','data-entry');bindRows();}
  if(tab==='Balances'||tab==='Members'){patch('#tab-content','data-settle');if(tab==='Balances')bindSettlements();}
  if(tab==='Chat')scheduleExtras();
 }
 if(detailsChanged&&details&&tab==='Members')bindMemberProfiles();
 if(groupChanged){const rail=$('#rail-groups');if(rail&&rail.innerHTML!==railGroups()){rail.innerHTML=railGroups();bindGroupButtons(rail);}}
 if(!details&&!workspaceActivity&&groupChanged){patch('#overview-stats');patch('#overview-groups','data-group');bindGroupButtons($('.group-grid'));}
 if(historyChanged)patch('#history-rows');
}
function bindRows(){for(const el of $$('[data-entry]'))el.onclick=()=>entryDialog(details.entries.find(e=>e.id===el.dataset.entry));}
function updateConnection(){
 const bar=$('#connection-status');
 if(bar)bar.hidden=navigator.onLine!==false;
}
function mobileNav(){
 return '<nav class="mobile-dock" aria-label="Quick navigation"><button class="link" id="mobile-overview"'+(!details&&!workspaceActivity?' aria-current="page"':'')+'>'+icon('group')+'<span>Groups</span></button>'+
 '<button class="link" id="mobile-activity"'+(workspaceActivity?' aria-current="page"':'')+'>'+icon('clock')+'<span>Activity</span></button>'+
 '<button class="link dock-primary" id="mobile-add">'+icon('plus')+'<span>'+(details?'Add expense':'New group')+'</span></button></nav>';
}
function renderApp(){
 unmountChat();
 if(tab==='Chat'&&details&&!demo){
  root.innerHTML='<main class="chat-route"><div id="group-chat" class="chat-route-inner" aria-label="Group chat"><div class="chat-opening"><button id="chat-load-back" class="button ghost">'+icon('back')+' Back to group</button><h1>'+h(details.name)+'</h1><p role="status">Opening chat…</p></div></div></main>';
  nav('#chat-load-back',closeChat);mountChat();
  return;
 }
 root.innerHTML='<div class="app-shell">'+navRail()+'<div class="app-main"><div class="mobile-bar"><button class="icon-btn" id="mobile-menu" aria-label="Toggle groups" aria-expanded="false">'+icon('menu')+'</button><span class="brand">'+brand+'</span></div>'+
 (demo?'<div class="demo-banner"><strong>Demo mode</strong> Sample data stays in this tab. <button class="link" id="demo-exit">Exit demo '+icon('arrow',14)+'</button></div>':'')+(!demo?'<p class="connection-status" id="connection-status" role="status" hidden>Offline. Showing your last loaded data.</p>':'')+'<div class="workspace"><div id="queued-expenses"></div><div id="undo-expense"></div>'+workspaceHTML()+'</div>'+mobileNav()+'</div></div>';
 updateConnection();bindGroupButtons(root);updateQueue();updateUndo();
 nav('#upi-profile',()=>void profileDialog());
 nav('#group-settings',groupSettings);
 nav('#show-active',()=>overviewScope(false));nav('#show-archived',()=>overviewScope(true));
 bindMemberProfiles();
 const chatButton=$('[data-tab=Chat]');
 if(chatButton){
  const warm=()=>{if(!navigator.connection?.saveData&&navigator.onLine!==false)void loadChat().catch(()=>{});};
  chatButton.addEventListener('pointerenter',warm,{once:true});chatButton.addEventListener('focus',warm,{once:true});
 }
 if(tab==='Payments')void refreshPayments();
 nav('#mobile-overview',()=>setGroup(null));nav('#mobile-activity',openActivity);nav('#mobile-add',()=>details?entryDialog():groupDialog());
 for(const b of $$('[data-tab]'))b.onclick=()=>openGroupTab(b.dataset.tab);
 nav('#mobile-menu',()=>{const isOpen=$('.app-shell').classList.toggle('show-rail');$('#mobile-menu').setAttribute('aria-expanded',String(isOpen));});
 nav('#workspace-activity',openActivity);nav('#overview',()=>setGroup(null));nav('#back',()=>setGroup(null));nav('#rail-add',groupDialog);nav('#new-group',groupDialog);
 nav('#refresh',async()=>{await refresh({silent:tab==='Chat'||tab==='Payments'});if(tab==='Chat')void chatView?.refresh(details);if(tab==='Payments')void refreshPayments();$('#refresh')?.focus();});nav('#join',()=>joinDialog());nav('#invite',inviteDialog);nav('#add-expense',()=>entryDialog());nav('#settle',()=>paymentDialog());nav('#export',exportCsv);
 const logout=async()=>{
  const doSignout=async()=>{if(!demo&&supabase){expenseQueue.clear();const r=await supabase.auth.signOut();if(r.error)throw Error(r.error.message);}if(overlay.open)overlay.close();if(session||demo)landing();};
  if(!demo&&expenseQueue.hasPending())pop('Sign out and discard unsynced expenses?','<p class="helper">These expenses are only on this device. Stay signed in and reconnect to sync them, or discard them now.</p>',doSignout,{submit:'Discard and sign out',close:'Stay signed in'});
  else try{await doSignout();}catch(e){toast(msg(e));}
 };
 nav('#signout',logout);nav('#demo-exit',logout);
 if(details&&tab==='Expenses'){
  $('#search').oninput=e=>{query=e.target.value;$('#activity-rows').innerHTML=activityRows(details);bindRows();};
  $('#filter').onchange=e=>{category=e.target.value;$('#activity-rows').innerHTML=activityRows(details);bindRows();};bindRows();
 }
 if(details&&tab==='Balances')bindSettlements();
}
function isArchived(group){return !!groups.find(g=>g.id===group)?.archived;}
function overviewScope(value){
 showArchived=value;renderApp();$('#'+(value?'show-archived':'show-active'))?.focus({preventScroll:true});
}
function groupSettings(){
 const g=details;if(!g||demo)return;
 const archived=isArchived(g.id);
 pop('Group settings','<p class="helper">'+h(g.name)+'</p><button type="button" id="archive-group" class="button ghost">'+(archived?'Unarchive for me':'Archive for me')+'</button>'+
 '<p class="helper">Archiving only changes your group list. Other members and group balances are unaffected.</p>'+
 (g.owner===who()?'<button type="button" id="delete-group" class="button ghost destructive">Delete group for everyone</button>':''),null,
 {close:'Done',onOpen:()=>{
  nav('#archive-group',async e=>{
   const button=e.currentTarget;button.disabled=true;
   try{
    await rpc('set_group_archive',{group_id:g.id,archived:!archived});
    groups=groups.map(row=>row.id===g.id?{...row,archived:!archived}:row);
    overlay.close();showArchived=false;setGroup(null);
    toast(archived?'Group moved back to Active.':'Group archived for you.');
   }catch(e){$('.error',overlay).textContent=msg(e);}finally{button.disabled=false;}
  });
  nav('#delete-group',()=>deleteGroup(g));
 }});
}
function deleteGroup(g){
 pop('Delete this group for everyone?','<p class="helper">Everyone will lose access to this group, its balances, expenses, chat, and files. The invite will stop working. Export any records you need before deleting.</p>'+
 '<label>Type the group name to confirm<input name="confirm" required autocomplete="off" autocapitalize="off" placeholder="'+h(g.name)+'"></label>',
 async f=>{
  if(f.get('confirm')!==g.name)throw Error('Enter the exact group name to confirm.');
  await rpc('delete_group',{group_id:g.id,confirm_name:g.name});
  if(overlay.open)overlay.close();forgetGroup(g.id);showArchived=false;setGroup(null);toast('Group deleted for everyone.');
 },{submit:'Delete group',close:'Keep group'});
}
function forgetGroup(id){
 groups=groups.filter(g=>g.id!==id);groupSnapshots.delete(id);feedSnapshots.delete(id);feedSnapshots.delete('workspace');unread.delete(id);
 if(sharedGroup===id){sharedGroup=null;sharedPayment=null;}
 if(undoExpense?.group===id)undoExpense=null;
}

function groupDialog(){
 pop('New group','<p class="helper">Set the currency once for this group. Amounts won’t be converted between currencies.</p><label>Group name<input name="title" maxlength="80" required placeholder="e.g. Goa weekend"></label><div class="form-row"><label>Type<select name="type">'+opts(groupKinds,'Trip')+'</select></label><label>Currency<select name="currency">'+opts(currencies,'INR')+'</select></label></div>',
 async f=>{
  const n=f.get('title').trim();if(!n)throw Error('Enter a group name.');
  let id;if(demo){id=crypto.randomUUID();demoGroups.unshift({id,name:n,kind:f.get('type'),currency:f.get('currency'),owner:who(),members:[{id:who(),name:name()}],entries:[],events:[{actor_id:who(),action:'group_created',created_at:new Date().toISOString()}]});}
  else id=await rpc('create_group',{group_name:n,group_kind:f.get('type'),group_currency:f.get('currency'),display_name:name()});
  overlay.close();setGroup(id);toast('Group created.');
 },{submit:'Create group'});
}
function joinDialog(code=''){
 if(demo){toast('Invite links work in live groups, outside the demo.');return;}
 pop('Join a group','<p class="helper">Use the link or code shared by the group owner.</p><label>Invite link or code<input name="code" required maxlength="400" value="'+h(code)+'" placeholder="Paste invitation"></label>',
 async f=>{
  let c=f.get('code').trim();try{c=new URL(c).searchParams.get('join')??c;}catch{}
  if(!uuid.test(c))throw Error('That doesn’t look like a group invite.');
  const id=await rpc('join',{invite_code:c,display_name:name()});
  invite=null;history.replaceState(null,'','/');overlay.close();setGroup(id);toast('You joined the group.');
 },{submit:'Join group',onOpen:()=>{if(code)$('input[name=code]',overlay).focus();}});
 if(!details)void refresh();
}
function inviteDialog(){
 if(demo){toast('Invite QR codes work in live groups, outside the demo.');return;}
 const id=details.id;
 pop('Invite people','<p class="helper">Create a QR code and link for this group. Anyone you share them with can join after signing in. The invite expires in seven days. Generating a new invite replaces the old one.</p><button type="button" id="revoke-invite" class="button ghost">Revoke existing invite</button>',
 async ()=>{
  const code=await rpc('invite',{group_id:id});
  const url=new URL('/join/',location.origin);url.searchParams.set('join',code);
  showGroupInvite(url);
 },{submit:'Generate QR & link',onOpen:()=>nav('#revoke-invite',()=>{
  pop('Revoke the group invite?','<p class="helper">Existing members keep access. The current link and QR stop working immediately.</p>',async()=>{
   const revoked=await rpc('revoke_invite',{group_id:id});overlay.close();toast(revoked?'Invite revoked.':'No active invite to revoke.');
  },{submit:'Revoke invite',close:'Back'});
 })});
}
function showGroupInvite(url){
 const body='<div class="invite-qr-card"><canvas id="invite-qr" role="img" aria-label="QR code for this group invite" hidden></canvas><p id="qr-hint" class="helper">Preparing your QR code…</p></div>'+
  '<label>Invite link<input id="invite-url" readonly value="'+h(url.href)+'"></label>'+
  '<div class="invite-share"><button type="button" class="button ghost small" id="copy-invite">'+icon('invite',16)+' Copy link</button>'+
  (typeof navigator.share==='function'?'<button type="button" class="button ghost small" id="share-invite">Share link</button>':'')+
  '<button type="button" class="button ghost small" id="save-qr" hidden>'+icon('download',16)+' Save QR</button></div>';
 pop('Invite to your group',body,null,{close:'Done',onOpen:()=>{
  const hint=$('#qr-hint',overlay), canvas=$('#invite-qr',overlay), save=$('#save-qr',overlay);
  const copy=async()=>{
   try{await navigator.clipboard.writeText(url.href);toast('Invite link copied.');}
   catch{$('#invite-url',overlay)?.select();toast('Select and copy the invite link.');}
  };
  nav('#copy-invite',copy);
  nav('#share-invite',async()=>{
   try{await navigator.share({title:'Join my Evenly group',url:url.href});}
   catch(e){if(e.name!=='AbortError')await copy();}
  });
  save.onclick=()=>{
   const file=document.createElement('a');
   file.download='evenly-group-invite.png';
   file.href=canvas.toDataURL('image/png');
   file.click();
  };
  void import('./invite-qr.js').then(({drawInviteQR})=>{
   if(!overlay.open||!canvas.isConnected)return;
   drawInviteQR(canvas,url.href);
   canvas.hidden=save.hidden=false;hint.textContent='Scan with your phone camera to join.';
  }).catch(()=>{if(hint.isConnected)hint.textContent='QR unavailable. You can still share the invite link.';});
 }});
}
const paymentStatus={
 ready:'Ready to pay',sent:'Sent · awaiting confirmation',confirmed:'Confirmed by recipient',
 rejected:'Not received',cancelled:'Cancelled'
};
function paymentsPanel(g){
 if(demo)return '<p class="notice">UPI requests are available in real INR groups, not in the demo.</p>';
 if(g.currency!=='INR')return '<p class="notice">UPI requests work in INR groups. You can still record payments manually.</p>';
 return '<p class="helper">Open any expense you share and choose Pay your share. The group sees the status here; only the recipient can confirm the money arrived.</p><div id="payment-items" aria-live="polite"></div>';
}
let paymentLoad=0;
async function refreshPayments(){
 const g=details, slot=$('#payment-items');if(demo||!g||!slot)return;
 const seq=++paymentLoad;
 try{
  const items=await rpc('group_payments',{group_id:g.id});
  if(seq!==paymentLoad||!slot.isConnected)return;
  const markup=items.length?items.map(p=>{
   const f=p.payer_id===who(),r=p.recipient_id===who();
   return '<article id="payment-'+h(p.id)+'" class="payment-card"><div><span class="payment-state">'+h(paymentStatus[p.status]??p.status)+'</span><h3>'+h(p.title)+'</h3><p class="helper">'+h(p.payer_name)+' → '+h(p.recipient_name)+'</p></div><strong>'+money(Number(p.amount),'INR')+'</strong>'+
    '<div class="payment-controls">'+(p.status==='ready'&&(f||r)?'<button class="button ghost small" data-view-qr="'+h(p.id)+'">'+(p.upi_id?'View UPI QR':'Open request')+'</button>':'')+
    (p.status==='ready'&&f?'<button class="button ghost small" data-payment-action="cancel" data-payment-id="'+h(p.id)+'">Cancel request</button>':'')+
    (p.status==='sent'&&r?'<button class="button primary small" data-payment-action="confirm" data-payment-id="'+h(p.id)+'">Confirm received</button><button class="button ghost small" data-payment-action="reject" data-payment-id="'+h(p.id)+'">Not received</button>':'')+
    '<button class="button ghost small" data-post-payment="'+h(p.id)+'">Post to group chat</button><button class="button ghost small" data-share-payment="'+h(p.id)+'">Share link</button></div></article>';
  }).join(''):'<div class="empty"><h3>No linked payments yet</h3><p>Start one from an expense you owe a share of.</p></div>';
  if(slot.dataset.rendered!==markup){
   slot.innerHTML=markup;slot.dataset.rendered=markup;
   for(const b of $$('[data-view-qr]',slot))b.onclick=()=>showPayment(items.find(p=>p.id===b.dataset.viewQr));
   for(const b of $$('[data-payment-action]',slot))b.onclick=()=>paymentAction(g.id,b.dataset.paymentId,b.dataset.paymentAction);
   for(const b of $$('[data-post-payment]',slot))b.onclick=()=>void postPayment(g.id,items.find(p=>p.id===b.dataset.postPayment),b);
   for(const b of $$('[data-share-payment]',slot))b.onclick=()=>sharePayment(g.id,b.dataset.sharePayment);
  }
  if(sharedPayment&&sharedGroup===g.id){
   const row=document.getElementById('payment-'+sharedPayment);if(row)row.scrollIntoView({block:'nearest'});else toast('That payment isn’t in this group’s recent list.');
   sharedPayment=null;sharedGroup=null;
   history.replaceState(null,'',location.pathname);
  }
 }catch(e){
  if(seq===paymentLoad&&slot.isConnected&&!slot.dataset.rendered)slot.textContent=msg(e);
 }
}
function qrBox(){
 return '<div class="invite-qr-card"><canvas id="upi-qr" role="img" aria-label="UPI payment QR code" hidden></canvas><p id="upi-qr-hint" class="helper">Preparing QR…</p><button id="save-upi-qr" class="button ghost small" type="button" hidden>Save QR image</button></div>';
}
function drawUPI(uri,filename){
 const canvas=$('#upi-qr',overlay),hint=$('#upi-qr-hint',overlay),save=$('#save-upi-qr',overlay);
 if(!canvas)return;
 save.onclick=()=>{const a=document.createElement('a');a.download=filename;a.href=canvas.toDataURL('image/png');a.click();};
 void import('./invite-qr.js').then(({drawInviteQR})=>{
  if(!overlay.open||!canvas.isConnected)return;
  drawInviteQR(canvas,uri);canvas.hidden=save.hidden=false;hint.textContent='Scan in a UPI app. Verify the recipient and amount before paying.';
 }).catch(()=>{if(hint.isConnected)hint.textContent='QR unavailable. Try opening the UPI app or copying the UPI ID.';});
}
async function profileDialog(){
 try{
  const {upi_id,share_upi}=await rpc('upi_profile');
  pop('Profile · UPI','<p class="helper">Save your own UPI ID to receive repayments. For expense-specific requests it is visible to the people paying and receiving. The option below also lets other members of your groups see your profile QR.</p>'+
   '<label>UPI ID<input name="upi" autocomplete="off" spellcheck="false" maxlength="193" value="'+h(upi_id)+'" placeholder="you@bank"></label>'+
   '<label class="checkbox"><input type="checkbox" name="share_upi"'+(share_upi?' checked':'')+'><span>Show my UPI QR to members of my groups</span></label><p class="helper">Sharing is off by default. Leave the ID blank to remove it.</p>'+(upi_id?'<button class="button ghost" id="profile-qr" type="button">View my UPI QR</button>':''),
   async f=>{const value=f.get('upi').trim();if(value)upiPaymentURI(value,name());await rpc('save_group_upi_profile',{upi_id:value||null,share_upi:!!value&&f.get('share_upi')==='on'});overlay.close();toast(value?'UPI ID saved.':'UPI ID removed.');},
   {submit:'Save UPI ID',onOpen:()=>nav('#profile-qr',()=>{
    const uri=upiPaymentURI(upi_id,name());
    pop('My UPI QR','<p class="helper">'+h(upi_id)+'</p>'+qrBox()+'<p class="helper">This QR has no fixed amount and is not proof of a payment.</p>',null,
     {close:'Done',onOpen:()=>drawUPI(uri,'evenly-upi-profile.png')});
   })});
 }catch(e){toast(msg(e));}
}
async function memberProfile(gid,memberId){
 if(!gid||!uuid.test(memberId??''))return;
 const active=who();
 try{
  const {display_name,upi_id}=await rpc('member_payment_profile',{group_id:gid,member_id:memberId});
  if(who()!==active||groupId!==gid)return;
  const uri=upi_id?upiPaymentURI(upi_id,display_name):null;
  pop(display_name+' · Profile',uri?'<p class="helper">'+h(upi_id)+'</p>'+qrBox()+'<a class="button ghost" href="'+h(uri)+'">Open a UPI app</a><p class="helper">Enter the amount in your UPI app. This QR does not mark an Evenly expense paid.</p>':'<p class="notice">This member has not shared a UPI QR with the group.</p>',
   null,{close:'Done',onOpen:()=>{if(uri)drawUPI(uri,'evenly-member-upi.png');}});
 }catch(e){toast(msg(e));}
}
function canPayShare(entry,g){
 return !!entry&&!demo&&g.currency==='INR'&&entry.kind==='expense'&&entry.payer!==who()&&Number(entry.shares?.[who()]??0)>0;
}
const payShareButton='<button id="pay-expense-share" type="button" class="button ghost">Pay your share via UPI</button>';
async function startExpensePayment(g,e){
 const button=$('#pay-expense-share',overlay);if(button)button.disabled=true;
 try{
  const p=await rpc('expense_payment',{group_id:g.id,entry_id:e.id});
  if(p.status==='ready')showPayment(p);
  else{overlay.close();openGroupTab('Payments');toast('This expense already has a '+(p.status==='confirmed'?'confirmed payment.':'payment request.'));}
 }catch(e){const alert=$('.error',overlay);if(alert)alert.textContent=msg(e);else toast(msg(e));}
 finally{if(button)button.disabled=false;}
}
function showPayment(p){
 if(!p||p.status!=='ready')return;
 const uri=p.upi_id?upiPaymentURI(p.upi_id,p.recipient_name,Number(p.amount)):null,myRequest=p.payer_id===who();
 pop('UPI · '+p.title,'<p class="payment-total">'+money(Number(p.amount),'INR')+'</p><p class="helper">To '+h(p.recipient_name)+(p.upi_id?' · '+h(p.upi_id):'')+'</p>'+
  (uri?qrBox():'<p class="notice">No current UPI QR is available for this request. Ask the recipient for their payment details.</p>')+
  (myRequest?(uri?'<a class="button ghost" href="'+h(uri)+'">Open a UPI app</a>':'')+'<p class="helper">Mark as sent only after completing the transfer outside Evenly. Do not also record it as a manual repayment.</p>':'<p class="helper">A QR requests payment; it does not show that money was sent.</p>')+
  '<div class="invite-share"><button id="post-upi-request" type="button" class="button ghost small">Post to group chat</button><button id="share-upi-request" type="button" class="button ghost small">Share link</button></div>',
  myRequest?async()=>{await rpc('update_payment',{group_id:p.group_id,payment_id:p.id,action:'sent'});overlay.close();openGroupTab('Payments');scheduleSync();toast('Marked sent. Waiting for the recipient to confirm.');}:null,
  {close:'Done',submit:'I sent this payment',onOpen:()=>{if(uri)drawUPI(uri,'evenly-upi-payment-request.png');nav('#share-upi-request',()=>sharePayment(p.group_id,p.id));nav('#post-upi-request',e=>void postPayment(p.group_id,p,e.currentTarget));}});
}
function paymentAction(group,id,action){
 const conf=action==='confirm',rej=action==='reject';
 pop(conf?'Confirm payment received?':rej?'Mark payment as not received?':'Cancel this request?',
  '<p class="helper">'+(conf?'Check your UPI app or bank first. Confirming updates the group’s balances.':rej?'Only use this if you did not receive the transfer. It won’t change balances.':'This closes the request without changing balances.')+'</p>',
  async()=>{await rpc('update_payment',{group_id:group,payment_id:id,action});overlay.close();void refreshPayments();scheduleSync();toast(conf?'Receipt confirmed. Group balances updated.':rej?'Marked as not received.':'Request cancelled.');},
  {submit:conf?'Confirm received':rej?'Mark not received':'Cancel request',close:'Back'});
}
function paymentLink(group,id){
 const url=new URL('/',location.origin);url.searchParams.set('group',group);url.searchParams.set('payment',id);return url;
}
async function postPayment(group,request,button){
 if(!request)return;
 button.disabled=true;
 try{
  // Do not put UPI handles, QR images or editable claims in the chat.
  const url=paymentLink(group,request.id);
  await rpc('chat_send',{group_id:group,message_id:crypto.randomUUID(),message_body:'Payment details: '+request.title+'\n'+url.href,file_id:null,expense_id:null});
  toast('Payment link posted to group chat.');
 }catch(e){toast(msg(e));}
 finally{button.disabled=false;}
}
async function sharePayment(group,id){
 const url=paymentLink(group,id);
 try{
  if(navigator.share){await navigator.share({title:'Evenly payment request or status',url:url.href});return;}
  await navigator.clipboard.writeText(url.href);toast('Private payment link copied.');
 }catch(e){
  if(e.name==='AbortError')return;
  pop('Share payment in your group','<p class="helper">This link only works for group members and never contains the UPI ID.</p><label>Private payment link<input readonly value="'+h(url.href)+'"></label>',null,{close:'Done'});
 }
}

function entryDialog(entry){
 if(entry?.kind==='settlement')return paymentDialog(entry);
 const g=details, canEdit=!entry||entry.creator===who()||g.owner===who(), cur=g.currency;
 const canPay=canPayShare(entry,g);
 if(!canEdit){
  pop(entry.title,'<p class="helper">'+h(memberName(g,entry.payer))+' paid '+money(Number(entry.amount),cur)+' on '+fmtDate(entry.entry_date)+'.</p>'+
  (entry.note?'<p>'+h(entry.note)+'</p>':'')+'<h3>Split breakdown</h3>'+Object.entries(entry.shares).map(([id,n])=>'<div class="split-read"><span>'+h(memberName(g,id))+'</span><strong>'+money(Number(n),cur)+'</strong></div>').join('')+(canPay?payShareButton:''),null,{close:'Done',onOpen:()=>nav('#pay-expense-share',()=>void startExpensePayment(g,entry))});
  return;
 }
 const picked=new Set(entry?Object.keys(entry.shares):g.members.map(m=>m.id)), raw=Object.fromEntries(g.members.map(m=>[m.id,entry&&m.id in entry.shares?decimal(Number(entry.shares[m.id]),cur):'']));
 const rows=g.members.map((m,i)=>'<div class="split-row" data-person="'+h(m.id)+'"><label class="checkbox"><input type="checkbox" name="participant" value="'+h(m.id)+'"'+(picked.has(m.id)?' checked':'')+'><span>'+h(m.name)+'</span></label><input class="part-value" inputmode="decimal" maxlength="17" aria-label="Share for '+h(m.name)+'" data-share="'+i+'" value="'+h(raw[m.id])+'"><output class="part-preview"></output></div>').join('');
 pop(entry?'Edit expense':'Add expense','<label>Description<input name="title" required maxlength="120" value="'+h(entry?.title)+'" placeholder="e.g. Sunset dinner"></label>'+
 '<div class="form-row"><label>Amount ('+h(cur)+')<input name="amount" required inputmode="decimal" maxlength="17" value="'+h(entry?decimal(Number(entry.amount),cur):'')+'" placeholder="'+(scale(cur)?'0.00':'0')+'"></label><label>Date<input name="date" type="date" required value="'+h(entry?.entry_date||dateToday())+'"></label></div>'+
 '<div class="form-row"><label>Paid by<select name="payer">'+memberOpts(g.members,entry?.payer||who())+'</select></label><label>Category<select name="category">'+opts(categories,entry?.category||'Food')+'</select></label></div>'+
 '<fieldset><legend>Split between</legend><div class="split-head"><label>Method<select name="method">'+opts(['Equal','Exact','Percent','Shares'],entry?'Exact':'Equal')+'</select></label><button id="toggle-all" type="button" class="link">Unselect all</button></div><div id="split-rows">'+rows+'</div><p class="helper" id="split-summary" aria-live="polite"></p></fieldset>'+
 '<label><span>Note <small>(optional)</small></span><input name="note" maxlength="500" value="'+h(entry?.note)+'" placeholder="Anything worth remembering?"></label>'+
 (canPay?payShareButton:'')+(entry?'<button id="delete-entry" type="button" class="link destructive">Remove expense</button>':''),
 async(f)=>{
  const title=f.get('title').trim();if(!title)throw Error('Enter a description.');
  const amount=minor(f.get('amount'),cur), shares=split(amount,f.getAll('participant'),f.get('method'),draftValues(),cur);
  await saveEntry(g,entry,{kind:'expense',title,note:f.get('note').trim(),category:f.get('category'),amount,payer:f.get('payer'),shares,recipient:null,entry_date:f.get('date')});
 },{wide:true,submit:entry?'Save changes':'Save expense',onOpen:()=>{
   const form=$('form',overlay), check=()=>$$('[name=participant]',form);
   function update(){
    const mode=form.elements.method.value, active=check().filter(x=>x.checked).map(x=>x.value), all=active.length===g.members.length;
    $('#toggle-all',form).textContent=all?'Unselect all':'Select all';
    let computed={}, message='';
    if(form.elements.amount.value)try{computed=split(minor(form.elements.amount.value,cur),active,mode,draftValues(),cur);message=active.length+' '+(active.length===1?'person':'people')+' selected.';}catch(e){message=e.message;}
    for(const row of $$('[data-person]',form)){
     const id=row.dataset.person, part=$('.part-value',row), out=$('.part-preview',row);
     part.hidden=mode==='Equal'||!active.includes(id);part.disabled=part.hidden;
     part.placeholder=mode==='Percent'?'0 %':mode==='Shares'?'0 shares':'0.00';
     out.textContent=id in computed?money(computed[id],cur):'';
    }
    $('#split-summary').textContent=message;
   }
   $('#toggle-all').onclick=()=>{const flag=!check().every(x=>x.checked);for(const c of check())c.checked=flag;update();};
   form.addEventListener('input',update);form.addEventListener('change',update);update();
   nav('#delete-entry',()=>removePrompt(entry));nav('#pay-expense-share',()=>void startExpensePayment(g,entry));
 }});
 function draftValues(){return Object.fromEntries($$('[data-person]',overlay).map(row=>[row.dataset.person,$('.part-value',row).value]));}
}
function paymentDialog(entry,suggest){
 const g=details, cur=g.currency, canEdit=!entry||entry.creator===who()||g.owner===who();
 if(!canEdit){
  pop('Payment recorded','<p>'+h(memberName(g,entry.payer))+' paid '+h(memberName(g,entry.recipient))+' '+money(Number(entry.amount),cur)+' on '+fmtDate(entry.entry_date)+'.</p>'+(entry.note?'<p>'+h(entry.note)+'</p>':''),null,{close:'Done'});return;
 }
 if(g.members.length<2){toast('Invite someone before recording a payment.');return;}
 const payer=entry?.payer||suggest?.from||who(), recipient=entry?.recipient||suggest?.to||g.members.find(m=>m.id!==payer)?.id;
 pop(entry?'Edit payment':'Record payment','<p class="helper">Record a transfer that already happened. No money is sent by Evenly.</p>'+
 '<div class="form-row"><label>Paid by<select name="payer">'+memberOpts(g.owner===who()?g.members:g.members.filter(m=>m.id===who()),payer)+'</select></label>'+
 '<label>Paid to<select name="to">'+memberOpts(g.members,recipient)+'</select></label></div>'+
 '<div class="form-row"><label>Amount ('+h(cur)+')<input name="amount" required inputmode="decimal" maxlength="17" value="'+(entry||suggest?decimal(Number(entry?.amount||suggest?.amount),cur):'')+'" placeholder="0.00"></label><label>Date<input name="date" type="date" required value="'+h(entry?.entry_date||dateToday())+'"></label></div>'+
 '<label><span>Note <small>(optional)</small></span><input name="note" maxlength="500" value="'+h(entry?.note)+'" placeholder="e.g. Sent via UPI"></label>'+
 (entry?'<button id="delete-entry" type="button" class="link destructive">Remove payment</button>':''),
 async f=>{
  const amount=minor(f.get('amount'),cur), payer=f.get('payer'),to=f.get('to');
  if(payer===to)throw Error('Pick two different people.');if(amount<1)throw Error('The payment must be greater than zero.');
  await saveEntry(g,entry,{kind:'settlement',title:'Payment recorded',note:f.get('note').trim(),category:'Settlement',amount,payer,shares:{},recipient:to,entry_date:f.get('date')});
 },{submit:entry?'Save changes':'Record payment',onOpen:()=>nav('#delete-entry',()=>removePrompt(entry))});
}
async function saveEntry(g,old,e){
 if(demo){
  const next={...e,id:old?.id||crypto.randomUUID(),creator:old?.creator||who()};
  if(old)g.entries=g.entries.map(it=>it.id===old.id?next:it);else g.entries.unshift(next);
  g.entries.sort((a,b)=>b.entry_date.localeCompare(a.entry_date));
  addSampleEvent(g,next,e.kind==='expense'?(old?'expense_edited':'expense_added'):(old?'payment_edited':'payment_recorded'));
 }else{
  const args={group_id:g.id,entry_id:old?.id||null,entry_kind:e.kind,entry_title:e.title,entry_note:e.note,entry_category:e.category,entry_amount:e.amount,entry_payer:e.payer,entry_shares:e.shares,entry_recipient:e.recipient,on_date:e.entry_date};
  if(!old&&e.kind==='expense'){
   const result=await expenseQueue.save(args);
   if(result.status==='pending'||result.status==='failed'){
    overlay.close();updateQueue();toast(result.status==='pending'?'Queued on this device. It isn’t in group totals yet.':'Could not sync. Check Pending expenses.');return;
   }
  }else await rpc('save',args);
 }
 overlay.close();tab='Expenses';query='';category='';await refresh();toast(e.kind==='expense'?'Expense saved.':'Payment recorded.');
}
function addSampleEvent(g,e,action){(g.events??=[]).unshift({actor_id:who(),action,title:e.title,amount:e.amount,payer_name:memberName(g,e.payer),recipient_name:e.recipient?memberName(g,e.recipient):null,created_at:new Date().toISOString()});}
function removePrompt(e){
 const g=details;pop('Remove this '+(e.kind==='expense'?'expense':'payment')+'?','<p class="helper">Removing this entry recalculates all group balances.</p>',async()=>{
  if(demo){g.entries=g.entries.filter(x=>x.id!==e.id);addSampleEvent(g,e,e.kind==='expense'?'expense_deleted':'payment_deleted');}else await rpc('remove',{group_id:g.id,entry_id:e.id});
  if(!demo&&e.kind==='expense')undoExpense={id:e.id,group:g.id,title:e.title,until:Date.now()+600000};
  overlay.close();await refresh();toast('Entry removed.');
 },{submit:'Remove'});
}
function updateUndo(){
 const el=$('#undo-expense');
 if(!el)return;
 const item=undoExpense;
 if(!item||item.group!==groupId||item.until<=Date.now()){el.innerHTML='';return;}
 el.innerHTML='<div class="sync-card"><span>Removed '+h(item.title)+'.</span><button class="button ghost small" type="button" id="restore-last">Undo removal</button></div>';
 nav('#restore-last',()=>{pop('Restore this expense?','<p class="helper">This puts the expense back and recalculates balances.</p>',async()=>{
  await rpc('restore',{group_id:item.group,entry_id:item.id});undoExpense=null;overlay.close();await refresh();toast('Expense restored.');
 },{submit:'Restore expense'});});
}
function updateQueue(){
 const el=$('#queued-expenses');
 if(!el)return;
 const queue=demo?[]:expenseQueue.entries().filter(x=>!groupId||x.args?.group_id===groupId);
 el.innerHTML=queue.length?'<details class="sync-queue" open><summary>Pending expenses · '+queue.length+'</summary><p class="helper">These aren’t in shared totals until synced.</p>'+queue.map(q=>
   '<div class="sync-card"><div><strong>'+h(q.args?.entry_title)+'</strong><small>'+h(q.status==='failed'?(q.error||'Needs attention'):'Waiting to sync')+'</small></div>'+
   '<div><button class="button ghost small" type="button" data-queue-retry="'+h(q.id)+'">Retry</button><button class="button ghost small" type="button" data-queue-remove="'+h(q.id)+'">Discard</button></div></div>').join('')+'</details>':'';
 for(const b of $$('[data-queue-retry]',el))b.onclick=async()=>{try{await expenseQueue.retry(b.dataset.queueRetry);scheduleSync();}catch(e){toast(msg(e));}};
 for(const b of $$('[data-queue-remove]',el))b.onclick=()=>{pop('Discard this unsynced expense?','<p class="helper">This removes the local draft. If it already reached Evenly, check your group before adding it again.</p>',async()=>{await expenseQueue.remove(b.dataset.queueRemove);overlay.close();updateQueue();},{submit:'Discard draft'});};
}
async function flushQueue(){
 if(!session||demo||navigator.onLine===false)return;
 try{if(await expenseQueue.sync())scheduleSync();}catch(e){updateQueue();}
}
function exportCsv(){
 const g=details;
 const records=[['Date','Description','Category','Amount','Currency','Paid by','Paid to','Split breakdown','Note']];
 for(const e of g.entries)records.push([e.entry_date,e.title,e.category,decimal(Number(e.amount),g.currency),g.currency,memberName(g,e.payer),e.recipient?memberName(g,e.recipient):'',Object.entries(e.shares).map(([id,n])=>memberName(g,id)+': '+decimal(Number(n),g.currency)).join('; '),e.note]);
 const blob=new Blob(['\uFEFF',records.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(g.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')||'group')+'-expenses.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);toast('CSV downloaded.');
}
async function init(){
 landing();
 const p=new URL(location.href).searchParams;
 if(p.get('demo')==='1'){startDemo();return;}
 if(!supabase){if(invite)auth();return;}
 supabase.auth.onAuthStateChange((event,next)=>{
  if(event==='PASSWORD_RECOVERY'){session=next;auth('reset');}
  else if(event==='TOKEN_REFRESHED'&&session&&!demo)session=next;
  else if(event==='SIGNED_OUT'&&session&&!demo){if(overlay.open)overlay.close();landing();}
 });
 const {data,error}=await supabase.auth.getSession();
 if(error)toast(msg(error));
 if(data?.session){if(p.has('reset')){session=data.session;auth('reset');}else await enter(data.session);}
 else if(invite||sharedGroup)auth();
}
document.addEventListener('visibilitychange',()=>{scheduleSync();scheduleExtras();scheduleUnread();if(!document.hidden)void flushQueue();});
window.addEventListener('offline',updateConnection);
window.addEventListener('storage',e=>{if(!e.key||e.key.startsWith('evenly:expense-queue:'))updateQueue();});
window.addEventListener('online',()=>{updateConnection();scheduleSync();scheduleExtras();scheduleUnread();void flushQueue();});
setInterval(()=>{if(live?.needsCatchup())scheduleSync();},20000);
// Heal a missed broadcast even if the tab still believes its socket is healthy.
setInterval(()=>{scheduleSync();scheduleExtras();scheduleUnread();},180000);
setInterval(()=>{if(!document.hidden){if(details&&(tab==='Chat'||tab==='Payments')&&live?.needsCatchup())scheduleExtras();void flushQueue();}},20000);
void init();
