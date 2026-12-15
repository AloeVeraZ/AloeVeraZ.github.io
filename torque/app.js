'use strict';
const prefs={get:(key,fallback)=>{try{return localStorage.getItem(key)??fallback;}catch{return fallback;}},set:(key,value)=>{try{localStorage.setItem(key,value);}catch{}},remove:key=>{try{localStorage.removeItem(key);}catch{}}};
const $=s=>document.querySelector(s),api=window.deck;let state={page:'drive',robots:[],loading:false},hardware={},wifi={ssid:''},pendingWifi=null,pendingAuth=null,listKey='',nearbyNetworks=[],selectedNetwork=null,scanPromise=null;
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function toast(text){$('#toast').textContent=text;$('#toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').hidden=true,5000);}
async function task(fn){try{return await fn();}catch(e){toast(e.message);}}
function setBusy(b){for(const id of ['open-wifi','open-usb','open-robot'])$('#'+id).disabled=b;}
function formRobot(){const ftc=$('#robot-ftc').checked;return {id:$('#robot-id').value||undefined,url:$('#robot-url').value.trim()||(ftc?'192.168.43.1':''),name:$('#robot-name').value,kind:ftc?'ftc':'auto'};}
async function openRobot(robot){
  setBusy(true);
  try{
    const result=await api.open(robot);if(!result?.needsWifi)return;
    const ssid=result.needsWifi.ssid,info=await joinWifi(ssid);
    if(info.needsSystem){await requestSystemWifi(ssid,robot);return;}
    const resumed=await api.open(robot);
    if(resumed?.needsWifi)throw Error(`The device hasn’t confirmed a connection to ${ssid}. Check the Wi-Fi menu and try again.`);
  }finally{setBusy(false);}
}
function setMenu(open){$('#menu').hidden=!open;$('#more').setAttribute('aria-expanded',String(open));if(open)$('#menu-keyboard').focus({preventScroll:true});syncOverlay();}
function showPage(page){if(page===state.page)window.scrollTo({top:0,behavior:'instant'});void task(()=>api.page(page));setMenu(false);closeWifiPicker();}
function showRobotLibrary(){showSettingsSection('robots');showPage('settings');}
$('.brand').onclick=event=>{event.preventDefault();showPage('drive');};
// A property or attribute written only when it changes: the network and the session clock are read every second, and
// writing the same value again still changes the page, which kept every page busy while nothing happened.
const putIf=(el,prop,value)=>{if(el&&el[prop]!==value)el[prop]=value;},attrIf=(el,name,value)=>{if(el&&el.getAttribute(name)!==value)el.setAttribute(name,value);};
let joiningSsid=null;
/* Which of the Wi-Fi icon's four parts (from shortest to tallest) are lit at a signal level of 0 to 4. */
const wifiParts=window.wifiParts=level=>[1,2,3,4].map(n=>n<=level);
function drawWifiBars(button,bars){const lit=wifiParts(bars);button.querySelectorAll('.bar').forEach((part,i)=>part.toggleAttribute('data-on',lit[i]));}
async function joinWifi(ssid){joiningSsid=ssid;network(wifi);try{return await api.join(ssid);}finally{joiningSsid=null;network(wifi);}}
function network(info){
  wifi=info||{};robotDiscovery.network(wifi);
  const joining=joiningSsid!==null,chip=$('#network-chip'),named=wifi.connected&&!wifi.nameHidden&&wifi.ssid;
  const unknown=!wifi.connected&&wifi.native===false;
  const chipName=api.web?'Wi-Fi':joining?`Connecting to ${joiningSsid}…`:named||(wifi.connected?'Wi-Fi connected':unknown?'Wi-Fi status unavailable':'Connect to Wi-Fi');
  const bars=wifi.connected&&!joining?Math.min(4,Math.max(0,Number(wifi.bars)||0)):0;
  chip.toggleAttribute('data-joining',joining);drawWifiBars(chip,bars);
  chip.toggleAttribute('data-signal-unknown',!!wifi.connected&&!joining&&!bars);
  const label=joining||unknown?chipName:named?`Connected to ${named}`:wifi.connected?'Wi-Fi connected':'Wi-Fi not connected';
  const signal=bars?`, ${bars} of 4 bars`:'';
  putIf($('#network-chip span'),'textContent',chipName);putIf(chip,'title',label+signal);attrIf(chip,'data-bars',String(bars));attrIf(chip,'aria-label',label+signal+'. Open the Wi-Fi list');
  putIf($('#network-chip .dot'),'className',`dot${wifi.connected?' live':''}`);
  // A Mac shows the name only to the Torque Wi-Fi app allowed to use Location Services; say where to allow it when it is not.
  const location=wifi.connected&&!named&&['denied','off'].includes(wifi.location)?wifi.location:'';
  putIf($('#wifi-summary'),'textContent',api.web?'Join the robot’s network in your computer’s Wi-Fi settings. Return to Drive and open Program & Manage.':named?`Connected to ${named}.`:location==='off'?'Connected. macOS shows the network’s name only to apps allowed to use Location Services. Turn on Location Services, then Torque Wi-Fi, in System Settings → Privacy & Security → Location Services.':location?'Connected. macOS shows the network’s name only to apps allowed to use Location Services. Turn on Torque Wi-Fi in System Settings → Privacy & Security → Location Services.':wifi.connected?'Connected. The device has hidden the network name.':wifi.message||'Not connected.');
  $('#wifi-location').hidden=!location;
  putIf($('#drive-wifi-status'),'textContent',api.web?'Join the Hub’s Wi-Fi to open its console, or plug in USB-C to check software versions.':wifi.connected?'Wi-Fi connected. Use the hub’s network to drive.':unknown?'Check your device’s Wi-Fi settings or connect over USB.':'Join your robot’s Wi-Fi or plug in its USB-C cable.');
  showRobotNetwork();
  $('#wifi-disconnect-current').hidden=!(wifi.connected&&!named);
  if(!$('#wifi-popover').hidden)renderNetworks();
  if(pendingWifi&&wifi.connected&&!wifi.nameHidden&&wifi.ssid===pendingWifi.ssid){
    const robot=pendingWifi.robot;closeWifiDialog();
    if(robot)void task(()=>openRobot(robot));
  }else if(pendingWifi)showSystemWifiMessage();
  renderLibrary();}
