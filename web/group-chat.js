import './group-chat.css';

const limit=2*1024*1024, bucket='evenly-chat';
const mime={
 'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp','application/pdf':'.pdf','text/plain':'.txt','text/csv':'.csv'
};
const byExtension={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',pdf:'application/pdf',txt:'text/plain',csv:'text/csv'};
const emoji=['👍','❤️','😂','🙏','👀','✅','❌','💸','🧾','🎉','🤔','🙌'];
const formatTime=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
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

export function mountGroupChat(container,{group,who,rpc,supabase}){
 container.innerHTML='<section class="group-chat" aria-label="Group chat"><header class="chat-head"><div><h3>Group chat</h3><p>Only group members can see these messages.</p></div></header><button type="button" class="chat-btn chat-older" hidden>Earlier messages</button><div class="chat-feed" aria-label="Messages" tabindex="0" role="log" aria-live="polite"></div><form class="chat-compose"><div class="chat-tools"><button type="button" class="chat-btn chat-emoji-btn" aria-expanded="false" aria-label="Add emoji">☺ Emoji</button><label class="chat-btn chat-upload" tabindex="0">Attach file<input tabindex="-1" class="chat-file" type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,.txt,.csv"></label><label class="chat-expense-label">Link expense <select class="chat-expense"></select></label></div><div class="chat-emojis" hidden></div><p class="chat-picked" hidden></p><label class="chat-text-label">Message<textarea class="chat-input" rows="2" maxlength="2000" placeholder="Write a message…"></textarea></label><div class="chat-actions"><small>Photos, PDF, TXT and CSV · up to 2 MB</small><button class="button primary chat-send" type="submit">Send</button></div><p class="chat-status" role="status"></p></form></section>';
 const $=s=>container.querySelector(s), feed=$('.chat-feed'), form=$('.chat-compose'), input=$('.chat-input'),
 files=$('.chat-file'), picked=$('.chat-picked'), expenses=$('.chat-expense'), status=$('.chat-status'),
 older=$('.chat-older'), emojiBtn=$('.chat-emoji-btn'), emojiBox=$('.chat-emojis'), send=$('.chat-send');
 let dead=false,busy=false,refreshing=false,refreshAgain=false,waitingOlder=false,first=true,earlier=false,current=group;
 let selected=null,draftId=null,attachmentId=null,lastKey=null;
 const items=new Map(), rendered=new Map(), urls=new Set();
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
 function attachment(a){
  const el=make('div',null,'chat-attachment'), grab=btn('Download '+a.name), image=a.type.startsWith('image/');
  grab.onclick=async()=>{
   grab.disabled=true;
   try{const blob=await getBlob(a.path);if(!dead)saveBlob(blob,a.name,a.type);}
   catch(e){say(e.message,true);}finally{grab.disabled=false;}
  };
  el.append(grab);
  if(image){
   const preview=btn('View photo');el.prepend(preview);
   preview.onclick=async()=>{
    preview.disabled=true;
    try{
     const blob=await getBlob(a.path);if(dead)return;
     const url=URL.createObjectURL(new Blob([blob],{type:a.type}));urls.add(url);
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
 function renderRow(m){
  const isMe=m.author_id===who, row=make('article',null,'chat-row'+(isMe?' chat-mine':''));
  const meta=make('div',null,'chat-meta'), time=make('time');
  time.dateTime=m.created_at;time.textContent=formatTime.format(new Date(m.created_at));
  meta.append(make('strong',isMe?'You':m.author_name),time);row.append(meta);
  if(m.expense_title)row.append(make('p','Expense: '+m.expense_title,'chat-ref'));
  if(m.body)row.append(messageText(m.body));
  if(m.attachment&&Object.hasOwn(mime,m.attachment.type))row.append(attachment(m.attachment));
  rendered.set(m.id,row);return row;
 }
 function ordered(){return Array.from(items.values()).sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));}
 function addRows(records,{prepend=false,scroll=false}={}){
  const atEnd=feed.scrollHeight-feed.scrollTop-feed.clientHeight<80, top=feed.scrollTop, old=feed.scrollHeight;
  for(const record of records)items.set(record.id,record);
  if(!items.size){
   if(!feed.querySelector('.chat-empty'))feed.replaceChildren(make('p','No messages yet. Start with a hello or link an expense.','chat-empty'));
   return;
  }
  feed.querySelector('.chat-empty')?.remove();
  let next=feed.firstChild;
  for(const record of ordered()){
   const el=rendered.get(record.id)??renderRow(record);
   if(next!==el)feed.insertBefore(el,next);
   else next=next.nextSibling;
  }
  if(prepend)feed.scrollTop=top+feed.scrollHeight-old;
  else if(atEnd||scroll)feed.scrollTop=feed.scrollHeight;
 }
 async function refresh(updatedGroup){
  if(updatedGroup?.id===current.id){current=updatedGroup;expenseOptions();}
  if(dead)return;
  if(refreshing){refreshAgain=true;return;}
  refreshing=true;
  try{
   const rows=await rpc('chat_list',{group_id:current.id});
   if(dead)return;
   if(first){earlier=rows.length===35;first=false;}
   addRows(rows);
   older.hidden=!earlier;
  }catch(e){if(first)say('Couldn’t load chat. Reconnect and try again.',true);}
  finally{refreshing=false;if(refreshAgain){refreshAgain=false;void refresh();}}
 }
 older.onclick=async()=>{
  if(waitingOlder||dead)return;
  const row=ordered()[0];if(!row)return;
  waitingOlder=true;older.disabled=true;
  try{
   const rows=await rpc('chat_list',{group_id:current.id,before_time:row.created_at,before_id:row.id});
   if(dead)return;
   earlier=rows.length===35;older.hidden=!earlier;addRows(rows,{prepend:true});
  }catch(e){say(e.message,true);}finally{waitingOlder=false;older.disabled=false;}
 };
 emojiBtn.onclick=()=>{emojiBox.hidden=!emojiBox.hidden;emojiBtn.setAttribute('aria-expanded',String(!emojiBox.hidden));};
 for(const item of emoji){
  const el=btn(item);el.onclick=()=>{
   if(busy)return;
   const at=input.selectionStart??input.value.length,end=input.selectionEnd??at;
   if(input.value.length-(end-at)+item.length>2000)return;
   input.setRangeText(item,at,end,'end');input.focus();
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
  busy=true;send.disabled=files.disabled=input.disabled=expenses.disabled=true;say(file?'Uploading attachment…':'Sending…');
  const key=JSON.stringify([body,eid,attachmentId]);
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
   input.value=files.value=expenses.value='';selected=attachmentId=draftId=lastKey=null;picked.hidden=true;
   say('');await refresh();feed.scrollTop=feed.scrollHeight;input.disabled=false;input.focus();
  }catch(e){say(e.message||'Message was not sent. Try again.',true);}
  finally{busy=false;send.disabled=files.disabled=input.disabled=expenses.disabled=false;}
 };
 const online=()=>void refresh();
 window.addEventListener('online',online);
 void refresh();
 return {refresh,destroy(){dead=true;window.removeEventListener('online',online);for(const url of urls)URL.revokeObjectURL(url);}};
}
