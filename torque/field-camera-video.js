(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DeckFieldCameraVideo=api;})(globalThis,()=>{
  'use strict';
  const MAX_MS=60000,MAX_BYTES=32*1024*1024;
  const TYPES=['video/webm;codecs=vp8','video/webm;codecs=vp9','video/webm','video/mp4'];
  function format(Recorder=globalThis.MediaRecorder){
    if(typeof Recorder!=='function')return null;
    const mimeType=TYPES.find(type=>Recorder.isTypeSupported?.(type));
    return mimeType?{mimeType,ext:mimeType.startsWith('video/mp4')?'mp4':'webm'}:null;
  }

  // The local camera owns its input track. Only a track made for this recorder, such as
  // the Pi canvas capture track, is released when the recording ends.
  function record({track,owned=false,source,dependency,still=()=>true,Recorder=globalThis.MediaRecorder,
    Stream=globalThis.MediaStream,maxMs=MAX_MS,maxBytes=MAX_BYTES,now=()=>performance.now()}){
    maxMs=Math.min(MAX_MS,maxMs);maxBytes=Math.min(MAX_BYTES,maxBytes);
    const kind=format(Recorder);
    let media;
    try{
      if(!kind||typeof Stream!=='function'||track?.kind!=='video'||track.readyState!=='live'||!['local','pi'].includes(source)||!dependency||
        !Number.isFinite(maxMs)||maxMs<=0||!Number.isFinite(maxBytes)||maxBytes<=0||!still())
        throw Error('Recording is unavailable for this camera.');
      media=new Recorder(new Stream([track]),{mimeType:kind.mimeType,videoBitsPerSecond:2_000_000});
    }catch(e){if(owned)track?.stop();throw e;}

    const startedAt=new Date().toISOString(),start=now();
    let complete,deadline,stopTimer,ended=false,stopping=false,discard=false,truncated=false,bytes=0,seconds=0;
    const chunks=[],done=new Promise(resolve=>{complete=resolve;});
    const inScope=()=>track.readyState==='live'&&still();
    function clean(){
      clearTimeout(deadline);clearTimeout(stopTimer);
      track.removeEventListener?.('ended',cancel);
      media.removeEventListener('dataavailable',data);
      media.removeEventListener('stop',stop);
      media.removeEventListener('error',cancel);
      if(owned)track.stop();
    }
    function settle(evidence){
      if(ended)return;
      ended=true;clean();chunks.length=0;complete(evidence);
    }
    function end(){
      if(ended||stopping)return;
      stopping=true;clearTimeout(deadline);seconds=Math.min(maxMs,Math.max(0,now()-start))/1000;
      stopTimer=setTimeout(()=>settle(null),2000);
      try{if(media.state!=='inactive')media.stop();}
      catch{settle(null);}
    }
    function cancel(){discard=true;chunks.length=0;end();}
    function data(event){
      if(ended||discard)return;
      if(!inScope()){cancel();return;}
      const chunk=event.data;
      if(!chunk?.size)return;
      if(bytes+chunk.size>maxBytes){cancel();return;}
      bytes+=chunk.size;chunks.push(chunk);
    }
    function stop(){
      if(discard||!inScope()||!bytes){settle(null);return;}
      const mimeType=media.mimeType||kind.mimeType;
      const blob=new Blob(chunks,{type:mimeType});
      settle({blob,mimeType,ext:kind.ext,bytes,seconds,source,dependency,startedAt,endedAt:new Date().toISOString(),truncated});
    }
    media.addEventListener('dataavailable',data);
    media.addEventListener('stop',stop);
    media.addEventListener('error',cancel);
    track.addEventListener?.('ended',cancel);
    try{
      media.start(500);
      deadline=setTimeout(()=>{truncated=true;end();},maxMs);
    }catch(e){settle(null);throw e;}
    const finish=()=>{if(!inScope())cancel();else end();return done;};
    return {finish,cancel,done};
  }
  return {format,record,MAX_MS,MAX_BYTES};
});
