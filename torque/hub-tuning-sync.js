(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.DeckHubTuningSync=api;
})(globalThis,()=>{
  // Row timestamps let a later repair on one computer coexist with an earlier run of a different check.
  function merge(a,b,history){
    const rows={...a?.progress?.rows};
    const stamp=(r,p)=>r?.updatedAt||r?.measuredAt||p?.at||'';
    for(const [id,row] of Object.entries(b?.progress?.rows||{})){
      if(!rows[id]||stamp(row,b.progress)>=stamp(rows[id],a?.progress))rows[id]=row;
    }
    const latest=(a?.progress?.at||'')>(b?.progress?.at||'')?a.progress:b?.progress||a?.progress;
    const runs=new Map();
    for(const r of [...(a?.runs||[]),...(b?.runs||[])])if(r.source==='control-hub')runs.set(JSON.stringify([r.id,r.at,r.session]),r);
    return {config:b?.config||a?.config,progress:latest?{...latest,rows}:null,
      runs:history.sanitize([...runs.values()].sort((x,y)=>x.at.localeCompare(y.at)))};
  }
  function create({target,transfer,storage,history,restore,status,busy}){
    let current='',loaded=false,working=false,retryAt=0,message='',deferred=null;
    const key=t=>'torque-hub-checks:'+JSON.stringify([t.serial,t.setupId,t.config]);
    const pending=k=>JSON.parse(storage.getItem(k)||'null');
    async function tick(update){
      const t=target(),k=t&&key(t),session=t&&JSON.stringify([k,t.connection]);
      if(current!==session){current=session;loaded=false;retryAt=0;message='';deferred=null;}
      if(!t){status('');return;}
      try{
        if(update){storage.setItem(k,JSON.stringify(merge(pending(k),{...update,config:t.config},history)));retryAt=0;}
        status(message);
        if(working||Date.now()<retryAt)return;
        if(deferred&&!busy()){const saved=deferred;deferred=null;restore(saved,t);}
        if(loaded&&!storage.getItem(k))return;
        working=true;
        try{
          const still=()=>{const v=target();return v&&key(v)===k&&v.connection===t.connection;};
          const {record}=await transfer('tuning-read',t);
          if(!still())return;
          const snapshot=storage.getItem(k),local=snapshot&&JSON.parse(snapshot);
          const combined=merge(record,local||{config:t.config},history);
          if(local){
            await transfer('tuning-write',{...t,record:combined});
            if(!still())return;
            if(storage.getItem(k)===snapshot)storage.removeItem(k);
          }
          loaded=true;
          if(record){if(busy())deferred=combined;else restore(combined,t);}
          message=record||local?'Checks synced to Control Hub over USB.':'Control Hub ready for checkpoints.';
        }finally{working=false;}
      }catch(e){if(current!==session)return;loaded=false;retryAt=Date.now()+10000;message='USB sync will retry. '+(e.message||e);}
      status(message);
    }
    return tick;
  }
  return {merge,create};
});
