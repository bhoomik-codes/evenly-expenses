import './group-chat.css';

const limit=2*1024*1024, bucket='evenly-chat';
const mime={
 'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp','application/pdf':'.pdf','text/plain':'.txt','text/csv':'.csv'
};
const byExtension={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',pdf:'application/pdf',txt:'text/plain',csv:'text/csv'};
const emoji=['👍','❤️','😂','🙏','👀','✅','❌','💸','🧾','🎉','🤔','🙌'];
const formatTime=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
const formatDay=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'});
const icon={
 back:'<path d="m14 6-6 6 6 6M8 12h12"/>',
 clip:'<path d="m8 13 6-6a3 3 0 0 1 4 4l-7 7a5 5 0 0 1-7-7l8-8"/>',
 expense:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h5"/>',
 smile:'<circle cx="12" cy="12" r="9"/><path d="M9 10h.01m6 0h.01M8 14a4.5 4.5 0 0 0 8 0"/>',
 send:'<path d="m4 5 16 7-16 7 3-7-3-7Zm3 7h13"/>',
 wait:'<path d="m5 12 4 4 10-10"/>',
 seen:'<path d="m3 12 4 4 10-10m-5 10 9-9"/>',
 down:'<path d="M12 4v15m-5-5 5 5 5-5"/>',
 more:'<path d="M5 12h.01m7 0h.01m7 0h.01" stroke-width="3"/>'
};
const svg=name=>'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+icon[name]+'</svg>';
const order=(timeA,idA,timeB,idB)=>timeA.localeCompare(timeB)||idA.localeCompare(idB);
const localDay=value=>new Date(value).toDateString();
function dayTitle(value){
 const today=new Date(), yesterday=new Date(today);yesterday.setDate(yesterday.getDate()-1);
 if(localDay(value)===today.toDateString())return 'Today';
 if(localDay(value)===yesterday.toDateString())return 'Yesterday';
 return formatDay.format(new Date(value));
}
const make=(tag,text,cls)=>{
 const el=document.createElement(tag);
 if(text)el.textContent=text;
 if(cls)el.className=cls;
 return el;
};
const btn=(text,cls='chat-btn')=>{
 const el=make('button',text,cls);
 el.type='button';
 return el;
};
const fileType=file=>{
 const type=byExtension[file?.name.split('.').pop().toLowerCase()];
 if(type&&Object.hasOwn(mime,type)&&(file.type===type||!file.type||file.type==='application/octet-stream'||(type==='text/csv'&&file.type==='application/vnd.ms-excel')))return type;
 return null;
};
const fileError=file=>!fileType(file)?'Choose a JPG, PNG, WebP, PDF, TXT, or CSV file.':
 !file.size||file.size>limit?'Choose a file up to 2 MB.':'';
function saveBlob(blob,name,type){
 const ext=mime[type], base=name.replace(/\.[^.]*$/,'').slice(0,80)||'evenly-attachment';
 const url=URL.createObjectURL(new Blob([blob],{type})), a=make('a');
 a.href=url;a.download=base+ext;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
}

export function mountGroupChat(container,{group,who,rpc,supabase,onBack,onProfile,onRead}){
 container.innerHTML='<section class="group-chat" aria-label="Group chat">'+
  '<header class="chat-head"><div class="chat-head-inner"><button type="button" class="chat-icon chat-back" aria-label="Back to group" hidden>'+svg('back')+'</button><span class="chat-group-avatar" aria-hidden="true"></span><div class="chat-head-copy"><h3></h3><p class="chat-head-meta"></p></div><span class="chat-private">Group chat</span><button type="button" class="chat-icon chat-settings" aria-label="Chat options" aria-expanded="false">'+svg('more')+'</button><div class="chat-settings-flyout" hidden><button type="button" class="chat-btn chat-clear">Clear chat for me</button></div></div></header>'+
  '<div class="chat-thread"><div class="chat-feed" aria-label="Messages" tabindex="0" role="log" aria-live="polite"><p class="chat-empty">Loading messages…</p></div><button type="button" class="chat-btn chat-older" hidden>Earlier messages</button><button type="button" class="chat-btn chat-latest" hidden>'+svg('down')+'<span>Latest messages</span></button></div>'+
  '<form class="chat-compose"><div class="chat-compose-inner"><div class="chat-typing" role="status" hidden><span class="chat-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="chat-typing-copy"></span></div><div class="chat-emojis" hidden></div><label class="chat-expense-label" hidden>Link expense <select class="chat-expense"></select></label><p class="chat-picked" hidden></p>'+
  '<div class="chat-compose-row"><button type="button" class="chat-icon chat-emoji-btn" aria-expanded="false" aria-label="Add emoji" title="Emoji">'+svg('smile')+'</button><label class="chat-icon chat-upload" tabindex="0" aria-label="Attach file" title="Attach file (2 MB max)">'+svg('clip')+'<input tabindex="-1" aria-label="Attach file" class="chat-file" type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,.txt,.csv"></label><button type="button" class="chat-icon chat-link-expense" aria-expanded="false" aria-label="Link an expense" title="Link an expense">'+svg('expense')+'</button><label class="chat-text-label"><span class="chat-sr">Message</span><textarea class="chat-input" rows="1" maxlength="2000" placeholder="Write a message…" enterkeyhint="send"></textarea></label><button class="chat-send" type="submit" aria-label="Send" title="Send">'+svg('send')+'</button></div><p class="chat-status" role="status"></p></div></form><dialog class="chat-dialog"><div class="chat-dialog-inner"><h4></h4><p></p><div><button type="button" class="chat-btn chat-dialog-cancel">Cancel</button><button type="button" class="chat-btn chat-dialog-confirm"></button></div><small role="status"></small></div></dialog></section>';
 const $=s=>container.querySelector(s), feed=$('.chat-feed'), form=$('.chat-compose'), input=$('.chat-input'),
 files=$('.chat-file'), picked=$('.chat-picked'), expenses=$('.chat-expense'), status=$('.chat-status'),
 older=$('.chat-older'), latest=$('.chat-latest'), emojiBtn=$('.chat-emoji-btn'), emojiBox=$('.chat-emojis'), send=$('.chat-send'),
 back=$('.chat-back'), expenseLabel=$('.chat-expense-label'), expenseButton=$('.chat-link-expense'), typingBar=$('.chat-typing');
 if(onBack){back.hidden=false;back.onclick=onBack;}
 let dead=false,busy=false,refreshing=false,refreshAgain=false,waitingOlder=false,first=true,earlier=false,current=group;
 let selected=null,draftId=null,attachmentId=null,lastKey=null;
 let readers=[],typists=[],stateBusy=false,stateAgain=false,readBusy=false,lastRead=null,readTimer=null,
  typingTimer=null,typingExpiry=null,lastTypingAt=0,typingActive=false;
 const items=new Map(), rendered=new Map(), dates=new Map(), urls=new Map();
 const menu=$('.chat-settings'), flyout=$('.chat-settings-flyout'), dialog=$('.chat-dialog');
 let viewVersion=0,loadedPages=1;
 function head(){
  const title=current.name||'Group chat', count=current.members?.length??0;
  $('.chat-group-avatar').textContent=Array.from(title.trim())[0]?.toLocaleUpperCase()||'G';
  $('.chat-head h3').textContent=title;
  $('.chat-head-meta').textContent=count?count+(count===1?' member':' members'):'Private to group members';
 }
 head();
 function expenseOptions(){
  const value=expenses.value;expenses.replaceChildren(new Option('None',''));
  for(const e of (current.entries??[]).filter(e=>e.kind!=='settlement'&&!e.removed).slice(0,50))
   expenses.add(new Option(e.title,e.id));
  if([...expenses.options].some(x=>x.value===value))expenses.value=value;
 }
 expenseOptions();
 function say(text,error=false){if(dead)return;status.textContent=text;status.classList.toggle('chat-error',error);}
 async function getBlob(path){
  const {data,error}=await supabase.storage.from(bucket).download(path);
  if(error||!data)throw Error('Couldn’t load this attachment. Try again.');
  return data;
 }
 function attachment(a,messageId){
  const el=make('div',null,'chat-attachment'), grab=btn('Download '+a.name), image=a.type.startsWith('image/');
  grab.onclick=async()=>{
   grab.disabled=true;
   try{const blob=await getBlob(a.path);if(!dead&&items.get(messageId)?.attachment?.path===a.path)saveBlob(blob,a.name,a.type);}
   catch(e){say(e.message,true);}finally{grab.disabled=false;}
  };
  el.append(grab);
  if(image){
   const preview=btn('View photo');el.prepend(preview);
   preview.onclick=async()=>{
    preview.disabled=true;
    try{
     const blob=await getBlob(a.path);if(dead||items.get(messageId)?.attachment?.path!==a.path)return;
     const url=URL.createObjectURL(new Blob([blob],{type:a.type}));urls.set(messageId,url);
     const pic=make('img',null,'chat-photo');pic.src=url;pic.alt=a.name;pic.decoding='async';
     preview.replaceWith(pic);
    }catch(e){say(e.message,true);preview.disabled=false;}
   };
  }
  return el;
 }
 function messageText(body){
  const el=make('p',null,'chat-body');
  const payId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  body.split('\n').forEach((line,i)=>{
   if(i)el.append(document.createTextNode('\n'));
   try{
    const url=new URL(line.trim(),location.origin);
    const groupId=url.searchParams.get('group'), payment=url.searchParams.get('payment');
    if(url.origin===location.origin&&!url.username&&!url.password&&!url.hash
       &&url.pathname==='/'&&[...url.searchParams].length===2
       &&groupId===current.id&&payId.test(payment??'')){
     const link=make('a','View payment','chat-payment-link');
     link.href='/?'+new URLSearchParams({group:groupId,payment});
     el.append(link);return;
    }
   }catch{}
   el.append(document.createTextNode(line));
  });
  return el;
 }
 function closeMenus(){
  flyout.hidden=true;menu.setAttribute('aria-expanded','false');
  for(const opened of feed.querySelectorAll('details[open]'))opened.open=false;
 }
 menu.onclick=()=>{const show=flyout.hidden;closeMenus();flyout.hidden=!show;menu.setAttribute('aria-expanded',String(show));};
 function confirmAction({title,detail,label,action}){
  if(dialog.open)return;
  closeMenus();
  dialog.querySelector('h4').textContent=title;dialog.querySelector('p').textContent=detail;
  const done=dialog.querySelector('.chat-dialog-confirm'), cancel=dialog.querySelector('.chat-dialog-cancel'), error=dialog.querySelector('small');
  done.textContent=label;done.disabled=cancel.disabled=false;error.textContent='';
  cancel.onclick=()=>dialog.close();
  done.onclick=async()=>{
   done.disabled=cancel.disabled=true;
   try{await action();if(dialog.open)dialog.close();}
   catch(e){error.textContent=e.message||'Could not complete that action. Try again.';}
   finally{done.disabled=cancel.disabled=false;}
  };
  dialog.showModal();cancel.focus();
 }
 function forget(id){
  const old=rendered.get(id);if(old){old.remove();rendered.delete(id);}
  const url=urls.get(id);if(url){URL.revokeObjectURL(url);urls.delete(id);}
 }
 async function deleteMessage(message,scope){
  if(navigator.onLine===false)throw Error('You’re offline. Reconnect to delete this message.');
  await rpc('chat_delete',{group_id:current.id,message_id:message.id,for_everyone:scope});
  if(dead)return;
  viewVersion++;
  if(scope)items.set(message.id,{...message,deleted_for_everyone:true,body:'',attachment:null,expense_title:null});
  else items.delete(message.id);
  forget(message.id);addRows([]);void refresh();
 }
 $('.chat-clear').onclick=()=>confirmAction({title:'Clear chat for me?',detail:'This removes current messages from your view only. Other members keep their history, and you’ll still receive new messages.',label:'Clear chat for me',action:async()=>{
  if(navigator.onLine===false)throw Error('You’re offline. Reconnect to clear this chat.');
  await rpc('chat_clear',{group_id:current.id});
  if(dead)return;
  viewVersion++;for(const id of items.keys())forget(id);
  items.clear();dates.clear();feed.replaceChildren();earlier=false;older.hidden=true;loadedPages=1;
  addRows([]);void refresh();
 }});
 function messageMenu(message,isMe){
  const panel=make('details',null,'chat-message-actions'), dots=make('summary',null,'chat-message-menu');
  dots.setAttribute('aria-label','Message options');dots.innerHTML=svg('more');
  const commands=make('div',null,'chat-message-flyout');
  const mine=btn('Delete for me');commands.append(mine);
  mine.onclick=()=>confirmAction({title:'Delete this message for me?',detail:'It disappears from your chat. Other members still see it.',label:'Delete for me',action:()=>deleteMessage(message,false)});
  if(isMe&&!message.deleted_for_everyone){
   const all=btn('Delete for everyone');commands.append(all);
   all.onclick=()=>confirmAction({title:'Delete this message for everyone?',detail:'The group will see “This message was deleted” instead.',label:'Delete for everyone',action:()=>deleteMessage(message,true)});
  }
  panel.append(dots,commands);return panel;
 }
 function receipt(m,row){
  if(m.author_id!==who)return;
  const visible=readers.filter(r=>r.user_id!==who&&r.message_at&&r.message_id&&order(m.created_at,m.id,r.message_at,r.message_id)<=0);
  const button=row.querySelector('.chat-receipt'), list=row.querySelector('.chat-receipt-list');
  let text='Sent · not seen';
  if(visible.length){
   const roster=(current.members??[]).filter(member=>member.id!==who&&(!member.joined_at||Date.parse(member.joined_at)<=Date.parse(m.created_at)));
   text=roster.length&&visible.length>=roster.length?'Seen by everyone':'Seen by '+visible.length;
  }
  if(button.dataset.status!==text){
   button.dataset.status=text;button.innerHTML=svg(visible.length?'seen':'wait')+'<span></span>';
   button.querySelector('span').textContent=text;
   button.classList.toggle('chat-receipt-seen',visible.length>0);
   button.setAttribute('aria-label',text+'. View message info');
  }
  if(!list.hidden){
   list.textContent=visible.length?'Seen by '+visible.map(r=>r.name).join(', '):'No one else has seen this yet.';
  }
 }
 function renderRow(m,animate){
  const isMe=m.author_id===who, row=make('article',null,'chat-row'+(isMe?' chat-mine':''));
  if(animate){
   row.classList.add('chat-row-new');
   row.addEventListener('animationend',()=>row.classList.remove('chat-row-new'),{once:true});
  }
  const author=m.author_name||'Group member', bubble=make('div',null,'chat-bubble');
  if(!isMe){
   const avatar=onProfile?btn('','chat-avatar'):make('span',null,'chat-avatar');
   avatar.textContent=Array.from(author.trim())[0]?.toLocaleUpperCase()||'•';
   if(onProfile){avatar.setAttribute('aria-label','Open '+author+'’s profile');avatar.onclick=()=>onProfile(m.author_id);}
   else avatar.setAttribute('aria-hidden','true');
   row.append(avatar);
   bubble.append(make('strong',author,'chat-author'));
  }
  if(m.deleted_for_everyone)bubble.append(make('p','This message was deleted','chat-body chat-tombstone'));
  else{
   if(m.expense_title)bubble.append(make('p','Expense: '+m.expense_title,'chat-ref'));
   if(m.body)bubble.append(messageText(m.body));
   if(m.attachment&&Object.hasOwn(mime,m.attachment.type))bubble.append(attachment(m.attachment,m.id));
  }
  const meta=make('div',null,'chat-meta'), time=make('time');
  time.dateTime=m.created_at;time.textContent=formatTime.format(new Date(m.created_at));time.title=dayTitle(m.created_at)+' · '+time.textContent;
  meta.append(time,messageMenu(m,isMe));
  if(isMe){
   const check=btn('','chat-receipt'), list=make('small',null,'chat-receipt-list');
   check.setAttribute('aria-expanded','false');list.hidden=true;
   check.onclick=()=>{list.hidden=!list.hidden;check.setAttribute('aria-expanded',String(!list.hidden));receipt(m,row);};
   meta.append(check);bubble.append(meta,list);
  }else bubble.append(meta);
  row.append(bubble);receipt(m,row);rendered.set(m.id,row);return row;
 }
 function ordered(){return Array.from(items.values()).sort((a,b)=>order(a.created_at,a.id,b.created_at,b.id));}
 function atBottom(){return feed.scrollHeight-feed.scrollTop-feed.clientHeight<56;}
 function markVisible(){
  if(dead||document.hidden||!atBottom()||navigator.onLine===false||readTimer)return;
  readTimer=setTimeout(async()=>{
   readTimer=null;
   if(dead||document.hidden||!atBottom()||readBusy)return;
   const row=ordered().at(-1);
   if(!row||row.id===lastRead)return;
   const own=readers.find(r=>r.user_id===who);
   if(own?.message_at&&own?.message_id&&order(row.created_at,row.id,own.message_at,own.message_id)<=0)return;
   readBusy=true;
   try{await rpc('chat_mark_read',{group_id:current.id,message_id:row.id});if(!dead){lastRead=row.id;onRead?.();}}
   catch{}finally{readBusy=false;}
   if(!dead&&lastRead===row.id&&ordered().at(-1)?.id!==row.id)markVisible();
  },260);
 }
 function drawTyping(){
  clearTimeout(typingExpiry);
  const now=Date.now();
  const active=typists.filter(x=>x.user_id!==who&&Date.parse(x.expires_at)>now);
  typingBar.hidden=!active.length;
  if(!active.length)return;
  const [a,b]=active;
  const names=active.length===1?a.name+' is typing':active.length===2?a.name+' and '+b.name+' are typing':a.name+' and '+(active.length-1)+' others are typing';
  const label=$('.chat-typing-copy');if(label.textContent!==names)label.textContent=names;
  typingExpiry=setTimeout(drawTyping,Math.min(...active.map(x=>Date.parse(x.expires_at)-now))+35);
 }
 async function refreshState(){
  if(dead||document.hidden||navigator.onLine===false)return;
  if(stateBusy){stateAgain=true;return;}
  stateBusy=true;
  try{
   const state=await rpc('chat_state',{group_id:current.id});
   if(dead)return;
   readers=Array.isArray(state?.readers)?state.readers:[];
   typists=Array.isArray(state?.typing)?state.typing:[];
   for(const item of items.values()){const el=rendered.get(item.id);if(el)receipt(item,el);}
   drawTyping();
  }catch{}finally{stateBusy=false;if(stateAgain&&!dead){stateAgain=false;void refreshState();}}
 }
 function setTyping(active){
  if(active===typingActive&&(!active||Date.now()-lastTypingAt<3000))return;
  if(active&&(dead||document.hidden||navigator.onLine===false))return;
  typingActive=active;lastTypingAt=active?Date.now():0;
  if(navigator.onLine!==false)void rpc('chat_typing',{group_id:current.id,typing:active}).catch(()=>{});
 }
 function inputChanged(){
  input.style.height='auto';input.style.height=Math.min(input.scrollHeight,110)+'px';
  clearTimeout(typingTimer);
  if(!input.value.trim()){setTyping(false);return;}
  setTyping(true);typingTimer=setTimeout(()=>setTyping(false),3500);
 }
 function addRows(records,{prepend=false,scroll=false}={}){
  const atEnd=atBottom(), top=feed.scrollTop, old=feed.scrollHeight, initial=!items.size;
  for(const record of records)items.set(record.id,record);
  if(!items.size){feed.replaceChildren(make('p','No messages yet. Start with a hello or link an expense.','chat-empty'));dates.clear();return;}
  feed.querySelector('.chat-empty')?.remove();
  const wantedDates=new Set(Array.from(items.values(),item=>localDay(item.created_at)));
  for(const [day,badge] of dates)if(!wantedDates.has(day)){badge.remove();dates.delete(day);}
  let next=feed.firstChild, previous=null;
  for(const record of ordered()){
   const day=localDay(record.created_at), newDay=!previous||localDay(previous.created_at)!==day;
   if(newDay){
    let badge=dates.get(day);if(!badge){badge=make('div',dayTitle(record.created_at),'chat-date');dates.set(day,badge);}
    if(next!==badge)feed.insertBefore(badge,next);
    next=badge.nextSibling;
   }
   const el=rendered.get(record.id)??renderRow(record,!prepend&&!initial);
   const grouped=!newDay&&previous.author_id===record.author_id&&Date.parse(record.created_at)-Date.parse(previous.created_at)<360000;
   el.classList.toggle('chat-row-grouped',grouped);
   if(next!==el)feed.insertBefore(el,next);
   next=el.nextSibling;previous=record;
  }
  if(prepend)feed.scrollTop=top+feed.scrollHeight-old;
  else if(atEnd||scroll)feed.scrollTop=feed.scrollHeight;
  latest.hidden=atBottom();markVisible();
 }
 latest.onclick=()=>{feed.scrollTop=feed.scrollHeight;latest.hidden=true;markVisible();};
 feed.addEventListener('scroll',()=>{latest.hidden=atBottom();markVisible();},{passive:true});
 input.addEventListener('input',inputChanged);
 input.addEventListener('blur',()=>setTyping(false));
 input.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&(e.ctrlKey||e.metaKey||matchMedia('(pointer:fine)').matches)){
   e.preventDefault();form.requestSubmit();
  }
 });
 expenseButton.onclick=()=>{expenseLabel.hidden=!expenseLabel.hidden;expenseButton.setAttribute('aria-expanded',String(!expenseLabel.hidden));if(!expenseLabel.hidden)expenses.focus();};
 async function refresh(updatedGroup){
  if(updatedGroup?.id===current.id&&updatedGroup!==current){current=updatedGroup;head();expenseOptions();}
  if(dead)return;
  if(refreshing){refreshAgain=true;return;}
  refreshing=true;
  const version=viewVersion;
  try{
   const priorStart=ordered()[0], pages=loadedPages;let result=[], cursor=null, more=true;
   for(let page=0;more&&page<=pages;page++){
    const args=cursor?{group_id:current.id,before_time:cursor.created_at,before_id:cursor.id}:{group_id:current.id};
    const rows=await rpc('chat_list',args);
    if(dead||version!==viewVersion)return;
    result=rows.concat(result);more=rows.length===35;cursor=rows[0];
    if(page+1>=pages&&(!priorStart||!cursor||order(cursor.created_at,cursor.id,priorStart.created_at,priorStart.id)<=0))break;
   }
   const present=new Set(result.map(m=>m.id)), wasAtBottom=atBottom(), top=feed.scrollTop,
    anchor=!wasAtBottom?[...rendered].find(([,row])=>row.offsetTop+row.offsetHeight>=top):null,
    offset=anchor?anchor[1].offsetTop-top:0;
   for(const [id,stored] of items){
    if(!present.has(id)&&(!more||!cursor||order(stored.created_at,id,cursor.created_at,cursor.id)>=0)){items.delete(id);forget(id);}
   }
   for(const m of result){
    const old=items.get(m.id);
    if(old&&!!old.deleted_for_everyone!==!!m.deleted_for_everyone)forget(m.id);
   }
   earlier=more;first=false;addRows(result,{scroll:wasAtBottom});older.hidden=!earlier;
   if(!wasAtBottom&&anchor&&rendered.has(anchor[0]))feed.scrollTop=rendered.get(anchor[0]).offsetTop-offset;
  }catch(e){if(first)say('Couldn’t load chat. Reconnect and try again.',true);}
  finally{refreshing=false;if(refreshAgain){refreshAgain=false;void refresh();}}
 }
 older.onclick=async()=>{
  if(waitingOlder||dead)return;
  const row=ordered()[0];if(!row)return;
  waitingOlder=true;older.disabled=true;const version=viewVersion;
  try{
   const rows=await rpc('chat_list',{group_id:current.id,before_time:row.created_at,before_id:row.id});
   if(dead||version!==viewVersion)return;
   if(rows.length)loadedPages++;
   earlier=rows.length===35;older.hidden=!earlier;addRows(rows,{prepend:true});
  }catch(e){say(e.message,true);}finally{waitingOlder=false;older.disabled=false;}
 };
 emojiBtn.onclick=()=>{emojiBox.hidden=!emojiBox.hidden;emojiBtn.setAttribute('aria-expanded',String(!emojiBox.hidden));};
 for(const item of emoji){
  const el=btn(item);el.onclick=()=>{
   if(busy)return;
   const at=input.selectionStart??input.value.length,end=input.selectionEnd??at;
   if(input.value.length-(end-at)+item.length>2000)return;
   input.setRangeText(item,at,end,'end');inputChanged();input.focus();
  };emojiBox.append(el);
 }
 const upload=$('.chat-upload');
 upload.onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&!busy){e.preventDefault();files.click();}};
 files.onchange=()=>{
  const file=files.files[0];if(!file)return;
  const error=fileError(file);if(error){files.value='';say(error,true);return;}
  selected=file;attachmentId=crypto.randomUUID();picked.hidden=false;
  const clear=btn('Remove attachment');
  picked.replaceChildren(document.createTextNode(file.name+' '),clear);
  clear.onclick=()=>{if(!busy){selected=null;files.value='';picked.hidden=true;attachmentId=null;}};
  say('');
 };
 form.onsubmit=async e=>{
  e.preventDefault();if(busy||dead)return;
  const body=input.value.trim(), eid=expenses.value||null, file=selected;
  if(!body&&!eid&&!file){say('Write a message or attach something.',true);return;}
  if(navigator.onLine===false){say('You’re offline. This message hasn’t been sent.',true);return;}
  setTyping(false);busy=true;send.disabled=files.disabled=expenses.disabled=true;say(file?'Uploading attachment…':'Sending…');
  const actualText=input.value, key=JSON.stringify([body,eid,attachmentId]);
  if(key!==lastKey){draftId=crypto.randomUUID();lastKey=key;}
  try{
   if(file){
    const type=fileType(file);
    const path=await rpc('chat_reserve',{group_id:current.id,file_id:attachmentId,file_name:file.name.slice(0,100),media_type:type});
    const {error}=await supabase.storage.from(bucket).upload(path,file,{contentType:type,upsert:false});
    if(error&&!/already exists|duplicate/i.test(error.message??''))throw error;
   }
   await rpc('chat_send',{group_id:current.id,message_id:draftId,message_body:body,file_id:attachmentId,expense_id:eid});
   if(dead)return;
   if(input.value===actualText){input.value='';input.style.height='auto';}
   files.value=expenses.value='';selected=attachmentId=draftId=lastKey=null;picked.hidden=true;
   expenseLabel.hidden=true;expenseButton.setAttribute('aria-expanded','false');
   emojiBox.hidden=true;emojiBtn.setAttribute('aria-expanded','false');
   say('');await refresh();feed.scrollTop=feed.scrollHeight;markVisible();
  }catch(e){say(e.message||'Message was not sent. Try again.',true);}
  finally{busy=false;send.disabled=files.disabled=expenses.disabled=false;}
 };
 const online=()=>{void refresh();void refreshState();};
 const visibility=()=>{if(document.hidden)setTyping(false);else{void refreshState();markVisible();}};
 window.addEventListener('online',online);document.addEventListener('visibilitychange',visibility);
 void refresh();void refreshState();
 return {refresh,refreshState,destroy(){
  setTyping(false);dead=true;
  clearTimeout(typingTimer);clearTimeout(typingExpiry);clearTimeout(readTimer);
  window.removeEventListener('online',online);document.removeEventListener('visibilitychange',visibility);
  for(const url of urls.values())URL.revokeObjectURL(url);if(dialog.open)dialog.close();
 }};
}
