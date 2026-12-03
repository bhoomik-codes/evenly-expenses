import './ui.css';
import './landing.css';
import {renderLanding} from './landing.js';
import {liveGroups} from './live.js';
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
const live=supabase?liveGroups(supabase,scheduleSync):null;
let invite=new URL(location.href).searchParams.get('join');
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
  '<p class="helper">'+(invite?'Sign in or create an account to accept your group invitation.':create?'Start sharing expenses. No subscription or card needed.':recover?'We’ll send a password reset link if email delivery is available.':reset?'Use a new password with at least 8 characters.':'Pick up where you left off.')+'</p>'+
  (locked?'<p class="notice">Live accounts are not configured on this build. The demo is available without an account.</p>':'')+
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
    const redirect=new URL(location.pathname,location.origin);if(invite)redirect.searchParams.set('join',invite);
    const {data:resp,error}=await supabase.auth.signUp({email:data.get('email').trim(),password:data.get('password'),options:{data:{display_name:data.get('display').trim()},emailRedirectTo:redirect.href}});
    if(error)throw error;overlay.close();
    if(!resp.session)toast('Check your inbox to confirm your account.');else await enter(resp.session);
   }else{
    const {data:resp,error}=await supabase.auth.signInWithPassword({email:data.get('email').trim(),password:data.get('password')});if(error)throw error;
    overlay.close();await enter(resp.session);
   }
 },{submit:label,onOpen:()=>{nav('#auth-mode',()=>auth(create||recover?'signin':'signup'));nav('#forgot',()=>auth('recover'));}});
}
function landing(){++registry;demo=false;session=null;details=null;groupId=null;groups=[];feed=[];workspaceActivity=false;groupSnapshots.clear();feedSnapshots.clear();void live?.watch([]);renderLanding(root,{onStart:mode=>auth(mode),onDemo:startDemo});}
function startDemo(){scrollTo(0,0);demo=true;workspaceActivity=false;feed=[];void live?.watch([]);groupId='trip';details=null;demoGroups=sample();tab='Expenses';query='';category='';void refresh();}
async function enter(next){
 const same=session?.user?.id===next?.user?.id&&!demo;
 session=next;if(!session)return;
 demo=false;
 if(!same){groupId=null;details=null;groups=[];feed=[];workspaceActivity=false;groupSnapshots.clear();feedSnapshots.clear();tab='Expenses';query='';category='';}
 if(invite){joinDialog(invite);return;}
 await refresh();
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
  if(!silent||!$('.app-shell'))renderApp();
  else if(groupChanged||detailsChanged||historyChanged)patchView({groupChanged,detailsChanged,historyChanged});
 }catch(e){if(!valid()||silent)return;renderApp();toast(msg(e));}
 finally{if(!silent){foreground--;if(syncDirty)scheduleSync();}}
}
function setGroup(id){
 const cached=!demo&&groupSnapshots.get(id);
 if(!demo&&id&&!cached&&navigator.onLine===false){toast('This group hasn’t loaded yet. Reconnect to open it.');return;}
 groupId=id;details=cached||null;workspaceActivity=false;tab='Expenses';query='';category='';feed=[];
 if(cached||!id){renderApp();void refresh({silent:true});}
 else void refresh();
}
function openActivity(){
 groupId=null;details=null;workspaceActivity=true;feed=!demo?(feedSnapshots.get('workspace')??[]):[];
 renderApp();if(navigator.onLine!==false||demo)void refresh();
}
function navRail(){return '<aside class="rail"><button id="overview" class="brand link" aria-label="Evenly overview">'+brand+'</button><div class="rail-title">WORKSPACE</div>'+
 '<button class="rail-item '+(!groupId&&!workspaceActivity?'active':'')+'" data-group="">'+icon('wallet')+' Overview</button><button id="workspace-activity" class="rail-item '+(workspaceActivity?'active':'')+'">'+icon('clock')+' Activity</button><div class="rail-title rail-groups">YOUR GROUPS <button id="rail-add" class="icon-btn" aria-label="Create group">'+icon('plus',16)+'</button></div>'+
 groups.map(g=>'<button class="rail-item '+(g.id===groupId?'active':'')+'" data-group="'+h(g.id)+'"><span class="rail-symbol">'+icon(groupIcon[g.kind]||'diamond')+'</span><span>'+h(g.name)+'</span></button>').join('')+
 '<div class="rail-foot"><span class="person-avatar">'+h(name().slice(0,1).toUpperCase())+'</span><div><strong>'+h(name())+'</strong><button class="link" id="signout">'+(demo?'Exit demo':'Sign out')+'</button></div></div></aside>';}
