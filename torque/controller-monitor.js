'use strict';
window.DeckControllerMonitor={create({api,hardware,robot,syncOverlay,toast}){
  const $=selector=>document.querySelector(selector),dialog=$('#controller-dialog');
  // A property written only when it changes: the controllers are read every second, and writing the same text, title or
  // class again still changes the page, which kept every page busy while nothing happened.
  const putIf=(el,prop,value)=>{if(el&&el[prop]!==value)el[prop]=value;};
  const names=['A / Cross','B / Circle','X / Square','Y / Triangle','LB / L1','RB / R1','LT / L2','RT / R2','Back / View','Start / Menu','Left stick click','Right stick click','D-pad up','D-pad down','D-pad left','D-pad right','Guide / Home',...Array.from({length:7},(_,i)=>'Extra button '+(17+i))];
  const number=v=>Number.isFinite(v)?Math.max(-1,Math.min(1,v)):0;
  let info={count:1,slots:[null,null],readings:[]},slot=1,lastCapture=null,lastAssignment=0,captureMessage='',lastKeyboardInput='';
  // Keyboard as Controller 1: keys are read by physical position; the layout map names the keyboard and its keycaps.
  const K=window.DeckKeyboard;let layoutMap=null,layout=K.detect(null,navigator.language);
  const keyName=code=>K.label(code,layoutMap),isKeyboard=pad=>K.isKeyboard(pad);
  const identify=pad=>isKeyboard(pad)?{name:layout.name,art:'generic',known:layout.known,note:'Keys are read by position, so WASD stays in place on every country layout.'}:window.DeckControllers.identity(pad,hardware());
  if(navigator.keyboard?.getLayoutMap){const load=()=>navigator.keyboard.getLayoutMap().then(map=>{layoutMap=map;layout=K.detect(map,navigator.language);render(info);}).catch(()=>{});load();navigator.keyboard.addEventListener?.('layoutchange',load);}
  // The keys this controller's keybind profile uses (src/keybinds.cjs), as ids, as a binding, and grouped for the list.
  const keyboardSlot=()=>info.keyboardSlot||0,keysOf=s=>info.keybinds?.keys?.[s]||K.DEFAULT_KEYS,binding=()=>K.bindingOf(keysOf(slot));
  const bindingRows=()=>{const k=keysOf(slot),ids=list=>list.map(id=>[id,k[id]]);return [['Left stick',ids(['ls-up','ls-left','ls-down','ls-right'])],['Right stick',ids(['rs-up','rs-left','rs-down','rs-right'])],['D-pad',ids(['b12','b14','b13','b15'])],['A · B · X · Y',ids(['b0','b1','b2','b3'])],['LB · RB',ids(['b4','b5'])],['LT · RT',ids(['b6','b7'])],['Back · Start',ids(['b8','b9'])],['Stick clicks',ids(['b10','b11'])]];};
  let bindingsShown='';
  // One list of the keys, each lit while it is held: the keyboard's test.
  function renderBindings(held){const list=$('#keyboard-bindings'),signature=JSON.stringify([keysOf(slot),layout.name]);
    if(signature!==bindingsShown){bindingsShown=signature;list.replaceChildren(...bindingRows().map(([name,pairs])=>{const row=document.createElement('div'),keys=document.createElement('dt'),what=document.createElement('dd');for(const [id,code] of pairs){const key=document.createElement('kbd');key.dataset.code=code||'';key.title=K.inputName(id);key.textContent=code?keyName(code):'–';if(!code)key.classList.add('unbound');keys.append(key);}what.textContent=name;row.append(keys,what);return row;}));}
    for(const key of list.querySelectorAll('kbd'))key.classList.toggle('pressed',!!key.dataset.code&&held.has(key.dataset.code));
    for(const row of list.children)row.classList.toggle('pressed',!!row.querySelector('kbd.pressed'));}
  const calibration=window.DeckCalibrationUI.create({api,selection:()=>({slot,pad:info.slots?.[slot-1],reading:info.readings?.[slot-1],zone:info.deadzones?.[slot-1]||0}),toast});
  $('#controller-visual').innerHTML=window.DeckControllerArt.render();
  const buttonNodes=names.map((name,index)=>{const item=document.createElement('div');item.className='input-button';item.dataset.button=String(index);const title=document.createElement('span');title.textContent=name;const value=document.createElement('output');value.textContent='0.00';value.setAttribute('aria-label',name+' value');const small=document.createElement('small');small.textContent='Button '+index;item.append(title,value,small);$('#controller-buttons').append(item);return item;});
  const axisNodes=['Left X','Left Y','Right X','Right Y'].map((name,index)=>{const item=document.createElement('div');item.className='axis-reading';const label=document.createElement('span'),value=document.createElement('output'),detail=document.createElement('small');label.textContent=name;value.textContent='0.00';value.id='controller-axis-'+index;detail.textContent='Axis '+index;item.append(label,value,detail);$('#controller-axes').append(item);return value;});
  function renderMonitor(){
    if(!dialog.open)return;
    const pad=info.slots?.[slot-1],reading=info.readings?.[slot-1],capturing=info.capture?.slot===slot,optional=slot===2&&info.count===1,h=hardware(),keyboard=keyboardSlot()===slot,bound=binding();
    if(!keyboard&&editing)setEditing(false);
    putIf($('#input-source'),'hidden',!api.controllerSource);$('#input-source').setAttribute('aria-label','Controller '+slot+' input');for(const b of document.querySelectorAll('#input-source [data-source]'))b.setAttribute('aria-pressed',String(b.dataset.source===(keyboard?'keyboard':'controller')));
    // Keys held now, from what the keyboard pad reports: they light the list.
    const held=new Set();if(keyboard&&reading){bound.axes.forEach(([negative,positive],i)=>{if(reading.axes?.[i]<-.08&&negative)held.add(negative);if(reading.axes?.[i]>.08&&positive)held.add(positive);});bound.buttons.forEach((codes,i)=>{const b=reading.buttons?.[i];if((typeof b==='object'?b.value:b)>.2)codes.forEach(code=>held.add(code));});}
    putIf($('#keyboard-bindings'),'hidden',!keyboard);if(keyboard)renderBindings(held);
    dialog.dataset.source=keyboard?'keyboard':'controller';dialog.toggleAttribute('data-editing',keyboard&&editing);
    putIf($('#controller-buttons-title'),'textContent',keyboard?'Keys':'Buttons & triggers');
    putIf(document.querySelector('.controller-tabs'),'hidden',keyboard);if(keyboard&&!$('#controller-calibration-view').hidden)$('#controller-input-tab').click();
    putIf($('#keybind-bar'),'hidden',!keyboard||!api.keybinds);if(keyboard&&api.keybinds)renderKeybinds();
    $('#controller-dialog-title').textContent='Controller '+slot;
    const identity=identify(pad);
    $('#controller-monitor-name').textContent=pad?identity.name:(slot===1&&h.builtInController?h.model+' controls · waiting for gamepad input':'No controller assigned');
    $('#controller-driver-name').textContent=pad?.id||'No driver reported';$('#controller-identity-note').textContent=identity.note;$('#controller-driver-details').hidden=!pad||keyboard;
    $('#controller-monitor-dot').className='dot'+(pad?(pad.mapping==='standard'?' live':' error'):'');
    $('#controller-role').textContent=keyboard?'Keyboard':optional?'Standby':slot===1?'Default':'Second operator';
    const raw=pad&&pad.mapping!=='standard',labels=window.DeckControllers.buttonLabels(pad).map((name,i)=>isKeyboard(pad)&&bound.buttons[i]?.length?`${name.split(' · ')[0]} · ${bound.buttons[i].map(keyName).join(' / ')}`:name);
    $('.controller-buttons-panel>.hint').textContent=keyboard?'Hold keys to test raw gamepad values. Background robot and simulation controls stay neutral.':raw?'Unmapped layout: raw values are shown for diagnosis. Robot inputs are held neutral. Select XInput or a Steam Input Gamepad layout, then reconnect.':'Standard positions and button indices. Labels follow the reported controller family; the robot defines their actions.';
    if(held.size)lastKeyboardInput=[...held].map(keyName).join(' + ');
    const readyForPad=h.builtInController?'Connect a gamepad, or switch your built-in controls to Gamepad Mode.':'Connect a gamepad by USB or Bluetooth, or choose Keyboard.';
    putIf($('#controller-monitor-state'),'textContent',keyboard?(reading?.pressed||reading?.axesActive?'Receiving key input · '+lastKeyboardInput:lastKeyboardInput?'Last input: '+lastKeyboardInput+' · press keys to test':'Keyboard ready · press keys to test'):raw?'Layout not mapped · robot inputs held neutral':pad?(reading?.pressed||reading?.axesActive?'Receiving stick or button input':captureMessage||'Move the sticks and press buttons to test.'):captureMessage||readyForPad);
    $('#controller-capture-status').hidden=!capturing;
    putIf($('#controller-capture-status'),'textContent',`Release the controls, then press a button on the gamepad you want to use for Controller ${slot}.`);
    const axes=Array.from({length:4},(_,i)=>number(reading?.axes?.[i]));
    axisNodes.forEach((node,i)=>{node.textContent=axes[i].toFixed(2);node.parentElement.querySelector('span').textContent=raw?'Raw axis '+i:['Left X','Left Y','Right X','Right Y'][i];});
    const visual=$('#controller-visual svg'),travel=Number(visual.dataset.stickTravel);
    $('#stick-left-dot').setAttribute('transform',`translate(${axes[0]*travel} ${axes[1]*travel})`);
    $('#stick-right-dot').setAttribute('transform',`translate(${axes[2]*travel} ${axes[3]*travel})`);
    $('#plot-left-dot').setAttribute('transform',`translate(${axes[0]*44} ${axes[1]*44})`);
    $('#plot-right-dot').setAttribute('transform',`translate(${axes[2]*44} ${axes[3]*44})`);
    const buttons=names.map((_,i)=>{const b=reading?.buttons?.[i];return Math.max(0,number(typeof b==='object'?b.value:b));});
    buttonNodes.forEach((node,i)=>{node.hidden=i>=17&&i>=(reading?.buttons?.length||0);node.querySelector('span').textContent=labels[i]||names[i];node.classList.toggle('pressed',buttons[i]>0.2);node.querySelector('output').textContent=buttons[i].toFixed(2);node.querySelector('output').setAttribute('aria-label',(labels[i]||names[i])+' value');});
    for(const index of [0,1,2,3,4,5,6,7]){const text=visual.querySelector(`[data-pad-button="${index}"] text`);if(text)text.textContent=raw?String(index):({Cross:'×',Circle:'○',Square:'□',Triangle:'△'}[labels[index].split(' · ')[0]]||labels[index].split(' · ')[0]);}
    for(const node of document.querySelectorAll('[data-pad-button]'))node.classList.toggle('pressed',buttons[Number(node.dataset.padButton)]>0.2);
    const triggerHeight=Number(visual.dataset.triggerHeight),triggerBottom=Number(visual.dataset.triggerBottom);
    for(const [side,index] of [['left',6],['right',7]]){const fill=$('#trigger-'+side+'-fill');fill.setAttribute('height',String(buttons[index]*triggerHeight));fill.setAttribute('y',String(triggerBottom-buttons[index]*triggerHeight));}
    $('#controller-assign').hidden=keyboard;$('#controller-assign').textContent=capturing?'Cancel assignment':pad?'Reassign controller '+slot:'Assign controller '+slot;
    $('#controller-auto').hidden=slot!==1||!api.controllerAutomatic||keyboard;
    $('#controller-robot-note').textContent='The robot defines each control’s action. Gamepad outputs to the robot stay neutral while this test is open.';
    const deck=h.controllerFamily==='steamdeck';
    $('#steamdeck-controls').hidden=!deck||keyboard;$('#controller-mode-help').hidden=keyboard;calibration.render();
    $('#controller-mode-title').textContent=deck&&!h.launchedThroughSteam?'Steam Deck · Desktop shortcut':'Gamepad input · built-in or external';
    $('#controller-mode-copy').textContent=deck&&!h.launchedThroughSteam?'Keep Steam running. Hold ☰ Menu until Gamepad Mode appears, then press A. The left stick should move Left X / Y here; the right stick should move Right X / Y. For Gaming Mode, add this app to Steam and choose the Gamepad template. Use the touchscreen for the pointer, or configure a mouse trackpad while keeping both sticks as joysticks.':'Pair external controllers in your operating system, or connect a USB data cable. If sticks move the mouse or scroll, switch your handheld utility or this app’s Steam Input layout to Gamepad. Move both sticks here to verify gamepad input before returning to Drive.';
  }
  function render(next){
    info=next;
    for(let i=0;i<2;i++){
      const pad=info.slots?.[i],identity=identify(pad),row=$('#controller-'+(i+1)),standby=i===1&&info.count===1;
      // Row 1 with an unmapped device and nothing assigned says so; its words are worked out once and written once.
      const unmappedOnly=i===0&&!pad&&info.devices?.some(p=>p.mapping!=='standard');
      putIf(row,'hidden',false);row.classList.toggle('standby',standby);putIf(row.querySelector('small'),'textContent',pad?(pad.mapping!=='standard'?'Unmapped · ':standby?'Standby · ':'')+identity.name:unmappedOnly?'Unmapped device · set up gamepad mode':standby?'Not connected':'Set up input');
      putIf(row.querySelector('.dot'),'className','dot'+(pad?(pad.mapping==='standard'?' live':' error'):''));putIf(row,'title','Test or assign controller '+(i+1)+(standby?' · optional for this robot':''));
    }
    const unmapped=info.devices?.some(p=>p.mapping!=='standard');
    putIf($('#input-notice'),'hidden',!((hardware().builtInController||unmapped)&&!info.slots?.[0]));
    putIf($('#input-notice>span'),'textContent',unmapped&&!info.slots?.[0]?'Controller layout not mapped. Select XInput or Steam Input Gamepad mode.':'Controller 1 is waiting for gamepad input.');
    if(dialog.open&&lastCapture?.slot===slot&&!info.capture){const assigned=(info.assignment?.serial||0)>lastAssignment;captureMessage=assigned?'Assigned. Release the controls, then move the sticks and press buttons to test.':info.slots?.[slot-1]?'Assignment ended. Your gamepad is still assigned.':`Assignment ended. Choose Assign controller ${slot} to try again, or choose Keyboard.`;}
    lastCapture=info.capture;lastAssignment=info.assignment?.serial||0;renderMonitor();
  }
  function show(selected=slot){if(!dialog.open||selected!==slot){if(editing)setEditing(false);captureMessage='';lastKeyboardInput='';calibration.reset();$('#controller-mode-help').open=!info.slots?.[selected-1];$('#steamdeck-controls').open=false;}slot=selected;if(!dialog.open)dialog.showModal();renderMonitor();syncOverlay();}
  async function start(){if(!api.controllerCapture){toast('Use the installed app to assign controllers.');return;}if(info.capture){render(await api.controllerCancel());return;}captureMessage='';render(await api.controllerCapture(slot));}
  async function close(){if(info.capture&&api.controllerCancel)render(await api.controllerCancel());if(editing)setEditing(false);await stopListening();dialog.close();syncOverlay();}
  const task=fn=>void Promise.resolve().then(fn).catch(error=>toast(error.message));
  for(const selected of [1,2]){const open=()=>task(async()=>{show(selected);if(!info.slots?.[selected-1])await start();});$('#controller-'+selected).onclick=open;}
  // The keyboard is one controller at a time: taking it here takes it from the other controller, and says so.
  for(const b of document.querySelectorAll('#input-source [data-source]'))b.onclick=()=>task(async()=>{if(b.getAttribute('aria-pressed')==='true')return;if(info.capture&&api.controllerCancel)render(await api.controllerCancel());await stopListening();lastKeyboardInput='';const other=keyboardSlot()&&keyboardSlot()!==slot?keyboardSlot():0;
    render(await api.controllerSource(b.dataset.source,slot));captureMessage='';renderMonitor();if(other&&b.dataset.source==='keyboard')toast(`The keyboard was Controller ${other}. It is Controller ${slot} now.`);});

  // Change keybinds: pick a control, press its key. Esc cancels. While Torque waits for the key, the keyboard presses
  // nothing (main stops reading it), so the key reaches this page whatever it was bound to.
  let editing=false,listening=null,keybindsShown='',deleting=false;
  const say=text=>putIf($('#keybind-status'),'textContent',text);
  const ready='Pick a control, then press the key you want for it.';
  function setEditing(on){editing=on;deleting=false;$('#keybind-edit').setAttribute('aria-pressed',String(on));putIf($('#keybind-edit'),'textContent',on?'Done changing keybinds':'Change keybinds');
    $('#keybind-editor').hidden=!on;$('#controller-input-view').hidden=on;dialog.toggleAttribute('data-editing',on);if(on){say(ready);keybindsShown='';}else void stopListening();renderKeybinds();}
  async function stopListening(){if(!listening)return;listening=null;keybindsShown='';renderKeybinds();if(api.keybinds)render(await api.keybinds('listen',{on:false}));}
  function renderKeybinds(){
    const kb=info.keybinds||{names:[K.DEFAULT_NAME],active:{1:K.DEFAULT_NAME,2:K.DEFAULT_NAME}},active=kb.active?.[slot]||K.DEFAULT_NAME,select=$('#keybind-profile');
    const options=JSON.stringify(kb.names);if(select.dataset.names!==options){select.dataset.names=options;select.replaceChildren(...kb.names.map(name=>new Option(name,name)));}putIf(select,'value',active);
    const isDefault=active===K.DEFAULT_NAME;$('#keybind-defaults').disabled=isDefault;$('#keybind-delete').disabled=isDefault;putIf($('#keybind-delete'),'textContent',deleting?`Delete ${active} for good`:'Delete profile');
    if(!editing)return;
    const keys=keysOf(slot),signature=JSON.stringify([keys,listening,layout.name]);if(signature===keybindsShown)return;keybindsShown=signature;
    const columns=[['Sticks',['ls-up','ls-left','ls-down','ls-right','rs-up','rs-left','rs-down','rs-right']],['D-pad and face buttons',['b12','b13','b14','b15','b0','b1','b2','b3']],['Bumpers, triggers and the rest',['b4','b5','b6','b7','b8','b9','b10','b11']]];
    $('#keybind-list').replaceChildren(...columns.map(([title,ids])=>{const column=document.createElement('section'),h=document.createElement('h3');h.textContent=title;column.append(h);
      for(const id of ids){const row=document.createElement('div'),name=document.createElement('span'),button=document.createElement('button'),key=document.createElement('kbd');row.className='keybind-row';name.textContent=K.inputName(id);
        button.type='button';button.className='secondary keybind-key';button.dataset.input=id;button.setAttribute('aria-pressed',String(listening===id));button.setAttribute('aria-label',`${K.inputName(id)}: ${keys[id]?keyName(keys[id]):'no key'}. Change`);
        if(listening===id){button.textContent='Press a key';}else{key.textContent=keys[id]?keyName(keys[id]):'No key';if(!keys[id])key.classList.add('unbound');button.append(key);}
        button.onclick=()=>task(()=>listen(id));row.append(name,button);column.append(row);}
      return column;}));
  }
  async function listen(id){if(listening===id)return stopListening().then(()=>say(ready));listening=id;deleting=false;keybindsShown='';renderKeybinds();render(await api.keybinds('listen',{on:true}));say(`Press the key for ${K.inputName(id)}. Esc cancels.`);$('#keybind-status').focus();}
  window.addEventListener('keydown',event=>{
    if(!listening||!dialog.open)return;event.preventDefault();event.stopPropagation();if(event.repeat)return;
    if(event.key==='Escape'){task(async()=>{await stopListening();say('Nothing changed. '+ready);});return;}
    const code=K.code(event);if(/^(Shift|Control|Alt|Meta|OS)(Left|Right)$/.test(code)===false&&(event.ctrlKey||event.altKey||event.metaKey)){say('Press the key on its own, without Ctrl, Alt or ⌘. Esc cancels.');return;}
    const why=K.refused(code);if(why){say(why+' Press another key, or Esc to cancel.');return;}
    const id=listening;task(async()=>{const result=await api.keybinds('set',{slot,id,code});listening=null;keybindsShown='';render(result.state);
      const name=K.inputName(id),key=keyName(code);let text=`${name} is now ${key}.`;
      if(result.moved){const moved=K.inputName(result.moved);text+=` ${key} was on ${moved}, so ${moved} has no key now.`;}
      if(result.created)text+=` Default stays as it is, so your keys are saved as a new profile, ${result.created}.`;
      say(text);});
  },true);
  // A key let go after it was picked (Space, Enter) must not press the button that has focus.
  window.addEventListener('keyup',event=>{if(dialog.open&&editing&&document.activeElement===$('#keybind-status'))event.preventDefault();},true);
  const keybindTask=fn=>task(async()=>{try{await stopListening();await fn();}catch(error){say(error.message);}});
  $('#keybind-edit').onclick=()=>setEditing(!editing);
  $('#keybind-profile').onchange=event=>keybindTask(async()=>{const name=event.target.value,result=await api.keybinds('use',{slot,name});render(result.state);deleting=false;renderKeybinds();if(editing)say(`Controller ${slot} uses ${name} now.`);});
  $('#keybind-save-as').onclick=()=>keybindTask(async()=>{const result=await api.keybinds('save-as',{slot,name:$('#keybind-name').value});$('#keybind-name').value='';render(result.state);say(`Saved as ${result.name}. Controller ${slot} uses it now.`);});
  $('#keybind-name').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();$('#keybind-save-as').click();}};
  $('#keybind-import').onclick=()=>keybindTask(async()=>{const result=await api.keybinds('import',{slot});if(!result)return;render(result.state);say(result.renamed?`Imported as ${result.name}, because a profile already had its name. Controller ${slot} uses it now.`:`Imported ${result.name}. Controller ${slot} uses it now.`);});
  $('#keybind-export').onclick=()=>keybindTask(async()=>{const result=await api.keybinds('export',{slot});if(result)say(`Exported to ${result.file}.`);});
  $('#keybind-defaults').onclick=()=>keybindTask(async()=>{const name=info.keybinds?.active?.[slot];const result=await api.keybinds('defaults',{slot});render(result.state);say(`${name} has the default keys again.`);});
  $('#keybind-delete').onclick=()=>keybindTask(async()=>{if(!deleting){deleting=true;renderKeybinds();say('Press the button again to delete this profile. It cannot be brought back unless you exported it.');return;}deleting=false;const result=await api.keybinds('delete',{slot});render(result.state);say(`Deleted ${result.name}. Controller ${slot} uses Default now.`);});
  $('#controller-assign').onclick=()=>task(start);$('#controller-auto').onclick=()=>task(async()=>{render(await api.controllerAutomatic());captureMessage='Automatic assignment selected. Built-in controls are preferred; center sticks and release buttons before driving.';renderMonitor();});
  $('#controller-cancel').onclick=()=>task(close);$('#controller-done').onclick=()=>task(close);dialog.addEventListener('cancel',event=>{event.preventDefault();if(listening)return;task(close);});
  $('#input-notice-test').onclick=()=>show(1);
  api.onControllerState?.(render);api.onControllerCapture?.(next=>{show(next.monitorSlot||next.capture?.slot||slot);render(next);});
  // Calibrate's Gamepads card opens the Calibration view of a controller.
  return {render,calibrate:selected=>{show(selected);$('#controller-calibration-tab').click();}};
}};
