// Notifications carry no ledger data. Refresh snapshots through the existing
// authenticated RPCs, with a quiet fallback when a socket is unavailable.
export function liveGroups(client, invalidate, notifyChat=()=>{}) {
 const channels=new Map();
 let wanted=0, generation=0;
 const cap=40;
 return {
  async watch(ids) {
   const lease=++generation;
   const unique=[...new Set(ids)];
   const targets=new Set(unique.slice(0,cap));
   wanted=unique.length;
   for(const [id,state] of channels) if(!targets.has(id)){
    channels.delete(id);
    void client.removeChannel(state.channel);
   }
   if(!targets.size || [...targets].every(id=>channels.has(id)))return;
   try{await client.realtime.setAuth();}catch{return;}
   if(lease!==generation)return;
   for(const id of targets) if(!channels.has(id)){
    // Give quick switches a chance to finish unsubscribing before reusing the topic.
    const topic='evenly-group:'+id;
    if(client.getChannels().some(c=>c.topic==='realtime:'+topic))continue;
    const channel=client.channel(topic,{config:{private:true}});
    const state={channel,status:null};
    channels.set(id,state);
    channel.on('broadcast',{event:'changed'},()=>{
     if(channels.get(id)===state)invalidate(id);
    });
    for(const event of ['chat_changed','chat_read_changed','chat_state_changed'])channel.on('broadcast',{event},()=>{
     if(channels.get(id)===state)notifyChat(id,event);
    });
    channel.subscribe(status=>{
     if(channels.get(id)!==state)return;
     state.status=status;
     if(status==='SUBSCRIBED')invalidate(id); // Also catch anything missed while reconnecting.
     else if(status==='CLOSED'){
      channels.delete(id);
      void client.removeChannel(channel);
     }
    });
   }
  },
  needsCatchup(){return wanted!==channels.size||[...channels.values()].some(s=>s.status!=='SUBSCRIBED');}
 };
}
