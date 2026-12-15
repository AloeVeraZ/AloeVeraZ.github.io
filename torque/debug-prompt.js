(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.DeckDebugPrompt=value;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // The pop-up that sends a team to Setup → Debug when a run finds something seriously wrong with one part: General chassis
  // tuning, Field camera's automatic calibration, Setup → Configure's motor check and Calibrate → Mechanisms' checks use it.
  // It names the part and what is wrong, asks the team to check it by hand first, and Open Setup → Debug opens Debug with that
  // motor, servo or sensor scrolled into view and outlined for a moment (flash). Debug stays as usable as ever, and the pop-up
  // closes with Close or Esc. Nothing here moves anything.
  //
  // ui/simulation.js gives the way to Debug once: host({open(fault) -> Promise}), where open shows Setup → Debug.
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const KIND={motor:'motor',servo:'servo',sensor:'sensor'};
  let host=null,open=null;
  // What the pop-up says. fault: {part (its name in the robot's configuration), kind ('motor'|'servo'|'sensor'), fault (what is
  // wrong, a sentence), check (what to look at by hand, a sentence)}. -> {title, lines}
  function words(f){const what=KIND[f?.kind]||'part';
    return {title:`Check the ${what} ${f?.part||''}`.trim(),
      lines:[f?.fault||'',`${f?.check||'Check its cable and port.'} Then run it by itself in Setup → Debug to see that it works.`].filter(Boolean)};}
  // Keep all the faults from this run together. Each Debug button opens its own motor.
  function show(input){
    const faults=(Array.isArray(input)?input:[input]).filter(f=>f?.part);
    if(typeof document!=='object'||!faults.length)return {close(){}};
    open?.close();
    const many=faults.length>1,dlg=document.createElement('dialog'),first=faults[0],w=words(first);
    dlg.className='cal-hand-dialog debug-prompt';dlg.setAttribute('aria-labelledby','debug-prompt-title');dlg.dataset.debugPrompt=first.part;
    const crossed=faults.every(f=>f.encoder?.part);
    const inspect=(f,i)=>`<button type="button" class="secondary" data-debug-prompt="open" data-fault-index="${i}" aria-label="Inspect ${esc(f.part)} in Debug">Inspect in Debug</button>`;
    const device=(part,port)=>`<strong>${esc(part)}</strong>${port?`<small>${esc(port)}</small>`:''}`;
    let details;
    if(crossed){
      details=`<table class="debug-port-table"><thead><tr><th scope="col">Powered motor</th><th scope="col">Encoder that counted</th></tr></thead><tbody>${faults.map((f,i)=>
        `<tr><td>${device(f.part,f.port)}${inspect(f,i)}</td><td>${device(f.encoder.part,f.encoder.port)}</td></tr>`).join('')}</tbody></table>
        <p>${esc(first.check)}</p>`;
    }else if(many){
      details=`<ul class="debug-fault-list">${faults.map((f,i)=>`<li><strong>${esc(f.part)}</strong><p>${esc(f.fault)} ${esc(f.check)}</p>${inspect(f,i)}</li>`).join('')}</ul>`;
    }else details=w.lines.map(l=>`<p>${esc(l)}</p>`).join('');
    const title=crossed?'Encoder ports don’t match':many?'Check these '+faults.length+' parts':w.title;
    dlg.innerHTML=`<h2 id="debug-prompt-title">${esc(title)}</h2>${details}<div class="button-row">${many||crossed?'':'<button type="button" class="primary" data-debug-prompt="open">Open Setup → Debug</button>'}<button type="button" class="secondary" data-debug-prompt="close">Close</button></div>`;
    let shut=false;const close=()=>{if(shut)return;shut=true;if(dlg.open)dlg.close();dlg.remove();if(open===me)open=null;},me={close};open=me;
    dlg.addEventListener('cancel',e=>{e.preventDefault();close();});
    dlg.addEventListener('click',e=>{const b=e.target.closest('button[data-debug-prompt]');if(!b)return;close();if(b.dataset.debugPrompt==='open')void host?.open?.(faults[Number(b.dataset.faultIndex||0)]);});
    document.body.appendChild(dlg);dlg.showModal();dlg.querySelector('[data-debug-prompt=open]')?.focus();return me;}
  // In Setup → Debug (box), the part's place: scrolled to and outlined (the .debug-flash class, ui/simulation.css) for holdMs.
  // Debug lays its ports out once it shows, and draws them again as readings come, so this waits up to `waitMs` for the part
  // and puts the outline back on whatever box is drawn for it until holdMs is over. -> Promise<element | null>
  async function flash(box,name,{waitMs=8000,holdMs=4000}={}){if(!box||!name)return null;const t0=Date.now();let el=null;
    const find=()=>[...box.querySelectorAll('[data-device]')].find(x=>x.dataset.device===name)||null;
    while(!(el=find())&&Date.now()-t0<waitMs)await new Promise(r=>setTimeout(r,100));
    if(!el)return null;el.classList.add('debug-flash');el.scrollIntoView?.({block:'center',behavior:'smooth'});
    const keep=new MutationObserver(()=>{const now=find();if(now&&!now.classList.contains('debug-flash'))now.classList.add('debug-flash');});keep.observe(box,{childList:true,subtree:true});
    setTimeout(()=>{keep.disconnect();for(const x of box.querySelectorAll('.debug-flash'))x.classList.remove('debug-flash');},holdMs);return el;}
  return {host:h=>{host=h;},show,flash,words,close:()=>open?.close()};
});
