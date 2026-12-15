(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.DeckAutoTab=value;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Export → Autonomous: what Simulate planned and ran, sent to the real robot as its autonomous. The route, its
  // actions and the mechanisms' moves all come from Simulate (Run & review is where it is tried first); this step shows
  // what would be sent, opens Run & review to change it, and sends it. Send to robot asks for the name it shows under on
  // the Driver Station, in a pop-up, and remembers it with the route. The same code saved as a file or copied, with the code
  // itself, is drawn in filesBox (Export → Autonomous → Save to a file), when there is one.
  //   o: {box, filesBox, route() -> {name, paths, actions, seconds|null, problem ('' when it can be sent), report: {title, level}|null},
  //       supported() -> '' or why no autonomous is written for this robot, name: {get() -> text ('' = not named), set(text)},
  //       code() -> Promise<{files (the autonomous and its check TeleOp), name (the file), source, opMode (as the Driver Station shows it),
  //         checkOpMode (the check TeleOp's)}>,
  //       send(out) -> Promise<text>, sent: {get() -> text, set(text)}, connected(), busy() -> why not now or '', visible(),
  //       names() -> '' or which device names the connected robot's active configuration lacks (said above Send to robot),
  //       toRun() (opens Simulate → Run & review), saveFile(name, text) -> Promise<path|null>, copy(text),
  //       fieldCamera: {get() -> bool, set(bool)} (Make this a Field camera run: Calibrate → Field camera compares this route's
  //       run with its plan; it changes nothing that is sent)}
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const sig=t=>{let h=5381;for(let i=0;i<t.length;i++)h=(h*33^t.charCodeAt(i))>>>0;return h.toString(36)+':'+t.length;};
  // A name the Driver Station can show: one line, no quotes or backslashes, 60 characters at most.
  const cleanName=t=>String(t??'').replace(/[\r\n\t"\\]+/g,' ').replace(/\s+/g,' ').trim().slice(0,60);
  const defaultName=route=>cleanName(`${route?.name||'Planned route'} (Torque)`);
  const nameOf=(o,route)=>cleanName(o.name.get())||defaultName(route);
  // What the route is, in a line.
  function facts(r){const n=(k,one,many)=>`${k} ${k===1?one:many}`,out=[n(r.paths,'path','paths')];if(r.actions)out.push(n(r.actions,'action','actions'));if(Number.isFinite(r.seconds))out.push(`about ${r.seconds.toFixed(1)} s`);return out.join(' · ');}
  function create(o){const {box,routePick}=o;let sending=false,picking=false,said='',savedNote='',drawn='',filesDrawn='',routesDrawn='',code=null,codeKey='',codeErr='';
    const sendLabel=()=>o.motionModule?.()?'Send to MotionModule':'Send to robot';
    const station=()=>o.motionModule?.()?'MotionModule’s Driver Station':'the Driver Station';
    const lastSent=()=>{try{return JSON.parse(o.sent.get()||'null')||{};}catch{return {};}};
    // The code as it would be sent, made again whenever the route or its name changes.
    const sourceKey=(route,name)=>JSON.stringify([route.name,route.paths,route.actions,route.stamp,name,!!o.motionModule?.(),o.calibrationKey?.()]);
    function make(route,name){const key=sourceKey(route,name);
      if(key===codeKey)return;if(codeKey){said='';savedNote='';}codeKey=key;code=null;codeErr='';
      Promise.resolve().then(()=>o.code()).then(out=>{if(codeKey===key)code=out;},e=>{if(codeKey===key)codeErr=String(e?.message||e);}).finally(()=>{if(codeKey===key)render();});}
    const status=(route,name)=>{const last=lastSent();if(sending)return 'Sending it to the robot and building it there…';if(said)return said;
      if(code&&o.connected()&&last.target===o.connected()&&last.sig===sig(code.source))return `On the robot as “${last.name||name}”${last.at?`, sent ${last.at}`:''}. Pick it on ${station()} under Autonomous.`;
      // With no robot, the line at the top of Export says so and why Send to robot is off.
      if(!o.connected())return '';const why=o.busy();if(why)return why;
      return last.sig&&last.target===o.connected()?'The route has changed since you last sent it.':'Not on the robot yet.';};
    function render(){const route=o.route(),why=o.supported(),name=nameOf(o,route),ok=!why&&!route.problem;if(ok)make(route,name);
      const sim=!o.connected(),names=!sim&&o.names?.()||'',run=route.report?`Run &amp; review: ${esc(route.report.title)}`:'Not run in Run &amp; review yet. Run it there first to check that it finishes before the real robot tries it.';
      if(routePick){const routes=o.routes(),options=routes.map(r=>`<option value="${esc(r.id)}">${esc(r.name||'Route')}</option>`).join('');
        if(options!==routesDrawn){routesDrawn=options;routePick.innerHTML=options;}if(!picking)routePick.value=o.activeRoute();routePick.disabled=picking||sending;routePick.parentElement.hidden=routes.length<2;}
      const problem=route.problem||why||codeErr,planButton=route.problem&&o.toPlan?'<button type="button" class="secondary" data-at="plan">Open Path planning</button>':'';
      const unavailable=problem||(sending?'Wait for the current upload to finish.':picking?'Wait for the selected route to load.':!code?'Wait for Torque to generate the autonomous.':'');
      const sendReason=unavailable||(sim?(o.motionModule?.()?'Connect the MotionModule first.':'Connect the Control Hub by USB or Wi-Fi first.'):o.busy());
      const disabled=reason=>reason?` disabled data-disabled-reason="${esc(reason)}"`:'';
      const feedback=o.motionModule?.()||code?.feedback==='gyro'?'Only heading is measured. Timed travel cannot correct a sideways push.':
        code?.feedback==='encoders'?'Drive encoders and the IMU correct measured errors. Wheel slip can hide a push.':
        code?.feedback?`The robot uses ${({fused:'Pinpoint',optical:'OTOS'})[code.feedback]||'odometry pods and the IMU'} to correct its position and heading.`:'';
      const actions=ok&&code?`${code.armActions?.length?`<p class="cal-sense-note">Place ${esc(code.armActions.join(', '))} at their home positions and check clearance before INIT. During INIT, press and release both bumpers on gamepad 1. Wait for confirmation before START.</p>`:''}${code.omittedActions?`<p class="cal-sense-note">${esc(code.omittedActions)}</p>`:''}`:'';
      const guidance=(o.competition?.()||'')+actions+(ok&&code?`${feedback?`<p class="hint">${feedback}</p>`:''}${code.pendingActions?.length?`<p class="cal-sense-note">Add code in RobotActions for ${esc(code.pendingActions.join(', '))}. These actions will be skipped until then.</p>`:''}`:'');
      const html=`<section class="cal-card rt-card at-card"><h2>Autonomous</h2><p class="hint">${sendLabel()} puts the route you planned in Simulate on the robot. The first time you run it, put the robot on a stand so its wheels are off the ground.</p>
        <div class="at-route"><div class="at-facts"><b>${esc(route.name||'Route')}</b><span>${esc(route.paths?facts(route):'No paths yet')}</span>${route.paths?`<span class="at-run${route.report?.level?` ${esc(route.report.level)}`:''}">${run}</span>`:''}</div><div class="button-row">${planButton||'<button type="button" class="secondary" data-at="run">Open Run &amp; review</button>'}</div></div>
        ${guidance}
        ${o.fieldCamera?`<label class="check-row at-fieldcam"><input type="checkbox" data-at-fieldcam${o.fieldCamera.get()?' checked':''}><span><b>Make this a Field camera run</b>Open Watch in Calibrate → Field to compare this route’s real run with the plan from Simulate.</span></label>`:''}
        ${problem?`<p class="cal-sense-note bad">${esc(problem)}</p>`:names?`<p class="cal-sense-note bad" data-at-names>${esc(names)}</p>`:''}
        <div class="button-row rt-send"><button type="button" class="primary" data-at="send"${disabled(sendReason)}${sending?' aria-busy="true"':''}>${sending?'Sending…':sendLabel()}</button>${sim&&o.toFiles?'<button type="button" class="secondary" data-at="files">Save to a file</button>':''}<span class="hint at-named">Shows on ${station()} as “${esc(name)}”. <button type="button" class="text-button" data-at="rename"${disabled(unavailable)}>Rename…</button></span></div>
        <p class="hint" role="status" data-at-status>${esc(ok?status(route,name):'')}</p></section>
        <dialog class="at-name" aria-labelledby="at-name-title"><form method="dialog"><h2 id="at-name-title">Name the autonomous</h2><p class="hint">This is the name ${station()} shows in its Autonomous list.</p><div class="cal-field"><label for="at-name-input">Name</label><input id="at-name-input" type="text" maxlength="60" autocomplete="off" spellcheck="false"></div><div class="button-row"><button type="submit" value="go" class="primary" data-at-go>${sendLabel()}</button><button type="submit" value="no" class="secondary">Cancel</button></div></form></dialog>`;
      // The same page again changes nothing: an open pop-up or the code being read is left alone.
      if(html!==drawn&&!box.querySelector?.('dialog[open]')){drawn=html;box.innerHTML=html;}
      // Save to a file: this autonomous as the code Send to robot puts on the robot, or why there is none yet (the formats under
      // it can also include companion files).
      if(!o.filesBox)return;const files=`<h2>Save autonomous code</h2><p class="hint">Save “${esc(name)}” as a single source file, or choose a format below to include companion files.</p>
        ${problem?`<p class="cal-sense-note bad">${esc(problem)}</p>`:''}
        ${guidance}
        <div class="button-row">${planButton}<button type="button" class="primary" data-at="save"${disabled(unavailable)}>Save source file…</button><button type="button" class="secondary" data-at="copy"${disabled(unavailable)}>Copy code</button><span class="hint" role="status" data-at-saved>${esc(savedNote)}</span></div>
        ${code&&ok?`<details class="usb-facts"><summary>See the code</summary><pre class="cal-cam-code cal-chassis-code" data-at-code>${esc(code.source)}</pre></details>`:''}`;
      if(files!==filesDrawn){filesDrawn=files;o.filesBox.innerHTML=files;}}
    // The pop-up: the name, then what to do with it (send it, or only keep it).
    function ask(sendAfter){const d=box.querySelector('dialog.at-name');if(!d)return;const target=o.connected(),route=o.route(),original=sourceKey(route,nameOf(o,route)),input=d.querySelector('input'),go=d.querySelector('[data-at-go]');input.value=nameOf(o,route);go.textContent=sendAfter?sendLabel():'Save the name';d.returnValue='';
      d.onclose=()=>{if(d.returnValue!=='go')return render();
        const live=o.route();if(original!==sourceKey(live,nameOf(o,live))||live.problem||o.supported()||sendAfter&&(o.busy()||target!==o.connected())){
          said=o.busy()||'The route or robot changed. Review it and try again.';render();return;
        }
        const next=cleanName(input.value);o.name.set(next===defaultName(route)?'':next);said='';codeKey='';code=null;drawn='';
        if(!sendAfter)return render();sending=true;render();
        const expected=sourceKey(o.route(),nameOf(o,o.route()));
        Promise.resolve().then(()=>o.code()).then(out=>{
          const now=o.route();
          if(expected!==sourceKey(now,nameOf(o,now))||now.problem||o.supported()||o.busy()||target!==o.connected())throw Error('The route or robot changed. Review it and send again.');
          code=out;return Promise.resolve(o.send(out,target)).then(t=>{
            const current=o.route();
            if(expected!==sourceKey(current,nameOf(o,current))||target!==o.connected())return;
            o.sent.set(JSON.stringify({sig:sig(out.source),target,name:nameOf(o,current),at:new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}));said=t||'';
          });})
          .catch(e=>{said=`It was not sent: ${e?.message||e}`;}).finally(()=>{sending=false;drawn='';render();});};
      if(typeof d.showModal==='function')d.showModal();else d.setAttribute('open','');input.focus();input.select?.();}
    box.addEventListener('change',e=>{const f=e.target.closest?.('[data-at-fieldcam]');if(f){o.fieldCamera?.set(!!f.checked);drawn='';render();}});
    if(routePick)routePick.onchange=async()=>{if(routePick.value===o.activeRoute())return;picking=true;said='';savedNote='';render();
      try{await o.pickRoute(routePick.value);}catch(e){said=savedNote=`Could not open the route: ${e.message}`;}finally{picking=false;render();}};
    const click=e=>{const a=e.target.closest?.('[data-at]')?.dataset.at;if(!a)return;const note=t=>{savedNote=t;const n=o.filesBox?.querySelector?.('[data-at-saved]');if(n)n.textContent=t;filesDrawn='';};
      if(a==='run')return void o.toRun?.();
      if(a==='plan')return void o.toPlan?.();if(a==='files')return void o.toFiles?.();
      if(a==='send')return o.connected()?ask(true):render();if(a==='rename')return ask(false);const route=o.route();if(!code||route.problem||o.supported()||sourceKey(route,nameOf(o,route))!==codeKey)return render();
      if(a==='save')return void Promise.resolve(o.saveFile(code.name,code.source)).then(f=>note(f?`Saved to ${f}`:''),x=>note(`It was not saved: ${x?.message||x}`));
      if(a==='copy')return void Promise.resolve(o.copy(code.source)).then(()=>note('Copied.'),()=>note('It could not be copied. Open See the code and copy it from there.'));};
    box.addEventListener('click',click);o.filesBox?.addEventListener?.('click',click);
    return {refresh:render,name:()=>nameOf(o,o.route())};}
  return {create,cleanName,defaultName,facts};});
