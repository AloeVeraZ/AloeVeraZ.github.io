(function(root){
  'use strict';
  const engine=()=>root.DeckFieldCameraLine, R=()=>root.DeckFieldCalibrationReference;
  const n=v=>Number.isFinite(v)?String(+v.toFixed(2)):'unknown';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const btn=(a,text,primary=false)=>`<button type="button" class="${primary?'primary':'secondary'}" data-lane-act="${a}">${text}</button>`;
  const input=(k,label,v,min,max,step='any')=>`<label>${label}<input type="number" data-line-val="${k}" min="${min}" max="${max}" step="${step}" value="${esc(v)}"></label>`;
  const select=(k,label,v,opts)=>`<label>${label}<select data-line-val="${k}">${Object.entries(opts).map(([id,name])=>`<option value="${id}"${v===id?' selected':''}>${name}</option>`).join('')}</select></label>`;
  const defaults={x:60,y:72,bearing:0,length:8,motion:'forward',point:'center',power:.25,repeats:1,width:1.5};
  const motions={forward:'Forward then reverse',reverse:'Reverse then forward',left:'Strafe left then right',right:'Strafe right then left'};
  function create({box,nav,setup,camera,host}){
    let view='tags',key='',settings={},visible=false,timer=null,trial=null,frozen=null,clicks=[],suggested=null,mode='live',msg='';
    let guideArmed=false,checkTool=null,course='guided';
    let recordVideo=false,playback=null;
    const field=()=>camera.state().st;
    const storeKey=()=>host.source()==='simulation'?'simPracticeLine':'practiceLine';
    const recs=()=>host.savedResults().filter(r=>r.id==='camera-'+view);
    function sync(){const k=host.targetKey();if(k===key)return;stop();playback=null;key=k;frozen=null;clicks=[];suggested=null;msg='';recordVideo=false;
      camera.syncTarget?.();camera.endGuide?.();guideArmed=false;checkTool=null;course='guided';
      if(camera.setupProgress?.()?.complete===false)view='setup';else if(view==='setup')view='tags';
      const previous=host.store()[storeKey()];settings={...defaults,...previous};}
    function candidateTrials(){
      const A=root.DeckAutoCalibration,project=host.project(),hardware=A.dependency(project,'drive'),stamp=host.fieldKey();
      const identity=host.physicalDriveKey?.();
      const trials=host.savedResults().filter(r=>r.source==='control-hub'&&r.outcome!=='stopped'&&r.hardware===hardware&&r.reference?.dependency===stamp&&r.reference?.knownAt===field().knownPose?.at)
        .flatMap(r=>r.driveTrials||[]).filter(t=>!host.physicalDriveKey||identity&&t.physicalDriveKey===identity),selected=[];
      for(const axis of ['forward','strafe'])for(const sign of [1,-1]){
        const t=trials.findLast(t=>t.axis===axis&&Math.sign(t.inches)===sign);if(!t)return [];
        selected.push(t);}
      return selected;
    }
    function save(){host.store()[storeKey()]={...settings};host.save();}
    function stop(){trial?.cancel();}
    function hide(){visible=false;playback=null;stop();clearInterval(timer);timer=null;
      guideArmed=false;camera.endGuide?.();camera.setLineMode(false);host.needDebug(false);}
    function show(enabled){
      if(enabled){
        sync();
        if(!visible&&mode==='live'&&camera.setupProgress?.()?.complete===false){view='setup';checkTool=null;}
      }
      visible=enabled;nav.hidden=!enabled;
      const inCamera=view==='setup'||!!checkTool;
      box.hidden=!enabled||inCamera;setup.hidden=enabled&&!inCamera;
      setup.toggleAttribute('data-field-sections',enabled);
      clearInterval(timer);timer=null;if(!enabled){hide();return;}
      for(const b of nav.querySelectorAll('[data-line-view]'))b.setAttribute('aria-pressed',String(b.dataset.lineView===(view==='setup'?'setup':'tags')));
      camera.setLineMode(!inCamera);host.needDebug(!inCamera&&mode==='live'&&host.source()==='control-hub'&&!camera.setupProgress?.()?.demo);
      if(view==='setup'&&!guideArmed){
        guideArmed=true;const setupKey=key;
        camera.guideSetup?.(()=>{if(visible&&view==='setup'&&host.targetKey()===setupKey){mode='live';course='guided';pick('tags');}});
        if(view!=='setup')return;
      }else if(checkTool&&camera.state().view!==checkTool)camera.setupView(checkTool);
      if(!inCamera)draw();
      timer=setInterval(()=>{if(host.targetKey()!==key)return show(true);update();},250);
    }
    function pick(v,tool=null){
      if(trial)stop();playback=null;camera.endGuide?.();guideArmed=false;checkTool=tool;view=v;frozen=null;clicks=[];suggested=null;msg='';
      if(box.parentElement?.id==='cal-field-content')box.parentElement.scrollTop=0;
      show(true);}
    nav.addEventListener('click',e=>{
      const v=e.target.closest('[data-line-view]')?.dataset.lineView;
      if(v==='tags'&&!trial){course='guided';mode='live';pick(v);}
      else if(v==='setup')pick(v);
    });
    function opts(){const fc=field(),rb=fc.robotSize?.footprint||camera.dimensions(),tag=fc.tags.robot;
      const outer=root.DeckSimConfig.footprint(host.project().robot);
      const mark=fc.knownPose,errors=[fc.camera?.within,fc.camera?.fieldErrIn,mark&&Math.hypot(mark.known.x-mark.observed.x,mark.known.y-mark.observed.y)].filter(Number.isFinite);
      return {chassis:{front:rb.length/2,rear:rb.length/2,half:rb.width/2},footprint:{front:Math.max(outer.front,rb.length/2),rear:Math.max(outer.rear,rb.length/2),half:Math.max(outer.half,rb.width/2)},
        datum:settings.point==='center'?{kind:'center'}:settings.point==='roof'?{kind:'roof',forward:tag.dx,left:tag.dy}:{kind:'edge',edge:settings.point},
        uncertainty:Math.max(0,...errors)};}
    function checkInputs(){
      const field=[...box.querySelectorAll('input[type="number"][data-line-val]')].find(el=>!Number.isFinite(el.valueAsNumber)||!el.validity.valid);
      if(field)throw Error('Enter a valid '+field.labels[0].textContent.trim().toLowerCase()+'.');
    }
    function lane(){
      const options=opts();if(view==='tape'){
        if(!settings.stripes?.length||settings.tapeKey!==host.fieldKey())throw Error('Register the tape on a frame from this field setup.');
        return engine().lane({...options,stripes:settings.stripes});}
      const start={x:settings.x,y:settings.y},a=settings.bearing*Math.PI/180;
      if(!(settings.length>=1&&settings.length<=24))throw Error('Choose a positive lane length of at most 24 inches.');
      return engine().lane({...options,start,end:{x:start.x+Math.cos(a)*settings.length,y:start.y+Math.sin(a)*settings.length}});
    }
    function runOpts(l){
      const r=host.project().robot,freeSpeed=r.driveRpm*Math.PI*r.wheelDiameterMm/25.4/60,power=settings.power;
      const duration=l.distance/(freeSpeed*power),pulses=Math.max(1,Math.ceil(duration/.5));
      if(!Number.isFinite(duration)||duration<.02||pulses>3)throw Error('Choose a shorter lane or adjust power for the maximum of three half-second pulses per leg.');
      return {motion:l.motion||settings.motion,repeats:settings.repeats,power,seconds:duration/pulses,pulses};
    }
    function reference(){
      const c=field(),key=host.fieldKey();if(!R().registered(c,key))return null;
      const {known,observed,at}=c.knownPose;
      return {kind:'field-camera',dependency:key,source:c.camera.source,knownAt:at,cameraAt:c.camera.at,
        errorIn:Math.hypot(observed.x-known.x,observed.y-known.y),errorDeg:Math.abs((observed.heading-known.heading+540)%360-180),
        cornerTags:c.tags.corners?.ids,roofTag:c.tags.robot?.id};
    }
    const guided=()=>view==='tags'&&mode==='live'&&course==='guided';
    function lanes(p){
      return guided()?engine().guidedLanes(opts(),p,settings.length,runOpts):[lane()];
    }
    function draw(){
      const replay=mode==='recording',rec=R().available(field(),host.fieldKey()),demo=camera.setupProgress?.()?.demo;
      const optionsOpen=box.querySelector('[data-lane-options]')?.open;
      const canVideo=!!host.saveCameraVideo&&camera.lineVideo?.available();
      box.innerHTML=`<div class="lane-overview"><div><h2>Field tuning</h2>
        <p>${replay?'Score a leg from a saved camera recording.':guided()?'Drive forward and back, strafe both ways, then turn 45° each way if a turn profile is available. The camera tracks the roof tag.':'The field camera measures travel and stopping error along your lane.'}</p>
        <p data-lane-ready></p><div class="button-row">
        ${replay?btn('score','Score recorded leg',true):(guided()?btn('simulate','Simulate',!reference()||demo||host.source()!=='control-hub'):'')+btn('start',guided()?'Run field tuning':'Run lane',!!reference()&&!demo&&host.source()==='control-hub')+btn('stop','Stop')}
        ${btn('setup','Open setup')}</div><p role="status" data-lane-status></p></div>
        <figure class="cal-lane-preview"><div data-lane-preview></div><figcaption data-lane-caption></figcaption></figure></div>
        <details data-lane-options${optionsOpen?' open':''}><summary>Test settings</summary>
        <div class="proc-fields">${select('mode','Use',mode,{live:'Live camera',recording:'Saved pose recording'})}
        ${select('target','Target',view,{tags:'Field coordinates',tape:'Floor tape'})}
        ${!replay&&view==='tags'?select('course','Moves',course,{guided:'Drive and strafe automatically',custom:'One custom lane'}):''}
        ${!guided()?select('motion','Outward motion',settings.motion,motions):''}
        ${select('point','Measure from',settings.point,{center:'Chassis center',roof:'Roof tag ground projection',front:'Front edge midpoint',rear:'Rear edge midpoint',left:'Left edge midpoint',right:'Right edge midpoint'})}</div>
        ${view==='tags'?`<div class="proc-fields">${!guided()?input('x','Start X (in)',settings.x,0,144)+input('y','Start Y (in)',settings.y,0,144)+input('bearing','Lane bearing (°)',settings.bearing,-180,180):''}${input('length','Lane length (in)',settings.length,1,24)}</div>${!guided()&&!replay?btn('use-pose','Use current robot position'):''}`:
        `<p>Mark the middle of each stripe. One stripe checks alignment. Two let Torque measure both legs.</p><div class="proc-fields">${input('width','Tape width (in)',settings.width,.1,12)}</div><div class="button-row">${btn('freeze','Mark stripes on a camera frame')}${btn('clear','Clear tape marks')}</div><div data-lane-mark></div>`}
        ${replay?`<p>Score the timestamped positions from Watch. The robot stays still.</p><div class="proc-fields">${select('leg','Recorded leg','1',{'1':'Outward','-1':'Return'})}${input('from','Leg start (s)',0,0,rec?.seconds||999)}${input('to','Leg end (s)',rec?.seconds??'',0,rec?.seconds||999)}</div><label>Controller or OpMode (optional)<input type="text" maxlength="80" data-line-controller></label>`:
        `<div class="proc-fields">${input('power','Motor power',settings.power,.01,.35,.01)}${input('repeats','Out-and-back repeats',settings.repeats,1,3,1)}</div>
        <label class="check-row"><input type="checkbox" data-lane-video ${canVideo?'':'disabled'} ${recordVideo?'checked':''}>Save a video of this check</label><small class="hint" data-lane-video-state></small>`}
        <div class="field-tools">
          <button type="button" class="text-button" data-fc-view="watch">Watch recordings</button>
          <button type="button" class="text-button" data-fc-view="auto">Camera-assisted chassis tuning</button>
        </div></details><div data-lane-history></div>`;
      if(frozen)markPanel();history();update();
    }
    function plot(lanes){
      const l=lanes[0],fc=field();
      const layout=root.DeckFieldSolve.layout({corners:fc.tags.corners?.survey||fc.tags.corners?.ids});
      function tagMark(id,x,y,yaw=0){
        if(root.DeckFieldTags.CODES[id]===undefined)return '';
        const bits=Array.from(root.DeckFieldTags.cells(id),(white,i)=>white?'':`M${i%10},${Math.floor(i/10)}h1v1h-1z`).join('');
        return `<g transform="translate(${x},${144-y}) rotate(${-yaw}) scale(.85) translate(-5,-5)"><path class="lane-tag" d="${bits}"/></g>`;
      }
      const marks=layout.corners.map((c,i)=>tagMark(fc.tags.corners?.ids?.[i]??i+1,c.x,c.y,c.yaw)).join('');
      const grid=[24,48,72,96,120].map(i=>`M0,${i}h144 M${i},0v144`).join(' ');

      const line=(a,b,cls)=>`<line class="${cls}" x1="${a.x}" y1="${144-a.y}" x2="${b.x}" y2="${144-b.y}"/>`;
      let footprints=[],roof='';
      try{
        const plans=lanes.map(l=>engine().preview(l,runOpts(l)));
        footprints=plans.flatMap(p=>p.footprints);
        const h=plans[0].heading*Math.PI/180,r=fc.tags.robot,df=(r.dx||0)-l.datum.forward,ds=(r.dy||0)-l.datum.left;
        roof=tagMark(r.id??0,l.start.x+df*Math.cos(h)-ds*Math.sin(h),l.start.y+df*Math.sin(h)+ds*Math.cos(h),plans[0].heading+(r.yaw||0));
      }catch{}
      return `<svg viewBox="-8 -8 160 160" role="img" aria-label="Field with four corner tags, planned lanes and robot footprints"><rect x="0" y="0" width="144" height="144"/><path class="lane-grid" d="${grid}"/>${marks}${footprints.map(x=>`<polygon points="${x.corners.map(c=>c.x+','+(144-c.y)).join(' ')}"/>`).join('')}${lanes.map(l=>line(l.start,l.end,'lane')).join('')}${l.targets.map(t=>line(t.a||{x:t.center.x+l.normal.x*6,y:t.center.y+l.normal.y*6},t.b||{x:t.center.x-l.normal.x*6,y:t.center.y-l.normal.y*6},'stripe')).join('')}<circle cx="${l.start.x}" cy="${144-l.start.y}" r="1.7"/><circle cx="${l.end.x}" cy="${144-l.end.y}" r="1.7"/>${roof}<g data-preview-robot visibility="hidden"><rect x="-${l.footprint.rear}" y="-${l.footprint.half}" width="${l.footprint.front+l.footprint.rear}" height="${l.footprint.half*2}"/><line x1="0" y1="0" x2="${l.footprint.front}" y2="0"/></g></svg>`;
    }
    const clock={now:()=>performance.now()/1000,wait:ms=>new Promise(r=>setTimeout(r,ms))};
    function drive(){
      const p=host.project(),ch=host.chassis(),record=host.verifiedGeneral?.(),debug=host.debug();
      if(host.source()!=='control-hub'||!debug?.running()||debug.latest()?.manifest?.chassisPulse!==true)throw Error('Connect the Control Hub and start current Torque Debug for a powered run.');
      if(record?.source!=='control-hub'||record.hardware!==root.DeckAutoCalibration.dependency(p,'drive'))throw Error('Confirm the four wheel directions in Calibrate → Robot → Chassis tuning before driving this lane.');
      const wheels=['frontLeft','frontRight','backLeft','backRight'].map(k=>record.evidence?.wheels?.[k]);
      if(!wheels.every(w=>w&&[-1,1].includes(w.driveSign)))throw Error('Confirm all four motor directions in Calibrate → Robot → Chassis tuning.');
      return engine().hubDrive({debug,names:wheels.map(w=>w.name),signs:wheels.map(w=>w.driveSign),imuName:ch.imu,imuKind:'hub',yaw:root.DeckImuDriveCal.yawReader('hub',ch.imu,ch.up),clock});}
    function update(){
      if(!visible||view==='setup'||checkTool)return;
      const el=name=>box.querySelector('[data-lane-'+name+']'),start=box.querySelector('[data-lane-act="start"]'),score=box.querySelector('[data-lane-act="score"]');
      let why='',plan,example=false;
      const ref=reference(),pose=camera.linePose();
      try{
        checkInputs();
        plan=trial?.plan||lanes(guided()&&!pose?{x:72,y:72,heading:0}:pose);
        example=guided()&&!pose;
        if(!ref)throw Error(camera.setupProgress?.()?.demo?'Setup uses a simulated field. Choose Simulate to try the sequence. To calibrate the robot, use a real camera.':'For a measured run, finish Setup with a field camera and the robot’s roof tag.');
        if(mode==='recording'){
          if(!R().available(field(),host.fieldKey()))throw Error('Record a tracked run in Watch first.');
        }else if(!trial){
          if(!pose)throw Error('Keep the roof tag and at least two registered corner tags in view.');
          if(plan[0].alignment)throw Error('Distance from the stripe centerline is '+n(engine().measure(plan[0],pose).cross)+' in. Add the finish stripe to drive.');
          for(const l of plan)engine().preview(l,runOpts(l),pose);
          drive();
        }
      }catch(e){why=e.message;}
      const pic=playback?playback.svg:plan?plot(plan):'';
      if(el('preview').dataset.svg!==pic){el('preview').innerHTML=pic;el('preview').dataset.svg=pic;}
      if(playback){
        const {trace,began}=playback;
        const t=trace[0].t+(clock.now()-began)*2;
        const point=root.DeckMotion?.reduced()?trace.at(-1):(trace.find(p=>p.t>=t)||trace.at(-1));
        const robot=el('preview').querySelector('[data-preview-robot]');
        robot.setAttribute('visibility','visible');robot.setAttribute('transform',`translate(${point.x} ${144-point.y}) rotate(${-point.heading})`);
      }
      el('caption').textContent=playback?'Simulated field check':!plan?'':example?'Example field layout':plan.length>1?'Proposed drive and strafe lanes':'Proposed lane';
      const detail=plan&&(!why||trial)?plan.map(l=>motions[l.motion||settings.motion]+' · '+n(l.distance)+' in').join(' / '):'';
      el('ready').textContent=why||(mode==='recording'?'Ready to score the selected time interval.':detail+' at '+Math.round(settings.power*100)+'% power, '+settings.repeats+' round trip'+(settings.repeats===1?'':'s')+' per lane. Torque Debug drives. The camera measures.');
      if(start)start.disabled=!!why||!!trial;
      if(score)score.disabled=!!why||!!trial;
      const setupButton=box.querySelector('[data-lane-act="setup"]');setupButton.hidden=!!trial||!!ref||camera.setupProgress?.()?.complete===true;
      const stopButton=box.querySelector('[data-lane-act="stop"]');if(stopButton)stopButton.hidden=!trial;
      for(const x of box.querySelectorAll('input,select,button[data-lane-act]:not([data-lane-act="stop"]):not([data-lane-act="start"]):not([data-lane-act="score"])'))x.disabled=!!trial;
      const video=box.querySelector('[data-lane-video]');
      if(video){const available=!!host.saveCameraVideo&&camera.lineVideo?.available();video.disabled=!!trial||!available;
        el('video-state').textContent=available?'Optional video uses this camera’s live picture.':'Video needs a connected camera with a recordable stream.';}
      el('status').textContent=msg;
    }
    function history(){
      const h=box.querySelector('[data-lane-history]');if(!h)return;const records=recs().slice(-8).reverse();
      h.innerHTML=records.length?'<h3>Saved runs</h3>'+records.map((r,i)=>`<details><summary>${esc(new Date(r.at).toLocaleString())} · ${esc(r.controller)} · ${esc(r.outcome)}</summary>
        <p>${esc(r.reference?.source)} · ${esc(r.reference?.knownAt||'')} · ${esc(r.reason||'')}</p>
        ${Number.isFinite(r.reference?.errorIn)?`<p>Camera at the measured mark · ${n(r.reference.errorIn)} in and ${n(r.reference.errorDeg)}° from the measured pose.</p>`:''}
        ${(r.legs||[]).map((s,j)=>`<p><b>${esc(s.motion|| (s.direction===1?'Outward':'Return'))} ${s.repeat||1} · ${esc(s.outcome)}</b><br>Travel ${n(s.travel)} in · peak overshoot ${n(s.peakOvershoot)} in · final shortfall ${n(s.finalShortfall)} in · signed final error ${n(s.signedFinalError)} in · cross-track ${n(s.crossTrack)} in · settling ${n(s.settleTime)} s · heading change ${n(s.headingChange)}° · uncertainty ${n(s.uncertainty)} in</p>`).join('')}
        ${(r.turns||[]).map(t=>`<p><b>${n(t.target)}° turn · ${esc(t.outcome)}</b><br>Final angle ${n(t.final)}° · peak overshoot ${n(t.overshoot)}° · final shortfall ${n(t.undershoot)}°</p>`).join('')}
        ${r.turnsSkipped?`<p>Turn check skipped. ${esc(r.turnsSkipped)}</p>`:''}
        ${r.video?.name?'<p>Video · '+esc(r.video.name)+'</p>':''}
        ${r.trace?.length?btn('csv-'+i,'Save pose trace (CSV)'):''}</details>`).join(''):'<p>No saved runs for this test.</p>';
      const p=host.project(),saved=root.DeckAutoCalibration.driveCalibration(p);
      const candidates=candidateTrials(),installed=saved?.trials;
      const unchanged=candidates.length===4&&installed?.length===4&&candidates.every(t=>installed.some(old=>old.axis===t.axis&&old.inches===t.inches&&old.ticks===t.ticks&&old.camera===t.camera));
      if(host.source()!=='simulation'&&candidates.length&&!unchanged)h.insertAdjacentHTML('beforeend',btn('accept-scales','Accept camera-measured forward and strafe scales'));
      if(host.source()!=='simulation'&&saved&&Object.hasOwn(p.calibration.chassis,'driveReferenceBefore'))h.insertAdjacentHTML('beforeend',btn('undo-scales','Undo accepted drive scales'));
    }
    function markPanel(){
      const target=box.querySelector('[data-lane-mark]');if(!target||!frozen)return;
      target.innerHTML='<p>Click both ends of the start stripe, then both ends of the finish stripe. Confirm only when the marked centerline is visible along its full length.</p><canvas class="lane-photo" aria-label="Select stripe endpoints in the camera frame"></canvas><div class="button-row">'+btn('undo-click','Redo last point')+(suggested?btn('suggest','Use detected stripe'):'')+btn('register','Confirm marked geometry')+'</div>';
      const c=target.querySelector('canvas');c.width=frozen.image.width;c.height=frozen.image.height;const g=c.getContext('2d');g.drawImage(frozen.image,0,0);g.strokeStyle=getComputedStyle(box).getPropertyValue('--accent');g.fillStyle=g.strokeStyle;g.lineWidth=Math.max(2,c.width/420);
      clicks.forEach(([x,y],i)=>{g.beginPath();g.arc(x,y,c.width/220,0,Math.PI*2);g.fill();if(i%2){g.beginPath();g.moveTo(...clicks[i-1]);g.lineTo(x,y);g.stroke();}});
      c.onclick=e=>{if(clicks.length>=4)return;const r=c.getBoundingClientRect();clicks.push([(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height]);suggested=null;
        if(clicks.length%2===0){const image=frozen.image.getContext('2d').getImageData(0,0,c.width,c.height);suggested=engine().suggestStripe({image,a:clicks.at(-2),b:clicks.at(-1)});}
        markPanel();};
    }
    function val(k){const field=box.querySelector('[data-line-val="'+k+'"]');return field.type==='number'?field.valueAsNumber:field.value;}
    function base(l){return {controller:mode==='live'?'Torque Debug bounded pulse':'Recorded run · controller unverified',units:'in, deg, s',
      reference:reference(),settings:{...(mode==='live'?runOpts(l):{motion:settings.motion}),bearing:Math.atan2(l.unit.y,l.unit.x)*180/Math.PI,datum:l.datum},target:{start:l.start,end:l.end,stripes:l.targets.map(t=>({center:t.center,width:t.width})),footprint:l.footprint},hardware:root.DeckAutoCalibration.dependency(host.project(),'drive')};}
    function simulate(){
      if(!guided()||trial||!host.isVisible())return;
      checkInputs();
      const {plan,...result}=engine().simulateStandard({options:opts(),pose:camera.linePose()||{x:72,y:72,heading:0},length:settings.length,trialOptions:runOpts});
      host.saveResult('camera-tags',{...result,modelOutcome:result.outcome,outcome:'simulated',runId:crypto.randomUUID(),controller:'Simulated field check',units:'in, deg, s',
        reference:{kind:'simulation',source:'Simulated field'},hardware:root.DeckAutoCalibration.dependency(host.project(),'drive')},'simulation');
      playback={trace:result.trace,began:clock.now(),svg:plot(plan)};
      msg=`Simulation complete. ${result.legs.length} drive legs and ${result.turns.length} turns saved.`;
      history();update();
    }
    async function start(){
      if(trial||mode!=='live'||!host.isVisible()||!reference()||camera.setupProgress?.()?.demo)throw Error('A live registered camera and robot are required.');
      playback=null;checkInputs();
      const first=camera.linePose(),io=drive();if(!first)throw Error('Wait for fresh tracking.');
      const plan=lanes(first);for(const l of plan)engine().preview(l,runOpts(l),first);
      const stamp={...base(plan[0]),runId:crypto.randomUUID(),startedAt:new Date().toISOString(),startClockS:clock.now(),
        lanes:plan.map(l=>({target:base(l).target,settings:base(l).settings}))};
      const identity=host.physicalDriveKey?.(),wantsVideo=recordVideo,original=key,project=host.project(),debug=host.debug(),manifest=debug.latest()?.manifest,setupId=project.setupId;
      const names=['frontLeft','frontRight','backLeft','backRight'].map(k=>project.calibration.chassis.byGeneral.evidence.wheels[k].name);
      const release=host.startUse();if(!release)throw Error('Another robot operation is running.');
      let job,cancelled=false,videoSession,videoResult,off,frameTime=-Infinity,encoderStream=true;
      const readings=[],legs=[],trace=[],driveTrials=[],turns=[];
      let turnsSkipped='';
      const away=()=>{
        const p=camera.linePose();
        return cancelled||!identity||host.physicalDriveKey()!==identity||!host.isVisible()||original!==host.targetKey()||mode!=='live'||!io.running()||!reference()||
          stamp.reference.dependency!==host.fieldKey()||stamp.reference.knownAt!==field().knownPose?.at||
          clock.now()-stamp.startClockS>engine().LIMITS.run||!p||Math.hypot(p.x-first.x,p.y-first.y)>engine().LIMITS.home;
      };
      trial={plan,cancel(){cancelled=true;job?.cancel();}};
      let reason='',aborted;
      try{
        off=debug.listen((f,v)=>{
          const counts=names.map(n=>v['m:'+n+':pos']);
          if(!Number.isFinite(f.t)||f.t<=frameTime||!counts.every(Number.isSafeInteger)||debug.latest()?.manifest!==manifest){encoderStream=false;return;}
          frameTime=f.t;if(readings.length<5000)readings.push({t:clock.now(),counts});else encoderStream=false;
        });
        if(recordVideo&&camera.lineVideo?.available())try{videoSession=camera.lineVideo.begin();}catch{}
        recordVideo=false;const videoBox=box.querySelector('[data-lane-video]');if(videoBox)videoBox.checked=false;
        const live={ready:()=>!away(),pose:()=>camera.linePose(),onPose:fn=>camera.field.onPose(()=>{const p=camera.linePose();if(p)fn(p);})};
        const turnCheck=guided()?engine().hubTurns({project,ch:host.chassis(),debug,camera:live,lanes:plan,home:first,away,clock,
          uncertainty:stamp.reference.errorDeg,
          onProgress:({target})=>{msg='Checking a '+n(target)+'° turn with the roof tag.';update();}}):null;
        if(turnCheck&&!turnCheck.available)turnsSkipped=turnCheck.reason;
        for(const [index,l] of plan.entries()){
          if(away())throw Error('Stopped because tracking, robot connection or calibration changed.');
          const motion=l.motion||settings.motion;
          engine().preview(l,runOpts(l),camera.linePose());
          job=engine().run({lane:l,drive:io,camera:live,source:'control-hub',...runOpts(l),away,clock,
            onProgress:p=>{msg=motions[motion]+' · '+(p.direction===1?'outward':'return')+' · '+p.stage;update();}});
          update();
          const r=await job.done;
          for(const leg of r.legs){
            legs.push({...leg.evidence,repeat:leg.repeat,motion:leg.motion,commanded:leg.commanded,lane:index});
            if(r.ok&&encoderStream){
              const measured=root.DeckAutoCalibration.cameraDriveTrial(project,leg,readings,stamp.reference,l.uncertainty);
              if(measured)driveTrials.push(identity&&host.physicalDriveKey()===identity?{...measured,physicalDriveKey:identity}:measured);
            }
          }
          for(const part of [...r.legs,r.aborted].filter(Boolean))for(const p of part.trace)if(!trace.length||p.t>trace.at(-1).t)trace.push(p);
          if(!r.ok){reason=r.reason||'Stopped.';if(r.aborted)aborted={lane:index,direction:r.aborted.direction,repeat:r.aborted.repeat,reason};break;}
        }
        if(!reason&&away())throw Error('The check stopped because tracking, the connection or setup changed.');
        if(!reason&&turnCheck?.available){
          job=turnCheck.start();
          const r=await job.done;
          turns.push(...r.turns);
          for(const p of r.trace)if(!trace.length||p.t>trace.at(-1).t)trace.push(p);
          if(!r.ok)reason=r.reason||'The turn check stopped.';
        }
        if(!reason&&away())throw Error('The check stopped because tracking, the connection or setup changed.');
      }catch(e){reason=e.message;}
      finally{
        try{if(videoSession)videoResult=videoSession.finish();}catch{}
        try{off?.();}finally{trial=null;release();}
      }
      const scores=[...legs,...turns];
      const outcome=reason?'stopped':scores.some(s=>s.outcome==='miss')?'miss':turnsSkipped?'partial':
        scores.length&&scores.every(s=>s.outcome==='within-tolerance')?'within-tolerance':'uncertain';
      const same=()=>host.project().setupId===setupId&&original===host.targetKey();
      if(host.project().setupId===setupId){
        const usable=same()&&!reason&&encoderStream&&stamp.hardware===root.DeckAutoCalibration.dependency(project,'drive');
        host.saveResult('camera-'+(plan[0].kind==='virtual'?'tags':'tape'),{...stamp,legs,turns,turnsSkipped,trace,driveTrials:usable?driveTrials:[],outcome,reason,aborted},'control-hub');
        msg=reason||'Field tuning saved · '+outcome+(turnsSkipped?'. Turn check skipped. '+turnsSkipped:'');
      }
      if(visible&&view!=='setup'){history();update();}
      if(wantsVideo){
        const video=await videoResult;
        if(!same()||!visible||view==='setup')return;
        if(!video){msg+=' · Camera video unavailable.';update();return;}
        const {blob,...metadata}=video,saved=await host.saveCameraVideo({...video,runId:stamp.runId});
        if(saved&&same()){
          const record=host.store().runs?.find(r=>r.runId===stamp.runId);
          if(record){record.video={...metadata,name:saved.name};host.save();history();}
        }
      }
    }
    box.addEventListener('change',e=>{
      if(trial)return;
      playback=null;
      if(e.target.matches('[data-lane-video]')){recordVideo=e.target.checked;return;}
      const k=e.target.dataset.lineVal;if(!k)return;
      if(k==='mode'){mode=val(k);recordVideo=false;msg='';show(true);return;}
      if(k==='target'){pick(val(k));return;}
      if(k==='course'){course=val(k);draw();return;}
      if(!Object.hasOwn(defaults,k))return;const v=val(k);if(typeof v==='number'&&!Number.isFinite(v))return;
      settings[k]=v;if(k==='width'&&settings.stripes&&v>0)settings.stripes=settings.stripes.map(s=>({...s,width:v}));
      save();update();
    });
    box.addEventListener('click',async e=>{
      const tool=e.target.closest('[data-fc-view]')?.dataset.fcView;
      if(tool==='watch'||tool==='auto'){if(!trial)pick('tags',tool);return;}
      const a=e.target.closest('[data-lane-act]')?.dataset.laneAct;if(!a)return;
      try{if(a==='stop'){stop();return;}if(trial)return;
        if(a==='simulate'){simulate();return;}
        if(a==='start'){await start();return;}
        if(a==='setup'){pick('setup');return;}
        if(a==='use-pose'){const p=camera.linePose();if(!p)throw Error('Wait for a registered camera pose.');const d=engine().measure(engine().lane({...opts(),start:{x:60,y:72},end:{x:72,y:72}}),p).datum;
          settings.x=+d.x.toFixed(2);settings.y=+d.y.toFixed(2);settings.bearing=((p.heading+({forward:0,reverse:180,left:90,right:-90}[settings.motion])+540)%360)-180;save();draw();}
        if(a==='accept-scales'||a==='undo-scales'){if(host.source()==='simulation')throw Error('Choose the physical robot profile.');
          const A=root.DeckAutoCalibration;if(a==='accept-scales')A.acceptDrive(host.project(),candidateTrials());else A.undoDrive(host.project());
          host.save();history();msg=a==='accept-scales'?'Both measured axis scales were accepted.':'Restored the previous drive scales.';return update();}
        if(a==='clear'){delete settings.stripes;delete settings.tapeKey;frozen=null;clicks=[];suggested=null;save();draw();}
        if(a==='freeze'){frozen=camera.lineFrame();if(!frozen)throw Error('A fresh registered camera frame with visible corner tags is required.');clicks=[];suggested=null;markPanel();}
        if(a==='undo-click'){clicks.pop();suggested=null;markPanel();}
        if(a==='suggest'&&suggested){clicks.splice(-2,2,suggested.a,suggested.b);suggested=null;markPanel();}
        if(a==='register'){if(frozen?.dependency!==host.fieldKey()||![2,4].includes(clicks.length)||!(settings.width>0&&settings.width<=12))throw Error('Mark two endpoints on each visible stripe and enter its measured width.');
          const stripes=clicks.filter((_,i)=>i%2===0).map((a,i)=>({a,b:clicks[i*2+1],width:settings.width}));
          const l=engine().fromPixels({...opts(),camera:frozen.camera,mirroredPixels:frozen.camera.mirrored===true,stripes});
          settings.stripes=l.alignment?[{a:l.start,b:l.end,width:settings.width}]:l.targets.map(({a,b,width})=>({a,b,width}));
          settings.tapeKey=frozen.dependency;settings.tapeFrameAt=frozen.at;frozen=null;clicks=[];suggested=null;save();draw();}
        if(a==='score'){const fc=field(),dep=host.fieldKey(),ref=R().available(fc,dep),from=val('from'),to=val('to');
          if(mode!=='recording'||!ref||!Number.isFinite(from)||!Number.isFinite(to)||from<0||!(to>from)||to>ref.seconds)throw Error('Choose a valid interval in this registered recording.');
          const l=lane(),all=root.DeckFieldCamera.unpack(fc.recording.samples),leg=engine().score(l,all,{source:'recording',direction:Number(val('leg')),from,to}),trace=all.filter(p=>p.t>=from&&p.t<=to);
          const observed=box.querySelector('[data-line-controller]')?.value.trim();
          host.saveResult('camera-'+view,{...base(l),...(observed?{controller:'Recorded · '+observed,controllerSource:'operator'}:{}),outcome:leg.outcome,reference:{...reference(),recordedAt:ref.at,from,to},legs:[leg],trace},'recording');msg='Recorded leg saved.';history();}
        if(a.startsWith('csv-')){const r=recs().slice(-8).reverse()[Number(a.slice(4))],csv='seconds,x_inches,y_inches,heading_degrees\n'+r.trace.map(p=>[p.t,p.x,p.y,p.heading].join(',')).join('\n');
          const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));link.download='torque-line-trace.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);}
      }catch(err){msg=err.message;}update();});
    return {show,hide,stop};
  }
  root.DeckCameraLinePanel={create};
})(globalThis);
