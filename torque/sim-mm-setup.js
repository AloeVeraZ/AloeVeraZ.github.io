(function(root){
  'use strict';
  // Setup's Hubs and Configure steps for a robot run by a MotionModule (project.controller 'motionmodule'). A Control Hub's
  // steps are untouched: simulation.js shows these two boxes in their place.
  //   Setup → MotionModule (#rs-mm-hubs): whether Torque found it, where and how, its software, the program in use, its IMU,
  //     its motor channels and its servo board, or the steps to find it with an address to type. Nothing moves here.
  //   Setup → Configure (#rs-mm-configure): the program's hardware.py. Each motor channel's name and Reversed (MotionModule's
  //     inverted) with its GPIOs shown read-only (MotionModule locks its wiring), each servo's name by board and channel, and
  //     Robot uses it as for the drive wheels, which is kept in Torque (Calibrate's chassis picks) so Calibrate knows which
  //     motor is which. Save puts the team's program folder back on with only hardware.py changed (src/motionmodule-link.cjs
  //     saveHardware); Save hardware.py to a file writes the edited file for the team to put on themselves.
  // simulation.js gives it: api, conn() (Setup's connection, {mm, host, address, ip} or null), find(address), wheels() ([{key,
  // label}] for the drivetrain), roles() ({slotKey: motor name}), setRole(name, slotKey), renamed(list) (names a Save changed).
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const HOTSPOT='10.42.0.1';
  function create({hubs,config,api,native,conn,find,wheels,roles,setRole,renamed=()=>{},setupId=()=>''}){
    let info=null,reading=null,readError='',readFor='',draft={motors:{},servos:{}},busy='',said={text:'',kind:''},finding=false,findSaid='';
    let connectionEpoch=0,saveVersion=0;
    const mm=()=>api?.motionModule;
    const local=!!mm()?.localOnly,localFiles=new Map();
    let current=local?setupId():null;
    // A local file and its unsaved changes belong to just this setup and tab.
    function selectFile(){
      if(!local||current===setupId())return;
      if(info)localFiles.set(current,{info,draft,said});
      current=setupId();connectionEpoch++;busy='';
      const saved=localFiles.get(current);
      info=saved?.info||null;draft=saved?.draft||{motors:{},servos:{}};said=saved?.said||{text:'',kind:''};
      config?.replaceChildren();lastConfig='';
    }
    // ---- reading it
    async function refresh({force=false}={}){if(local)return paint();const c=conn();if(!c?.mm||!mm()?.info){info=null;readFor='';paint();return;}
      if(reading&&!force)return reading.catch(()=>{});if(!force&&readFor===c.host&&info)return paint();
      const request=mm().info({host:c.host});reading=request;
      try{const next=await request;if(reading!==request||conn()?.host!==c.host)return;
        if(edited()&&info&&(next.teamProgram!==info.teamProgram||next.hardwareText!==info.hardwareText)){
          draft={motors:{},servos:{}};said={text:'The program or its hardware.py changed. Review the current values before editing.',kind:'bad'};
          config?.replaceChildren();lastConfig='';}
        info=next;readError='';readFor=c.host;
      }catch(e){if(reading===request){readError=e?.message||String(e);if(readFor!==c.host)info=null;}}
      finally{if(reading===request){reading=null;paint();}}}
    // ---- Setup → MotionModule
    function where(c){const how=c.address===HOTSPOT||c.ip===HOTSPOT?'on its own hotspot':'on this Wi-Fi',ip=c.ip&&c.ip!==String(c.address).replace(/:\d+$/,'')?` (${c.ip})`:'';return `Found MotionModule at ${c.address}${ip} ${how}.`;}
    const row=(label,value,pill='')=>`<div class="rs-hub-row"><div class="rs-hub-head"><b>${esc(label)}</b>${pill}</div><div class="rs-hub-end"><span>${value}</span></div></div>`;
    const motorWiring=(m,w=m)=>m.forwardGpio==null||m.reverseGpio==null?'GPIOs not reported':`GPIO ${m.forwardGpio} forward, GPIO ${m.reverseGpio} reverse${w?.driver?`, driver ${w.driver} output ${w.output}`:''}`;
    const wiringGuide=`<h3 class="cal-group-title">Reference wiring</h3><p class="hint">Choose your board for its full pinout. For the wiring reported by your own robot, open Debug → Wiring on its dashboard.</p>
      <div class="button-row"><button type="button" class="secondary" data-mm-pinout="full">MotionModule pinout</button><button type="button" class="secondary" data-mm-pinout="mini">Mini pinout</button></div>`;
    function hubsHtml(){const c=conn();
      if(local)return `<section class="cal-card" aria-labelledby="rs-mm-title"><h2 id="rs-mm-title">MotionModule</h2>
        <p class="hint">Open the MotionModule dashboard in a separate tab. On its hotspot, use ${HOTSPOT}. Torque does not connect to the robot.</p>
        <form class="rs-new" data-mm-open><label class="sr-only" for="rs-mm-address">MotionModule’s address</label><input id="rs-mm-address" value="motionmodule.local" spellcheck="false" autocomplete="off" maxlength="80"><button class="primary" type="submit">Open dashboard</button></form>
        <p class="hint" role="status" data-mm-open-said></p><p class="hint">Download your program from the dashboard and unzip it. In Setup → Configure, open hardware.py from that folder.</p>${wiringGuide}</section>`;
      if(!c?.mm)return `<section class="cal-card" aria-labelledby="rs-mm-title"><h2 id="rs-mm-title">MotionModule</h2><p class="rs-plug" role="status"><i class="dot"></i><span>Torque has not found a MotionModule yet.</span></p>
        <ol class="mm-steps"><li>Switch the MotionModule on and give it about a minute to start.</li><li>Join the Wi-Fi network the MotionModule is on. Or join its own hotspot, where it is at ${HOTSPOT}.</li><li>If it has another address, type it here and press Find.</li></ol>
        <form class="rs-new" data-mm-find><label class="sr-only" for="rs-mm-address">MotionModule’s address</label><input id="rs-mm-address" placeholder="motionmodule.local" spellcheck="false" autocomplete="off" maxlength="80"><button class="primary" type="submit"${finding?' disabled':''}>Find</button></form>
        <p class="hint" role="status" data-mm-find-said>${esc(findSaid)}</p>${wiringGuide}</section>`;
      const i=info;let rows='';
      if(i){const imu=i.imu,boards=i.servos.boards||[];
        rows=row('Software',esc(i.version?`MotionModule ${i.version}`:'Not reported'))
          +row('Program in use',esc(i.torqueActive?'Torque’s own program, while Torque drives the motors. Torque selects yours again 30 seconds after.':i.active||'None selected'))
          +row('IMU',esc(imu?`${imu.chip||imu.name||'IMU'}${imu.connected?imu.calibrated?', connected and calibrated':', connected':', not answering'}`:'None reported'),imu?`<span class="rs-pill ${imu.connected?'ok':'bad'}">${imu.connected?'Answering':'Not answering'}</span>`:'')
          +row('Servo board',esc(boards.length?boards.map(b=>`PCA9685 at ${b.address}${b.available?'':`, not answering${b.error?` (${b.error})`:''}`}`).join(', '):i.servos.enabled?'None found':'Servos are turned off in hardware.py'),boards.length?`<span class="rs-pill ${boards.every(b=>b.available)?'ok':'warn'}">${boards.every(b=>b.available)?'Answering':'Check its cable'}</span>`:'');}
      const motors=i?`<h3 class="cal-group-title">Motor channels</h3><div class="rs-hub-list">${i.motors.map(m=>row(`Channel ${m.channel}`,`${esc(m.name)}<br>${esc(motorWiring(m))}`)).join('')}</div>`:'';
      return `<section class="cal-card" aria-labelledby="rs-mm-title"><h2 id="rs-mm-title">MotionModule</h2><p class="rs-plug" role="status"><i class="dot ok"></i><span data-mm-where>${esc(where(c))}</span></p>
        ${readError?`<p class="hint" role="alert">Torque could not read it: ${esc(readError)}</p>`:''}${i?`<div class="rs-hub-list">${rows}</div>${motors}`:reading?'<p class="hint">Reading it…</p>':''}
        <div class="button-row"><button type="button" class="secondary" data-mm-reread>Check again</button></div>${wiringGuide}</section>`;}
    // ---- Setup → Configure
    const hw=()=>info?.hardware||null;
    const motorNow=m=>({name:draft.motors[m.channel]?.name??m.name,inverted:draft.motors[m.channel]?.inverted??m.inverted});
    const servoNow=s=>draft.servos[s.key]?.name??s.name;
    const edited=()=>Object.keys(draft.motors).length+Object.keys(draft.servos).length>0;
    // Only what differs from hardware.py is sent.
    function edits(){const h=hw(),out={motors:{},servos:{}};if(!h)return out;
      for(const m of h.motors){const d=draft.motors[m.channel];if(!d)continue;const e={};if(d.name!==undefined&&d.name!==m.name)e.name=d.name;if(d.inverted!==undefined&&d.inverted!==m.inverted)e.inverted=d.inverted;if(Object.keys(e).length)out.motors[m.channel]=e;}
      for(const s of h.servos.channels){const d=draft.servos[s.key];if(d?.name!==undefined&&d.name!==s.name)out.servos[s.key]={name:d.name};}return out;}
    const canSave=()=>!!(info?.canDeploy&&info.teamProgram);
    const changed=()=>{const e=edits();return Object.keys(e.motors).length+Object.keys(e.servos).length>0;};
    function configHtml(){const c=conn(),h=hw();
      const openFile=`<button type="button" class="${h?'secondary':'primary'}" data-mm-import${busy?' disabled':''}>Open hardware.py…</button>`;
      if(local&&!h)return `<section class="cal-card"><h2>MotionModule configuration</h2><p class="hint">Open hardware.py from your program folder. Changes stay on this computer.</p>
        <div class="button-row">${openFile}</div><p class="hint" role="status" data-mm-said>${esc(said.text)}</p></section>`;
      if(!local&&!c?.mm)return '<section class="cal-card"><h2>MotionModule configuration</h2><p class="hint">Torque reads hardware.py from the MotionModule once it finds it. Find it in Setup → MotionModule first.</p></section>';
      if(!h)return `<section class="cal-card"><h2>MotionModule configuration</h2><p class="hint" role="status">${esc(info?.problem?`Torque could not read hardware.py: ${info.problem}`:readError||'Reading hardware.py…')}</p></section>`;
      const r=roles(),slotOf=name=>Object.entries(r).find(([,n])=>n===name)?.[0]||'',list=wheels(),wire=info.motors||[];
      const motorRow=m=>{const now=motorNow(m),w=wire.find(x=>x.channel===m.channel),slot=slotOf(m.name),id=`mm-m${m.channel}`;
        return `<tr data-mm-motor="${m.channel}"><td>${m.channel}</td><td><label class="sr-only" for="${id}-name">Channel ${m.channel} name</label><input id="${id}-name" class="ce-name" data-mm-name="${m.channel}" value="${esc(now.name)}" maxlength="32" spellcheck="false" autocomplete="off"></td>
          <td><label class="check"><input type="checkbox" data-mm-inverted="${m.channel}"${now.inverted?' checked':''}> Reversed</label></td>
          <td><label class="sr-only" for="${id}-use">Channel ${m.channel}: robot uses it as</label><select id="${id}-use" data-mm-use="${esc(m.name)}"><option value="">Not a drive motor</option>${list.map(x=>`<option value="${esc(x.key)}"${x.key===slot?' selected':''}>${esc(x.label)} drive</option>`).join('')}</select></td>
          <td class="hint mm-wire">${esc(motorWiring(m,w))}</td></tr>`;};
      const boards=[...new Set(h.servos.channels.map(s=>s.board))].sort((a,b)=>a-b);
      const servoRows=b=>h.servos.channels.filter(s=>s.board===b).sort((x,y)=>x.channel-y.channel).map(s=>{const id=`mm-s${s.board}-${s.channel}`;return `<tr data-mm-servo="${esc(s.key)}"><td>${s.channel}</td><td><label class="sr-only" for="${id}">Board ${s.board} channel ${s.channel} name</label><input id="${id}" class="ce-name" data-mm-servo-name="${esc(s.key)}" value="${esc(servoNow(s))}" maxlength="32" spellcheck="false" autocomplete="off"></td></tr>`;}).join('');
      const pulses=h.servos.minPulse&&h.servos.maxPulse?`MotionModule has no limits for each servo. Every servo uses pulses from ${h.servos.minPulse} to ${h.servos.maxPulse} µs, set for the whole board in hardware.py.`:'';
      return `<section class="cal-card mm-config" aria-labelledby="rs-mm-config-title"><h2 id="rs-mm-config-title">MotionModule configuration</h2>
        <p class="hint">${local?`Editing ${esc(info.fileName)} on this computer. Save a copy and add it to your program folder before uploading the folder from the MotionModule dashboard.`:`These are the names and directions in hardware.py for ${esc(info.teamProgram||info.active||'your program')}. MotionModule locks its wiring, so each channel’s GPIOs are shown but cannot change.`}</p>
        <h3 class="cal-group-title">Motors</h3>${local?'':'<p class="hint">MotionModule cannot measure motor current, so Torque cannot check here that each motor is plugged in. Spin each one in Setup → Debug instead.</p>'}
        <table class="cal-table"><thead><tr><th>Channel</th><th>Name</th><th>Direction</th><th>Robot uses it as</th><th>Wiring</th></tr></thead><tbody>${h.motors.map(motorRow).join('')}</tbody></table>
        ${boards.length?`<h3 class="cal-group-title">Servos</h3>${pulses?`<p class="hint">${esc(pulses)}</p>`:''}${boards.map(b=>`<h4>Board ${b}${h.servos.addresses[b]!==undefined?` at 0x${Number(h.servos.addresses[b]).toString(16)}`:''}</h4><table class="cal-table"><thead><tr><th>Channel</th><th>Name</th></tr></thead><tbody>${servoRows(b)}</tbody></table>`).join('')}`:''}
        ${local||canSave()?'':'<p class="hint">To save on the robot, select your program on MotionModule’s page and press Check again in Setup → MotionModule. You can also save hardware.py to a file.</p>'}
        <div class="button-row">${local?'<button type="button" class="primary" data-mm-file>Save a copy…</button>':`<button type="button" class="primary" data-mm-save${busy||!canSave()||!changed()?' disabled':''}>Save</button>`}<button type="button" class="secondary" data-mm-undo${busy||!edited()?' disabled':''}>Undo changes</button>${local?openFile:`<button type="button" class="secondary" data-mm-file${busy?' disabled':''}>Save hardware.py to a file…</button>`}</div>
        <p class="hint" role="status" data-mm-said${said.kind?` data-kind="${said.kind}"`:''}>${esc(said.text)}</p></section>`;}
    // Drawn again only when what it shows changed, so a field being typed in keeps its focus.
    let lastHubs='',lastConfig='';
    function paint(){selectFile();if(hubs){const html=hubsHtml();if(html!==lastHubs){lastHubs=html;hubs.innerHTML=html;}}
      if(config){const html=configHtml();if(html!==lastConfig&&!config.contains(document.activeElement?.closest?.('input[type=text],input:not([type])')||null)){lastConfig=html;config.innerHTML=html;}else if(html!==lastConfig)buttons();}}
    // While a name is being typed the table stays; only the buttons and the line under them follow.
    function buttons(){const s=config?.querySelector('[data-mm-save]'),u=config?.querySelector('[data-mm-undo]'),f=config?.querySelector('[data-mm-file]'),p=config?.querySelector('[data-mm-said]');
      const pick=config?.querySelector('[data-mm-import]');if(pick)pick.disabled=!!busy;
      if(s)s.disabled=!!busy||!canSave()||!changed();if(u)u.disabled=!!busy||!edited();if(f)f.disabled=!!busy;if(p)p.textContent=said.text;for(const field of config?.querySelectorAll('input,select')||[])field.disabled=!!busy;}
    const say=(text,kind='')=>{said={text,kind};paint();buttons();};
    // ---- what is pressed
    hubs?.addEventListener('submit',async e=>{
      if(local){e.preventDefault();const out=hubs.querySelector('[data-mm-open-said]');out.textContent='';
        try{await api.openExternal(e.target.querySelector('input').value.trim());}catch(err){out.textContent=err.message;}return;}
      const f=e.target.closest('[data-mm-find]');if(!f)return;e.preventDefault();const address=f.querySelector('input').value.trim();finding=true;findSaid=address?`Looking for a MotionModule at ${address}…`:'Looking for a MotionModule…';paint();
      try{const r=await find(address);findSaid=r?'':address?`Nothing answered as a MotionModule at ${address}. Check the address and that this computer is on the same network.`:'No MotionModule answered. Check that it is on and that this computer is on the same network.';}
      catch(err){findSaid=err?.message||String(err);}finally{finding=false;paint();}});
    hubs?.addEventListener('click',e=>{const guide=e.target.closest('[data-mm-pinout]');if(guide)return window.DeckPinoutView.showMotionModule(guide.dataset.mmPinout==='mini');if(e.target.closest('[data-mm-reread]'))void refresh({force:true});});
    config?.addEventListener('input',e=>{const t=e.target;
      if(t.dataset.mmName){const ch=t.dataset.mmName;draft.motors[ch]={...draft.motors[ch],name:t.value.trim()};buttons();}
      else if(t.dataset.mmServoName){const k=t.dataset.mmServoName;draft.servos[k]={name:t.value.trim()};buttons();}});
    config?.addEventListener('change',e=>{const t=e.target;
      if(t.dataset.mmInverted){const ch=t.dataset.mmInverted;draft.motors[ch]={...draft.motors[ch],inverted:t.checked};buttons();}
      else if(t.dataset.mmUse!==undefined){setRole(t.dataset.mmUse,t.value);lastConfig='';paint();}
      else if(t.dataset.mmName||t.dataset.mmServoName){lastConfig='';paint();}});
    async function localFile(open,epoch){
      if(open&&changed()&&!confirm('Discard your unsaved changes to hardware.py?'))return;
      busy='file';buttons();
      try{
        if(open){
          const next=await mm().openHardware();if(!next||epoch!==connectionEpoch||current!==setupId())return;
          info=next;said={text:'',kind:''};
        }else{
          const next=mm().editHardware(info.hardwareText,edits());
          const file=await api.simFile('code-save',{name:'hardware.py',text:next.hardwareText});
          if(!file||epoch!==connectionEpoch||current!==setupId())return;
          if(next.renamed.length)renamed(next.renamed);
          info={fileName:file,hardware:next.hardware,hardwareText:next.hardwareText};
          said={text:`Saved ${file} on this computer.`,kind:'ok'};
        }
        draft={motors:{},servos:{}};
      }catch(err){if(epoch===connectionEpoch)said={text:err.message,kind:'bad'};}
      finally{if(epoch===connectionEpoch){busy='';lastConfig='';paint();buttons();}}
    }
    config?.addEventListener('click',async e=>{const c=conn(),epoch=connectionEpoch;if((!local&&!c?.mm)||busy)return;
      if(e.target.closest('[data-mm-undo]')){draft={motors:{},servos:{}};said={text:'',kind:''};lastConfig='';paint();return;}
      if(local){
        if(e.target.closest('[data-mm-import]'))return localFile(true,epoch);
        if(info&&e.target.closest('[data-mm-file]'))return localFile(false,epoch);
        return;
      }
      if(!info||readFor!==c.host)return;
      const request={host:c.host,edits:edits(),expectedProgram:info.teamProgram,expectedHardware:info.hardwareText};
      if(e.target.closest('[data-mm-file]')){busy='file';buttons();try{const file=await mm().hardwareFile(request);if(epoch!==connectionEpoch)return;say(file?`Saved hardware.py to ${file}. Put it on from MotionModule’s own page, in the folder of your program.`:'');}catch(err){if(epoch===connectionEpoch)say(err?.message||String(err),'bad');}finally{if(epoch===connectionEpoch){busy='';buttons();}}return;}
      if(!e.target.closest('[data-mm-save]')||!canSave()||!changed())return;
      const program=info.teamProgram;
      if(!confirm(`Torque puts ${program} back on the MotionModule with these changes to hardware.py. MotionModule keeps the old folder as a backup and restarts, which takes a few seconds. Save now?`))return;
      saveVersion++;busy='save';say(`Putting ${program} back on with the new hardware.py. MotionModule restarts…`);
      try{const r=await mm().saveHardware(request);if(epoch!==connectionEpoch)return;if(r?.renamed?.length)renamed(r.renamed);draft={motors:{},servos:{}};lastConfig='';
        said={text:r?.changed?`Saved. MotionModule restarted with ${r.program} and the new hardware.py.`:'Nothing had changed, so nothing was sent.',kind:'ok'};await refresh({force:true});}
      catch(err){if(epoch===connectionEpoch)said={text:`${err?.message||String(err)}`,kind:'bad'};}finally{if(epoch===connectionEpoch){busy='';lastConfig='';paint();buttons();}}});
    return {refresh,paint,edited,discoveryVersion:()=>local||busy==='save'?null:saveVersion,
      // A connection that changed (found, lost, another robot): read it again.
      connChanged(){connectionEpoch++;reading=null;busy='';config?.replaceChildren();draft={motors:{},servos:{}};said={text:'',kind:''};info=null;readFor='';readError='';lastHubs=lastConfig='';void refresh();paint();},
      info:()=>info};
  }
  root.DeckMmSetup={create,HOTSPOT};
})(typeof globalThis==='object'?globalThis:this);
