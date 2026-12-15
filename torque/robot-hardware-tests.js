(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.DeckRobotHardwareTests=value;})(globalThis,()=>{
  'use strict';
  const dep=(global,name)=>globalThis[global]||require('./'+name+'.js');
  const imuCal=()=>dep('DeckImuDriveCal','imu-drive-cal'),links=()=>dep('DeckLinks','sim-links');
  const tune=()=>dep('DeckChassisTune','chassis-tune'),chassisCal=()=>dep('DeckChassisCal','sim-chassis-cal');
  const teleop=()=>dep('DeckChassisTeleop','sim-chassis-teleop'),auto=()=>dep('DeckAutoCalibration','auto-calibration');
  const config=()=>dep('DeckSimConfig','sim-config'),motorCheck=()=>dep('DeckMotorCheck','motor-check');
  const slots=['frontLeft','frontRight','backLeft','backRight'],finite=Number.isFinite;
  const clock={now:()=>performance.now()/1000,wait:ms=>new Promise(resolve=>setTimeout(resolve,ms))};
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const f=(x,d=1)=>finite(x)?x.toFixed(d):'unavailable';
  const linePower=.25;
  const floor='Put the robot on the floor with about 3 ft clear on each side. Keep everyone clear and stay beside Stop.';
  const catalog=[
    {id:'imu-still',title:'IMU noise and drift',detail:'Leave the robot still while Torque records three seconds of heading.'},
    {id:'power',title:'Drive power response',detail:floor+' Torque measures short forward and backward pulses. If the drive encoders show no movement, it increases power in steps.'},
    {id:'balance',title:'Drive wheel balance',detail:floor+' Torque compares the wheel counters and heading during two short moves.'},
    {id:'turn-response',title:'Turn response',detail:floor+' Torque sends one short pulse in each direction and records the heading change.'},
    {id:'relative-turn',title:'Relative turns to a target',detail:floor+' Torque turns left and then right by the selected angle.'},
    {id:'odometry-line',title:'Odometry straight-line estimate',detail:floor+' Torque drives forward briefly and compares the onboard pose with the goal you enter.'},
    {id:'imu-orientation',title:'Verify a turn by hand',detail:'Turn the robot left about a quarter turn by hand after Torque starts recording.'},
    {id:'motor-encoder',title:'Motor response and encoder ports on a stand',detail:'Put the robot on a stable stand with all four wheels off the floor. Torque powers one motor at a time.'}
  ];
  // The stand check is last. No floor command may follow the operator raising the wheels.
  const guidedIds=catalog.filter(t=>t.id!=='imu-orientation').map(t=>t.id);
  const automaticIds=guidedIds.filter(id=>id!=='motor-encoder');
  const routines=[
    ['drive-reference','Drive encoder travel','Verify four drive encoder channels and wheel directions in the guided run.'],
    ['odometry','Two dead wheels and IMU','Select Two dead wheels in Setup → Mechanisms and assign both encoder inputs.'],
    ['odometry3','Three dead wheels','Select Three dead wheels in Setup → Mechanisms and assign all three encoder inputs.'],
    ['fused','Pinpoint with pods','Select Pinpoint with pods in Setup → Mechanisms and check both live counters.'],
    ['pinpoint-heading','Pinpoint heading','Set up Pinpoint as a heading source in Setup → Mechanisms.'],
    ['optical','OTOS','Select OTOS in Setup → Mechanisms and check its live pose.'],
    ['octoquad','OctoQuad MK2','Assign the OctoQuadFTC driver and channels for the forward and strafe pods in Setup.'],
    ['mecanum','Pedro Mecanum drivetrain','Configure four mecanum drive motors in Setup → Configure.'],
    ['foresight','Pedro Foresight','Set up the matching position source and finish its measurement before running Foresight.'],
    ['tests','Pedro Tests','Set up a live position source first.'],
    ['onboard-vision','Onboard vision fusion','Set up the camera on the robot and verify its calibration and live tag pose.'],
    ['field-camera','Practice field camera','Register the field marks and robot tag in Field camera first.']
  ];
  function optionalReadiness(source,steps=[],localizer=''){
    const active=new Map(steps.map(s=>[s.id,s]));
    return routines.map(([id,title,setup])=>{
      const step=active.get(id),configured=({odometry:'odometry',odometry3:'odometry3',fused:'fused',optical:'optical'})[id];
      const connected=source==='control-hub';
      let reason=setup;
      if(step&&(!configured||configured===localizer))reason=connected?step.blocked||'':'Connect the Control Hub to use this routine.';
      return {id,title,ready:!reason,reason,detail:step?.detail};
    });
  }
  const mounted=(ch,project)=>ch.mount||config().hubMounting(project.robot);
  const powered=id=>!['imu-still','imu-orientation'].includes(id);
  const yawKey=(name,axis)=>`i:${name}:${axis==='X'?'wx':axis==='Y'?'wy':'yaw'}`;
  // Why a test cannot run on this robot now, or ''.
  function testBlocked(id,live,project,ch,reference){
    const moves=powered(id);
    return (moves?live.drive:live.hub)||(moves&&id!=='relative-turn'?live.motion:'')||
      (id==='motor-encoder'&&!live.manifest?.chassisPulseCurrent?'Install the current Torque Debug in Setup → Debug to measure current during each motor pulse.':'')||
      (id==='relative-turn'&&!live.manifest?.relativeTurn?'Install the current Torque Debug from Setup → Debug.':'')||
      (id==='odometry-line'&&!positionSource(project,ch,live.v,live.manifest,live.up,live.frame,reference)?'A live XY localizer or measured drive encoder scale is required.':'');
  }
  function wheelSetup(ch,directions){
    return slots.map((key,i)=>{
      const name=directions?.names[i]??ch.guess?.[key];
      const sign=directions?.signs[i]??(ch.reversed?.[name]?-1:1);
      return {name,key,sign};
    });
  }
  function hubImuName(manifest,readout,configured){
    if(!manifest)return configured;
    const internal=['ControlHubImuBHI260AP','LynxEmbeddedIMU'];
    const imus=(manifest.i2c||[]).filter(d=>{
      if(d.k!=='imu'||(Number.isFinite(d.h)&&d.h!==173)||(Number.isFinite(d.b)&&d.b!==0))return false;
      const row=readout.find(r=>r.name===d.n&&r.kind==='imu');
      return !(row?.tag&&!internal.includes(row.tag)||row?.hub&&row.hub!=='control');
    });
    const known=imus.find(d=>readout.some(r=>r.name===d.n&&internal.includes(r.tag)));
    const atHub=imus.filter(d=>d.h===173&&d.b===0);
    return known?.n||(atHub.length===1?atHub[0].n:imus.find(d=>d.n===configured)?.n)||'';
  }
  function availability(project,ch,debug,source){
    const latest=debug?.latest?.(),manifest=latest?.manifest,v=debug?.values?.()||{};
    const offline=source==='simulation'?'This check needs live Control Hub readings.':source!=='control-hub'?'Connect the Control Hub to run this check.':
      !debug?.running()||!latest?.frame||!manifest?'Wait for live Torque Debug readings.':'';
    const mount=mounted(ch,project),up=ch.up||links().setupUp(mount);
    const imu=ch.imu,imuIndex=manifest?.i2c?.findIndex(d=>d.n===imu&&d.k==='imu')??-1;
    const stale=finite(v[`i:${imu}:age`])&&v[`i:${imu}:age`]>300;
    const hub=offline||(imuIndex<0?'Control Hub IMU not found. Check its name and bus in Setup → Configure.':!finite(v[yawKey(imu,up.axis)])||stale||[0,-1].includes(latest.frame.on?.[imuIndex])?'The Control Hub IMU is not giving fresh readings. Check Setup → Debug for a sensor or wiring fault.':'');
    const all=wheelSetup(ch).map(m=>m.name);
    const cut=all.filter(n=>n&&v[`m:${n}:cut`]).map(n=>{
      const port=ch.motorPorts?.[n]||manifest?.motorPorts?.[manifest.motors?.indexOf(n)];
      return port?`${n} (${port})`:n;
    });
    const drive=hub||(new Set(all.filter(Boolean)).size!==4||!all.every(n=>manifest.motors?.includes(n))?'Set up four live mecanum drive motors in Setup → Configure.':
      cut.length?`The hub’s current limit stopped ${cut.join(', ')}. Check for binding and inspect the readings in Setup → Debug.`:'');
    const motion=drive||(!manifest.chassisPulse?'Install the current Torque Debug from Setup → Debug.':'');
    return {manifest,frame:latest?.frame,v,mount,up,drive,motion,hub};
  }
  function association(name,names,roles,sample){
    const counts=names.flatMap((n,i)=>finite(sample.e0[i])&&finite(sample.e1[i])?[{name:n,ticks:sample.e1[i]-sample.e0[i]}]:[]);
    const active=counts.filter(c=>Math.abs(c.ticks)>=imuCal().LIMITS.encTicks);
    const drive=active.filter(c=>roles[c.name]!=='pod'&&roles[c.name]!=='none');
    const own=drive.find(x=>x.name===name),other=drive.filter(x=>x.name!==name);
    const missing=names.some(n=>roles[n]!=='pod'&&roles[n]!=='none'&&!counts.some(c=>c.name===n));
    const amps=finite(sample.amps?.[name])?sample.amps[name]:null,current=sample.current?.[name];
    const currentResult=imuCal().motorCurrentOn(sample,name)?'on':current?.result==='off'&&amps!==null?'off':'unknown';
    const status=currentResult==='off'?'no-current':currentResult!=='on'?'current-unverified':
      roles[name]==='pod'?'tracking-pod':roles[name]==='none'?'no-encoder':missing?'encoder-unavailable':
      other.length?'ambiguous':own?'matched':'no-drive-counts';
    return {name,counts:active,amps,currentResult,status};
  }
  function motorPair(names,roles,m){
    if(m.status!=='matched')return m;
    if(!m.return)return {...m,status:'return-unverified'};
    const {e0,e1,current,seconds}=m.return,name=m.name;
    const reverse=association(name,names,roles,{e0,e1,amps:{[name]:current?.amps},current:{[name]:current}});
    if(reverse.status!=='matched')return {...m,status:reverse.status,failedReturn:true};
    const driveNames=names.filter(n=>roles[n]!=='pod'&&roles[n]!=='none');
    const travel=(from,to)=>Object.fromEntries(driveNames.map(n=>{const i=names.indexOf(n);return [n,to[i]-from[i]];}));
    const rotation={out:travel(m.e0,m.e1),back:travel(e0,e1),seconds:m.seconds,returnSeconds:seconds};
    return tune().rotationVerified(name,rotation,driveNames)?m:{...m,status:'return-travel',failedReturn:true};
  }
  function pulseReport(p,r,wheels,roles,pattern){
    const ticks=wheels.map(({name},i)=>finite(r.e0[i])&&finite(r.e1[i])&&roles[name]!=='pod'&&roles[name]!=='none'?
      (r.e1[i]-r.e0[i])*pattern[i]:null);
    return {power:p,seconds:r.ran,heading:r.dYaw,ticks,amps:wheels.map(({name})=>finite(r.amps?.[name])?r.amps[name]:null)};
  }
  function turnMetrics(r){
    if(!r||!Array.isArray(r.turns)||!r.turns.length||r.turns.length>2||!finite(r.tolerance)||r.tolerance<=0)throw Error('Torque Debug did not return a complete turn reading.');
    return {tolerance:r.tolerance,turns:r.turns.map((x,i)=>{
      const dir=i===0?1:-1;
      if(![x.target,x.peak,x.final,x.seconds].every(finite)||Math.sign(x.target)!==dir||Math.abs(x.target)>91||typeof x.settled!=='boolean')throw Error('The target-angle readings could not be interpreted.');
      return {...x,error:x.final-x.target,overshoot:Math.max(0,(x.peak-x.target)*dir),
        undershoot:Math.max(0,(x.target-x.final)*dir)};
    })};
  }
  function poseError(pose,goal){return {goal,pose,alongError:pose.x-goal,crossError:pose.y,headingError:pose.h,source:'onboard-estimate'};}
  const lineProblem=pose=>pose.x>Math.abs(pose.y)?'':'The position sensor did not confirm forward travel. Check its direction and wiring in Setup → Debug.';
  function linePlan(project,goal,reference,general){
    const ch=project.calibration?.chassis;
    const reading=general&&ch?.motion?.source==='wheel-encoder-estimate'&&
      Array.isArray(ch.motion.forward)&&ch.motion.forward.filter(r=>finite(r.ticks)&&r.ticks>0&&finite(r.power)&&r.power>0)
        .sort((a,b)=>Math.abs(a.power-linePower)-Math.abs(b.power-linePower))[0];
    const measured=reading&&reference?Math.abs(reading.ticks*reference.forwardInchesPerTick)*linePower/reading.power:0;
    const robot=project.robot||{},nominal=Math.PI*(robot.wheelDiameterMm||104)/25.4*(robot.driveRpm||312)/60*linePower;
    const rate=measured||nominal,source=measured?'recent encoder speed estimate':'configured wheel speed estimate';
    const min=Math.ceil(.1*rate*10)/10,max=Math.floor(Math.min(18,.5*rate)*10)/10;
    const seconds=Math.round(goal/rate*1000)/1000;
    const ok=finite(goal)&&goal>=min&&goal<=max&&seconds>=.1&&seconds<=.5;
    return {power:linePower,seconds,ok,min,max,source};
  }
  function positionSource(project,ch,v,manifest,up,frame,reference){
    const k=chassisCal(),setup=k.chassisOf(project,config()),loc=setup.loc,mnames=manifest?.motors||[];
    const posKey=n=>`m:${n}:pos`;
    if(loc==='encoders'||loc==='gyro'){
      if(!reference||!slots.every(key=>mnames.includes(reference.motors[key]?.name)&&finite(v[posKey(reference.motors[key].name)])))return null;
      const y=imuCal().yawReader('hub',ch.imu,up);let prior=null,pose={x:0,y:0,h:0};
      return {name:'Drive encoders and IMU',step(values,t){
        const heading=y(values,t),ticks=slots.map(key=>values[posKey(reference.motors[key].name)]*reference.motors[key].sign);
        if(!finite(heading)||!ticks.every(finite))return null;
        if(prior){
          const d=ticks.map((x,i)=>x-prior[i]),x=(d[0]+d[1]+d[2]+d[3])*reference.forwardInchesPerTick/4;
          const dy=(-d[0]+d[1]+d[2]-d[3])*reference.strafeInchesPerTick/4,mid=(heading+pose.h)*Math.PI/360;
          pose={x:pose.x+x*Math.cos(mid)-dy*Math.sin(mid),y:pose.y+x*Math.sin(mid)+dy*Math.cos(mid),h:heading};
        }
        prior=ticks;return pose;
      }};
    }
    if(loc==='fused'||loc==='optical'){
      const name=loc==='fused'?setup.pinpoint:setup.otos,kind=loc==='fused'?'pinpoint':'otos';
      const index=manifest?.i2c?.findIndex(d=>d.n===name&&d.k===kind);
      const values=frame?.i?.[index]?.v,live=frame?.on?.[index];
      if(!(index>=0)||live===0||live===-1||values?.error||frame?.i?.[index]?.age>300||v[`i:${name}:age`]>300||!['x','y','h'].every(q=>finite(v[`i:${name}:${q}`])))return null;
      if(loc==='fused'&&(setup.pinpointImu||!['ex','ey'].every(q=>finite(v[`i:${name}:${q}`]))||
         values?.status!=='READY'))return null;
      return trackedPosition(k.tracker(setup),loc==='fused'?'Pinpoint':'OTOS',(values,t,f)=>{
        const age=values[`i:${name}:age`],on=f?.on?.[index],status=f?.i?.[index]?.v?.status;
        return on!==0&&on!==-1&&!f?.i?.[index]?.v?.error&&!(f?.i?.[index]?.age>300)&&(!finite(age)||age<=300)&&(loc!=='fused'||status==='READY')?values:null;
      });
    }
    if(!['odometry','odometry3'].includes(loc)||setup.pods.length!==(loc==='odometry'?2:3))return null;
    const podRows=dep('DeckWiring','sim-wiring').state(project).rows;
    setup.pods=setup.pods.map(p=>{
      const row=podRows.find(r=>r.key===`robot.${p.key}`&&r.role==='pod');return {...p,name:row?.via||row?.name||p.name};
    });
    if(new Set(setup.pods.map(p=>p.name)).size!==setup.pods.length||!setup.pods.every(p=>mnames.includes(p.name)&&finite(v[posKey(p.name)])))return null;
    const read=imuCal().yawReader('hub',ch.imu,up),key=`i:${ch.imu}:yaw`;
    return trackedPosition(k.tracker({...setup,imu:ch.imu,imuLive:1,odo:{...setup.odo,imu:{scale:1}}}),'Tracking wheels and IMU',
      (values,t)=>({...values,[key]:read(values,t)}));
  }
  function trackedPosition(tracker,name,valuesOf){return {name,step(v,t,frame){
    const values=valuesOf(v,t,frame);
    if(!values)return null;
    if(!tracker.zeroed&&!tracker.zero(values))return null;
    return tracker.update(values);
  }};}
  async function frames(ctx,seconds,receive,finished=()=>false,heading=true){
    let last=clock.now(),stamp=-Infinity,n=0,problem=null;
    const off=ctx.debug.listen((frame,v)=>{
      if(!finite(frame?.t)||frame.t<stamp){problem='The robot’s live session restarted.';return;}
      if(frame.t===stamp)return;
      if(frame.t-stamp>300&&n){problem='Live readings paused. Run the check again.';return;}
      stamp=frame.t;last=clock.now();n++;
      if(heading&&Number(v?.[`i:${ctx.ch.imu}:age`])>300){problem='The IMU stopped giving fresh readings.';return;}
      try{receive(frame,v);}catch(e){problem=e.message;}
    });
    try{
      const start=clock.now();
      do{
        if(!ctx.current())throw Error('Tuning stopped because the connection or setup changed.');
        if(problem||clock.now()-last>.3)throw Object.assign(Error(problem||'Live readings stopped. Check the Wi-Fi connection and restart Torque Debug in Setup → Debug.'),{aborted:true});
        if(finished())return true;
        await clock.wait(25);
      }while(clock.now()-start<seconds);
      if(!n)throw Error('No live readings came back from the robot.');
      return false;
    }finally{off();}
  }
  async function diagnostic(id,ctx,{angle=45,goal=6}={}){
    const {debug,ch,project,up,mount,wheels,roles}=ctx,names=wheels.map(m=>m.name),yaw=()=>imuCal().yawReader('hub',ch.imu,up),read=yaw();
    const sameRobot=ctx.sameRobot||ctx.current,link={running:sameRobot,values:()=>sameRobot()?debug.values():{},send:line=>sameRobot()?debug.send(line):false};
    if(id==='imu-still'||id==='imu-orientation'){
      const kept=[],manual=id==='imu-orientation';
      const confirmed=await frames(ctx,manual?20:3,(frame,v)=>{
        if(manual){if(finite(v[yawKey(ch.imu,up.axis)]))kept.push({t:frame.t,v});return;}
        const t=frame.t/1000,h=read(v,t);if(!finite(h))throw Error('The hub’s heading stopped reporting.');kept.push({t,yaw:h});
      },()=>manual&&ctx.finished());
      if(manual){
        if(!confirmed)throw Error('The hand turn timed out. Start again and select Finish the turn.');
        const r=links().leftTurn('hub',ch.imu,kept),expected=links().setupUp(mount);
        if(!r.ok)throw Error('Torque could not identify a clear left turn. Turn the robot left about 90° while keeping it flat, then try again.');
        return {axis:r.axis,sign:r.sign,turned:r.turned,expected,agrees:r.axis===expected.axis&&r.sign===expected.sign};
      }
      const result=imuCal().stillOf(kept);
      if(result.n<5||!finite(result.sd))throw Error('Too few heading readings came back.');
      return {axis:up.axis,noise:result.sd,drift:result.rate,samples:result.n,duration:kept.at(-1).t-kept[0].t};
    }
    const forward=wheels.map(w=>w.sign),left=forward.map((s,i)=>s*[-1,1,-1,1][i]);
    if(id==='relative-turn'){
      if(!finite(angle)||angle<20||angle>90)throw Error('Enter an angle from 20° to 90°.');
      const n=Math.floor(Math.random()*1e8),previous=ctx.general;
      const measured=previous?.source==='control-hub'&&previous.hardware===auto().dependency(project,'drive')&&previous.evidence?.heading?.name===ch.imu&&previous.turnProfile;
      const gains=chassisCal().turnOf(measured?{turnTune:{standard:previous.turnProfile}}:{});
      const expected=links().setupUp(mount);
      if(up.axis!==expected.axis)throw Error('The measured rotation axis disagrees with the hub mounting in Setup → Mechanisms.');
      const command=teleop().turnLineOf({job:'check',id:n,tolerance:gains.done,turn:{...gains,top:Math.min(.45,gains.top)},
        heading:{kind:'hub',name:ch.imu},mount:{logo:mount.hubLogo,usb:mount.hubUsb},scale:up.sign*expected.sign,
        motors:wheels.map((w,i)=>({name:w.name,power:left[i]}))});
      if(command.error)throw Error(command.error);
      let reply=null;
      const capture=frames(ctx,16,(f)=>{
        if(f.tt?.id!==n)return;
        if(f.tt.fin)reply=f.tt;
        else if(f.tt.state)ctx.say(f.tt.state);
      },()=>!!reply,false);
      try{
        if(!ctx.current()||await link.send(command.line.replace(/^U\tcheck\t/,'U\tangles-auto\t')+'\t'+angle)===false)throw Error('Torque Debug did not start the turn.');
        await capture;
      }catch(e){ctx.stop();await capture.catch(()=>{});throw e;}
      if(!reply?.result)throw Object.assign(Error((reply?.state||'Torque Debug did not finish the turn.').replace(/^problem: /,'')),{aborted:true});
      return {...turnMetrics(JSON.parse(reply.result)),profile:measured?'measured':'default',
        settings:{angle,top:Math.min(.45,gains.top),tolerance:gains.done,least:gains.least,slowFrom:gains.slowFrom,brake:gains.brake}};
    }
    async function pulse(pattern,power,seconds=imuCal().pulseFor(power)){
      if(!ctx.current())throw Object.assign(Error('Tuning stopped because the connection or setup changed.'),{aborted:true});
      const run=imuCal().createRun({general:true,boundedPulse:true,pulseMax:ctx.manifest?.chassisPulseMax??.85,link,clock,listen:fn=>debug.listen(fn),names,
        robot:project?.robot,imuName:ch.imu,imuKind:'hub',yaw:yaw(),away:()=>!ctx.current()});
      ctx.setStop(run.stop);
      try{const r=await run.sample(pattern,seconds,power);if(!r.ok)throw Object.assign(Error(r.text),{aborted:r.stopped});return r;}
      finally{ctx.setStop(null);}
    }
    if(id==='motor-encoder'){
      if(ctx.manifest&&!ctx.manifest.chassisPulseCurrent)throw Error('Install the current Torque Debug in Setup → Debug to measure current during each motor pulse.');
      const motors=[];
      for(const [i,name] of names.entries()){
        const pattern=names.map((_,j)=>i===j?1:0);
        for(const power of imuCal().climbLevels()){
          ctx.say(`Checking ${name} at ${Math.round(power*100)}%.`);
          const r=await pulse(pattern,power),current=r.current?.[name];
          let m={...association(name,names,roles,r),current,e0:r.e0,e1:r.e1,power,seconds:r.ran,heading:r.dYaw};
          const noCurrentTelemetry=!current?.idle?.length||!(current.during?.length>=2)||m.amps===null||/before Torque turned it on/.test(current.why);
          const missingEncoder=names.some((n,j)=>roles[n]!=='pod'&&roles[n]!=='none'&&(!finite(r.e0[j])||!finite(r.e1[j])));
          if(m.status==='matched'){
            const back=await pulse(pattern.map(v=>-v),power,r.ran);
            m=motorPair(names,roles,{...m,return:{e0:back.e0,e1:back.e1,current:back.current?.[name],seconds:back.ran}});
          }
          if(!['no-current','no-drive-counts','current-unverified'].includes(m.status)||noCurrentTelemetry||missingEncoder||
            m.failedReturn&&m.status!=='no-drive-counts'||power===1){
            const port=ctx.ch.motorPorts?.[name]||ctx.manifest?.motorPorts?.[ctx.manifest.motors?.indexOf(name)];
            motors.push({...m,...(port?{port}:{})});
            break;
          }
        }
      }
      return {motors,names,roles};
    }
    if(id==='odometry-line'){
      const plan=linePlan(project,goal,ctx.reference,ctx.general);
      if(!plan.ok)throw Error(`This move can plan a goal from ${plan.min} to ${plan.max} inches at 25% power.`);
      const sensor=positionSource(project,ch,debug.values(),ctx.manifest,up,ctx.frame,ctx.reference);
      if(!sensor)throw Error('A live XY localizer is required for this estimate.');
      let pose=null,lost=false,ready=false,last;
      const off=debug.listen((frame,v)=>{
        if(!finite(frame?.t)||frame.t<last||frame.t-last>300){lost=true;return;}
        if(frame.t===last)return;
        last=frame.t;
        const reading=sensor.step(v,frame.t/1000,frame);if(!reading){if(ready)lost=true;return;}
        ready=true;pose=reading;
      });
      try{await pulse(forward,plan.power,plan.seconds);}finally{off();}
      if(lost||!ready||!pose||![pose.x,pose.y,pose.h].every(finite))throw Error('The odometry readings were incomplete.');
      return {...poseError(pose,goal),problem:lineProblem(pose),localizer:sensor.name,control:{power:plan.power,seconds:plan.seconds,source:plan.source}};
    }
    const moves=[],direction=id==='turn-response'?left:forward;
    const initial=id==='power'?[.2,.3,.4]:[.25],tried=initial.at(-1);
    let problem='';
    for(const power of [...initial,...imuCal().climbLevels().filter(p=>p>tried)]){
      ctx.say(`Measuring at ${Math.round(power*100)}% power.`);
      const pair=[];
      for(const sign of [1,-1]){
        const r=await pulse(direction.map(s=>s*sign),power);
        pair.push({...pulseReport(power,r,wheels,roles,forward),direction:sign});
      }
      moves.push(...pair);
      if(power<tried)continue;
      const verdict=pulseProblem(id,pair,names,roles,power);
      if(verdict!==null){problem=verdict;break;}
    }
    return {moves,names,roles,problem};
  }
  function pulseProblem(id,pair,names,roles,power){
    const wheelMoved=m=>m.ticks.some(x=>finite(x)&&Math.abs(x)>=imuCal().LIMITS.encTicks);
    const turnSeen=m=>Math.abs(m.heading)>=imuCal().LIMITS.floorDeg;
    if(pair.every(id==='turn-response'?turnSeen:wheelMoved)){
      const quiet=id==='turn-response'?[]:names.filter((n,i)=>roles[n]==='drive'&&pair.some(m=>!finite(m.ticks[i])||Math.abs(m.ticks[i])<imuCal().LIMITS.encTicks));
      return quiet.length?`The drive encoder on ${quiet.join(', ')} showed too few counts in one or both directions. Check its cable and run Motor response and encoder ports with the wheels on a stand to isolate each wheel separately.`:'';
    }
    if(pair.some(m=>wheelMoved(m)||turnSeen(m)))return 'Only part of the expected motion was confirmed. Check the wheel directions and encoder cables in Setup → Debug.';
    if(id!=='turn-response'&&pair.some(m=>m.ticks.every(x=>!finite(x))))return 'No drive encoder readings were available. Check the encoder assignments in Setup → Configure.';
    return power===1?`No clear ${id==='turn-response'?'heading change':'encoder movement'} was measured even at 100% power. Check the power and encoder cables and turn each wheel by hand with the robot switched off.`:null;
  }
  // Recalculate a diagnostic from its own measured channels. Printed lines and a stored pass mark are insufficient.
  function reviewDiagnostic(id,raw){
    if(!raw)return null;
    const names=raw.names,axes=['X','Y','Z'],signs=[1,-1];
    const named=Array.isArray(names)&&names.length===4&&new Set(names).size===4&&names.every(n=>typeof n==='string'&&n);
    let result,issue='',failed=false;
    if(id==='imu-still'){
      if(!axes.includes(raw.axis)||!Number.isInteger(raw.samples)||raw.samples<5||![raw.noise,raw.drift,raw.duration].every(finite)||raw.duration<=0)return null;
      result=raw;issue=tune().imuProblem({n:raw.samples,sd:raw.noise,rate:raw.drift},{noisyDeg:imuCal().LIMITS.noisyDeg})||'';
    }else if(id==='imu-orientation'){
      if(!axes.includes(raw.axis)||!axes.includes(raw.expected?.axis)||!signs.includes(raw.sign)||!signs.includes(raw.expected.sign)||!finite(raw.turned))return null;
      result={...raw,agrees:raw.axis===raw.expected.axis&&raw.sign===raw.expected.sign};
      if(!result.agrees)issue='The recorded turn disagrees with the mounting in Setup → Mechanisms.';
    }else if(id==='relative-turn'){
      try{result={...raw,...turnMetrics(raw)};}catch{return null;}
      if(result.turns.length!==2||result.turns.some(t=>!t.settled))issue='The robot did not settle on both recorded targets.';
    }else if(id==='odometry-line'){
      if(![raw.pose?.x,raw.pose?.y,raw.pose?.h,raw.goal,raw.control?.power,raw.control?.seconds].every(finite))return null;
      issue=lineProblem(raw.pose);
      result={...raw,...poseError(raw.pose,raw.goal),problem:issue};
    }else if(id==='motor-encoder'){
      const sampleOk=m=>finite(m?.seconds)&&m.seconds>0&&[m.e0,m.e1].every(e=>Array.isArray(e)&&e.length===4&&e.every(n=>finite(n)||n===null));
      if(!named||!raw.roles||!Array.isArray(raw.motors)||raw.motors.length!==4||!raw.motors.every((m,i)=>m?.name===names[i]&&finite(m.power)&&m.power>0&&m.power<=1&&sampleOk(m)&&
        (!m.return||sampleOk(m.return))))return null;
      // Old versions kept a live current value that could belong to another pulse.
      if(raw.motors.some(m=>!Array.isArray(m.current?.idle)||!m.current.idle.some(finite)||
        !Array.isArray(m.current.during)||m.current.during.filter(finite).length<2))return null;
      const motors=raw.motors.map(m=>{
        const measured=motorCheck().current(m.current);
        const sample={e0:m.e0,e1:m.e1,amps:{[m.name]:measured.amps},current:{[m.name]:{...m.current,...measured}}};
        const back=m.return,returnSample=back&&{...back,current:{...back.current,...motorCheck().current(back.current||{})}};
        return motorPair(names,raw.roles,{...m,failedReturn:false,return:returnSample,current:sample.current[m.name],...association(m.name,names,raw.roles,sample)});
      });
      result={motors};
      const bad=motors.filter(m=>m.status!=='matched');
      issue=bad.map(motorLine).join(' ');failed=bad.some(motorFault);
    }else if(['turn-response','power','balance'].includes(id)){
      if(!named||!Array.isArray(raw.moves)||raw.moves.length<2||raw.moves.length%2||
        !raw.moves.every(m=>m&&finite(m.power)&&finite(m.seconds)&&finite(m.heading)&&Array.isArray(m.ticks)&&m.ticks.length===4&&m.ticks.every(n=>finite(n)||n===null)))return null;
      const pair=raw.moves.slice(-2),power=pair[0].power;
      if(pair[0].direction!==1||pair[1].direction!==-1||pair[1].power!==power||power<(id==='power'?.4:.25))return null;
      const hasCount=n=>finite(n)&&Math.abs(n)>=imuCal().LIMITS.encTicks;
      if(id!=='turn-response'&&!raw.roles&&pair.every(m=>m.ticks.some(hasCount))&&!pair.every(m=>m.ticks.every(hasCount)))return null;
      issue=pulseProblem(id,pair,names,raw.roles||{},power);
      if(issue===null)return null;
      result={...raw,problem:issue};
    }else return null;
    return {state:failed?'failed':issue?'incomplete':'done',issue,lines:resultLines(id,result)};
  }
  const motorFault=m=>['no-current','no-drive-counts','ambiguous','return-travel'].includes(m.status);
  function motorLine(m){
    const port=m.port?` (${m.port})`:'';
    const reading=!finite(m.amps)?'Current unavailable.':m.return&&finite(m.return.current?.amps)?`${f(m.amps,2)} A out and ${f(m.return.current.amps,2)} A back.`:`${f(m.amps,2)} A.`;
    const counts=m.counts.map(c=>`${c.name} ${c.ticks} ticks`).join(', ');
    const finding={matched:'Current and opposite travel on the matching encoder were confirmed in both directions.',
      ambiguous:'Check which wheel moved and follow the motor and encoder leads to their ports.',
      'tracking-pod':'This port reads a tracking pod. The drive motor’s encoder could not be checked.',
      'no-encoder':'Setup has no drive encoder assigned to this port.',
      'encoder-unavailable':'Current flowed, but some drive encoders sent no usable readings. Check their connections and live counts in Setup → Debug.',
      'no-drive-counts':'Current flowed, but the matching encoder did not count. Check its cable and turn the wheel by hand with power off to check for binding.',
      'no-current':'No current draw was detected during the pulse. Check the motor power plug at the hub and at the motor.',
      'return-unverified':'Run the motor again to measure current and encoder travel during the return pulse.',
      'return-travel':'The encoder did not confirm comparable travel in opposite directions. Check its connection and turn the wheel by hand with power off to check for binding.',
      'current-unverified':((m.failedReturn?m.return?.current:m.current)?.why||'Torque could not verify current during this pulse.')+' Check live current in Setup → Debug and run this check again.'}[m.status];
    return `${m.name}${port} at ${Math.round(m.power*100)}% for ${f(m.seconds,2)} s. ${reading} ${counts?counts+'. ':''}${m.failedReturn?'Return pulse. ':''}${finding}`;
  }
  function resultLines(id,r){
    if(id==='imu-still')return [`Axis ${r.axis}. Standard deviation ${f(r.noise,2)}° and signed drift ${f(r.drift,2)}°/s over ${f(r.duration,2)} s and ${r.samples} samples.`];
    if(id==='imu-orientation')return [`Observed ${f(r.turned)}° left around hub axis ${r.axis}. The reading ${r.sign>0?'increased':'decreased'}.`,
      r.agrees?'The axis and sign match the mounting in Setup → Mechanisms.':`Setup expects axis ${r.expected.axis} and ${r.expected.sign>0?'an increasing':'a decreasing'} reading. Check the Control Hub mounting.`];
    if(id==='motor-encoder')return r.motors.map(motorLine);
    if(id==='relative-turn')return [...r.turns.map(t=>`${t.target>0?'Left':'Right'} target ${f(t.target)}°. Signed peak ${f(t.peak)}°, stop ${f(t.final)}°, overshoot ${f(t.overshoot)}°, undershoot ${f(t.undershoot)}°. ${t.settled?'Settled':'Did not settle'} after ${f(t.seconds,2)} s.`),
      ...(r.turns.length<2?['The first turn did not come to a safe stop for the return turn.']:[]),`These are IMU readings using the ${r.profile==='measured'?'saved':'default'} turn settings.`];
    if(id==='odometry-line')return [`Ran at ${Math.round(r.control.power*100)}% power for ${f(r.control.seconds,3)} s, planned from the ${r.control.source}.`,
      `${r.localizer} estimated ${f(r.pose.x)} in forward, ${f(r.pose.y)} in left and ${f(r.pose.h)}° of turn.`,
      `Relative to the ${f(r.goal)} in goal, estimated along-line error ${f(r.alongError)} in, cross-line error ${f(r.crossError)} in and heading error ${f(r.headingError)}°.`,
      'Actual travel and endpoint need a field mark or registered field camera.',...(r.problem?[r.problem]:[])];
    const lines=r.moves.map(m=>{
      const heading=`Heading change ${f(m.heading)}°.`;
      const power=`${Math.round(m.power*100)}% ${id==='turn-response'?m.direction>0?'left':'right':m.direction>0?'forward':'backward'} for ${f(m.seconds,2)} s.`;
      if(id==='turn-response')return `${power} ${heading}`;
      const nums=m.ticks.filter(n=>finite(n)&&Math.abs(n)>=imuCal().LIMITS.encTicks).map(Math.abs);
      const spread=nums.length===4&&Math.max(...nums)>0?100*(Math.max(...nums)-Math.min(...nums))/Math.max(...nums):null;
      const counts=m.ticks.map((x,i)=>`${r.names[i]} ${x===null?'unavailable':x+' ticks'}`).join(', ');
      return `${power} ${heading} ${counts}.${id==='balance'?(spread===null?' All four live drive counters are needed for a balance percentage.':` Wheel count spread ${f(spread)}%.`):''}`;
    });
    return r.problem?[...lines,r.problem]:lines;
  }

  function create({box,host}){
    let active=null,notice='',noticeTarget=null,markup='',optional='';
    const currentSource=()=>host.source?.()||'disconnected';
    const chassis=()=>host.chassis?.('imu')||{};
    const liveState=(project,ch,debug,source)=>{
      const live=availability(project,ch,debug,source);
      if(source==='control-hub'&&host.evidence&&!host.evidence()){
        const waiting='Wait for fresh Torque Debug readings.';
        return {...live,hub:waiting,drive:waiting,motion:waiting};
      }
      return live;
    };
    const button=(attr,id,label,reason='',primary=false)=>`<button type="button" class="${primary?'primary':'secondary'}" data-hardware-${attr}="${esc(id)}"${reason?` disabled data-disabled-reason="${esc(reason)}"`:''}>${esc(label)}</button>`;
    function sensors(project,source){
      return globalThis.DeckChassisOdometry.steps(project,{...host.evidence?.(),source});
    }
    function availableProcedures(){
      const specs=host.tuningPlan?.().steps||[];
      return optionalReadiness(currentSource(),specs,host.project().sensors?.localization)
        .filter(r=>specs.some(s=>s.id===r.id)&&!['field-camera','onboard-vision'].includes(r.id));
    }
    function readiness(){
      const project=host.project(),ch=chassis(),debug=host.debug(),source=currentSource();
      const live=liveState(project,ch,debug,source),reference=host.verifiedDriveReference?.();
      const blocked=Object.fromEntries(catalog.map(t=>[t.id,testBlocked(t.id,live,project,ch,reference)]));
      return {project,ch,debug,source,live,reference,blocked};
    }
    function paint(){
      if(!box||host.isVisible?.()===false)return;
      const view=host.view?.(),inUse=!!active||!!host.blocked?.(),held=host.handoffActive?.();
      const resume=held?'<button type="button" class="secondary" data-hardware-resume>Resume Torque Debug</button>':'';
      let next=resume;
      if(view==='manual'){
        const {project,source,blocked}=readiness(),id='imu-orientation';
        const last=host.savedResults?.().findLast(r=>r.id===id&&r.source===(source==='disconnected'?'control-hub':source));
        const installed=sensors(project,source).filter(s=>s.id.startsWith('odo-'));
        const busy=inUse?'Finish or stop the current check first.':'';
        const unavailable=busy||(held?'Stop the external tuner and resume Torque Debug first.':'');
        const sensorIssue=source==='disconnected'?'Connect the Control Hub to run this check.':installed.some(s=>!s.blocked)?'':installed[0]?.blocked;
        const procedures=availableProcedures(),chosen=procedures.find(r=>r.id===optional)||procedures.find(r=>r.ready)||procedures[0];
        next+=`<section><h2>Check wheel directions</h2>
          <p>Use Guided drive if the sensors couldn’t identify a wheel or you need to test the motors on a stand.</p>
          ${button('guided','','Guided drive',unavailable)}</section>
          <section data-hardware-view="manual" data-hardware-diagnostics>
          <h2>Verify a turn by hand</h2>
          <p>Keep the robot flat. Start recording, turn it left about 90° by hand, then select Finish the turn. Torque saves the axis and sign and compares them with Setup.</p>
          ${blocked[id]&&!active?`<p class="hint">${esc(blocked[id])}</p>`:''}
          <div class="button-row">${active?button('finish',id,'Finish the turn',false,true)+button('stop',id,'Stop'):
            button('run',id,'Start recording',unavailable||blocked[id],true)}</div>
          <p role="status" data-hardware-status>${esc(active?.text||(noticeTarget===host.targetKey()?notice:''))}</p>
          ${last?.at?`<p class="hint">Last run ${esc(new Date(last.at).toLocaleString())} · ${esc(last.outcome)}</p>`:''}
          ${last?.lines?.length?`<ul class="fca-results">${last.lines.map(line=>`<li>${esc(line)}</li>`).join('')}</ul>`:''}
          </section>
          ${installed.length?`<section data-hardware-sensors><h2>Measure absolute distance and angle</h2>
            <p>Mark the starting position. Follow each move, then enter the measured angle or distance with its sign. Review the difference before applying changes.</p>
            ${[...new Set(installed.map(s=>s.blocked).filter(Boolean))].map(reason=>`<p class="hint">${esc(reason)}</p>`).join('')}
            ${button('sensors-run','','Check against marks',unavailable||sensorIssue)}</section>`:''}
          <section data-hardware-advanced><h2>Floor measurements and external tuners</h2>
          ${chosen?`<label>Procedure<select data-hardware-procedure${inUse?' disabled':''}>${procedures.map(r=>`<option value="${esc(r.id)}"${r===chosen?' selected':''}>${esc(r.title)}</option>`).join('')}</select></label>
          <p class="hint">${esc(chosen.reason||chosen.detail||'')}</p>${button('optional',chosen.id,'Open procedure',busy||chosen.reason)}`:'<p class="hint">No measured procedures are available for this setup.</p>'}</section>`;
      }
      if(markup===next)return;
      const focus=box.ownerDocument.activeElement;
      const focused=box.contains(focus)?Object.entries(focus.dataset).find(([k])=>k.startsWith('hardware')):null;
      markup=next;box.innerHTML=next;
      if(focused){
        const [key,value]=focused,attr=key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());
        const selector=`[data-${attr}="${CSS.escape(value)}"]`;
        const kept=box.querySelector(selector);
        const fallback=box.querySelector('[data-hardware-stop], [data-hardware-run]:not(:disabled)');
        (kept&&!kept.disabled?kept:fallback)?.focus({preventScroll:true});
      }
    }
    function say(text){
      if(!active)return;
      active.text=(active.progress||'')+text;const status=box.querySelector('[data-hardware-status]');
      if(status)status.textContent=active.text;
    }
    function stop(){
      const op=active;if(!op||op.stopped)return;
      op.stopped=true;
      say('Stopping.');
    }
    // One test on the live robot, its readings saved with how it ended (host.saveResult). stopped(): Stop was pressed;
    // visible(): the page it runs from is still in view. {outcome: completed|missed|failed|aborted, lines, problem}
    async function execute(id,{project,ch,debug,source,key,live,angle=45,goal=6,stopped,visible,finished=()=>false,stop,say,setStop}){
      const moves=powered(id);
      const hardware=auto().dependency(project,'drive'),localizer=id==='odometry-line'?auto().dependency(project,'localizer'):null;
      const sameRobot=()=>host.targetKey()===key&&currentSource()===source&&debug?.running()&&debug.latest()?.manifest===live.manifest;
      const current=()=>!stopped()&&sameRobot()&&visible()&&!box.ownerDocument.hidden&&
        auto().dependency(host.project(),'drive')===hardware&&(!localizer||auto().dependency(host.project(),'localizer')===localizer);
      const meta={hardware,session:key,controller:'Torque Debug',coordinateSource:id==='odometry-line'?'onboard estimate':'Control Hub readings',
        units:{distance:'in',heading:'deg',time:'s',current:'A',wheelPosition:'ticks'},
        ...(id==='relative-turn'?{target:{degrees:[angle,-angle]}}:id==='odometry-line'?{target:{forwardIn:goal}}:{}),
        ...(localizer?{localizerHardware:localizer}:{})};
      try{
        const reference=id==='odometry-line'?host.verifiedDriveReference?.():null;
        const general=id==='relative-turn'||reference?host.verifiedGeneral?.():null;
        const result=await diagnostic(id,{...live,debug,ch,project,reference,general,wheels:wheelSetup(ch,host.reusableChecks?.().directions),roles:ch.encoderRoles||auto().encoderRoles(project),current,sameRobot,
          finished,stop,say,setStop},{angle,goal});
        if(!current())throw Error('Tuning stopped before the readings could be kept.');
        if(id==='imu-still')result.problem=reviewDiagnostic(id,result)?.issue||'';
        const lines=resultLines(id,result);
        const bad=result.motors?.filter(m=>m.status!=='matched')||[];
        const missed=result.agrees===false||result.problem||bad.length||id==='relative-turn'&&(result.turns.length!==2||result.turns.some(t=>!t.settled));
        const outcome=bad.some(motorFault)?'failed':missed?'missed':'completed';
        const blocksDrive=bad.length>0||!!result.problem&&['balance','power','turn-response'].includes(id);
        const problem=result.problem||bad.map(motorLine).join(' ')||(result.agrees===false?lines.at(-1):'');
        await host.saveResult?.(id,{...meta,...result,lines,outcome,blocksDrive,problem},source);
        return {outcome,lines,blocksDrive,problem,readings:result};
      }catch(e){
        const problem=e.message||String(e),outcome=e.aborted||stopped()||!sameRobot()||!current()?'aborted':'failed';
        const lines=[outcome==='aborted'?'Tuning stopped. '+problem:problem],blocksDrive=id==='motor-encoder';
        if(host.project()===project&&host.targetKey()===key)try{await host.saveResult?.(id,{...meta,outcome,problem,lines,blocksDrive},source);}
        catch{/* The error is still visible on this row. */}
        return {outcome,problem,lines,blocksDrive};
      }
      finally{
        if(moves&&sameRobot())try{await debug.send('X');}catch{/* Torque Debug's watchdog stops motion if the link is gone. */}
      }
    }
    async function run(id){
      if(id!=='imu-orientation'||active||host.view?.()!=='manual'||host.blocked?.()||host.handoffActive?.()||host.isVisible?.()===false)return;
      const {project,ch,debug,source,live,blocked}=readiness(),key=host.targetKey();
      if(blocked[id])return;
      const release=host.startUse?.();
      noticeTarget=key;
      if(release===false){notice='Another robot procedure is running. Stop it before starting another check.';paint();return;}
      const driveKey=auto().dependency(project,'drive');
      const valid=()=>host.isVisible?.()!==false&&host.view?.()==='manual'&&!box.ownerDocument.hidden&&host.targetKey()===key&&
        currentSource()===source&&debug?.running()&&debug.latest()?.manifest===live.manifest&&host.project()===project&&auto().dependency(project,'drive')===driveKey;
      const op={id,valid,stopped:false,finished:false,text:'Recording. Turn left, then select Finish the turn.'};
      active=op;notice='';paint();
      const off=debug.onEnd?.(stop),visibility=()=>{if(box.ownerDocument.hidden)stop();};
      box.ownerDocument.addEventListener('visibilitychange',visibility);
      try{
        const r=await execute(id,{project,ch,debug,source,key,live,stopped:()=>op.stopped,visible:valid,finished:()=>op.finished,stop,say});
        notice=op.stopped?'Recording canceled.':r.outcome==='completed'?'':r.problem;
      }finally{
        off?.();box.ownerDocument.removeEventListener('visibilitychange',visibility);
        active=null;markup='';if(typeof release==='function')release();paint();
      }
    }
    function plan(){
      const {source,project,blocked,reference}=readiness();
      const steps=sensors(project,source);
      const devices=steps.filter(s=>s.id.startsWith('device-')),localizer=steps.filter(s=>s.id.startsWith('odo-'));
      const {min,max}=linePlan(project,undefined,reference,reference&&host.verifiedGeneral?.());
      return {devices,localizer,blocked,tests:source==='control-hub'?guidedIds:[],min,max};
    }
    // The chassis runner owns the lease and Stop. Recheck live capability immediately before each diagnostic.
    async function automatic(id,o){
      if(active||!guidedIds.includes(id))return {outcome:'failed',lines:['Another check is running.']};
      const project=host.project(),ch=chassis(),debug=host.debug(),source=currentSource(),key=host.targetKey();
      const live=liveState(project,ch,debug,source),reference=id==='odometry-line'?host.verifiedDriveReference?.():null;
      const blocked=testBlocked(id,live,project,ch,reference);
      if(blocked)return {outcome:powered(id)&&/current limit/.test(blocked)?'aborted':'skipped',problem:blocked,lines:[blocked],blocksDrive:id==='motor-encoder'};
      // The line test's goal: the middle of what a bounded pulse can plan.
      const {min,max}=linePlan(project,undefined,reference,reference&&host.verifiedGeneral?.());
      // The parent sequence also controls any in-flight sampling engine.
      let engine=null;
      return execute(id,{project,ch,debug,source,key,live,angle:o.angle??45,goal:o.goal??Math.round((min+max)*5)/10,stopped:o.stopped,visible:o.visible||(()=>true),
        finished:o.finished,stop:()=>{engine?.();if(powered(id))void debug.send('X');},say:o.say||(()=>{}),setStop:fn=>{engine=fn;o.setStop?.(fn);}});
    }
    box.addEventListener('change',event=>{
      const el=event.target;
      if(active||el.disabled)return;
      if(el.matches('[data-hardware-procedure]')){optional=el.value;paint();}
    });
    box.addEventListener('click',event=>{
      const el=event.target.closest('button'),d=el?.dataset;
      if(!el||el.disabled)return;
      if(d.hardwareResume!==undefined){host.resumeTorque?.();paint();return;}
      if(d.hardwareStop){stop();return;}
      if(d.hardwareFinish&&active?.id===d.hardwareFinish){active.finished=true;return;}
      if(active||host.blocked?.())return;
      if(host.view?.()!=='manual')return;
      if(d.hardwareGuided!==undefined&&!host.handoffActive?.()){host.openGuided?.();return;}
      if(d.hardwareRun){void run(d.hardwareRun);return;}
      if(d.hardwareOptional){
        if(availableProcedures().some(r=>r.id===d.hardwareOptional&&r.ready))host.openProcedure?.(d.hardwareOptional);
        return;
      }
      if(d.hardwareSensorsRun!==undefined&&!host.handoffActive?.()&&currentSource()!=='disconnected'){
        const odometry=sensors(host.project(),currentSource()).filter(s=>s.id.startsWith('odo-')&&!s.blocked).map(s=>s.id);
        if(odometry.length)host.openGeneral?.({checks:[],odometry,tests:[]});
      }
    });
    return {plan,refresh(){if(active&&!active.valid())stop();paint();},stop,busy:()=>!!active,automatic};
  }
  return {catalog,automaticIds,guidedIds,create,availability,hubImuName,association,turnMetrics,poseError,linePlan,diagnostic,positionSource,resultLines,reviewDiagnostic,optionalReadiness};
});