function setKind(ftc){$('#robot-ftc').checked=ftc;for(const b of document.querySelectorAll('[data-robot-kind]'))b.setAttribute('aria-pressed',String((b.dataset.robotKind==='ftc')===ftc));$('#robot-url').placeholder=ftc?'192.168.43.1':'192.168.4.1';$('#robot-discovery').hidden=ftc||!!api.web;}
function showRobotForm(save,robot){
  const dialog=$('#robot-options');dialog.dataset.action=save?'save':'connect';
  $('#robot-id').value=robot?.id||'';$('#robot-url').value=robot?.url||'';$('#robot-name').value=robot?.autoName?'':robot?.name||'';
  $('#add-title').textContent=save?(robot?'Edit saved robot':'Add a robot'):'Connect by address';
  $('#open-robot').hidden=save;$('#save-robot').hidden=!save;$('#save-robot').textContent=robot?'Save changes':'Save robot';
  $('#robot-form-error').hidden=true;setKind(robot?robot.kind==='ftc':save);
  showRobotNetwork();dialog.showModal();syncOverlay();$('#robot-url').focus();
}
const hostOf=url=>{try{const u=new URL(url.includes('://')?url:'http://'+url);return u.hostname==='usb.control-hub'?'USB-C':u.host;}catch{return url;}};
function showRobotNetwork(){
  const saved=state.robots?.find(r=>r.id===$('#robot-id').value);
  const ssid=saved?saved.ssid:wifi.connected&&!wifi.nameHidden?wifi.ssid:'';
  putIf($('#robot-network'),'textContent',hostOf($('#robot-url').value.trim())==='USB-C'?'USB connection':ssid||'Any network');
}
$('#robot-url').addEventListener('input',showRobotNetwork);
function since(t){const m=Math.round((Date.now()-t)/60000);return m<1?'just now':m<60?`${m} min ago`:m<1440?`${Math.round(m/60)} h ago`:`${Math.round(m/1440)} d ago`;}
// Use the same manufacturer's photo as Setup, including its offline cache.
let hubPhoto;
function showHubPhoto(mark){
  if(!api.devicePhoto)return;
  hubPhoto??=api.devicePhoto('#ControlHub').catch(()=>null);
  void hubPhoto.then(url=>{
    if(!url||!mark.isConnected)return;
    const picture=new Image();picture.alt='';picture.onload=()=>mark.replaceChildren(picture);picture.src=url;
  });
}
showHubPhoto($('.hub-picture'));
function renderLibrary(force=false){
  const key=JSON.stringify([state.robots,wifi.ssid,state.robot?.id,!!state.url,$('#library-search').value]);if(key===listKey&&!force)return;listKey=key;
  // Wi-Fi helps find a saved profile. Drive orders only successful connections, regardless of network.
  const query=$('#library-search').value.toLowerCase(),all=state.robots||[],here=r=>!!r.ssid&&r.ssid===wifi.ssid,robots=all.filter(r=>`${r.name} ${r.url} ${r.ssid}`.toLowerCase().includes(query)).sort((a,b)=>here(b)-here(a));
  const recents=(api.web?all.map(r=>({...r,lastConnectedAt:r.lastOpened})):all).filter(r=>Number.isFinite(r.lastConnectedAt)&&r.lastConnectedAt>0).sort((a,b)=>b.lastConnectedAt-a.lastConnectedAt).slice(0,5);
  const connect=r=>void task(()=>state.url&&state.robot?.id===r.id?showPage('drive'):openRobot({id:r.id}));
  $('#recent-robots').replaceChildren(...recents.map(r=>{
    const button=el('button','recent-robot'),network=r.ssid||hostOf(r.url),current=state.url&&state.robot?.id===r.id;
    button.type='button';button.title=r.name+' · '+r.url;button.setAttribute('aria-label',(current?'Back to ':'Connect to ')+r.name+' · '+network);
    button.append(el('strong','',r.name),el('small','',network),el('span','',current?'Resume':'Connect'));button.onclick=()=>connect(r);return button;
  }));
  $('#recent-empty').hidden=recents.length>0;
  // A row arrives once: drawn again (a save, a new Wi-Fi), it stays where it is instead of rising in a second time.
  const shown=renderLibrary.shown||new Set();renderLibrary.shown=new Set(robots.map(r=>r.id));
  $('#robot-list').replaceChildren(...robots.map((r,i)=>{const row=el('article','saved-row'+(here(r)?' here':'')+(state.robot?.id===r.id&&state.url?' open':'')+(shown.has(r.id)?' stays':'')),kind=el('span',r.kind==='ftc'?'robot-kind-mark hub-picture':'robot-kind-mark'),name=el('div','saved-name'),meta=el('small','',[hostOf(r.url),here(r)?'on this Wi-Fi':r.ssid?`on ${r.ssid}`:'any Wi-Fi',api.web&&r.lastOpened?`opened ${since(r.lastOpened)}`:r.lastConnectedAt?`connected ${since(r.lastConnectedAt)}`:''].filter(Boolean).join(' · '));
    row.style.setProperty('--i',String(Math.min(i,8)));kind.setAttribute('aria-hidden','true');
    kind.innerHTML=`<svg class="ui-icon" viewBox="0 0 24 24"><use href="#glyph-${r.kind==='ftc'?'cpu':'globe'}"/></svg>`;
    if(r.kind==='ftc')showHubPhoto(kind);
    name.append(el('strong','',r.name),meta);name.querySelector('strong').title=r.name;meta.title=r.url;
    const actions=el('div','saved-actions'),open=el('button','secondary',state.robot?.id===r.id&&state.url?'Back to it':'Connect'),change=el('button','edit text-button quiet','Edit'),remove=el('button','delete text-button quiet removes','Delete');
    open.onclick=()=>connect(r);change.onclick=()=>showRobotForm(true,r);remove.onclick=()=>void task(()=>api.remove(r.id));actions.append(open,change,remove);row.append(kind,name,actions);return row;}));
  $('#library-empty').hidden=robots.length>0;
  $('#library-empty-art').toggleAttribute('hidden',all.length>0);
  $('#library-empty-title').textContent=all.length?'No robots match your search':'No saved robots yet';
  $('#library-empty-text').textContent=all.length?'Try part of its name or address.':'Add an address or connect to a robot from Drive.';
  $('#library-search').hidden=all.length<6&&!query;
}
const robotFullscreen=window.DeckRobotFullscreen.create(api),touchscreen=window.DeckTouchUI.create({handheld:()=>hardware.builtInController,enabled:()=>$('#touch-keyboard-auto').checked});window.DeckNumberSliders.attach(document.body);
document.addEventListener('click',event=>{if(event.pointerType==='touch'&&state.page==='drive')setTimeout(()=>void api.robotFocus?.().catch(()=>{}),0);});
const simulation=window.DeckSimulation.create($('#simulation-view'),{calibrate:$('#calibrate-view'),setup:$('#setup-view'),export:$('#export-view')});
const robotDiscovery=window.DeckRobotDiscovery.create({api,found:robot=>{$('#robot-url').value=robot.url;showRobotNetwork();setKind(robot.kind==='ftc');$('#robot-url').focus();}});
for(const b of document.querySelectorAll('[data-robot-kind]'))b.onclick=()=>setKind(b.dataset.robotKind==='ftc');setKind(true);
document.addEventListener('robot-fullscreen-error',event=>toast(event.detail));
function render(next){
  putIf($('#workspace-title'),'textContent',({setup:'Setup',calibrate:'Calibrate',simulation:'Simulate',export:'Export'})[next.page]||'');
  if(next.page!==state.page||next.loading)touchscreen.hide();state=next;if(editing&&state.page!=='settings')closeEditor(true,false);robotFullscreen.render(state);if(next.network)network(next.network);const robotUp=!!state.url||!!state.loading||!!state.error,connect=state.page==='connect'||state.page==='drive'&&!robotUp;$('#connect-view').hidden=!connect;$('#drive-view').hidden=!(state.page==='drive'&&robotUp);$('#settings-view').hidden=state.page!=='settings';
  $('#robots-page').hidden=!state.url;$('#connect-back').hidden=!(state.page==='connect'&&state.url&&!state.error);$('#connect-back-text').textContent=`${state.title||'Your robot'} is still connected.`;$('#simulation-view').hidden=state.page!=='simulation';$('#calibrate-view').hidden=state.page!=='calibrate';$('#setup-view').hidden=state.page!=='setup';$('#export-view').hidden=state.page!=='export';simulation.activate(state.page==='simulation');simulation.calibrate(state.page==='calibrate');simulation.setup(state.page==='setup');simulation.exporting(state.page==='export');$('#drive-tab').classList.toggle('active',state.page==='drive'||state.page==='connect');$('#simulate-tab').classList.toggle('active',state.page==='simulation');$('#robot-setup-tab').classList.toggle('active',state.page==='setup');$('#robot-setup-tab').setAttribute('aria-current',state.page==='setup'?'page':'false');$('#calibrate-tab').classList.toggle('active',state.page==='calibrate');$('#calibrate-tab').setAttribute('aria-current',state.page==='calibrate'?'page':'false');$('#export-tab').classList.toggle('active',state.page==='export');$('#export-tab').setAttribute('aria-current',state.page==='export'?'page':'false');$('#menu-settings').setAttribute('aria-current',state.page==='settings'?'page':'false');const displayUrl=state.url||'No robot open';if($('#current-url').textContent!==displayUrl)$('#current-url').textContent=displayUrl;$('#drive-tab').setAttribute('aria-current',state.page==='drive'||state.page==='connect'?'page':'false');$('#simulate-tab').setAttribute('aria-current',state.page==='simulation'?'page':'false');$('#page-status').dataset.kind=state.error?'error':'loading';$('#robot-title').textContent=state.title||'Ready to connect';$('#page-dot').className=`dot${state.error?' error':state.robot&&!state.loading?' live':''}`;$('#close-page').hidden=!state.url;$('#manager-close').hidden=!state.manager;$('#view-kind').textContent=state.kind==='ftc'?(state.manager?'Program & Manage · on the robot':'FTC Driver Station'):'Robot web UI';$('#drive-view').classList.toggle('station-view',state.kind==='ftc'&&!state.manager&&!!state.url&&!state.loading&&!state.error);$('#back').disabled=!state.url;$('#reload').disabled=!state.url;$('#page-status').hidden=!state.loading&&!state.error;$('#page-status-title').textContent=state.error?(state.recovering?'Robot connection paused':'Robot page unavailable'):'Opening robot…';$('#page-status-message').textContent=state.error||state.url;$('#retry').hidden=!state.error;$('#error-settings').hidden=!state.error;renderLibrary();renderExtras();sendStationLook();if(state.page==='settings')renderThemes();void bounds();}
