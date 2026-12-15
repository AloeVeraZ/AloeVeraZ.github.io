// Browser side of the simulation host. Start the worker on first use so other
// views don't pay for loading DSIM or compiling WebAssembly.
(()=>{
  'use strict';
  const workerURL=new URL('physics-worker.js',document.currentScript.src);
  const pending=new Map(),listeners=new Set();
  let worker=null,nextId=0;
  function emit(event){for(const fn of listeners)fn(event);}
  function close(reason='Simulation closed.'){
    worker?.terminate();
    worker=null;
    for(const {reject} of pending.values())reject(Error(reason));
    pending.clear();
  }
  function start(){
    if(worker)return worker;
    const current=worker=new Worker(workerURL);
    current.onmessage=({data})=>{
      if(worker!==current)return;
      if(data.type!=='reply'){emit(data);return;}
      const call=pending.get(data.id);
      if(!call)return;
      pending.delete(data.id);
      if(data.ok)call.resolve(data.value);
      else call.reject(Error(data.error));
    };
    current.onerror=current.onmessageerror=e=>{
      if(worker!==current)return;
      const error=e.message||'The simulation worker stopped. Reload the simulation and try again.';
      close(error);
      emit({type:'host-exit',code:1,error});
    };
    return worker;
  }
  function sim(method,...args){
    return new Promise((resolve,reject)=>{
      const id=++nextId;
      start().postMessage({id,method,args});
      pending.set(id,{resolve,reject});
    });
  }
  function practiceInput(pad){worker?.postMessage({method:'practice-input',args:[pad]});}
  function onSim(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
  window.TorquePhysics={sim,onSim,practiceInput,close};
})();
