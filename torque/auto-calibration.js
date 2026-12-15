(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DeckAutoCalibration=api;})(globalThis,()=>{
  'use strict';
  const wiring=()=>globalThis.DeckWiring||require('./sim-wiring.js');
  const tune=()=>globalThis.DeckTune||require('./sim-tune.js');
  const config=()=>globalThis.DeckSimConfig||require('./sim-config.js');
  const imuCal=()=>globalThis.DeckImuDriveCal||require('./imu-drive-cal.js');
  const pedroHardware=()=>globalThis.DeckPedroHardwareCalibration||(typeof require==='function'?require('./pedro-hardware-calibration.js'):null);
  const links=()=>globalThis.DeckLinks||require('./sim-links.js');
  const slots=['frontLeft','frontRight','backLeft','backRight'];
  const finite=Number.isFinite,sign=n=>n===1||n===-1;
  const fail=text=>{throw Error(text);};
  function encoderRoles(project){
    const st=wiring().state(project), roles={};
    for(const r of st.rows.filter(r=>r.role==='drive')){
      const used=st.rows.find(o=>o.key!==r.key && (o.role==='pod'||o.family==='encoder'&&o.model!=='motor-encoder') &&
        (o.via===r.name || r.hub && o.hub===r.hub && o.port===r.port));
      if(used)roles[r.name]='pod';
      else if(wiring().setupEncoder(st,r.name))roles[r.name]='drive';
    }
    return roles;
  }
  function dependency(project,kind){
    if(kind==='field-camera'){
      const c=project.calibration?.fieldCamera,r=project.robot||{};
      // Project sanitization omits null object properties. Restore the optional corner label for a stable registration key.
      const tags=c?.tags?.corners?{...c.tags,corners:{...c.tags.corners,how:c.tags.corners.how??null}}:c?.tags;
      const data=[project.setupId,c?.source,c?.camera?.at,c?.setup,tags,c?.camera?.cam,r.heightIn,c?.robotSize?.height];
      return tune().hash(JSON.stringify(data,(_k,v)=>finite(v)?+v.toPrecision(8):v));
    }
    const r=project.robot||{},st=wiring().state(project),roles=encoderRoles(project),loc=project.sensors?.localization;
    const device=x=>[x.key,x.name,x.via,x.hub,x.port,x.bus,x.model,r.devices?.[x.key.replace(/^robot\./,'')]?.reversed];
    const drive=[project.setupId,project.controller,r.drivetrain,r.wheelDiameterMm,r.driveRpm,r.wheelPos,config().hubMounting(r),
      r.sensorPlace?.imu,r.odometry?.imu,st.rows.filter(x=>x.role==='drive').map(x=>st.wiring.devices[x.key]?.ratio),st.rows.filter(x=>['drive','imu'].includes(x.role)).map(device),roles];
    const h=value=>tune().hash(value);
    if(kind==='drive')return h(drive);
    const od=config().centredOdometry(r),localizer=[loc,...st.rows.filter(x=>['pod','pinpoint','otos'].includes(x.role)||x.kind==='octoquad').map(device),
      loc==='fused'?[od.pinpoint,r.sensorPlace?.pinpoint]:loc==='optical'?[od.otos,r.sensorPlace?.otos]:loc==='odometry'||loc==='odometry3'?od.pods:null];
    if(kind==='localizer')return h(localizer);
    if(kind==='foresight'){
      const m=pedroHardware()?.measured(project),driveRef=['encoders','gyro'].includes(loc)?driveCalibration(project):null;
      const parts=[drive,localizer,r.massLb,r.driveAmps,driveRef?.at,m?.drivetrain?.at,m?.localizer?.at];
      if(!m?.localizer&&project.calibration?.chassis?.odometryChecks?.applied){
        const api=globalThis.DeckChassisOdometry||(typeof require==='function'?require('./chassis-odometry.js'):null);
        const accepted=api?.applied(project);if(accepted)parts.push(accepted);
      }
      return h(parts);
    }
    return fail('Unknown calibration dependency.');
  }
  const prerequisiteIds=['motor-encoder','directions'];
  function physicalSerial(value){
    if(typeof value!=='string'||!/^[a-z0-9_-]{2,80}$/i.test(value)||/^(unknown|none|null|undefined|0+|0123456789abcdef|emulator[-_].*)$/i.test(value))return '';
    return value.toUpperCase();
  }
  function hubMismatch(manifest,serial){
    const reported=physicalSerial(manifest?.controlHubSerial),usb=physicalSerial(serial);
    return !!(reported&&usb&&reported!==usb);
  }
  let lastXml,parsedDevices;
  function activeDevices(xml){
    if(xml!==lastXml){
      lastXml=xml;
      try{parsedDevices=(globalThis.DeckRobotConfig||require('./ftc/robot-config.js')).parse(xml).devices;}
      catch{parsedDevices=[];}
    }
    return parsedDevices;
  }
  function measurementTarget(project,{source,manifest,usbSerial,xml,chassis}){
    if(source!=='control-hub'||project.controller!=='ftc'||project.robot?.drivetrain!=='mecanum'||!xml||!chassis?.imu)return null;
    if(hubMismatch(manifest,usbSerial))return null;// Torque Debug on one hub and the USB cable on another
    const names=slots.map(k=>chassis.guess?.[k]);
    if(new Set(names).size!==4||!names.every(n=>typeof n==='string'&&n&&manifest?.motors?.includes(n)))return null;
    const imu=manifest.i2c?.find(d=>d.n===chassis.imu&&d.k==='imu');
    if(!imu)return null;
    const roles=chassis.encoderRoles||{};
    const devices=activeDevices(xml);
    const pins=names.map(n=>devices.find(d=>d.name===n));
    if(pins.some(d=>!Number.isInteger(d?.port)))return null;
    const ports=names.map(n=>manifest.motorPorts?.[manifest.motors.indexOf(n)]||'');
    const robot=project.robot;
    const key=tune().hash([dependency(project,'drive'),robot.massLb,robot.length,robot.width,robot.driveAmps,names,ports,roles,
      chassis.reversed,chassis.imu,imu.h,imu.b,imu.a,chassis.up?.axis,chassis.up?.sign,pins,devices.find(d=>d.name===chassis.imu)]);
    // The robot's wiring, not which Control Hub it is on or how it is linked: the same robot on another hub, or over Wi-Fi or
    // USB, keeps its checks (the user's ask, 2026-12-07). A live hub is still needed, so a check is never taken from the simulator.
    return {key,names,roles};
  }
  function reusableChecks(project,target){
    if(!target)return {};
    const bank=project.calibration?.chassis?.measuredChecks;
    const stored=Array.isArray(bank)&&bank.findLast(row=>row?.key===target.key);
    if(!imuCal().validReusableCheck('motor-encoder',stored?.checks?.['motor-encoder'],target.names,target.roles))return {};
    return Object.fromEntries(prerequisiteIds.filter(id=>id==='motor-encoder'||imuCal().validReusableCheck(id,stored?.checks?.[id],target.names,target.roles))
      .map(id=>[id,structuredClone(stored.checks[id])]));
  }
  function storeMeasuredCheck(project,target,id,record){
    if(!target||!prerequisiteIds.includes(id)||record!==null&&!imuCal().validReusableCheck(id,record,target.names,target.roles))return false;
    const chassis=(project.calibration??={}).chassis??={};
    const stored=Array.isArray(chassis.measuredChecks)?chassis.measuredChecks:[];
    const checks=reusableChecks(project,target);
    if(record===null){
      if(!checks[id]&&!(id==='motor-encoder'&&checks.directions))return false;
      delete checks[id];
      if(id==='motor-encoder')delete checks.directions;
    }else{
      if(id==='motor-encoder'&&checks.directions){
        const prior=checks[id];
        if(!prior||prior.axis!==record.axis||target.names.some(n=>{
          const a=prior.encoders[n],b=record.encoders[n];
          return a.role!==b.role||a.status!==b.status||a.sign!==b.sign;
        }))delete checks.directions;
      }
      checks[id]=structuredClone(record);
    }
    const others=stored.filter(row=>row&&row.key!==target.key);
    if(Object.keys(checks).length)others.push({key:target.key,checks});
    chassis.measuredChecks=others.slice(-20);return true;
  }
  function feedback(project,source){
    const rec=project.calibration?.chassis?.byGeneral;
    if(!rec||rec.source!==source||rec.hardware!==dependency(project,'drive'))return null;
    const rows=wiring().state(project).rows,roles=encoderRoles(project),motors={};
    for(const key of slots){
      const w=rec.evidence?.wheels?.[key],e=rec.evidence?.encoders?.[w?.name];
      if(!w||w.name!==rows.find(r=>r.key==='robot.'+key)?.name||roles[w.name]==='pod'||e?.role!=='drive'||e.status!=='observed'||!sign(w.driveSign)||!sign(e.sign))return null;
      motors[key]={name:w.name,sign:w.driveSign*e.sign};
    }
    return new Set(Object.values(motors).map(m=>m.name)).size===4?motors:null;
  }
  const localizerSteps={
    fused:['Pinpoint','Select the installed pod type or measure custom resolution in ticks per mm. Push forward and left, then turn 180° about the chassis center.'],
    optical:['OTOS','Keep the sensor still at startup. Use marked travel and a counted rotation to tune the linear and angular scalars, then turn about the chassis center to measure the mount offset.'],
    odometry:['Two dead wheels and IMU','Confirm the forward and strafe counter ports. Measure signed travel, check the hub mounting and turn about the chassis center.'],
    odometry3:['Three dead wheels','Confirm the left, right and strafe counter ports. Measure both axes and turn about the chassis center. Use the IMU procedure when heading comes from the hub.']
  };
  const mecanumStep=['mecanum','Mecanum drivetrain','In the Quickstart Mecanum procedure, confirm the four hardware names and wheel directions. Save its generated drivetrain configuration.'];
  const referenceStep=['drive-reference','Measure drive encoder travel','Mark the start, drive a short distance forward, back, left and right, and measure the signed travel for each move.'];
  const foresightStep=['foresight','Pedro Foresight','Run Mecanum, the matching localizer and Foresight on the Control Hub. Save the complete generated Foresight configuration.'];
  const testsStep=['tests','Pedro Tests','Use Localization, then run hold, line and curve checks. Record the actual endpoint and the scoring mechanism outcome.'];
  function plan(project,live={}, {individual=false}={}){
    const steps=[],faults=[],add=(id,title,detail)=>steps.push({id,title,detail});
    if(project.controller!=='ftc'||project.robot?.drivetrain!=='mecanum')return {steps,faults};
    add('general','General chassis tuning','Check the four drive motors and heading. Watch one forward move and one slide to identify their directions.');
    const {manifest,frame,values={},source}=live;
    const st=wiring().state(project),loc=project.sensors?.localization;
    const which=localizerSteps[loc],liveHub=!!manifest&&!!frame&&source==='control-hub';
    const finish=({driveReady=false,xy=false}={})=>{
      if(!individual)return {steps,faults};
      const offline='Connect the Control Hub and wait for live Torque Debug readings.';
      const blocked=(args,reason)=>{if(!steps.some(s=>s.id===args[0])){
        add(...args);steps.at(-1).blocked=liveHub?reason:offline;
      }};
      blocked(mecanumStep,'Configure all four drive motors and check that they appear in the live configuration.');
      blocked(referenceStep,'Verify the four drive encoder channels and wheel directions in General chassis tuning.');
      if(which)blocked([loc,...which],faults.find(s=>/pod|Pinpoint|OTOS/.test(s))||'Check the configured localizer and its live readings.');
      if(st.rows.some(r=>r.kind==='octoquad'))blocked(['octoquad','OctoQuad MK2','Use the OctoQuadFTC driver and the Quickstart OctoQuad tuner.'],
        'Check the OctoQuad driver and the two assigned pod channels.');
      if(st.rows.some(r=>r.role==='pinpoint')&&loc!=='fused')blocked(['pinpoint-heading','Pinpoint heading','Check the heading sign and drift on a counted turn.'],
        'Check that the configured Pinpoint is supplying live heading.');
      const waiting=driveReady&&xy?'Save the matching localizer configuration before the Foresight handoff.':
        'This procedure needs four live drive motors and a configured position source.';
      blocked(foresightStep,waiting);blocked(testsStep,waiting);
      return {steps,faults};
    };
    if(individual&&!liveHub||!manifest||!frame||!['control-hub','simulation'].includes(source))return finish();
    const mnames=manifest.motors||[],devices=manifest.i2c||[];
    const responding=d=>{const i=devices.indexOf(d);return i>=0 && frame.on?.[i]!==0 && frame.on?.[i]!==-1 &&
      (frame.on?.[i]===1||Object.keys(frame.i?.[i]?.v||{}).length>0);};
    const findDevice=(name,kind)=>devices.find(d=>d.n===name&&d.k===kind&&responding(d));
    const drive=st.rows.filter(x=>x.role==='drive');
    for(const r of drive)if(!mnames.includes(r.name))faults.push('The configured motor '+r.name+' is missing from the live configuration.');
    const imu=st.rows.find(x=>x.role==='imu');
    const hub=imu&&findDevice(imu.name,'imu');
    if(!hub)faults.push('The configured hub IMU is not reporting. Check its name and live readings.');
    const rec=project.calibration?.chassis?.byGeneral;
    const sameHub=source!=='control-hub'||!!live.physicalDriveKey&&rec?.physicalDriveKey===live.physicalDriveKey;
    const general=sameHub&&rec?.hardware===dependency(project,'drive')&&rec?.source===source?rec:null;
    if(!general&&!individual)return {steps,faults};
    let xy=false;
    const physical=source==='control-hub';
    const encoders=hub&&general&&feedback(project,source);
    if(encoders && drive.every(r=>mnames.includes(r.name))){
      add(...referenceStep);
      xy=!!driveCalibration(project)&&['gyro','encoders'].includes(loc);
    }
    if(which){
      const pods=st.rows.filter(r=>r.role==='pod');
      const device=st.rows.find(r=>r.role===(loc==='fused'?'pinpoint':'otos'));
      if(loc==='odometry'||loc==='odometry3'){
        const names=pods.map(r=>r.via||r.name),expected=loc==='odometry'?2:3;
        for(const n of names)if(!mnames.includes(n)||!finite(values['m:'+n+':pos']))faults.push('The configured odometry pod on '+n+' has no live counter. Check its encoder port.');
        const quiet=names.filter(n=>general?.evidence?.encoders?.[n]?.status==='no-counts');
        for(const n of quiet)faults.push('The configured pod on '+n+' did not count during the chassis moves. Check the pod and cable.');
        xy=!quiet.length && names.length===expected && new Set(names).size===expected && names.every(n=>mnames.includes(n)&&finite(values['m:'+n+':pos'])) && !!hub;
        if(xy)add(loc,which[0],which[1]+' Counter names in role order: '+names.join(', ')+'.');
      }else{
        const name=device?.name,kind=loc==='fused'?'pinpoint':'otos',d=findDevice(name,kind);
        const v=frame.i?.[devices.indexOf(d)]?.v||{};
        if(!d)faults.push('The configured '+which[0]+' is not reporting. Check its I2C connection.');
        else if(loc==='fused' && typeof v.status==='string' && v.status.toUpperCase()!=='READY')faults.push('Pinpoint reports '+v.status+'. Check its configured pods before tuning.');
        else if(loc==='fused' && ![v.ex,v.ey].every(finite))faults.push('Pinpoint heading is available. Its two pod counters have not reported.');
        else if(![v.h,v.x,v.y].every(finite))faults.push('The '+which[0]+' has not reported a complete pose.');
        else {xy=true;add(loc,...which);}
      }
    }
    const pin=devices.find(d=>d.k==='pinpoint'&&responding(d));
    const readout=project.calibration?.hub?.readout||[];
    if(pin&&loc!=='fused'&&(project.robot.devices?.pinpoint?.name===pin.n||readout.some(r=>r.name===pin.n&&r.kind==='pinpoint')||project.robot.pinpointImu===true))
      add('pinpoint-heading','Pinpoint heading','Check the heading sign and drift on a counted turn. Translation needs a separate position source.');
    const octoRows=st.rows.filter(r=>r.kind==='octoquad'),par=octoRows.find(r=>['robot.par','robot.par_left'].includes(r.for)),perp=octoRows.find(r=>r.for==='robot.perp'&&r.name===par?.name);
    const octo=live.octoquad||(par&&perp?{name:par.name,driver:readout.find(r=>r.name===par.name)?.tag,forwardPort:par.channel,strafePort:perp.channel}:null);
    if(octo && octo.name && octoRows.some(r=>r.name===octo.name) && devices.some(d=>d.n===octo.name&&responding(d))){
      if(octo.driver==='OctoQuadFTC' && Number.isInteger(octo.forwardPort)&&Number.isInteger(octo.strafePort)&&octo.forwardPort!==octo.strafePort&&[octo.forwardPort,octo.strafePort].every(p=>p>=0&&p<8)){
        add('octoquad','OctoQuad MK2','In TeamCode pedro/Tuning.java, register @Tuner public static Procedure octoquadTuner() { return new OctoQuadTuner(); }. Use the OctoQuadFTC driver and Pedro revhub 3.0.2. Check both channels, resolution, heading scalar, signs and centered turn. Copy the generated OctoQuadConfig into team Constants and use OctoQuadLocalizer in the Follower, Tests and Foresight.');xy=true;
      }else faults.push('OctoQuad odometry needs the OctoQuadFTC MK2 driver, two assigned pod channels and the matching Quickstart OctoQuadTuner.');
    }
    if(physical && fieldReferenceReady(project,live.fieldCamera))add('field-camera','Practice field camera','Use the registered field and robot tag to measure signed travel and turns.');
    const onboard=live.onboard,cal=project.calibration?.lens?.[onboard?.serial]?.[onboard?.size];
    if(physical && onboard?.serial && onboard.serial!=='sim' && manifest.cameras?.includes(onboard.name) && onboard.mountVerified===true && onboard.tagPoseLive===true &&
       [cal?.fx,cal?.fy].every(n=>finite(n)&&n>0) && [cal?.cx,cal?.cy].every(finite))
      add('onboard-vision','Onboard vision fusion','Check the registered onboard camera against a separate field mark before combining its pose with odometry.');
    const driveReady=physical&&drive.length===4&&drive.every(r=>mnames.includes(r.name));
    if(driveReady&&(xy||individual)){
      const [id,title,detail]=mecanumStep;steps.splice(1,0,{id,title,detail});
      if(xy){
        const localizerReady=!which||!!pedroHardware()?.measured(project)?.localizer;
        if(localizerReady)add(...foresightStep);
        if(localizerReady||individual)add(...testsStep);
      }
    }
    return finish({driveReady,xy});
  }
  function fieldReferenceReady(project,ref){
    const fc=project.calibration?.fieldCamera;
    if(!fc||!ref?.tracked||!ref.knownPoseChecked)return false;
    const field=globalThis.DeckFieldCalibrationReference||(typeof require==='function'?require('./field-calibration-reference.js'):null);
    const key=dependency(project,'field-camera');
    return !!(ref?.tracked===true && ref.knownPoseChecked===true && ref.dependency===key && field?.registered(fc,key));
  }

  function driveTrial(project,{axis,source,hardware,samples,method,reference}){
    if(method!=='powered')return fail('Use the bounded powered move on tiles to measure the drive wheels.');
    if(!['forward','strafe'].includes(axis)||!['control-hub','simulation'].includes(source)||hardware!==dependency(project,'drive'))
      return fail('The robot setup changed. Start the reference move again.');
    const motors=feedback(project,source);
    if(!motors)return fail('Run General chassis tuning and verify all four drive encoder channels first.');
    if(!reference || !['marks','field-camera'].includes(reference.kind)||!finite(reference.inches)||Math.abs(reference.inches)<1)
      return fail('Measure the signed travel in inches between two distinct marks.');
    if(reference.kind==='field-camera' && (!fieldReferenceReady(project,reference)||reference.synchronized!==true))
      return fail('Register the field camera and capture synchronized endpoints, or measure the marks.');
    if(!Array.isArray(samples)||samples.length<3)return fail('The reference move needs fresh encoder and heading samples.');
    const first=samples[0],last=samples.at(-1);
    for(let i=0;i<samples.length;i++){
      const s=samples[i];
      if(!finite(s.t)||!finite(s.heading)||!Array.isArray(s.counts)||s.counts.length!==4||!s.counts.every(Number.isSafeInteger)||
         i>0&&(s.t<=samples[i-1].t||s.t-samples[i-1].t>500))
        return fail('Live readings stopped during the move. Start it again.');
      if(Math.abs(s.heading-first.heading)>5)return fail('The robot turned during the reference move. Repeat it straight.');
    }
    const projected=slots.map((k,i)=>(last.counts[i]-first.counts[i])*motors[k].sign*(axis==='strafe'&&[0,3].includes(i)?-1:1));
    const ticks=projected.reduce((a,b)=>a+b)/4;
    if(Math.abs(ticks)<imuCal().LIMITS.encTicks || projected.some(n=>Math.abs(n-ticks)>Math.abs(ticks)*.35))
      return fail('All four wheels must count together for this move. Check their roles and repeat.');
    return {axis,source,hardware,method,kind:reference.kind,inches:reference.inches,ticks,
      ...(reference.kind==='field-camera'?{camera:reference.dependency}:{})};
  }
  function captureDrive(project,{debug,axis,direction,source,physicalDriveKey,away=()=>false}){
    const hardware=dependency(project,'drive'),motors=feedback(project,source),samples=[];
    if(!['forward','strafe'].includes(axis)||!sign(direction)||source!=='control-hub'||!motors||!debug.running())
      return fail('Connect the Control Hub and verify the four drive encoders before starting a reference move.');
    const identity=physicalDriveKey?.();
    if(!identity||identity!==project.calibration.chassis.byGeneral.physicalDriveKey)
      return fail('Run chassis tuning on this Control Hub before measuring drive encoder travel.');
    const manifest=debug.latest()?.manifest;
    if(manifest?.chassisPulse!==true)return fail('Install the current Torque Debug in Setup to run a bounded drive reference.');
    const imu=wiring().state(project).rows.find(x=>x.role==='imu')?.name;
    const up=links().setupUp(config().hubMounting(project.robot)),IC=imuCal();
    const names=slots.map(k=>motors[k].name),evidence=project.calibration.chassis.byGeneral.evidence;
    const pattern=slots.map((k,i)=>direction*evidence.wheels[k].driveSign*(axis==='strafe'&&[0,3].includes(i)?-1:1));
    const sameRobot=()=>debug.running()&&debug.latest()?.manifest===manifest;
    const unavailable=()=>!sameRobot()||away()||physicalDriveKey()!==identity;
    const link={running:sameRobot,values:()=>sameRobot()?debug.values():{},send:line=>sameRobot()?debug.send(line):false};
    const run=IC.createRun({general:true,boundedPulse:true,link,listen:fn=>debug.listen(fn),
      clock:{now:()=>performance.now()/1000,wait:ms=>new Promise(resolve=>setTimeout(resolve,ms))},
      names,imuName:imu,imuKind:'hub',yaw:IC.yawReader('hub',imu,up),away:unavailable});
    const yaw=IC.yawReader('hub',imu,up);
    let canceled=false,complete=false,off,end,lastAt=0;
    const detach=()=>{off?.();end?.();};
    const cancel=()=>{canceled=true;run.stop();detach();};
    off=debug.listen((f,v)=>{
      const field=up.axis==='X'?'wx':up.axis==='Y'?'wy':'yaw';
      if(!finite(v['i:'+imu+':'+field])||!finite(f.t)||samples.length>=2400){cancel();return;}
      const counts=names.map(n=>v['m:'+n+':pos']),heading=yaw(v,f.t/1000);
      if(!counts.every(Number.isSafeInteger)||!finite(heading)||samples.length&&(f.t<=samples.at(-1).t||f.t-samples.at(-1).t>500)){cancel();return;}
      samples.push({t:f.t,counts,heading});lastAt=performance.now();
    });
    end=debug.onEnd(cancel);
    const pulse={seconds:.5,power:.25};
    const done=(async()=>{
      try{
        const started=performance.now();
        while(!canceled&&!samples.length&&performance.now()-started<500)await new Promise(resolve=>setTimeout(resolve,20));
        if(canceled||!samples.length||unavailable())return fail('Live readings stopped before the reference move.');
        const result=await run.sample(pattern,pulse.seconds,pulse.power);
        if(!result.ok||canceled||unavailable()||performance.now()-lastAt>500||hardware!==dependency(project,'drive'))
          return fail(result.text||'The reference move stopped. Start it again.');
        complete=true;off();return true;
      }catch(e){cancel();throw e;}
    })();
    return {cancel,done,finish(reference){
      if(!complete||canceled||unavailable()){cancel();return fail('This reference move did not finish on the connected robot.');}
      detach();complete=false;return {...driveTrial(project,{axis,source,hardware,samples,method:'powered',reference}),pulse,
        physicalDriveKey:identity};
    }};
  }
  // Video and Debug arrive on separate clocks. Pair stationary windows by renderer time at both ends.
  function cameraDriveTrial(project,leg,readings,reference,uncertainty){
    if(!leg.evidence?.settled||!Array.isArray(leg.trace)||leg.trace.length<6||!Array.isArray(readings)||
        !finite(uncertainty)||uncertainty<0)return null;
    const trace=leg.trace,first=trace[0],last=trace.at(-1),body=leg.motion==='left'||leg.motion==='right'?'strafe':'forward';
    const windowAt=end=>{const t=end?last.t:first.t,frames=trace.filter(p=>end?p.t>=t-.35:p.t<=t+.35);
      if(frames.length<3||frames.at(-1).t-frames[0].t<.2)return null;
      const mid=frames[Math.floor(frames.length/2)];
      if(frames.some(p=>Math.hypot(p.x-mid.x,p.y-mid.y)>.35||Math.abs(((p.heading-mid.heading+540)%360)-180)>2))return null;
      const nearby=readings.filter(r=>r.t>=frames[0].t&&r.t<=frames.at(-1).t);
      if(nearby.length<2||nearby.some(r=>r.counts.some((v,i)=>!Number.isSafeInteger(v)||Math.abs(v-nearby[0].counts[i])>2)))return null;
      return {pose:mid,counts:nearby[Math.floor(nearby.length/2)].counts};};
    const a=windowAt(false),b=windowAt(true);if(!a||!b)return null;
    const theta=a.pose.heading*Math.PI/180,dx=b.pose.x-a.pose.x,dy=b.pose.y-a.pose.y;
    const x=dx*Math.cos(theta)+dy*Math.sin(theta),y=-dx*Math.sin(theta)+dy*Math.cos(theta);
    const inches=body==='forward'?x:y;
    if(Math.sign(inches)!==(['reverse','right'].includes(leg.motion)?-1:1)||Math.abs(inches)<Math.max(1,10*uncertainty)||
      Math.abs(body==='forward'?y:x)>Math.max(uncertainty,Math.abs(inches)*.1))return null;
    const frames=trace.filter(p=>p.t>=a.pose.t&&p.t<=b.pose.t),samples=[];
    let j=0;
    for(const p of frames){
      while(j+1<readings.length&&Math.abs(readings[j+1].t-p.t)<Math.abs(readings[j].t-p.t))j++;
      if(!readings[j]||Math.abs(readings[j].t-p.t)>.15)return null;
      const counts=p===a.pose?a.counts:p===b.pose?b.counts:readings[j].counts;
      samples.push({t:p.t*1000,heading:((p.heading-a.pose.heading+540)%360)-180,counts});
    }
    try{return driveTrial(project,{axis:body,hardware:dependency(project,'drive'),source:'control-hub',method:'powered',samples,
      reference:{...reference,kind:'field-camera',tracked:true,knownPoseChecked:true,synchronized:true,inches}});}
    catch{return null;}
  }
  function acceptDrive(project,trials){
    if(!Array.isArray(trials)||!trials.length)return fail('Measure forward and strafe travel first.');
    const source=trials[0].source,hardware=dependency(project,'drive'),motors=feedback(project,source);
    if(!['control-hub','simulation'].includes(source)||!motors||trials.some(t=>!['forward','strafe'].includes(t.axis)||t.source!==source||t.hardware!==hardware||t.method!=='powered'||
      !['marks','field-camera'].includes(t.kind)||t.kind==='field-camera'&&t.camera!==dependency(project,'field-camera')||
      !finite(t.inches)||Math.abs(t.inches)<1||!finite(t.ticks)||Math.abs(t.ticks)<imuCal().LIMITS.encTicks))return fail('Repeat the reference moves on this robot and setup.');
    const identity=trials[0].physicalDriveKey,general=project.calibration.chassis.byGeneral.physicalDriveKey;
    if((source==='control-hub'&&identity&&general&&identity!==general)||trials.some(t=>t.physicalDriveKey!==identity))return fail('Repeat all four reference moves on the same connected robot.');
    const result={source:source==='control-hub'?'measured':'simulation',hardware,motors,at:new Date().toISOString(),
      ...(source==='control-hub'&&identity?{physicalDriveKey:identity}:{})};
    for(const axis of ['forward','strafe']){
      const group=trials.filter(t=>t.axis===axis);
      if(!group.some(t=>t.inches>0)||!group.some(t=>t.inches<0))return fail('Measure both directions on each axis before accepting.');
      const ratios=group.map(t=>t.inches/t.ticks),mean=ratios.reduce((a,b)=>a+b,0)/ratios.length;
      if(!mean||ratios.some(x=>Math.abs(x/mean-1)>.1))return fail('Opposite-direction distances disagree. Repeat the '+axis+' reference.');
      result[axis+'InchesPerTick']=mean;
    }
    result.trials=trials.map(({axis,kind,inches,ticks,camera,pulse})=>({axis,kind,inches,ticks,...(camera?{camera}:{}),
      ...(kind==='marks'&&pulse?.seconds===.5&&pulse.power===.25?{pulse:{seconds:.5,power:.25}}:{})}));
    const ch=project.calibration.chassis,key=source==='simulation'?'simDriveReference':'driveReference';
    ch[key+'Before']=ch[key]||false;ch[key]=result;return result;
  }
  function undoDrive(project,source='control-hub'){
    const ch=project.calibration?.chassis,key=source==='simulation'?'simDriveReference':'driveReference';
    if(!ch?.[key]||!Object.hasOwn(ch,key+'Before'))return false;
    if(ch[key+'Before'])ch[key]=ch[key+'Before'];else delete ch[key];
    delete ch[key+'Before'];return true;
  }
  function driveCalibration(project){
    const r=project.calibration?.chassis?.driveReference;
    if(r?.source!=='measured'||r.hardware!==dependency(project,'drive')||
      !['forward','strafe'].every(k=>finite(r[k+'InchesPerTick'])&&r[k+'InchesPerTick']!==0))return null;
    // The live wiring check includes the ports reported by the robot. A later run
    // can invalidate those ports without changing the device names in Setup.
    const general=project.calibration.chassis.byGeneral?.physicalDriveKey;
    if(r.physicalDriveKey&&general&&r.physicalDriveKey!==general)return null;
    const current=feedback(project,'control-hub');
    if(r.trials?.some(t=>t.kind==='field-camera'&&t.camera!==dependency(project,'field-camera')))return null;
    if(!current||!slots.every(k=>r.motors?.[k]?.name===current[k].name&&r.motors[k].sign===current[k].sign))return null;
    return r;
  }
  const pose=p=>!!p&&[p.x,p.y,p.heading].every(finite);
  function endpointKey(project){return tune().hash([dependency(project,'foresight'),project.calibration?.chassis?.foresight?.current?.at]);}
  function recordEndpoint(project,input){
    const {source,routeId,routeVersion,leg,goal,estimate,actual,reference,positionToleranceIn,headingToleranceDeg,outcome,mechanismReady,scored}=input;
    if(!['control-hub','simulation'].includes(source)||![routeId,routeVersion].every(s=>typeof s==='string'&&s.length>0&&s.length<=100)||
      !Number.isSafeInteger(leg)||leg<1||!pose(goal)||estimate!=null&&!pose(estimate)||actual!=null&&!pose(actual))
      return fail('Choose the route and leg, and enter field coordinates in inches and degrees.');
    const camera=reference?.kind==='field-camera';
    if(actual && (camera?(!fieldReferenceReady(project,reference)||reference.synchronized!==true||reference.usedForFusion===true):reference?.kind!=='marks'))
      return fail('The actual endpoint needs independent field marks or a registered field camera.');
    if(outcome!=null&&!['settled','timed-out','stuck','stopped'].includes(outcome))return fail('Choose the observed end of the run.');
    for(const b of [mechanismReady,scored])if(b!=null&&typeof b!=='boolean')return fail('Choose a measured scoring result or leave it unknown.');
    for(const n of [positionToleranceIn,headingToleranceDeg])if(n!=null&&(!finite(n)||n<0))return fail('Enter a nonnegative scoring tolerance.');
    const rec={at:new Date().toISOString(),source,routeId,routeVersion,leg,goal:{...goal},hardware:endpointKey(project),
      ...(estimate?{estimate:{...estimate}}:{}),...(outcome?{outcome}:{}),...(mechanismReady!=null?{mechanismReady}:{}),...(scored!=null?{scored}:{})};
    let inside=null;
    if(actual){
      rec.actual={...actual};rec.reference=reference.kind;if(camera)rec.camera=reference.dependency;
      rec.errorIn=Math.hypot(actual.x-goal.x,actual.y-goal.y);
      rec.errorDeg=Math.abs(((actual.heading-goal.heading+180)%360+360)%360-180);
      if(finite(positionToleranceIn)&&finite(headingToleranceDeg)){
        rec.positionToleranceIn=positionToleranceIn;rec.headingToleranceDeg=headingToleranceDeg;
        inside=rec.errorIn<=positionToleranceIn&&rec.errorDeg<=headingToleranceDeg;
      }
    }
    rec.scoring=source==='simulation'?'simulated':inside===false||scored===false||mechanismReady===false||['timed-out','stuck','stopped'].includes(outcome)?'missed':
      inside===true&&scored===true&&mechanismReady===true&&outcome==='settled'?'verified':'unknown';
    const ch=((project.calibration??={}).chassis??={});
    ch.endpoints=[...(ch.endpoints||[]).slice(-63),rec];
    return rec;
  }
  function endpoints(project,routeId,routeVersion){
    const hardware=endpointKey(project);
    return (project.calibration?.chassis?.endpoints||[]).filter(r=>r.routeId===routeId&&r.routeVersion===routeVersion&&
      r.hardware===hardware&&(!r.camera||r.camera===dependency(project,'field-camera')));
  }
  // Use the robot's last accepted run, never a partial retry or the simulator's own measurements.
  function simulationDrive(project){
    const ch=project.calibration?.chassis,rec=ch?.byGeneral,motion=ch?.motion;
    if(project.controller!=='ftc'||project.robot?.drivetrain!=='mecanum'||!rec?.at||
       rec.source!=='control-hub'||rec.hardware!==dependency(project,'drive'))return null;
    const out={},loc=project.sensors?.localization,still=rec.evidence?.heading?.still;
    if(rec.evidence?.heading?.kind==='hub'&&['encoders','gyro','odometry','odometry3'].includes(loc)&&
        still?.n>=3&&finite(still.rate)&&Math.abs(still.rate)<=2)out.gyroDrift=Math.abs(still.rate)*60;
    if(motion?.at===rec.at&&motion.source==='wheel-encoder-estimate'&&feedback(project,'control-hub')){
      const reference=driveCalibration(project),tracking=rec.tracking;
      const matched=tracking&&tracking.hardware===dependency(project,'localizer');
      const nominal=Math.PI*project.robot.wheelDiameterMm/25.4*project.robot.driveRpm/60;
      for(const axis of ['forward','strafe']){
        const scale=Math.abs(reference?.[axis+'InchesPerTick']||(matched&&tracking[axis])||0);
        const rows=motion[axis];
        if(!scale||!Array.isArray(rows))continue;
        const rates=rows.filter(r=>finite(r?.power)&&r.power>0&&r.power<=1&&finite(r.ticks)&&r.ticks>0)
          .map(r=>r.ticks*scale/r.power);
        if(rates.length<2||Math.max(...rates)>1.5*Math.min(...rates))continue;
        const speed=rates.reduce((a,b)=>a+b,0)/rates.length;
        if(speed>=nominal*.15&&speed<=nominal*1.1)out[axis]=+speed.toFixed(3);
      }
    }
    return Object.keys(out).length?out:null;
  }
  return {simulationDrive,encoderRoles,dependency,hubMismatch,measurementTarget,reusableChecks,storeMeasuredCheck,plan,driveTrial,cameraDriveTrial,captureDrive,acceptDrive,undoDrive,driveCalibration,recordEndpoint,endpoints};
});