function bounds(){if(state.page!=='drive'||state.robotFullscreen)return Promise.resolve();const r=$('#robot-mount').getBoundingClientRect();return api.bounds({x:r.x,y:r.y,width:r.width,height:r.height}).catch(()=>{});}
$('#drive-tab').onclick=()=>showPage('drive');$('#robot-setup-tab').onclick=()=>showPage('setup');$('#calibrate-tab').onclick=()=>showPage('calibrate');$('#simulate-tab').onclick=()=>showPage('simulation');$('#export-tab').onclick=()=>showPage('export');for(const b of document.querySelectorAll('[data-flow]'))b.onclick=()=>{simulation.flow(b.dataset.flow);showPage(simulation.pageOf(b.dataset.flow));};$('#network-chip').onclick=()=>$('#wifi-popover').hidden?openWifiPicker():closeWifiPicker();$('#robots-page').onclick=()=>showPage('connect');$('#connect-back-button').onclick=()=>showPage('drive');
$('#more').onclick=()=>setMenu($('#menu').hidden);$('#menu-settings').onclick=()=>showPage('settings');$('#menu-updates').onclick=()=>void task(showUpdates);$('#menu-library').onclick=showRobotLibrary;$('#manage-robots').onclick=showRobotLibrary;$('#menu-shortcuts').onclick=()=>openInfo('#shortcuts-dialog');$('#menu-credits').onclick=()=>openInfo('#credits-dialog');$('#menu-fullscreen').onclick=()=>void task(async()=>{await api.fullscreen();setMenu(false);});$('#menu-quit').onclick=()=>void api.quit();
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#menu')&&!e.target.closest('#more'))setMenu(false);});
$('#menu').addEventListener('keydown',event=>{
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
  const items=Array.from($('#menu').querySelectorAll('button:enabled')).filter(button=>!button.closest('[hidden]')),i=items.indexOf(document.activeElement);
  const step=event.key==='ArrowDown'?1:-1;
  const next=event.key==='Home'?0:event.key==='End'?items.length-1:(i+step+items.length)%items.length;
  event.preventDefault();items[next].focus();
});
$('#menu').addEventListener('focusout',event=>{if(event.relatedTarget&&event.relatedTarget!==$('#more')&&!$('#menu').contains(event.relatedTarget))setMenu(false);});
// Keyboard shortcuts and the credits: from the menu and from Settings, each in a dialog of its own.
function openInfo(sel){setMenu(false);$(sel).showModal();syncOverlay();}
for(const d of document.querySelectorAll('.info-dialog')){d.querySelector('[data-close]').onclick=()=>{d.close();syncOverlay();};d.addEventListener('close',()=>syncOverlay());}
document.addEventListener('keydown',e=>{if(e.key!=='Escape'||document.querySelector('dialog[open]'))return;if(!$('#menu').hidden){setMenu(false);$('#more').focus({preventScroll:true});}if(!$('#wifi-popover').hidden){closeWifiPicker();$('#network-chip').focus();}});
$('#other-connection').onclick=()=>showRobotForm(false);
$('#add-saved-robot').onclick=()=>showRobotForm(true);
$('#open-wifi').onclick=()=>void task(()=>openRobot({url:'192.168.43.1',kind:'ftc'}));
$('#open-usb').onclick=()=>void task(()=>openRobot({url:'usb.control-hub',name:'Control Hub (USB)',kind:'ftc'}));
$('#robot-form').onsubmit=async e=>{
  e.preventDefault();const dialog=$('#robot-options'),robot=formRobot(),save=dialog.dataset.action==='save',submit=save?$('#save-robot'):$('#open-robot');
  if(submit.disabled)return;
  if(!robot.url){$('#robot-form-error').textContent='Enter the robot’s IP address or URL.';$('#robot-form-error').hidden=false;$('#robot-url').focus();return;}
  submit.disabled=true;$('#robot-form-error').hidden=true;
  try{
    if(save){await api.save(robot);toast('Robot address saved on this device.');}else await openRobot(robot);
    dialog.close();
  }catch(error){$('#robot-form-error').textContent=error.message;$('#robot-form-error').hidden=false;}
  finally{submit.disabled=false;}
};
$('#cancel-robot-edit').onclick=()=>$('#robot-options').close();
$('#robot-options').addEventListener('close',()=>{robotDiscovery.reset();syncOverlay();});
$('#library-search').oninput=()=>renderLibrary();$('#close-page').onclick=()=>void task(()=>api.close());$('#manager-close').onclick=()=>void task(()=>api.managerClose());api.onNotice?.(toast);$('#reload').onclick=()=>void task(()=>api.reload());$('#back').onclick=()=>void task(()=>api.back());$('#retry').onclick=()=>void task(()=>openRobot(state.robot?.id?{id:state.robot.id}:{...state.robot,url:state.url}));$('#error-settings').onclick=()=>showPage('connect');
// Opening the picker reads the device's network list. Refresh asks the device for a fresh scan.
let wifiRescanTimer=null;const wifiRows=new Map();
function closeWifiPicker(){clearTimeout(wifiRescanTimer);if($('#wifi-popover').hidden)return;$('#wifi-popover').hidden=true;$('#network-chip').setAttribute('aria-expanded','false');selectedNetwork=null;$('#wifi-connect-panel').hidden=true;syncOverlay();}
function selectNetwork(ssid){selectedNetwork=ssid;renderNetworks();}
function renderNetworks(){
  const current=wifi.connected&&!wifi.nameHidden?wifi.ssid:'';
  // Known networks (the one this computer is on, then those saved on it or given by a robot over its cable) above the others, in
  // one list that scrolls. Each keeps the order the scan gave it, so rows do not jump under the pointer.
  const others=nearbyNetworks.filter(n=>n.ssid!==current);
  const known=[...(current?[nearbyNetworks.find(n=>n.ssid===current)||{ssid:current}]:[]),...others.filter(n=>n.saved)],unknown=others.filter(n=>!n.saved);
  const row=n=>{
    let b=wifiRows.get(n.ssid);if(!b){b=el('button','wifi-row');b.type='button';b.setAttribute('role','option');const name=el('div');name.append(el('strong','',n.ssid),el('small'));b.append(name,$('#network-chip .network-icon').cloneNode(true));b.onclick=()=>selectNetwork(n.ssid);wifiRows.set(n.ssid,b);}
    const connected=n.ssid===current,selected=selectedNetwork===n.ssid;
    b.classList.toggle('active',connected);b.classList.toggle('selected',selected);attrIf(b,'aria-selected',String(selected));
    const bars=connected?wifi.bars??n.bars:n.bars;
    drawWifiBars(b,bars);putIf(b,'title',bars?`${bars} of 4 signal bars`:'');
    const secured=n.security&&!['--','open','none'].includes(n.security.trim().toLowerCase());
    putIf(b.querySelector('small'),'textContent',connected?'Connected':secured?'Secured':'Open network');return b;
  };
  const rows=[],groups=[[$('#wifi-known'),known],[$('#wifi-other'),unknown]];
  for(const [group,networks] of groups){
    if(networks.length)group.hidden=false;
    networks.forEach((network,i)=>{
      const b=row(network),at=group.children[i+1]||null;
      rows.push(b);
      if(at===b)return;
      if(b.isConnected)group.moveBefore(b,at);
      else group.insertBefore(b,at);
    });
  }
  for(const [group,networks] of groups)group.hidden=!networks.length;
  for(const [ssid,b] of wifiRows)if(!rows.includes(b)){b.remove();wifiRows.delete(ssid);}
  if(!wifiRows.has(selectedNetwork))selectedNetwork=null;
  $('#wifi-connect-panel').hidden=!selectedNetwork;
  if(selectedNetwork){putIf($('#wifi-selection'),'textContent',selectedNetwork);putIf($('#join-network'),'textContent',selectedNetwork===current?'Disconnect':'Connect');}
}
function showNearby(list){if(!Array.isArray(list))return;nearbyNetworks=list;renderNetworks();scanMessage();}
function scanMessage(error=''){$('#wifi-scan-message').textContent=scanPromise?'Checking for nearby Wi-Fi…':error||(nearbyNetworks.length||wifi.connected?'':'No networks found. Refresh or open system Wi-Fi settings.');}
function scan(cached=false){
  if(scanPromise)return scanPromise;clearTimeout(wifiRescanTimer);const button=$('#refresh-wifi');button.disabled=true;
  scanPromise=(async()=>{let error='';try{showNearby(await api.scan({cached}));}catch(e){error=e.message;}finally{button.disabled=false;scanPromise=null;}
    scanMessage(error);if(!$('#wifi-popover').hidden)wifiRescanTimer=setTimeout(()=>void scan(true),10000);})();
  scanMessage();return scanPromise;
}
function openWifiPicker(){setMenu(false);$('#wifi-popover').hidden=false;$('#network-chip').setAttribute('aria-expanded','true');syncOverlay();if(api.web)return;renderNetworks();void scan(true);}
api.onWifiScan?.(showNearby);
$('#refresh-wifi').onclick=()=>void scan();$('#wifi-location').onclick=()=>void task(()=>api.locationSettings());$('#system-wifi').onclick=()=>void task(()=>api.systemWifi());
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.wifi-anchor'))closeWifiPicker();});
async function openSystemWifi(){try{await api.systemWifi();}catch(error){$('#wifi-error').textContent=error.message;}}
function showSystemWifiMessage(){
  const {ssid,robot}=pendingWifi;
  let message=`Choose ${ssid} in the device’s Wi-Fi settings.`;
  if(robot)message+=wifi.connected&&wifi.nameHidden?' This device hides the network name. After connecting, choose Done and enter the robot’s address under Other connection… on Drive.':' Torque will open your robot when the device reports that network name.';
  putIf($('#wifi-dialog-message'),'textContent',message);
}
async function requestSystemWifi(ssid,robot=null){
  pendingWifi={ssid,robot};closeWifiPicker();
  showSystemWifiMessage();
  $('#wifi-error').textContent='';$('#wifi-dialog').showModal();syncOverlay();await openSystemWifi();
}
function closeWifiDialog(){pendingWifi=null;$('#wifi-dialog').close();syncOverlay();}
$('#wifi-cancel').onclick=closeWifiDialog;$('#wifi-dialog').onclose=()=>{if(!$('#wifi-dialog').open)pendingWifi=null;syncOverlay();};$('#wifi-system-open').onclick=openSystemWifi;
async function disconnectWifi(target){
  try{return await api.disconnectWifi(target);}
  catch(error){if(error.code!=='SYSTEM_WIFI')throw error;toast(error.message);await api.systemWifi();return null;}
}
$('#wifi-disconnect-current').onclick=()=>void task(async()=>{
  const button=$('#wifi-disconnect-current');button.disabled=true;
  try{const info=await disconnectWifi({device:wifi.device,ssid:''});if(info){network(info);closeWifiPicker();toast('Wi-Fi disconnected.');}}
  finally{button.disabled=false;}
});
$('#join-network').onclick=()=>void task(async()=>{
  const ssid=selectedNetwork;if(!ssid)return;
  const disconnect=wifi.connected&&!wifi.nameHidden&&wifi.ssid===ssid;
  $('#join-network').disabled=true;
  try{
    const info=disconnect?await disconnectWifi(ssid):await joinWifi(ssid);
    if(!info)return;
    if(info.needsSystem){await requestSystemWifi(ssid);return;}
    network(info);closeWifiPicker();toast(disconnect?`Disconnected from ${ssid}.`:`Connected to ${ssid}.`);
  }finally{$('#join-network').disabled=false;}
});
api.onAuth(data=>{pendingAuth=data;$('#auth-host').textContent=data.host+(data.realm?` · ${data.realm}`:'');$('#auth-password').value='';$('#auth-message').textContent=data.retry?'Sign-in failed. Check the username and password.':'Credentials are sent to this robot and are not saved in the address list.';if(!$('#auth-dialog').open)$('#auth-dialog').showModal();$('#auth-username').focus();});
$('#auth-form').onsubmit=e=>{e.preventDefault();const p={id:pendingAuth.id,username:$('#auth-username').value,password:$('#auth-password').value};$('#auth-dialog').close();$('#auth-password').value='';void task(()=>api.auth(p));};
function cancelAuth(){if(pendingAuth)void api.auth({id:pendingAuth.id,cancel:true}).catch(()=>{});pendingAuth=null;$('#auth-dialog').close();$('#auth-password').value='';}$('#auth-cancel').onclick=cancelAuth;$('#auth-dialog').addEventListener('cancel',e=>{e.preventDefault();cancelAuth();});
const controllerMonitor=window.DeckControllerMonitor.create({api,hardware:()=>hardware,robot:()=>state.robot,syncOverlay,toast});
async function controllers(){try{if(api.controllerInfo)controllerMonitor.render(await api.controllerInfo());else{const pads=window.DeckControllers.orderedPads(navigator.getGamepads?.()||[],hardware).slice(0,2);controllerMonitor.render({count:state.robot?.controllerCount||1,slots:pads,readings:pads});}}catch{}}
new ResizeObserver(()=>void bounds()).observe($('#robot-mount'));window.addEventListener('resize',()=>void bounds());api.onState(render);api.onNetwork(network);
void task(async()=>{const data=await api.bootstrap();hardware=data.hardware;$('#menu-version').textContent=menuVersion(data.app);$('#device').textContent=hardware.model;render(data.state);$('#about-version').textContent=data.app?`Torque ${data.app.version}, ${data.app.channel==='testing'?'Testing (pre-release)':'Main (stable)'}`:'';void controllers();setInterval(controllers,1000);void loadThemes();});

