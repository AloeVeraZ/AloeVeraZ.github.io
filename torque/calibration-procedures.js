(function(root){
  'use strict';
  const A=()=>root.DeckAutoCalibration,P=()=>root.DeckPedroCalibration;
  const directions=[['forward','Forward',1],['forward','Backward',-1],['strafe','Left',1],['strafe','Right',-1]];
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const button=(id,title,primary=false,disabled=false)=>`<button type="button" class="${primary?'primary':'secondary'}" data-proc="${id}"${disabled?' disabled':''}>${title}</button>`;
  let current=null,lastHandoff=null;
  function close(){current?.close();}
  function open(step,host){
    close();
    const key=host.targetKey(),source=host.source(),project=host.project();
    if(!project||project.controller!=='ftc'||source!=='control-hub')return;
    const dlg=document.createElement('dialog');
    dlg.className='cal-procedure-dialog';dlg.setAttribute('aria-labelledby','cal-procedure-title');
    dlg.closedBy='any';document.body.append(dlg);
    dlg.innerHTML=`<div class="sim-add-dialog-head"><h2 id="cal-procedure-title">${escape(step.title)}</h2>${button('close','Close')}</div>
      <div data-proc-body></div><p class="hint" data-proc-status role="status"></p>`;
    const body=dlg.querySelector('[data-proc-body]'),status=dlg.querySelector('[data-proc-status]');
    const still=()=>dlg.open&&host.targetKey()===key&&host.source()===source&&host.isVisible?.()!==false;
    let release=null;
    const trials=[];let capture=null,position=0,moved=false,busy=false,handoff=null;
    const hardware=kind=>kind==='foresight'?A().dependency(project,kind):root.DeckPedroHardwareCalibration.dependency(project,kind),fingerprint=hardware('foresight');
    if(lastHandoff?.key===key)handoff=lastHandoff;
    function matching(kind){if(!handoff||handoff[kind]!==hardware(kind))throw Error('Release this hardware for AutoTune and run the procedure before importing its results.');}

    const route=step.id==='tests'?host.endpointRoute?.():null,cameraRun=route?host.fieldReference?.(route):null;
    const say=message=>{status.textContent=message;};
    function cancelCapture(){const old=capture;capture=null;moved=false;old?.cancel();release?.();release=null;}
    function reference(){
      const saved=A().driveCalibration(project),direction=directions[position];
      body.innerHTML=`<p>Mark a straight path on the tiles. Keep the robot facing the same way for each move. Measure from the same point on the chassis at both ends.</p>
        <ol>${directions.map(([,label],i)=>`<li>${label}${trials[i]?` · ${escape(trials[i].inches)} in, ${escape(trials[i].ticks)} ticks`:''}</li>`).join('')}</ol>
        ${direction?`<h3>${direction[1]}</h3><p>${capture?(moved?'Measure the signed distance between the marks.':'Torque is driving briefly. Stop now if the robot moves the wrong way.'):'Put the robot on the start mark. Clear enough space for a short powered move in this direction.'}</p>
        ${capture&&moved?`<label>Signed distance (inches)<input type="number" step="any" inputmode="decimal" data-proc-inches></label><p class="hint">${direction[2]>0?'Use a positive number.':'Use a negative number.'}</p>`:''}
        <div class="button-row">${capture?moved?button('finish','Keep this move',true):button('discard','Stop now',true):button('start','Drive '+direction[1].toLowerCase()+' briefly',true,busy)}${capture&&moved?button('discard','Discard move'):''}</div>`
        :`<div class="button-row">${button('save-reference','Save both axes',true)}</div>`}
        ${trials.length&&!capture?button('restart','Repeat all four moves'):''}
        ${saved?`<h3>Saved measurements</h3><p>Forward ${escape(saved.forwardInchesPerTick.toPrecision(5))} in/tick · Strafe ${escape(saved.strafeInchesPerTick.toPrecision(5))} in/tick</p>${Object.hasOwn(project.calibration.chassis,'driveReferenceBefore')?button('undo-reference','Undo saved measurements'):''}`:''}`;
    }
    function endpointForm(){
      if(!route?.goals?.length)return '<p>Plan and save a route in Simulate → Path planning to record observations for its legs.</p>';
      const poses=(name,title)=>`<fieldset class="proc-pose"><legend>${title}</legend>${['x','y','heading'].map(k=>`<label>${k==='heading'?'Heading (°)':k.toUpperCase()+' (in)'}<input type="number" step="any" data-${name}="${k}"></label>`).join('')}</fieldset>`;
      const observed=(id,name,options)=>`<label>${name}<select data-observed="${id}"><option value="">Unknown</option>${options.map(([v,n])=>`<option value="${v}">${n}</option>`).join('')}</select></label>`;
      const yesNo=[['yes','Yes'],['no','No']];
      const records=A().endpoints(project,route.id,route.version).filter(r=>r.source===source);
      return `<details><summary>Record a route endpoint</summary><p>${escape(route.name)}. Enter what you observed at the end of one leg.</p>
        <label>Leg<select data-observed="leg">${route.goals.map((g,i)=>`<option value="${i+1}">${i+1} · goal (${escape(g.x)}, ${escape(g.y)}) in, ${escape(g.heading)}°</option>`).join('')}</select></label>
        ${cameraRun?`<label>Actual pose source<select data-observed="reference"><option value="marks">Field marks</option><option value="camera">Registered field camera</option></select></label>`:''}
        <div data-proc-marks>${poses('actual','Actual pose from independent field marks')}</div>
        ${cameraRun?`<div data-proc-camera hidden><p>In Field camera → Watch, find the moment this leg ended.</p><label>Elapsed seconds (0 to ${escape(cameraRun.seconds)})<input type="number" min="0" max="${escape(cameraRun.seconds)}" step="any" data-observed="time"></label>
          <label class="check-row"><input type="checkbox" data-camera-event>I observed this leg end at this time in the recording.</label></div>`:''}
        ${poses('estimate','Follower estimate')}
        <div class="proc-fields"><label>Position tolerance (in)<input type="number" min="0" step="any" data-observed="positionToleranceIn"></label>
        <label>Heading tolerance (°)<input type="number" min="0" step="any" data-observed="headingToleranceDeg"></label>
        ${observed('outcome','End of run',[['settled','Settled'],['timed-out','Timed out'],['stuck','Stuck'],['stopped','Stopped']])}
        ${observed('mechanismReady','Mechanism ready',yesNo)}${observed('scored','Scored',yesNo)}</div>
        <div class="button-row">${button('save-endpoint','Save observation',true)}</div>
        <div data-observation-list>${records.length?`<h3>Saved observations</h3><ul>${records.map(r=>`<li>Leg ${r.leg} · ${r.actual?`${r.errorIn.toFixed(1)} in and ${r.errorDeg.toFixed(1)}° from goal`:'actual endpoint unknown'} · scoring ${escape(r.scoring)}</li>`).join('')}</ul>`:''}</div></details>`;
    }
    function saveEndpoint(){
      const now=host.endpointRoute?.();
      if(!route||now?.id!==route.id||now?.version!==route.version)throw Error('The route changed. Reopen Pedro Tests and select the current leg.');
      const field=k=>body.querySelector(`[data-observed="${k}"]`);
      const pose=name=>{
        const inputs=[...body.querySelectorAll(`[data-${name}]`)];
        if(inputs.every(i=>i.value===''))return undefined;
        if(inputs.some(i=>!Number.isFinite(i.valueAsNumber)))throw Error('Enter X, Y and heading together, or leave all three blank.');
        return Object.fromEntries(inputs.map(i=>[i.dataset[name],i.valueAsNumber]));
      };
      const optionalNumber=k=>field(k).value===''?undefined:field(k).valueAsNumber;
      const observed=k=>field(k).value===''?undefined:field(k).value==='yes';
      const leg=Number(field('leg').value);
      let actual,reference;
      if(field('reference')?.value==='camera'){
        const time=field('time').valueAsNumber;
        if(!Number.isFinite(time)||time<0||time>cameraRun.seconds||!body.querySelector('[data-camera-event]').checked)
          throw Error('Choose the elapsed time in Watch and confirm the observed end of this leg.');
        if(host.fieldReference?.(route)?.at!==cameraRun.at)throw Error('The field camera recording changed. Reopen Pedro Tests to choose a frame.');
        const frame=host.fieldEndpoint?.(route,time);
        if(!frame?.actual||!frame.reference)throw Error('No independent tracked pose is available at this time. Choose a tracked frame or use field marks.');
        ({actual,reference}=frame);
      }else{actual=pose('actual');reference=actual?{kind:'marks'}:undefined;}
      const result=A().recordEndpoint(project,{source,routeId:route.id,routeVersion:route.version,leg,goal:route.goals[leg-1],
        actual,estimate:pose('estimate'),reference,positionToleranceIn:optionalNumber('positionToleranceIn'),
        headingToleranceDeg:optionalNumber('headingToleranceDeg'),outcome:field('outcome').value||undefined,
        mechanismReady:observed('mechanismReady'),scored:observed('scored')});
      host.save();quickstart();body.querySelector('[data-observation-list]').closest('details').open=true;say(`Saved leg ${leg}. Scoring ${result.scoring}.`);
    }
    function quickstart(){
      const onRobot=source==='control-hub',active=!!handoff&&(host.handoffActive?.()??true);
      const localizer=['fused','optical','odometry','odometry3'].includes(step.id),foresight=step.id==='foresight';
      const needsForesightStart=foresight&&active&&handoff.foresight!==hardware('foresight');
      const names={drivetrain:'Mecanum',localizer:step.title,foresight:'Foresight'};
      function importer(kind){
        const held=kind==='foresight'?project.calibration?.chassis?.foresight:root.DeckPedroHardwareCalibration?.measured(project)?.[kind];
        return `<details data-import="${kind}"><summary>${escape(names[kind])} results</summary>
          <label>Generated Java<textarea data-proc-java spellcheck="false"></textarea></label>
          <label class="check-row"><input type="checkbox" data-proc-confirm>${kind==='foresight'?'All ten Foresight steps finished':'I completed this tuner'} on this robot with this hardware.</label>
          <div class="button-row">${button('save-import','Save '+escape(names[kind])+' results',true,!onRobot||!handoff||needsForesightStart)}${held?button('undo-import','Undo saved result'):''}</div></details>`;
      }
      body.innerHTML=`<p>${escape(step.detail)}</p><details><summary>Prepare TeamCode</summary><p>${escape(P().setup)}</p></details>
        <p>${escape(P().supervision)}</p><div class="button-row">${button('release','Release robot for AutoTune',true,!onRobot||active)}</div>
        <div data-handoff${active?'':' hidden'}><p>In the Driver Station, select your TeamCode tuning OpMode. Open Pedro AutoTune at this address, then choose ${escape(foresight?'Foresight Tuner':step.id==='tests'?'Tests':step.title)}.</p><input data-tuner-url aria-label="Pedro AutoTune address" readonly value="${escape(handoff?.url||'')}"><p>${escape(P().procedure)}</p><p>When finished, stop the tuning OpMode before returning to Torque Debug.</p></div>
        ${needsForesightStart?`<p>Use the saved drivetrain and localizer in TeamCode. Confirm this setup before starting the ten Foresight steps on the Driver Station.</p>${button('begin-foresight','Confirm setup for Foresight',true)}`:''}
        ${step.id==='mecanum'?importer('drivetrain'):''}${localizer?importer('localizer'):''}${foresight?importer('foresight'):''}${step.id==='octoquad'?`<p>${escape(root.DeckPedroHardwareCalibration.unsupported)}</p>`:''}${step.id==='tests'?endpointForm():''}`;
    }
    function closeDialog(){cancelCapture();if(dlg.open)dlg.close();clean();}
    function clean(){clearInterval(watch);cancelCapture();document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',closeDialog);
      if(current?.dialog===dlg)current=null;dlg.remove();}
    function visibility(){if(document.hidden&&capture)closeDialog();}
    const watch=setInterval(()=>{if(!still())closeDialog();},200);
    dlg.addEventListener('close',clean,{once:true});window.addEventListener('pagehide',closeDialog);document.addEventListener('visibilitychange',visibility);
    dlg.addEventListener('change',e=>{
      if(e.target.matches('[data-observed="reference"]')){
        const camera=e.target.value==='camera';body.querySelector('[data-proc-camera]').hidden=!camera;body.querySelector('[data-proc-marks]').hidden=camera;
      }
      if(e.target.matches('[data-observed="leg"],[data-observed="time"],[data-observed="reference"]')){
        const confirmation=body.querySelector('[data-camera-event]');if(confirmation)confirmation.checked=false;
      }
    });
    dlg.addEventListener('click',async e=>{
      const target=e.target.closest('button[data-proc]');if(!target)return;
      const action=target.dataset.proc;
      if(action==='close')return closeDialog();
      if(!still())return closeDialog();
      if(action==='discard'){cancelCapture();reference();say('Move stopped and discarded.');return;}
      if(busy)return;
      say('');
      try{
        if(action==='start'){
          busy=true;const [axis,,direction]=directions[position];
          const debug=host.debug();
          if(!debug)throw Error('Reconnect the Control Hub and wait for live Debug readings before starting the move.');
          const lease=host.startUse?.();if(lease===false)throw Error('Another robot operation is running.');release=lease;
          const attempt=A().captureDrive(project,{debug,axis,direction,source,physicalDriveKey:host.physicalDriveKey,away:()=>!still()||document.hidden});
          capture=attempt;moved=false;reference();body.querySelector('[data-proc="discard"]').focus();
          try{await attempt.done;}
          catch(err){if(capture!==attempt)return;cancelCapture();reference();throw err;}
          if(!still())return closeDialog();
          if(capture!==attempt)return;
          release?.();release=null;moved=true;reference();body.querySelector('[data-proc-inches]').focus();
        }else if(action==='finish'){
          const inches=body.querySelector('[data-proc-inches]').valueAsNumber;
          if(!Number.isFinite(inches)||Math.sign(inches)!==directions[position][2])throw Error('Enter the signed distance shown by the two marks for this move.');
          const c=capture;capture=null;moved=false;
          try{trials.push(c.finish({inches,kind:'marks'}));position++;}
          catch(err){c.cancel();throw err;}finally{reference();}
        }else if(action==='restart'){cancelCapture();trials.length=0;position=0;reference();}
        else if(action==='save-reference'){
          const accepted=A().acceptDrive(project,trials);host.saveResult?.('drive-reference',{outcome:'measured',lines:[`Forward ${accepted.forwardInchesPerTick} in/tick, strafe ${accepted.strafeInchesPerTick} in/tick`],hardware:accepted.hardware,units:'in/tick',trials:accepted.trials});host.save();position=0;trials.length=0;reference();say('Both signed travel measurements are saved.');
        }else if(action==='undo-reference'){
          if(A().undoDrive(project,source)){host.save();reference();say('Previous drive measurements restored.');}
        }else if(action==='release'){
          busy=true;target.disabled=true;
          if(A().dependency(project,'foresight')!==fingerprint)throw Error('The hardware changed. Close and reopen this procedure.');
          const original={key,foresight:step.id==='foresight'?fingerprint:null,drivetrain:hardware('drivetrain'),localizer:hardware('localizer')};
          const result=await P().begin({host:host.robotHost(),hasLocalizer:host.tuningPlan().steps.some(s=>s.id===step.id&&!s.blocked),dependency:fingerprint,release:host.releaseDebug,still});
          if(!still())return closeDialog();
          handoff=lastHandoff={...original,url:result.url};
          quickstart();say('Torque Debug released the robot.');
        }else if(action==='begin-foresight'){
          if(step.id!=='foresight'||!handoff||host.handoffActive?.()===false||!host.tuningPlan().steps.some(s=>s.id==='foresight'&&!s.blocked)||
            hardware('drivetrain')!==handoff.drivetrain||hardware('localizer')!==handoff.localizer||hardware('foresight')!==fingerprint)
            throw Error('The setup changed. Return to Torque and check the hardware before starting Foresight.');
          handoff=lastHandoff={...handoff,foresight:fingerprint};
          quickstart();say('Setup confirmed. Run all ten Foresight steps before importing the Java results.');
        }else if(action==='save-endpoint'){saveEndpoint();}
        else if(action==='save-import'||action==='undo-import'){
          const form=target.closest('[data-import]'),kind=form.dataset.import;
          if(action==='save-import'){
            matching(kind);
            const input={java:form.querySelector('[data-proc-java]').value,dependency:handoff[kind],
              confirmedRobotRun:form.querySelector('[data-proc-confirm]').checked,simulated:source!=='control-hub'};
            if(kind==='foresight'){
              const chassis=project.calibration?.chassis||{};
              P().accept(chassis,input);(project.calibration??={}).chassis=chassis;
            }else{
              const hp=root.DeckPedroHardwareCalibration;
              if(hp.parse(input.java).kind!==kind)throw Error('Paste the generated Java tab for this procedure.');
              hp.accept(project,input);
            }
            host.saveResult?.(step.id,{outcome:'measured',lines:['Imported from the completed Pedro Quickstart procedure.'],controller:'Pedro Quickstart',hardware:handoff[kind],evidence:kind==='foresight'?project.calibration.chassis.foresight.current:root.DeckPedroHardwareCalibration.measured(project)[kind]});host.save();quickstart();say('Saved the completed tuner result for this hardware.');
          }else{
            const restored=kind==='foresight'?P().undo(project.calibration?.chassis):root.DeckPedroHardwareCalibration.undo(project,kind);
            if(restored){host.save();quickstart();say('Previous tuning result restored.');}
          }
        }
      }catch(err){
        if(action==='start'&&!capture){release?.();release=null;}
        if(still())say(err.message||String(err));
      }finally{
        busy=false;
        if(action==='start'&&still()&&!capture){const start=body.querySelector('[data-proc="start"]');if(start)start.disabled=false;}
        if(target.isConnected&&action==='release')target.disabled=false;
      }
    });
    if(step.id==='drive-reference')reference();else quickstart();
    current={dialog:dlg,close:closeDialog};dlg.showModal();
  }
  root.DeckCalibrationProcedures={open,close};
})(globalThis);