function overview(){
 const summary={};
 for(const g of groups){const s=summary[g.currency]??={plus:0,minus:0};if(g.balance>=0)s.plus+=Number(g.balance);else s.minus-=Number(g.balance);}
 const lines=(k)=>Object.entries(summary).map(([c,a])=>'<strong>'+money(a[k],c)+'</strong>').join('')||'<strong>—</strong>';
 return '<div class="workspace-head"><div><h1>Overview<span>.</span></h1><p>Every shared expense, in one place.</p></div><div class="actions"><button id="join" class="button ghost">'+icon('invite')+' Join group</button><button id="new-group" class="button primary">'+icon('plus')+' New group</button></div></div>'+
 '<div class="stats" id="overview-stats"><article><p>You are owed</p><div class="positive">'+lines('plus')+'</div></article><article><p>You owe</p><div class="negative">'+lines('minus')+'</div></article><article><p>Groups</p><div><strong>'+groups.length+'</strong></div></article></div>'+
 '<h2 class="section-title">Your groups</h2><div class="group-grid" id="overview-groups">'+(groups.length?groups.map(g=>'<button class="group-tile" data-group="'+h(g.id)+'"><span class="group-symbol">'+icon(groupIcon[g.kind]||'diamond')+'</span><div><strong>'+h(g.name)+'</strong><small>'+h(g.kind)+' · '+g.member_count+' '+(g.member_count===1?'member':'members')+' · '+h(g.currency)+'</small></div><span class="tile-balance '+(g.balance>=0?'positive':'negative')+'">'+(g.balance?money(Math.abs(g.balance),g.currency):'Settled')+'<small>'+(g.balance>0?'you get back':g.balance<0?'you owe':'')+'</small></span>'+icon('arrow')+'</button>').join(''):'<div class="empty"><span class="group-symbol">'+icon("group")+'</span><h3>Make room for your first group.</h3><p>Create a group for a trip, a flat, or a night out. Share the invite link with the people you’re splitting with.</p></div>')+'</div>';
}
function detail(){
 const g=details, net=balances(g.members,g.entries), own=net[who()]??0, total=g.entries.filter(e=>e.kind==='expense').reduce((a,e)=>a+Number(e.amount),0);
 const refreshBtn='<button id="refresh" class="button ghost" aria-label="Refresh group">'+icon('reload')+'</button>';
 const inviteBtn=g.owner===who()?'<button id="invite" class="button ghost">'+icon('invite')+' Invite</button>':'';
 return '<button class="link back-link" id="back">'+icon('back',15)+' All groups</button><div class="workspace-head group-head"><div><h1>'+h(g.name)+'<span>.</span></h1><p id="group-meta">'+h(g.kind)+' / '+h(g.currency)+' / '+g.members.length+' '+(g.members.length===1?'member':'members')+' <span aria-hidden="true">·</span> '+g.entries.filter(e=>e.kind==='expense').length+' '+(g.entries.filter(e=>e.kind==='expense').length===1?'expense':'expenses')+'</p></div><div class="actions">'+refreshBtn+inviteBtn+'<button id="add-expense" class="button primary">'+icon('plus')+' Add expense</button></div></div>'+
 '<div class="stats"><article class="balance-card" id="own-balance"><p>Your balance</p><div class="'+(own<0?'negative':'positive')+'"><strong>'+money(Math.abs(own),g.currency)+'</strong></div><small>'+(own===0?'All settled':own>0?'You are owed':'You owe')+'</small></article><article id="group-spending"><p>Group spending</p><div><strong>'+money(total,g.currency)+'</strong></div><small>Payments excluded</small></article><article class="shortcuts"><p>Quick actions</p><button class="link" id="settle">'+icon('wallet')+' Record payment</button><button class="link" id="export">'+icon('download')+' Export CSV</button></article></div>'+
 '<nav aria-label="Group details" class="tabs">'+['Expenses','Balances','Members','Activity'].map(t=>'<button data-tab="'+t+'" class="'+(t===tab?'active':'')+'" aria-current="'+(t===tab?'page':'false')+'">'+t+'</button>').join('')+'</nav>'+
 '<div id="tab-content">'+(tab==='Expenses'?activityPanel(g):tab==='Activity'?historyPanel():tab==='Balances'?balancePanel(g,net):membersPanel(g))+'</div>';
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
 return '<div class="member-box"><p class="helper">Only group members can view this ledger.</p>'+g.members.map((m,i)=>'<div class="member-line"><span class="person-avatar tone-'+i%4+'">'+h(m.name[0].toUpperCase())+'</span><strong>'+h(m.name)+(m.id===who()?' <small>(you)</small>':'')+'</strong><span>'+ (m.id===g.owner?'Owner':'Member')+'</span></div>').join('')+'</div>';
}
const actionLabels={
 group_created:['created the group','group'],member_joined:['joined the group','group'],
 expense_added:['added an expense','receipt'],expense_edited:['edited an expense','edit'],expense_deleted:['deleted an expense','receipt'],
 payment_recorded:['recorded a payment','exchange'],payment_edited:['edited a payment','edit'],payment_deleted:['deleted a payment','exchange']
};
const eventDate=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
function historyRows(){
 if(!feed.length)return '<div class="empty"><span class="group-symbol">'+icon('clock')+'</span><h3>No activity yet</h3><p>New expenses, payments and group changes will appear here.</p></div>';
 return '<ul class="entry-list history-list">'+feed.map(e=>{
  const [label,symbol]=actionLabels[e.action]??['updated the group','clock'];
  const actor=e.actor_id===who()?'You':e.actor_name??'Member',payment=e.action.startsWith('payment_');
  const note=payment?(e.payer_name&&e.recipient_name?e.payer_name+' → '+e.recipient_name:''):e.title?(e.title+(e.payer_name?' · Paid by '+e.payer_name:'')):'';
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
 }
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
 root.innerHTML='<div class="app-shell">'+navRail()+'<div class="app-main"><div class="mobile-bar"><button class="icon-btn" id="mobile-menu" aria-label="Toggle groups" aria-expanded="false">'+icon('menu')+'</button><span class="brand">'+brand+'</span></div>'+
 (demo?'<div class="demo-banner"><strong>Demo mode</strong> Sample data stays in this tab. <button class="link" id="demo-exit">Exit demo '+icon('arrow',14)+'</button></div>':'')+(!demo?'<p class="connection-status" id="connection-status" role="status" hidden>Offline. Showing your last loaded data.</p>':'')+'<div class="workspace">'+workspaceHTML()+'</div>'+mobileNav()+'</div></div>';
 updateConnection();bindGroupButtons(root);
 nav('#mobile-overview',()=>setGroup(null));nav('#mobile-activity',openActivity);nav('#mobile-add',()=>details?entryDialog():groupDialog());
 for(const b of $$('[data-tab]'))b.onclick=()=>{tab=b.dataset.tab;feed=tab==='Activity'&&!demo?(feedSnapshots.get(groupId)??[]):[];renderApp();$('[data-tab="'+tab+'"]')?.focus();if(tab==='Activity'&&(navigator.onLine!==false||demo))void refresh({silent:true});};
 nav('#mobile-menu',()=>{const isOpen=$('.app-shell').classList.toggle('show-rail');$('#mobile-menu').setAttribute('aria-expanded',String(isOpen));});
 nav('#workspace-activity',openActivity);nav('#overview',()=>setGroup(null));nav('#back',()=>setGroup(null));nav('#rail-add',groupDialog);nav('#new-group',groupDialog);
 nav('#refresh',async()=>{await refresh();$('#refresh')?.focus();});nav('#join',()=>joinDialog());nav('#invite',inviteDialog);nav('#add-expense',()=>entryDialog());nav('#settle',()=>paymentDialog());nav('#export',exportCsv);
 const logout=async()=>{if(!demo&&supabase){const r=await supabase.auth.signOut();if(r.error){toast(r.error.message);return;}}landing();};
 nav('#signout',logout);nav('#demo-exit',logout);
 if(details&&tab==='Expenses'){
  $('#search').oninput=e=>{query=e.target.value;$('#activity-rows').innerHTML=activityRows(details);bindRows();};
  $('#filter').onchange=e=>{category=e.target.value;$('#activity-rows').innerHTML=activityRows(details);bindRows();};bindRows();
 }
 if(details&&tab==='Balances')bindSettlements();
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
  invite=null;history.replaceState(null,'',location.pathname);overlay.close();setGroup(id);toast('You joined the group.');
 },{submit:'Join group',onOpen:()=>{if(code)$('input[name=code]',overlay).focus();}});
 if(!details)void refresh();
}
function inviteDialog(){
 if(demo){toast('Invite QR codes work in live groups, outside the demo.');return;}
 const id=details.id;
 pop('Invite people','<p class="helper">Create a QR code and link for this group. Anyone you share them with can join after signing in. The invite expires in seven days. Generating a new invite replaces the old one.</p>',
 async ()=>{
  const code=await rpc('invite',{group_id:id});
  const url=new URL('/',location.origin);url.searchParams.set('join',code);
  showGroupInvite(url);
 },{submit:'Generate QR & link'});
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
function entryDialog(entry){
 if(entry?.kind==='settlement')return paymentDialog(entry);
 const g=details, canEdit=!entry||entry.creator===who()||g.owner===who(), cur=g.currency;
 if(!canEdit){
  pop(entry.title,'<p class="helper">'+h(memberName(g,entry.payer))+' paid '+money(Number(entry.amount),cur)+' on '+fmtDate(entry.entry_date)+'.</p>'+
  (entry.note?'<p>'+h(entry.note)+'</p>':'')+'<h3>Split breakdown</h3>'+Object.entries(entry.shares).map(([id,n])=>'<div class="split-read"><span>'+h(memberName(g,id))+'</span><strong>'+money(Number(n),cur)+'</strong></div>').join(''),null,{close:'Done'});
  return;
 }
 const picked=new Set(entry?Object.keys(entry.shares):g.members.map(m=>m.id)), raw=Object.fromEntries(g.members.map(m=>[m.id,entry&&m.id in entry.shares?decimal(Number(entry.shares[m.id]),cur):'']));
 const rows=g.members.map((m,i)=>'<div class="split-row" data-person="'+h(m.id)+'"><label class="checkbox"><input type="checkbox" name="participant" value="'+h(m.id)+'"'+(picked.has(m.id)?' checked':'')+'><span>'+h(m.name)+'</span></label><input class="part-value" inputmode="decimal" maxlength="17" aria-label="Share for '+h(m.name)+'" data-share="'+i+'" value="'+h(raw[m.id])+'"><output class="part-preview"></output></div>').join('');
 pop(entry?'Edit expense':'Add expense','<label>Description<input name="title" required maxlength="120" value="'+h(entry?.title)+'" placeholder="e.g. Sunset dinner"></label>'+
 '<div class="form-row"><label>Amount ('+h(cur)+')<input name="amount" required inputmode="decimal" maxlength="17" value="'+h(entry?decimal(Number(entry.amount),cur):'')+'" placeholder="'+(scale(cur)?'0.00':'0')+'"></label><label>Date<input name="date" type="date" required value="'+h(entry?.entry_date||dateToday())+'"></label></div>'+
 '<div class="form-row"><label>Paid by<select name="payer">'+memberOpts(g.members,entry?.payer||who())+'</select></label><label>Category<select name="category">'+opts(categories,entry?.category||'Food')+'</select></label></div>'+
 '<fieldset><legend>Split between</legend><div class="split-head"><label>Method<select name="method">'+opts(['Equal','Exact','Percent','Shares'],entry?'Exact':'Equal')+'</select></label><button id="toggle-all" type="button" class="link">Unselect all</button></div><div id="split-rows">'+rows+'</div><p class="helper" id="split-summary" aria-live="polite"></p></fieldset>'+
 '<label><span>Note <small>(optional)</small></span><input name="note" maxlength="500" value="'+h(entry?.note)+'" placeholder="Anything worth remembering?"></label>'+
 (entry?'<button id="delete-entry" type="button" class="link destructive">Remove expense</button>':''),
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
   nav('#delete-entry',()=>removePrompt(entry));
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
 }else await rpc('save',{group_id:g.id,entry_id:old?.id||null,entry_kind:e.kind,entry_title:e.title,entry_note:e.note,entry_category:e.category,entry_amount:e.amount,entry_payer:e.payer,entry_shares:e.shares,entry_recipient:e.recipient,on_date:e.entry_date});
 overlay.close();tab='Expenses';query='';category='';await refresh();toast(e.kind==='expense'?'Expense saved.':'Payment recorded.');
}
function addSampleEvent(g,e,action){(g.events??=[]).unshift({actor_id:who(),action,title:e.title,amount:e.amount,payer_name:memberName(g,e.payer),recipient_name:e.recipient?memberName(g,e.recipient):null,created_at:new Date().toISOString()});}
function removePrompt(e){
 const g=details;pop('Remove this '+(e.kind==='expense'?'expense':'payment')+'?','<p class="helper">Removing this entry recalculates all group balances.</p>',async()=>{
  if(demo){g.entries=g.entries.filter(x=>x.id!==e.id);addSampleEvent(g,e,e.kind==='expense'?'expense_deleted':'payment_deleted');}else await rpc('remove',{group_id:g.id,entry_id:e.id});
  overlay.close();await refresh();toast('Entry removed.');
 },{submit:'Remove'});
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
 else if(invite)auth();
}
document.addEventListener('visibilitychange',scheduleSync);
window.addEventListener('offline',updateConnection);
window.addEventListener('online',()=>{updateConnection();scheduleSync();});
setInterval(()=>{if(live?.needsCatchup())scheduleSync();},20000);
// Heal a missed broadcast even if the tab still believes its socket is healthy.
setInterval(scheduleSync,180000);
void init();