function syncOverlay(){void api.overlay(!$('#menu').hidden||!$('#wifi-popover').hidden||[...document.querySelectorAll('dialog')].some(d=>d.open)).catch(()=>{});}
// However a dialog closes (its button, Escape, or a script), the robot view comes back once nothing covers it.
document.addEventListener('close',()=>syncOverlay(),true);
let updateBusy=false;
function updateButtons(busy,doing=''){updateBusy=busy;for(const id of ['update-check','update-download','update-close','update-main','update-testing','testing-confirm','testing-cancel'])$('#'+id).disabled=busy;for(const id of ['update-check','update-download'])window.DeckMotion.busy($('#'+id),busy&&doing===id);}
function resetUpdateResult(){$('#update-download').hidden=true;$('#update-dismiss').hidden=true;$('#update-changelog').hidden=true;$('#update-progress').hidden=true;}
async function showUpdates(){setMenu(false);$('#update-dialog').showModal();syncOverlay();resetUpdateResult();$('#testing-warning').hidden=true;$('#update-status').textContent='Loading update settings…';updateButtons(true);try{renderUpdateInfo(await api.updateInfo());$('#update-status').textContent='';}catch(e){$('#update-status').textContent=e.message;}finally{updateButtons(false);}}
$('#update-close').onclick=()=>{$('#update-dialog').close();syncOverlay();};
$('#update-dialog').addEventListener('cancel',e=>{if(updateBusy){e.preventDefault();return;}setTimeout(syncOverlay,0);});
$('#update-check').onclick=()=>void(async()=>{updateButtons(true,'update-check');resetUpdateResult();$('#update-status').textContent=api.web?'Checking for updates…':'Checking GitHub…';try{const result=await api.updateCheck();$('#update-status').textContent=result.message;if(result.status==='available'){const size=result.asset?.size;$('#update-download').textContent=size?`Download and install · ${megabytes(size)}`:'Download and install';if(size)$('#update-status').textContent=`${result.message} ${result.asset.kind==='app'?'App code only':'Full app and runtime'}: ${megabytes(size)} from GitHub.`;$('#update-download').hidden=false;$('#update-notes').textContent=result.notes||'';$('#update-changelog').hidden=!result.notes;}}catch(e){$('#update-status').textContent='Could not check for updates: '+e.message;}finally{updateButtons(false);}})();
$('#update-download').onclick=()=>void(async()=>{updateButtons(true,'update-download');$('#update-status').textContent='Downloading and verifying update…';$('#update-progress').hidden=false;$('#update-progress').removeAttribute('value');try{await api.updateDownload();$('#update-download').hidden=true;$('#update-status').textContent='Update ready. Restarting the app…';}catch(e){$('#update-status').textContent='Update could not finish: '+e.message;$('#update-progress').hidden=true;updateButtons(false);}})();
// The update icon beside the bug report (Windows, Mac and Steam Deck alike). Torque checks GitHub when it starts and every
// few hours on the channel this install follows. The icon stays neutral; hovering turns it green (up to date) or yellow
// (an update is published) and says which version is installed. A yellow dot marks a new version until it is dismissed
// (Not now); a later version brings it back. Clicking opens App updates with Main / Testing, checked at once.
let updateOffer=null,updateInfoNow=null;
const DISMISSED='torque-update-dismissed',dismissed=()=>{try{return localStorage.getItem(DISMISSED)||'';}catch{return '';}};
function paintUpdateIcon(state,tip){const b=$('#update-ready');b.dataset.state=state;b.dataset.tip=tip;b.setAttribute('aria-label',tip);
  b.classList.toggle('has-update',state==='available'&&dismissed()!==updateOffer?.latest);}
// Read-only: never api.updateInfo() here, which closes an open robot page (a robot being driven) as the popup opens.
async function offerUpdate(){if(updateBusy)return;const icon=$('#update-ready');icon.dataset.checking='';try{updateInfoNow=await api.updateState();}catch{}
  const here=updateInfoNow?`Torque ${updateInfoNow.version} · ${updateInfoNow.channel==='testing'?'Testing':'Main'}`:'Torque';
  try{const r=await api.updateCheck();updateOffer=r.status==='available'?r:null;
    if(updateOffer)paintUpdateIcon('available',`${here}. Update ${updateOffer.latest} is available: click to install.`);
    else paintUpdateIcon(r.status==='current'?'current':'unknown',r.status==='current'?`${here}. Up to date.`:`${here}. ${r.message}`);}
  catch(e){paintUpdateIcon('unknown',`${here}. Could not check for updates: ${e.message}`);}finally{delete icon.dataset.checking;}}
async function checkInDialog(){updateButtons(true,'update-check');resetUpdateResult();$('#update-status').textContent='Checking GitHub…';
  try{const result=await api.updateCheck();$('#update-status').textContent=result.message;
    if(result.status==='available'){const size=result.asset?.size;$('#update-download').textContent=size?`Download and install · ${megabytes(size)}`:'Download and install';$('#update-download').hidden=false;$('#update-dismiss').hidden=dismissed()===result.latest;
      if(result.notes){$('#update-notes').textContent=result.notes;$('#update-changelog').hidden=false;}}}
  catch(e){$('#update-status').textContent='Could not check for updates: '+e.message;}finally{updateButtons(false);}}
$('#update-ready').onclick=()=>void(async()=>{await showUpdates();if(!updateBusy)await checkInDialog();})();
$('#update-dismiss').onclick=()=>{if(updateOffer){try{localStorage.setItem(DISMISSED,updateOffer.latest);}catch{}}$('#update-dismiss').hidden=true;paintUpdateIcon($('#update-ready').dataset.state,$('#update-ready').dataset.tip);};
if(!api.web){setTimeout(()=>void offerUpdate(),4000);setInterval(()=>void offerUpdate(),4*3600*1000);}
api.onUpdateProgress?.(p=>{if(p.phase==='installing'){$('#update-progress').removeAttribute('value');$('#update-status').textContent='Download verified. Installing update and restarting…';return;}if(p.total){$('#update-progress').max=p.total;$('#update-progress').value=p.bytes;}$('#update-status').textContent=p.total?`Downloading ${megabytes(p.bytes)} of ${megabytes(p.total)}…`:`Downloading ${megabytes(p.bytes)}…`;});

// Asset sizes come from the GitHub release; small code-only updates read in kilobytes.
function megabytes(bytes){if(bytes<1048576)return `${Math.max(1,Math.round(bytes/1024))} KB`;const mb=bytes/1048576;return `${mb<10?mb.toFixed(1):Math.round(mb)} MB`;}
let selectedChannel='testing';
// The three-dot menu says which build this is: Testing builds are GitHub pre-releases, Main builds the stable releases.
function menuVersion(app){if(!app)return '';return app.channel==='testing'?`App version ${app.version} · Testing (pre-release, experimental)`:`App version ${app.version} · Main (stable release)`;}
function renderUpdateInfo(info){if(api.web){$('#update-version').textContent='Torque '+info.version+' · Web';$('#channel-note').textContent='Updates are saved for offline use. Close all Torque tabs to switch to a new version.';return;}selectedChannel=info.channel;for(const channel of ['main','testing'])$('#update-'+channel).setAttribute('aria-pressed',String(channel===info.channel));$('#update-version').textContent=`Installed ${info.version} · ${info.installedChannel||info.channel}`;$('#channel-note').textContent=info.channel==='testing'?'Following experimental Testing releases.':'Following stable Main releases.';}
async function switchChannel(channel,confirmed=false){updateButtons(true);resetUpdateResult();try{renderUpdateInfo(await api.updateChannel(channel,confirmed));$('#testing-warning').hidden=true;$('#update-status').textContent='Channel saved.';}catch(e){$('#update-status').textContent=e.message;updateButtons(false);return;}updateButtons(false);
  // The branch just chosen is checked at once, in the dialog and for the icon.
  await checkInDialog();void offerUpdate();}
