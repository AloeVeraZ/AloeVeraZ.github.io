'use strict';
// A finger leaves :hover on whatever it last touched, so a tapped button would keep its hover look until the next tap
// somewhere else. While the last pointer was a finger the page is marked data-touch and the stylesheets' hover looks
// stand down (each :hover carries :not(:where([data-touch] *))); the next mouse or trackpad move brings them back. The
// Steam Deck's trackpads count as a mouse, so a media query on the primary pointer cannot tell the two apart.
(()=>{
  const root=document.documentElement;
  const touch=on=>{if(on)root.dataset.touch='';else if('touch' in root.dataset)delete root.dataset.touch;};
  addEventListener('pointerdown',e=>touch(e.pointerType==='touch'),{capture:true,passive:true});
  addEventListener('pointermove',e=>{if(e.pointerType!=='touch')touch(false);},{capture:true,passive:true});
})();

// Disabled native buttons do not fire click events. Pointer events still reach
// the document, including when a button is drawn again inside a modal dialog.
(()=>{
  const selector='button:disabled,button[aria-disabled="true"]';
  let target,tip,observer;
  function reason(b){
    const d=b.dataset;
    if(d.disabledReason)return d.disabledReason;
    if(b.hasAttribute('data-view-only'))return 'Make a copy of this example to edit it.';
    if(b.matches('[aria-busy=true]'))return 'Wait for this operation to finish.';
    if(d.assignSide)return 'Select a face on the CAD model first.';
    if(d.zoom)return d.zoom==='in'?'The field is at maximum zoom.':'The whole field already fits.';
    if(d.move)return +d.move<0?'This is the first path.':'This is the last path.';
    if(d.setupAct)return d.setupAct==='clone'?'Remove a robot first. You can keep 20 robots.':'Keep at least one robot. Built-in robots cannot be changed.';
    if(b.id==='sim-add-path'||d.duplicate!=null)return 'A route can have up to 32 paths.';
    if(['sim-pause','sim-play'].includes(b.id))return 'Start a run before playing or pausing it.';
    if(b.id==='sim-field-next')return document.querySelector('#sim-tab-plan')?.title||'Check the field dimensions first.';
    if(b.id==='rs-scan'||b.id==='rs-new')return 'Connect and read the Control Hub first.';
    if(b.matches('.sim-pin-pages button'))return b.textContent==='Previous'?'This is the first page.':'This is the last page.';
    if(b.textContent.trim()==='Live')return 'Drag the timeline back to review an earlier point first.';
    const described=(b.getAttribute('aria-describedby')||'').split(/\s+/).map(id=>id&&document.getElementById(id)?.textContent.trim()).filter(Boolean).join(' ');
    if(described)return described;
    if(b.title&&b.title!==b.textContent.trim())return b.title;
    const panel=b.closest('section, [role=tabpanel], dialog');
    const issue=panel?.querySelector('[role=alert]:not(:empty),.notice.warn,.cal-sense-note.bad,[role=status]:not(:empty)');
    if(issue?.innerText?.trim())return issue.innerText.trim();
    return 'Complete the current step to use this control.';
  }
  function hide(){
    observer?.disconnect();
    if(target&&tip){
      const rest=(target.getAttribute('aria-describedby')||'').split(/\s+/).filter(id=>id&&id!==tip.id);
      if(rest.length)target.setAttribute('aria-describedby',rest.join(' '));else target.removeAttribute('aria-describedby');
    }
    tip?.remove();target=null;
  }
  function show(e){
    const b=e.target.closest?.(selector);
    if(!b||b===target)return;
    hide();target=b;
    tip??=Object.assign(document.createElement('div'),{id:'disabled-reason',role:'tooltip',popover:'manual'});
    tip.textContent=reason(b);
    (b.closest('dialog[open]')||document.body).append(tip);
    b.setAttribute('aria-describedby',((b.getAttribute('aria-describedby')||'')+' '+tip.id).trim());
    tip.showPopover();
    const r=b.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
    tip.style.left=Math.max(6,Math.min(innerWidth-w-6,r.left+(r.width-w)/2))+'px';
    tip.style.top=Math.max(6,r.bottom+h+12<=innerHeight?r.bottom+6:r.top-h-6)+'px';
    observer??=new MutationObserver(()=>{if(target&&(!target.isConnected||!target.matches(selector)||!target.getClientRects().length))hide();});
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled','aria-disabled','hidden','open']});
  }
  addEventListener('pointerover',e=>{if(e.pointerType!=='touch')show(e);},true);
  addEventListener('pointerdown',e=>{if(e.pointerType==='touch'){hide();show(e);}},true);
  addEventListener('pointerout',e=>{if(e.pointerType!=='touch'&&target&&!target.contains(e.relatedTarget))hide();},true);
  addEventListener('focusin',show,true);
  addEventListener('focusout',hide,true);
  addEventListener('keydown',e=>{if(e.key==='Escape')hide();},true);
  for(const event of ['blur','scroll','resize'])addEventListener(event,hide,{capture:true,passive:true});
})();
