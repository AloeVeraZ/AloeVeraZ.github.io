(function(){
  'use strict';
  // The list a motor or servo model is picked from, with a picture of what is under the pointer, on whichever side of the list has
  // room. The <select> stays as it is, so the keyboard, its change event and everything reading its value work as before.
  const A=()=>window.DeckDeviceArt,H=()=>window.DeckHardware,esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const SELECTS='select[data-wire-model],select[data-m-f="model"],select[data-wire-sensor-pick],select#sim-drive-family';
  // The Drivetrain list's choices are families: each shows its own real photo (mech:drive:*): the robot's own for the family it
  // has now (a 3-module swerve shows the 3-module photo, a differential one its own), else the family's default (4 modules).
  // A choice with no real photo shows none.
  const tagOf=(value,select)=>{if(select?.id==='sim-drive-family'){const C=window.DeckSimConfig;if(!C?.drivePhotoKey||!['mecanum','swerve'].includes(value))return '';const now=document.querySelector('#sim-drivetrain')?.value,fam=C.familyOf(now)?.family,same=fam===value||value==='swerve'&&fam==='diffSwerve',key=same&&C.driveOffered(now)?C.drivePhotoKey(now):C.drivePhotoKey(C.keyOf(value));return key&&A()?.photoOf(key)?key:'';}return H()?.pictureTag?.(value)||'';};
  // A part's real photo in place of its drawing ([data-fig] holds the drawing). A photo already read is put in at once, in
  // the same task as the figure is drawn, so the drawing never paints; one still being read (from this computer's folder, or
  // fetched once online) leaves the figure blank until it arrives (data-wait hides the drawing). The drawing shows only for a
  // kind with no photo at all, or when its photo cannot be had (never fetched, and offline). This works from the first draw:
  // figures dressed before install have their photos read as soon as it runs (it dresses the page again), and preload reads
  // the photos a page is about to show at start-up, so they are there by its first draw.
  let photo=null;const photos=new Map(),ready=new Map();
  const picture=tag=>{const key=A().photoKey(tag);if(!photo||!A().photoOf(key))return Promise.resolve(null);if(!photos.has(key))photos.set(key,Promise.resolve(photo(key)).catch(()=>null).then(u=>{if(u)ready.set(key,u);else photos.delete(key);return u;}));return photos.get(key);};
  const figure=(tag,cls)=>tag?`<span class="ce-fig ${cls}" data-fig="${esc(tag)}">${A().svg(tag,{title:false})}</span>`:`<span class="ce-fig empty ${cls}"></span>`;
  function put(f,url){const img=document.createElement('img'),o=A().photoOf(f.dataset.fig);img.alt='';img.src=url;if(o?.caption)img.title=`${o.caption} · ${o.site}`;f.replaceChildren(img);
    if(o?.kind==='component-photo'){const tag=document.createElement('span');tag.className='sim-photo-kind';tag.textContent=o.shows?`Part it uses: ${o.shows}`:'Part it uses';tag.title=img.title;f.append(tag);}
    f.classList.add('photo');delete f.dataset.wait;}
  const dress=root=>{if(!root||!A())return;for(const f of root.querySelectorAll('[data-fig]')){if(f.classList.contains('photo')||f.closest('.sim-mech-type[hidden]'))continue;const tag=f.dataset.fig,key=A().photoKey(tag);if(!A().photoOf(key))continue;
    const url=ready.get(key);if(url){put(f,url);continue;}f.dataset.wait='';
    // install has not run yet: the figure waits, and install dresses it.
    if(!photo)continue;void picture(tag).then(u=>{if(!f.isConnected)return;if(u)put(f,u);else delete f.dataset.wait;});}};
  const preload=tags=>Promise.all([...new Set(tags||[])].filter(Boolean).map(picture));
  function install(o){let menu=null,tip=null;photo=o.photo||(tag=>{const file=A()?.PHOTOS?.[tag]?.[2]?.file;return file?'assets/mechanisms/'+file:null;});
    // Browser preview has the bundled kit photos too.
    dress(document);
    const hideTip=()=>{tip?.remove();tip=null;};
    // Beside what it describes, on the side with room, and level with the row under the pointer.
    function showTip(tag,beside,row){if(!tag)return hideTip();if(tip?.dataset.tag!==tag){hideTip();tip=document.createElement('div');tip.className='ce-tip';tip.dataset.tag=tag;tip.innerHTML=figure(tag,'big');document.body.append(tip);dress(tip);}
      const w=tip.offsetWidth,h=tip.offsetHeight,b=beside.getBoundingClientRect(),r=row.getBoundingClientRect(),right=innerWidth-b.right-8,left=b.left-8;tip.style.left=(right>=w||right>=left?Math.min(b.right+8,innerWidth-w-8):Math.max(8,b.left-8-w))+'px';tip.style.top=Math.max(8,Math.min(r.top+r.height/2-h/2,innerHeight-h-8))+'px';}
    function close(){if(!menu)return;const m=menu;menu=null;m.backdrop.remove();m.remove();hideTip();m.select?.isConnected&&m.select.focus();}
    function open(select){close();hideTip();const m=document.createElement('div'),backdrop=document.createElement('div'),now=select.value;m.className='ce-menu';m.setAttribute('role','listbox');backdrop.className='ce-backdrop';
      const option=o=>{const tag=tagOf(o.value,select);return `<button type="button" role="option" class="ce-option${o.value===now?' chosen':''}" data-pick="${esc(o.value)}" data-tip-tag="${esc(tag)}" aria-selected="${o.value===now}"${o.disabled?' disabled':''}>${figure(tag,'small')}<span><b>${esc(o.textContent)}</b></span></button>`;};
      m.innerHTML=[...select.children].map(c=>c.tagName==='OPTGROUP'?`<h4>${esc(c.label)}</h4>${[...c.children].map(option).join('')}`:option(c)).join('');
      m.onclick=e=>{const b=e.target.closest('[data-pick]');if(!b)return;const v=b.dataset.pick;close();if(v!==now){select.value=v;select.dispatchEvent(new Event('change',{bubbles:true}));}};
      m.onpointerover=e=>{const b=e.target.closest('[data-tip-tag]');if(b)showTip(b.dataset.tipTag,m,b);};m.onpointerleave=hideTip;
      m.onkeydown=e=>{const all=[...m.querySelectorAll('[data-pick]:not(:disabled)')],i=all.indexOf(document.activeElement);if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const next=all[Math.max(0,Math.min(all.length-1,(i<0?0:i)+(e.key==='ArrowDown'?1:-1)))];next?.focus();if(next)showTip(next.dataset.tipTag,m,next);}};
      backdrop.onpointerdown=close;document.body.append(backdrop,m);menu=m;m.select=select;m.backdrop=backdrop;dress(m);
      const r=select.getBoundingClientRect(),w=Math.max(r.width,300),below=innerHeight-r.bottom-12,above=r.top-12;m.style.width=w+'px';m.style.left=Math.max(12,Math.min(r.left,innerWidth-w-12))+'px';m.style.maxHeight=Math.max(below,above)+'px';if(below>=above)m.style.top=r.bottom+6+'px';else m.style.bottom=innerHeight-r.top+6+'px';
      (m.querySelector('.chosen:enabled')||m.querySelector('[data-pick]:enabled'))?.focus();}
    document.addEventListener('mousedown',e=>{const s=e.button===0&&e.target.closest?.(SELECTS);if(!s||s.disabled)return;e.preventDefault();s.focus();open(s);},true);
    // Hovering the closed list shows the model it has.
    document.addEventListener('pointermove',e=>{if(menu)return;const s=e.target.closest?.(SELECTS),card=e.target.closest?.('[data-tip-tag]');if(s&&tagOf(s.value,s))showTip(tagOf(s.value,s),s,s);else if(card)showTip(card.dataset.tipTag,card,card);else if(tip)hideTip();});}
  window.DeckPartPicker={install,dress,preload,photoNow:tag=>A()?ready.get(A().photoKey(tag))||null:null};
})();