$('#update-main').onclick=()=>{if(selectedChannel!=='main')void switchChannel('main');else{$('#testing-warning').hidden=true;$('#update-check').disabled=false;}};
$('#update-testing').onclick=()=>{if(selectedChannel==='testing')return;resetUpdateResult();$('#testing-warning').hidden=false;$('#update-check').disabled=true;$('#testing-confirm').focus();};
$('#testing-confirm').onclick=()=>void switchChannel('testing',true);$('#testing-cancel').onclick=()=>{$('#testing-warning').hidden=true;$('#update-check').disabled=false;$('#update-main').focus();};

// Preferences stay on this device: theme, keep-awake, on-screen keyboard and shortcut labels.
let settingsSection='appearance';
function showSettingsSection(section){
  settingsSection=section;
  for(const button of document.querySelectorAll('[data-settings-section]'))button.setAttribute('aria-pressed',String(button.dataset.settingsSection===section));
  for(const panel of document.querySelectorAll('[data-settings-panel]'))panel.hidden=panel.dataset.settingsPanel!==section;
}
$('.settings-sections').addEventListener('click',event=>{
  const button=event.target.closest('[data-settings-section]');
  if(button)showSettingsSection(button.dataset.settingsSection);
});
showSettingsSection(settingsSection);
// Light or dark: the button in the bar steps through the three, and Settings → App colour picks one (the bar has no room
// for the button in a narrower window). Both show the same choice.
function applyTheme(theme){if(theme==='light'||theme==='dark')document.documentElement.dataset.theme=theme;else delete document.documentElement.dataset.theme;const cycle=$('#theme-cycle'),mode=theme==='light'||theme==='dark'?theme:'system',label=`Light or dark: ${mode==='system'?'match the device':mode}`;cycle.dataset.mode=mode;cycle.title=label;cycle.setAttribute('aria-label',label);
  for(const b of document.querySelectorAll('#mode-pick [data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode));api.setTheme?.(mode);}
const setMode=mode=>{prefs.set('deck-theme',mode);applyTheme(mode);};
$('#theme-cycle').onclick=()=>setMode({system:'light',light:'dark',dark:'system'}[$('#theme-cycle').dataset.mode]);
for(const b of document.querySelectorAll('#mode-pick [data-mode]'))b.onclick=()=>setMode(b.dataset.mode);
applyTheme(prefs.get('deck-theme','system'));
const sendKeepAwake=()=>void api.keepAwake?.($('#keep-awake').checked).catch(()=>{});
$('#keep-awake').checked=prefs.get('deck-keep-awake','on')!=='off';$('#keep-awake').onchange=()=>{prefs.set('deck-keep-awake',$('#keep-awake').checked?'on':'off');sendKeepAwake();};sendKeepAwake();
const syncKeyboardMenu=()=>$('#menu-keyboard').setAttribute('aria-checked',String($('#touch-keyboard-auto').checked));
$('#menu-keyboard').onclick=()=>{$('#touch-keyboard-auto').checked=!$('#touch-keyboard-auto').checked;$('#touch-keyboard-auto').onchange();};
// Reduce motion (ui/motion.js): the menu's tick box and Simulate → Video editor's show the one switch.
const syncMotionMenu=()=>$('#menu-motion').setAttribute('aria-checked',String(window.DeckMotion.reduced()));
$('#menu-motion').onclick=()=>window.DeckMotion.set(!window.DeckMotion.reduced());window.DeckMotion.watch(()=>{syncMotionMenu();sendStationLook();});syncMotionMenu();
const sendTouchKeyboard=()=>void api.touchKeyboard?.($('#touch-keyboard-auto').checked).catch(()=>{});
$('#touch-keyboard-auto').checked=prefs.get('deck-virtual-keyboard','off')==='on';$('#touch-keyboard-auto').onchange=()=>{prefs.set('deck-virtual-keyboard',$('#touch-keyboard-auto').checked?'on':'off');syncKeyboardMenu();if(!$('#touch-keyboard-auto').checked)touchscreen.hide();sendTouchKeyboard();};syncKeyboardMenu();sendTouchKeyboard();
if(/Mac/i.test(navigator.platform)){for(const key of document.querySelectorAll('kbd.mod'))key.textContent='⌘';for(const k of document.querySelectorAll('.back-key'))k.replaceChildren(el('kbd','','⌘'),' ',el('kbd','','['));}
$('#zoom-reset').onclick=()=>void task(()=>api.zoom(0));

// Looks (docs/THEMES.md), one set for Torque's own screens ("app") and one for the FTC Driver Station screen ("station"):
// a colour, the palette, and a theme, how the screens are drawn. Any colour goes with any theme. An imported theme also
// has colours of its own ("<Theme>’s own" in the colour list), which go on with it; the colour picked before comes back
// with Torque or DEV. Built-in ones come with the app. A colour the user makes or imports is kept here in prefs; an
// imported theme is a folder copied into the app's data folder. Every robot wears the Driver Station's. Fonts work the
// same way: Inter, OpenDyslexic and the computer's own come with it, and a font file added here is kept too.
const Themes=window.DeckThemes,KINDS=['app','station'];let imported=[],colours=[],fonts=[],lastLook='',draft=null,editing=null,themesReady=false;
// Theme folders being saved, so two quick imports cannot pass a list's room between them.
const importing={app:0,station:0};
// The user's own colours: only what they chose is kept ({id,name,accent,tint,for}); the rest is made again on load.
function loadColours(){let list=[];try{list=JSON.parse(prefs.get('torque-colours','[]'));}catch{}const room={app:Themes.MAX_COLOURS-Themes.COLOURS.length,station:Themes.MAX_COLOURS-Themes.COLOURS.length};
  return (Array.isArray(list)?list:[]).map(s=>{try{const c=Themes.colour(s);return c.id===s.id&&Themes.validColour(c)&&room[c.for]-->0?c:null;}catch{return null;}}).filter(Boolean);}
const saveColours=()=>prefs.set('torque-colours',JSON.stringify(colours.map(c=>({id:c.id,name:c.name,accent:c.accent,tint:c.tint,for:c.for}))));
colours=loadColours();
const themeList=kind=>[...Themes.THEMES,...imported.filter(t=>t.for===kind)];
const colourList=kind=>[...Themes.COLOURS,...colours.filter(c=>c.for===kind)];
const isImported=t=>/^custom-/.test(String(t?.id));
// A colour's main colour as it was picked on the colour wheel: an own colour's own accent, not the one moved to read on a
// ground; a built-in colour's (and a theme's own colours') dark accent. Its dot is drawn in it, here and in the Driver
// Station's Theme and colour menu.
const primary=c=>c.custom?c.accent:c.dark.accent;
// Once, from older Torques. Before colours and themes were apart a theme id was a colour, and a saved robot could have a
// theme of its own. A colour that was a theme is now that colour with the Torque theme, the Driver Station's too: it was
// drawn plain, so it must not pick up a theme the app has on (Same as the app would). Blue and Red are gone: one that was
// picked becomes an own colour of that name, made from the same main colour, and stays on. An imported theme then drew
// only in its own colours, so it goes on doing that.
(function migrateLooks(){const was=prefs.get('torque-looks','');if(was==='3')return;
  if(was!=='2'){const OLD=['torque','blue','orange','purple','red','mono'];
    for(const kind of KINDS){const old=prefs.get(`torque-${kind}-theme`,null);if(!OLD.includes(old))continue;
      prefs.set(`torque-${kind}-theme`,'torque');if(prefs.get(`torque-${kind}-colour`,null)==null)prefs.set(`torque-${kind}-colour`,old);}
    prefs.remove('torque-robot-themes');}
  const GONE={blue:{name:'Blue',accent:'#87bafe'},red:{name:'Red',accent:'#ff958f'}};
  for(const kind of KINDS){const key=`torque-${kind}-colour`,old=GONE[prefs.get(key,null)];if(!old)continue;
    let c=colours.find(x=>x.for===kind&&x.name===old.name&&x.accent===old.accent&&!x.tint);
    if(!c&&colourList(kind).length<Themes.MAX_COLOURS){c=Themes.colour({...old,for:kind});colours=[...colours,c];saveColours();}
    prefs.set(key,c?.id||(kind==='app'?'torque':'same'));}
  for(const kind of KINDS){const key=`torque-${kind}-colour`,picked=prefs.get(key,null);if(!isImported({id:prefs.get(`torque-${kind}-theme`,'')})||picked==='theme')continue;
    if(picked)prefs.set(key+'-last',picked);prefs.set(key,'theme');}
  prefs.set('torque-looks','3');})();
// An imported theme's own colours, as one of its list's colours: "<Theme>’s own", stored as 'theme'.
const ownOf=t=>isImported(t)?{id:'theme',name:`${t.name}’s own`,dark:t.dark,light:t.light,theme:t}:null;
// The colour picked before a theme's own went on, which comes back with Torque or DEV.
function lastColour(kind){const fallback=kind==='app'?'torque':'same',id=prefs.get(`torque-${kind}-colour-last`,fallback);return kind==='station'&&id==='same'||Themes.find(colourList(kind),id)?id:fallback;}
// What is picked in a list (torque-app-theme, torque-station-colour…): a stored id that is still in it, or the default.
function pickOf(kind,what){const fallback=kind==='app'?'torque':'same',id=prefs.get(`torque-${kind}-${what}`,fallback);if(kind==='station'&&id==='same')return id;
  if(what==='colour'&&id==='theme')return ownOf(themeOf(kind))?id:lastColour(kind);
  return Themes.find(what==='theme'?themeList(kind):colourList(kind),id)?id:fallback;}
const appTheme=()=>Themes.find(themeList('app'),pickOf('app','theme'))||Themes.THEMES[0];
const stationTheme=()=>{const id=pickOf('station','theme');return id==='same'?appTheme():Themes.find(themeList('station'),id)||Themes.THEMES[0];};
const themeOf=kind=>kind==='app'?appTheme():stationTheme();
// The colour a list shows: one being made in the editor until it is saved or cancelled, the theme's own, or the app's.
function colourOf(kind){return draft?.kind===kind?draft.colour:colourById(kind,pickOf(kind,'colour'));}
function colourById(kind,id){return id==='theme'?ownOf(themeOf(kind))||Themes.COLOURS[0]:id==='same'?colourOf('app'):Themes.find(colourList(kind),id)||Themes.COLOURS[0];}
// What the built-in themes (Torque, DEV, FIRST, NYC FIRST) are drawn in: the colour shown, or, while a theme's own is on, the one that comes back with them.
const plainColour=kind=>{const c=colourOf(kind);return c.theme?colourById(kind,lastColour(kind)):c;};
// What is drawn: an imported theme exactly as it came (compose takes null for that), or any other colour over a theme.
const lookOf=kind=>{const t=themeOf(kind),c=colourOf(kind);return Themes.compose(t,c.theme&&c.theme.id===t.id?null:c);};
const appLook=()=>lookOf('app'),stationLook=()=>lookOf('station');
const FONTS=[{id:'inter',name:'Inter',family:'Inter'},{id:'dyslexic',name:'OpenDyslexic',family:'OpenDyslexic'},{id:'system',name:'This computer’s',family:'system-ui'}];
const fontList=()=>[...FONTS,...fonts];
const font=()=>fontList().find(f=>f.id===prefs.get('torque-font','inter'))||FONTS[0];
// The Driver Station's look, and its lists for the Theme and colour menu in its bar. Sent again only when something in it changed.
function sendStationLook(force=false){const theme=stationLook(),f=font(),current={theme:pickOf('station','theme'),colour:pickOf('station','colour')},own=ownOf(stationTheme());
  const themes=[{id:'same',name:'Same as the app'},...themeList('station').map(t=>({id:t.id,name:t.name}))];
  const entry=(c,id=c.id,name=c.name)=>({id,name,swatch:Themes.swatch(c),primary:primary(c)});
  const list=[entry(colourOf('app'),'same','Same as the app'),...(own?[entry(own)]:[]),...colourList('station').map(c=>entry(c))];
  const reduceMotion=window.DeckMotion.reduced(),key=JSON.stringify([theme.id,theme.look,theme.motion,Themes.swatch(theme),f.id,themes,list,current,reduceMotion]);if(key===lastLook&&!force)return;lastLook=key;
  // Reduce motion goes with the look: the Driver Station keeps its own storage, so it is told rather than reading it.
  api.stationLook?.({theme,font:f,themes,colours:list,current,reduceMotion});}
// A theme's own colours go with it: once it is off (another theme picked, or it is removed), the colour from before is back.
function settleColours(){for(const kind of KINDS){const key=`torque-${kind}-colour`;if(prefs.get(key,null)==='theme'&&!ownOf(themeOf(kind)))prefs.set(key,lastColour(kind));}}
function applyLooks(){if(themesReady)settleColours();Themes.apply(document,appLook(),{font:font()});sendStationLook(true);renderThemes();}
// While a colour is being made: the same, without sending the Driver Station what has not changed.
function previewLooks(){Themes.apply(document,appLook(),{font:font()});sendStationLook();renderThemes();}
// Putting a choice on. An imported theme put on brings its own colours with it; the colour from before waits for Torque or DEV.
function setColour(kind,id){const key=`torque-${kind}-colour`,was=pickOf(kind,'colour');if(id==='theme'&&was!=='theme')prefs.set(key+'-last',was);prefs.set(key,id);}
function putOn(kind,what,id){if(what==='colour')return setColour(kind,id);const was=pickOf(kind,'theme');prefs.set(`torque-${kind}-theme`,id);if(id!==was&&isImported(Themes.find(themeList(kind),id)))setColour(kind,'theme');}
const clearStatus=kind=>{for(const id of [`colour-${kind}-status`,`theme-${kind}-status`])$('#'+id).textContent='';};
// A pick in Settings or in the Driver Station's Theme and colour menu: a colour half made in the editor is dropped, not saved.
function choose(kind,what,id){if(editing)closeEditor(false,false);clearStatus(kind);putOn(kind,what,id);applyLooks();}
// After a save, an import or a removal: focus on the card it is about, or on the one picked in its list.
function focusIn(list,id){((id&&$(`#${list} [data-id="${CSS.escape(id)}"]:not([data-action])`))||$(`#${list} [role=radio][aria-checked=true]`))?.focus();}
const PLUS='<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#glyph-plus"/></svg>';
// A card in one of Settings' lists. Something the user added carries what can be done with it under it (Remove last, set
// apart from the others: it asks first, and cannot be undone).
function choiceCard(cls,{id,checked,pick,label,actions=[],remove}){const b=el('button',cls);b.type='button';b.dataset.id=id;b.setAttribute('role','radio');b.setAttribute('aria-checked',String(checked));b.onclick=pick;
  b.tabIndex=checked?0:-1;
  if(remove)actions=[...actions,{act:'remove',text:'Remove',cls:'removes choice-remove',run:remove}];if(!actions.length)return b;
  const item=el('div','choice-item'),row=el('div','choice-actions');for(const a of actions){const x=el('button',`text-button quiet choice-action ${a.cls||''}`.trim(),a.text);x.type='button';x.dataset.id=id;x.dataset.action=a.act;x.setAttribute('aria-label',`${a.text} ${label}`);x.onclick=a.run;row.append(x);}
  item.append(b,row);return {item,card:b};}
$('#settings-view').addEventListener('keydown',event=>{
  const radio=event.target.closest('[role=radio]'),step={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[event.key];
  if(!radio||!step||event.altKey||event.ctrlKey||event.metaKey)return;
  const choices=[...radio.closest('[role=radiogroup]').querySelectorAll('[role=radio]')];
  const next=choices[(choices.indexOf(radio)+step+choices.length)%choices.length];
  event.preventDefault();next.focus();next.click();
});
function addCard(cls,label,onclick){const b=el('button',`${cls} add-card`);b.type='button';b.dataset.id='add';const mark=el('span',cls==='theme-card'?'theme-preview':'font-sample');mark.setAttribute('aria-hidden','true');mark.innerHTML=PLUS;b.append(mark,el('span',cls==='theme-card'?'theme-name':'font-name',label));b.onclick=onclick;return b;}
// A moving theme's preview: a few rows of the characters its background is drawn in; FIRST's and NYC FIRST's also show
// their logo, drawn from the same measurements as their background (DeckAscii.logo), each shape in its own ink (the
// theme's inks for dark and light, chosen by the stylesheet like the rest of the preview).
const ASCII=Array.from({length:7},(_,y)=>Array.from({length:30},(_,x)=>' .:-+%#'[Math.round(3+3*Math.sin(x*.55+y*.9)*Math.cos(x*.21-y*.4))]).join('')).join('\n');
// A look in small, in both modes (the stylesheet shows the one the app is in): its ground, a bar, two lines of words and
// its accent. A picture only, so a screen reader reads the card's name and not DEV's rows of characters.
function preview(look,view=el('span','theme-preview')){view.setAttribute('aria-hidden','true');for(const [mode,k] of [['dark','d'],['light','l']])for(const part of ['bg','surface','text','accent'])view.style.setProperty(`--p${k}-${part}`,look[mode][part]);
  if(look.background?.image)view.style.setProperty('--p-image',`url("${look.background.image}")`);else view.style.removeProperty('--p-image');
  for(const old of view.querySelectorAll('.p-ascii,.p-inks'))old.remove();const parts=[...(look.motion==='ascii'?[el('i','p-ascii',ASCII)]:[])];
  view.classList.toggle('has-inks',!!look.inks);if(look.inks){const row=el('i','p-inks');row.innerHTML=window.DeckAscii?.logo?.(look.scene)||'';look.inks.dark.forEach((_,i)=>{row.style.setProperty(`--pd-ink${i}`,look.inks.dark[i]);row.style.setProperty(`--pl-ink${i}`,look.inks.light[i]);});parts.push(row);}
  if(!view.querySelector('.p-bar'))parts.push(el('i','p-bar'),el('i','p-line'),el('i','p-line short'),el('i','p-button'));view.prepend(...parts);return view;}
function lookCard(look,{id,name,checked,pick,actions,remove,title,dot}){const made=choiceCard('theme-card',{id,checked,pick,label:name,actions,remove}),b=made.card||made,label=el('span','theme-name',name);
  if(dot){const d=el('i','colour-dot');d.setAttribute('aria-hidden','true');d.style.setProperty('--dot',dot);label.prepend(d);}
  b.append(preview(look),label);if(title)b.title=title;return made.item||b;}
function fontCard(f){const made=choiceCard('font-card',{id:f.id,checked:f.id===font().id,pick:()=>{prefs.set('torque-font',f.id);applyLooks();},label:f.name,remove:f.custom?()=>removeFont(f):null}),b=made.card||made,sample=el('span','font-sample','Aa');
  sample.setAttribute('aria-hidden','true');sample.style.setProperty('font-family',f.custom?`"${f.family}", system-ui, sans-serif`:f.family);b.append(sample,el('span','font-name',f.name));return made.item||b;}
function renderThemes(){
  // The lists are drawn again whenever something changes: whatever in them had focus has it again afterwards.
  const at=document.activeElement,grid=at?.closest?.('#settings-view :is(.theme-grid, .font-grid)'),keep=grid&&at.dataset.id?{grid:grid.id,id:at.dataset.id,action:at.dataset.action}:null;
  for(const kind of KINDS){const station=kind==='station',own=ownOf(themeOf(kind)),plain=plainColour(kind),app=colourOf('app');
    // Colours: Same as the app (Driver Station), an imported theme's own while it is on, the built-in ones, the user's own
    // (Edit, Export, Remove), then + while the list has room.
    const picked=pickOf(kind,'colour'),full=colourList(kind).length>=Themes.MAX_COLOURS;
    $(`#colours-${kind}`).replaceChildren(...(station?[lookCard(app,{id:'same',name:'Same as the app',dot:primary(app),checked:picked==='same',pick:()=>choose(kind,'colour','same')})]:[]),
      ...(own?[lookCard(own.theme,{id:'theme',name:own.name,dot:primary(own),checked:picked==='theme',pick:()=>choose(kind,'colour','theme')})]:[]),
      ...colourList(kind).map(c=>lookCard(c,{id:c.id,name:c.name,dot:primary(c),checked:c.id===picked,pick:()=>choose(kind,'colour',c.id),
        actions:c.custom?[{act:'edit',text:'Edit',run:()=>openEditor(kind,c)},{act:'export',text:'Export',run:()=>exportColour(c)}]:[],remove:c.custom?()=>removeColour(c):null})),
      ...(full?[]:[addCard('theme-card','Add a colour',()=>openEditor(kind,null))]));
    $(`#colours-${kind}-full`).textContent=full?`This list is full at ${Themes.MAX_COLOURS} colours. Remove one of yours to add another.`:'';
    // Themes: the built-in ones in this list's colour, imported ones in their own, then + while the list has room.
    const pickedTheme=pickOf(kind,'theme'),fullThemes=themeList(kind).length>=Themes.MAX_THEMES;
    $(`#themes-${kind}`).replaceChildren(...(station?[lookCard(appLook(),{id:'same',name:'Same as the app',checked:pickedTheme==='same',pick:()=>choose(kind,'theme','same')})]:[]),
      ...themeList(kind).map(t=>lookCard(Themes.compose(t,isImported(t)?null:plain),{id:t.id,name:t.name,checked:t.id===pickedTheme,pick:()=>choose(kind,'theme',t.id),title:t.author?`By ${t.author}`:'',remove:t.for?()=>removeTheme(t):null})),
      ...(fullThemes?[]:[addCard('theme-card','Import a theme',()=>importTheme(kind))]));
    $(`#themes-${kind}-full`).textContent=fullThemes?`This list is full at ${Themes.MAX_THEMES} themes. Remove one you imported to import another.`:'';}
  $('#fonts').replaceChildren(...fontList().map(fontCard),addCard('font-card','Add a font',()=>{$('#font-input').value='';$('#font-input').click();}));
  if(keep&&!document.contains(at))$(`#${keep.grid} [data-id="${CSS.escape(keep.id)}"]${keep.action?`[data-action="${keep.action}"]`:':not([data-action])'}`)?.focus({preventScroll:true});}
async function loadThemes(){try{imported=(await api.themes('list')).filter(Themes.valid);}catch{imported=[];}
  try{fonts=(await api.fonts('list')).map(f=>({...f,family:'torque-'+f.id,custom:true}));}catch{fonts=[];}themesReady=true;applyLooks();}
// Removing asks first, as deleting a route does: nothing a person made comes back once it is gone.
function removeTheme(t){if(!confirm(`Remove ${t.name}? To use it again, import its folder again.`))return;void task(async()=>{await api.themes('remove',t.id);imported=imported.filter(x=>x.id!==t.id);
  for(const kind of KINDS)if(prefs.get(`torque-${kind}-theme`,'')===t.id)prefs.set(`torque-${kind}-theme`,kind==='app'?'torque':'same');clearStatus(t.for);applyLooks();focusIn(`themes-${t.for}`);toast(`Removed ${t.name}.`);});}
function removeColour(c){if(!confirm(`Remove ${c.name}? Torque keeps no copy of it. Use Export first if you want one.`))return;if(editing?.id===c.id)closeEditor(false,false);colours=colours.filter(x=>x.id!==c.id);saveColours();
  if(prefs.get(`torque-${c.for}-colour`,'')===c.id)prefs.set(`torque-${c.for}-colour`,c.for==='app'?'torque':'same');clearStatus(c.for);applyLooks();focusIn(`colours-${c.for}`);toast(`Removed ${c.name}.`);}
function exportColour(c){const status=$(`#colour-${c.for}-status`);status.textContent='';void task(async()=>{const where=await api.themes('export-colour',{name:c.name,text:Themes.colourText(c)});if(where)status.textContent=`Exported ${c.name} to ${where}.`;});}
function removeFont(f){if(!confirm(`Remove ${f.name}? To use it again, add its file again.`))return;void task(async()=>{await api.fonts('remove',f.id);fonts=fonts.filter(x=>x.id!==f.id);if(prefs.get('torque-font','')===f.id)prefs.set('torque-font','inter');$('#font-status').textContent='';applyLooks();focusIn('fonts');toast(`Removed ${f.name}.`);});}
// Making a colour: + (or Edit) opens the editor under that list. What it shows goes on that list's screens while it is open;
// Save keeps it, Cancel puts back what was there. The colour wells hold what is shown; a hex code typed beside one goes
// in once it is whole (#rrggbb), and a short one (#e91) or one without # is filled out on leaving the field or Enter.
const HEX6=/^#[0-9a-f]{6}$/,long=h=>h.length===4?'#'+[...h.slice(1)].map(c=>c+c).join(''):h.toLowerCase();
const tidyHex=v=>{let h=String(v).trim().toLowerCase();if(h&&!h.startsWith('#'))h='#'+h;if(/^#[0-9a-f]{3}$/.test(h))h=long(h);return HEX6.test(h)?h:null;};
const scrollMotion=()=>window.DeckMotion.scroll();
function editorSpec(){return {name:$('#colour-name').value.trim(),accent:$('#colour-accent').value,tint:$('#colour-tint-same').checked?null:$('#colour-tint').value,for:editing.kind};}
function openEditor(kind,c){if(editing)closeEditor(false,false);editing={kind,id:c?.id||null};const editor=$('#colour-editor'),start=colourOf(kind);
  $('#colour-editor-title').textContent=c?`Edit ${c.name}`:'New colour';$('#colour-import').hidden=!!c;
  // A new colour starts from the one on, as it was picked.
  $('#colour-name').value=c?.name||'';const accent=long(c?.accent||primary(start));$('#colour-accent').value=accent;$('#colour-accent-hex').value=accent;
  $('#colour-tint-same').checked=!c?.tint;const tint=long(c?.tint||accent);$('#colour-tint').value=tint;$('#colour-tint-hex').value=tint;$('#colour-tint-field').hidden=!c?.tint;
  $('#colour-editor-error').textContent='';$(`#colour-${kind}-status`).textContent='';$(`#colours-${kind}`).after(editor);editor.hidden=false;updateDraft();
  $('#colour-name').focus({preventScroll:true});editor.scrollIntoView({block:'nearest',behavior:scrollMotion()});}
// Closing it: focus goes back to where it was opened from (the colour's Edit, or +).
function closeEditor(apply=true,focus=apply){const was=editing;$('#colour-editor').hidden=true;editing=null;draft=null;if(apply)applyLooks();
  if(was&&focus)((was.id&&$(`#colours-${was.kind} [data-id="${CSS.escape(was.id)}"][data-action=edit]`))||$(`#colours-${was.kind} .add-card`))?.focus({preventScroll:true});}
function updateDraft(){if(!editing)return;const s=editorSpec();try{draft={kind:editing.kind,colour:Themes.colour({...s,id:editing.id||'colour-new',name:s.name||'New colour'})};}catch{return;}preview(draft.colour,$('#colour-preview'));previewLooks();}
for(const which of ['accent','tint']){const well=$(`#colour-${which}`),hex=$(`#colour-${which}-hex`);
  const tidy=()=>{const h=tidyHex(hex.value);if(!h)return;hex.value=h;if(h!==well.value){well.value=h;updateDraft();}};
  well.oninput=()=>{hex.value=well.value;updateDraft();};
  hex.oninput=()=>{const v=hex.value.trim().toLowerCase();if(HEX6.test(v)&&v!==well.value){well.value=v;updateDraft();}};
  // Enter in a hex field puts the code on (and keeps the editor open); Enter in the name saves.
  hex.onchange=tidy;hex.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();tidy();}};}
$('#colour-name').oninput=updateDraft;$('#colour-tint-same').onchange=()=>{$('#colour-tint-field').hidden=$('#colour-tint-same').checked;updateDraft();};
$('#colour-cancel').onclick=()=>closeEditor();$('#colour-editor').onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeEditor();}};
$('#colour-editor').onsubmit=e=>{e.preventDefault();const {kind,id}=editing,error=$('#colour-editor-error'),same=$('#colour-tint-same').checked;
  for(const which of ['accent','tint']){const hex=$(`#colour-${which}-hex`),h=tidyHex(hex.value);if(h){hex.value=h;$(`#colour-${which}`).value=h;}}
  if(!$('#colour-name').value.trim()){error.textContent='Give the colour a name.';$('#colour-name').focus();return;}
  if(!HEX6.test($('#colour-accent-hex').value)){error.textContent='Write the main colour as a hex code, like #3a7bd5.';$('#colour-accent-hex').focus();return;}
  if(!same&&!HEX6.test($('#colour-tint-hex').value)){error.textContent='Write the background tint as a hex code, like #3a7bd5.';$('#colour-tint-hex').focus();return;}
  if(!id&&colourList(kind).length>=Themes.MAX_COLOURS){error.textContent=`This list is full at ${Themes.MAX_COLOURS} colours. Remove one of yours to add another.`;return;}
  const c=Themes.colour({...editorSpec(),id:id||undefined});colours=id?colours.map(x=>x.id===id?c:x):[...colours,c];saveColours();if(!id)setColour(kind,c.id);
  // A new colour goes on; an edited one stays as it was, on or not.
  closeEditor(true,false);$(`#colour-${kind}-status`).textContent=id?`Saved ${c.name}.`:`Saved ${c.name} and put it on.`;focusIn(`colours-${kind}`,c.id);};
// A colour file someone exported: read, checked, added to the list the editor is under and put on. One already in the list
// (the same name and colours) is not added twice.
$('#colour-import').onclick=()=>{$('#colour-file-input').value='';$('#colour-file-input').click();};
$('#colour-file-input').onchange=()=>void(async()=>{const file=$('#colour-file-input').files[0],kind=editing?.kind,error=$('#colour-editor-error');if(!file||!kind)return;error.textContent='';
  try{if(file.size>4000)throw Error('A colour file is a few lines; this one is larger than 4 KB.');const c=Themes.colourFile(await file.text(),kind);
    const have=colours.find(x=>x.for===kind&&x.name===c.name&&x.accent===c.accent&&(x.tint||null)===(c.tint||null));if(have){error.textContent=`${have.name} is already in this list.`;return;}
    if(colourList(kind).length>=Themes.MAX_COLOURS)throw Error(`This list is full at ${Themes.MAX_COLOURS} colours. Remove one of yours to add another.`);
    colours=[...colours,c];saveColours();setColour(kind,c.id);closeEditor(true,false);$(`#colour-${kind}-status`).textContent=`Imported ${c.name} and put it on.`;focusIn(`colours-${kind}`,c.id);}
  catch(e){error.textContent=`Couldn’t import it. ${e.message}`;}})();
// Importing: the + at the end of a list picks a theme's folder; theme.json names its pictures, read from beside it. The list's
// room is checked again before it is kept, as another import may have filled it meanwhile.
let importKind='app';
function importTheme(kind){importKind=kind;$(`#theme-${kind}-status`).textContent='';$('#theme-import-input').value='';$('#theme-import-input').click();}
$('#theme-import-input').onchange=()=>void(async()=>{const kind=importKind,files=[...$('#theme-import-input').files],status=$(`#theme-${kind}-status`);if(!files.length)return;
  const full=()=>themeList(kind).length+importing[kind]>=Themes.MAX_THEMES,FULL=`This list is full at ${Themes.MAX_THEMES} themes. Remove one you imported to import another.`;
  const json=files.filter(f=>f.name==='theme.json').sort((a,b)=>a.webkitRelativePath.split('/').length-b.webkitRelativePath.split('/').length)[0];
  if(!json){status.textContent='That folder has no theme.json in it. Pick the folder the theme came in.';return;}
  const base=json.webkitRelativePath.slice(0,-'theme.json'.length),read=name=>{const f=files.find(x=>x.webkitRelativePath===base+name);return f?new Promise((ok,fail)=>{const r=new FileReader();r.onload=()=>ok(String(r.result));r.onerror=()=>fail(Error(`${name} could not be read.`));r.readAsDataURL(f);}):Promise.resolve(null);};
  status.textContent='Reading the theme…';
  try{if(full())throw Error(FULL);const theme=await Themes.fromPackage(await json.text(),read,kind);if(full())throw Error(FULL);
    importing[kind]++;try{await api.themes('save',theme);}finally{importing[kind]--;}imported=[...imported,theme];
    putOn(kind,'theme',theme.id);applyLooks();status.textContent=`Imported ${theme.name} and put it on.`;focusIn(`themes-${kind}`,theme.id);}
  catch(e){status.textContent=`Couldn’t import it. ${e.message}`;}})();
// A font file: checked by loading it here first, then kept in the app's data folder.
const fontName=file=>file.replace(/\.(ttf|otf|woff2?)$/i,'').replace(/[-_ ]*(\[[^\]]*\]|VariableFont.*|Variable|Regular|Book|Roman|Normal)$/i,'').replace(/[-_]+/g,' ').trim().slice(0,40)||'My font';
function variableFont(bytes){try{const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),tag=String.fromCharCode(...bytes.subarray(0,4)),woff=tag==='wOFF',n=v.getUint16(woff?12:4),start=woff?44:12,size=woff?20:16;
  if(tag==='wOF2')return false;for(let i=0;i<n;i++){const at=start+i*size;if(String.fromCharCode(...bytes.subarray(at,at+4))==='fvar')return true;}}catch{}return false;}
