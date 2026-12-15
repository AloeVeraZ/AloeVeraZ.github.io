// Nothing from the app (including its hardware support) runs on the unsupported page.
(() => {
  const nav=navigator, ua=nav.userAgent;
  const desktop=!nav.userAgentData?.mobile&&!/Android|iPhone|iPad|iPod|Mobile/i.test(ua)&&
    !(nav.platform==='MacIntel'&&nav.maxTouchPoints>1);
  const chromium=/\b(?:HeadlessChrome|Chrome|Chromium)\/\d+/.test(ua);
  const title=document.querySelector('#web-title'), note=document.querySelector('#web-note');
  if(!desktop||!chromium||!window.WebAssembly||!window.Worker||!window.structuredClone||!window.HTMLDialogElement){
    title.textContent='Open Torque in a supported browser';
    note.textContent='Torque needs a desktop Chromium browser. Safari, Firefox and mobile browsers aren’t supported.';
    document.querySelector('#web-browsers').hidden=false;
    return;
  }
  if(!window.isSecureContext||!['https:','http:'].includes(location.protocol)){
    title.textContent='Open Torque over HTTPS';
    note.textContent='A secure connection is needed for offline files and USB access.';
    return;
  }
  try{
    if(!window.indexedDB||!window.localStorage)throw Error();
  }catch{
    title.textContent='Allow site storage for Torque';
    note.textContent='Torque needs browser storage to keep your projects and settings on this computer. Allow site storage, then reload.';
    return;
  }
  const list=document.currentScript.dataset.scripts.split(' ');
  const app=document.querySelector('#application');
  document.body.append(document.importNode(app.content,true));
  app.remove();
  const welcome=document.querySelector('#web-welcome');
  document.body.classList.add('web-loading');
  let failed=false;
  const onError=()=>{failed=true;};
  window.addEventListener('error',onError);
  Promise.all(list.map(file=>new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.async=false;s.src=file;
    s.onload=resolve;s.onerror=()=>reject(Error('Could not load '+file+'. Reconnect to the internet and reload Torque.'));
    document.head.append(s);
  }))).then(()=>{
    if(failed||!window.deck?.webReady)throw Error('A part of Torque failed to open. Reconnect to the internet and reload Torque.');
    window.deck.webReady();
    welcome.remove();document.body.classList.remove('web-loading');
  }).catch(error=>{title.textContent='Torque couldn’t start';note.textContent=error.message;})
    .finally(()=>window.removeEventListener('error',onError));
})();