$('#font-input').onchange=()=>void(async()=>{const file=$('#font-input').files[0],status=$('#font-status');if(!file)return;status.textContent='';
  try{if(file.size>10e6)throw Error('A font file can be up to 10 MB.');const bytes=new Uint8Array(await file.arrayBuffer());
    try{await new FontFace('torque-font-check',bytes).load();}catch{throw Error('That file isn’t a font Torque can read. Use a TTF, OTF, WOFF or WOFF2 file.');}
    const entry=await api.fonts('save',{name:fontName(file.name),data:bytes,variable:variableFont(bytes)});fonts=[...fonts,{...entry,data:bytes,family:'torque-'+entry.id,custom:true}];
    prefs.set('torque-font',entry.id);applyLooks();status.textContent=`Added ${entry.name} and switched to it.`;focusIn('fonts',entry.id);}
  catch(e){status.textContent=`Couldn’t add it. ${e.message}`;}})();
$('#theme-make-app').onclick=()=>void task(()=>api.themeGuide('app'));$('#theme-make-station').onclick=()=>void task(()=>api.themeGuide('station'));
$('#about-shortcuts').onclick=()=>openInfo('#shortcuts-dialog');$('#about-credits').onclick=()=>openInfo('#credits-dialog');
// The Theme and colour menu in the Driver Station's bar picks its theme or colour: the same setting, and the same pick, as in Settings.
api.onStationTheme?.(({kind,id}={})=>{if(kind!=='theme'&&kind!=='colour')return;
  const known=id==='same'||(kind==='colour'&&id==='theme'?!!ownOf(stationTheme()):!!Themes.find(kind==='theme'?themeList('station'):colourList('station'),id));if(known)choose('station',kind,id);});
// DEV's ground stops drawing while nobody can see this window: minimised, hidden, or covered by the Driver Station or a robot's page.
api.onWindowState?.(s=>window.DeckAscii?.pause?.(document,!!s?.hidden));
Themes.apply(document,appLook(),{font:FONTS.find(f=>f.id===prefs.get('torque-font','inter'))||FONTS[0]});

// Session clock and zoom badge follow the robot state; reloads keep the clock running.
let sessionStart=0,sessionUrl='',lastPage='';
function clock(ms){const t=Math.floor(ms/1000),h=Math.floor(t/3600),m=Math.floor(t/60)%60,s=String(t%60).padStart(2,'0');return h?`${h}:${String(m).padStart(2,'0')}:${s}`:`${m}:${s}`;}
function renderSession(){putIf($('#session-time'),'hidden',!sessionStart);if(sessionStart)putIf($('#session-time'),'textContent','Connected '+clock(Date.now()-sessionStart));}
function renderExtras(){
  // Each view starts at its own heading rather than inheriting another view's scroll.
  if(lastPage!==state.page)window.scrollTo({top:0,behavior:'instant'});
  if(!state.url||state.error)sessionStart=0;else if(!state.loading&&(!sessionStart||sessionUrl!==state.url)){sessionStart=Date.now();sessionUrl=state.url;}renderSession();
  const zoom=state.zoom||1;$('#zoom-reset').hidden=!state.url||Math.abs(zoom-1)<.01;$('#zoom-reset').textContent=Math.round(zoom*100)+'%';
  lastPage=state.page;
}
setInterval(renderSession,1000);
