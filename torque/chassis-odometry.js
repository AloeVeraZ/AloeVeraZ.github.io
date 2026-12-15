(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DeckChassisOdometry=api;})(globalThis,()=>{
  'use strict';
  const C=()=>globalThis.DeckSimConfig||require('./sim-config.js');
  const K=()=>globalThis.DeckChassisCal||require('./sim-chassis-cal.js');
  const W=()=>globalThis.DeckWiring||require('./sim-wiring.js');
  const L=()=>globalThis.DeckLinks||require('./sim-links.js');
  const I=()=>globalThis.DeckImuDriveCal||require('./imu-drive-cal.js');
  const A=()=>globalThis.DeckAutoCalibration||require('./auto-calibration.js');
  const P=()=>globalThis.DeckPedroHardwareCalibration||require('./pedro-hardware-calibration.js');
  const T=()=>globalThis.DeckTune||require('./sim-tune.js');
  const S=()=>globalThis.DeckSensorPlace||require('./sim-sensor-place.js');
  const finite=Number.isFinite, mm=25.4, staleMs=450;
  const round=(x,n=3)=>+x.toFixed(n);
  const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
  const podLoc=loc=>loc==='odometry'||loc==='odometry3';
  const frameTime=f=>f?.t;
  const rad=d=>d*Math.PI/180;
  const wrap=d=>((d+180)%360+360)%360-180;
  const counterName=row=>row?.planned?row.name:row?.via||row?.name;

  function setup(project){
    const ch=K().chassisOf(project,C()),rows=W().state(project).rows;
    const name=(role,fallback)=>rows.find(r=>r.role===role)?.name||fallback;
    const auxPin=['gyro','encoders'].includes(ch.loc)?project.robot?.devices?.pinpoint?.name:null;
    const pin=name('pinpoint',auxPin||ch.pinpoint),solo=ch.pinpointImu||project.robot?.pinpointImu===true||!!auxPin;
    const kind=ch.loc==='fused'||solo?'pinpoint':ch.loc==='optical'?'otos':podLoc(ch.loc)?'imu':null;
    const pods=ch.pods.map(p=>{
      const row=rows.find(r=>r.role==='pod'&&r.key===`robot.${p.key}`);
      return {...p,name:counterName(row)||p.name};
    });
    const imu=name('imu',ch.imu),otos=name('otos',ch.otos);
    const xy=kind==='pinpoint'?!solo:kind==='otos'||pods.length>0;
    const hubScale=ch.odo.imu.scale*(ch.imuSign??(ch.odo.imu.reversed?-1:1));
    return {...ch,kind,name:kind==='pinpoint'?pin:kind==='otos'?otos:imu,xy,pods,pinpoint:pin,otos,imu,
      up:L().setupUp(ch.mount),hubScale,title:kind==='pinpoint'?'goBILDA Pinpoint':kind==='otos'?'SparkFun OTOS':'Tracking wheels and hub IMU'};
  }

  function dependency(project,ch=setup(project)){
    const imuRow=W().state(project).rows.find(r=>r.role==='imu');
    const mount=ch.kind==='imu'?[ch.mount,imuRow?.hub,imuRow?.bus,project.robot?.sensorPlace?.imu]:null;
    return T().hash([A().dependency(project,'localizer'),ch.kind,ch.name,ch.xy,mount]);
  }

  function health(ch,manifest,frame,values,travel){
    const index=manifest?.i2c?.findIndex(d=>d.n===ch.name&&d.k===ch.kind);
    const key=q=>`i:${ch.name}:${q}`,age=values[key('age')],status=frame?.i?.[index]?.v?.status;
    if(!(index>=0))return `${ch.title} “${ch.name}” not found. Check its name, driver and I²C bus in Setup → Configure, then check the cable.`;
    if(frame?.i?.[index]?.v?.error||frame?.i?.[index]?.age>staleMs||frame?.on?.[index]===0||frame?.on?.[index]===-1||finite(age)&&age>staleMs)
      return `No fresh readings from ${ch.title} “${ch.name}”. Check its wiring and power, then look for a hardware fault in Setup → Debug.`;
    if(ch.kind==='pinpoint'&&(typeof status!=='string'||!status))return 'Pinpoint did not report its status. Check the driver and connection in Setup → Debug.';
    if(ch.kind==='pinpoint'&&status.toUpperCase()!=='READY'){
      const usableHeading=/^FAULT_(NO_PODS_DETECTED|X_POD_NOT_DETECTED|Y_POD_NOT_DETECTED)$/.test(status);
      if(travel||!usableHeading)return `Pinpoint reports ${status}. Check the configured pods and wait for the sensor to be ready.`;
    }
    const headingKey=ch.kind==='imu'?(ch.up.axis==='Z'?'yaw':'w'+ch.up.axis.toLowerCase()):'h';
    if(!finite(values[key(headingKey)]))return `No heading reading from ${ch.title} “${ch.name}”. Check the I²C wiring and sensor in Setup → Debug.`;
    if(!travel)return '';
    if(podLoc(ch.loc)){
      if(ch.pods.length!==(ch.loc==='odometry3'?3:2)||new Set(ch.pods.map(p=>p.name)).size!==ch.pods.length)
        return 'Assign each tracking wheel to a different encoder port in Setup.';
      const missing=ch.pods.find(p=>!manifest.motors?.includes(p.name)||!finite(values[`m:${p.name}:pos`]));
      if(missing)return `The configured tracking wheel on ${missing.name} has no live counter. Check its encoder port.`;
    }else if(!(ch.kind==='pinpoint'?['x','y','ex','ey']:['x','y']).every(q=>finite(values[key(q)]))){
      return `${ch.title} has no complete position reading. Check the sensor and its configured tracking wheels.`;
    }
    return '';
  }

  const baseIds=['odo-heading','odo-travel'];
  const deviceKinds={imu:'IMU',webcam:'Webcam',octoquad:'OctoQuad',pinpoint:'Pinpoint',otos:'OTOS',limelight:'Limelight'};
  const boardKinds={externalImu:'imu',navx:'imu',webcam:'webcam',octoquad:'octoquad',limelight:'limelight'};
  const isStepId=id=>baseIds.includes(id)||typeof id==='string'&&Object.keys(deviceKinds).some(k=>id.startsWith(`device-${k}:`)&&id.length>k.length+8);
  const isInternal=tag=>['ControlHubImuBHI260AP','LynxEmbeddedIMU'].includes(tag);
  const matchesBoard=(board,device)=>board==='navx'?device.tag==='KauaiLabsNavxMicro':board==='externalImu'?device.tag!=='KauaiLabsNavxMicro':true;

  function installed(project,ch=setup(project),manifest){
    const {robot,calibration}=project,hub=calibration?.hub,used=new Set();
    const sensorPlace=robot?.sensorPlace?.imu?.kind,external=['externalImu','navx'].includes(sensorPlace);
    const readout=new Map((hub?.readout||[]).filter(d=>d.name).map(d=>[d.name,d])),active=hub?.config?.devices;
    const config=Array.isArray(active)?new Map(active.filter(d=>d.name).map(d=>[d.name,{...readout.get(d.name),...d}])):readout;
    const internal=d=>isInternal(d.tag)||d.kind==='imu'&&!d.tag&&(d.bus===0||!external&&d.name===ch.imu||
      manifest?.i2c?.some(m=>m.n===d.name&&m.k==='imu'&&m.b===0));
    const configured=new Set([...config.values()].filter(d=>!internal(d)).map(d=>d.kind));
    for(const d of manifest?.i2c||[]){
      if(config.has(d.n)||configured.has(d.k))continue;
      if(['pinpoint','otos','octoquad'].includes(d.k)||d.k==='imu'&&(d.b>0||d.b===undefined&&(d.n!==ch.imu||external)))
        config.set(d.n,{name:d.n,kind:d.k,tag:d.tag,module:finite(d.h)?{address:d.h}:null,bus:d.b});
    }
    if(!configured.has('webcam'))for(const name of manifest?.cameras||[])if(!config.has(name))config.set(name,{name,kind:'webcam'});
    const candidates=[...config.values()].filter(d=>Object.hasOwn(deviceKinds,d.kind)&&!internal(d)&&
      !(d.name===ch.name&&d.kind===ch.kind&&d.kind!=='imu'));
    const boards=S().boardIds(robot).map(id=>({id,type:S().boardKind(id)})).filter(b=>boardKinds[b.type]);
    const rows=boards.map(({id,type})=>{
      const kind=boardKinds[type],same=candidates.filter(c=>c.kind===kind&&matchesBoard(type,c));
      const explicit=same.find(c=>c.name===id);
      const unmatched=same.filter(c=>!boards.some(b=>b.id===c.name));
      const remaining=boards.filter(b=>b.type===type&&!same.some(c=>c.name===b.id));
      const d=explicit||(remaining.length===1&&unmatched.length===1?unmatched[0]:null);
      if(d)used.add(d.name);
      return {id:`device-${kind}:${id}`,kind,name:d?.name||null,deviceTitle:S().boardTitle(robot,id),device:d||null};
    });
    const named=new Set((active||[]).map(d=>d.name));
    const seen=new Set([...(manifest?.i2c||[]).map(d=>d.n),...(manifest?.cameras||[])]);
    for(const d of candidates)if((named.has(d.name)||seen.has(d.name)&&(readout.has(d.name)||['pinpoint','otos'].includes(d.kind)))&&!used.has(d.name)&&!boards.some(b=>boardKinds[b.type]===d.kind&&matchesBoard(b.type,d)))
      rows.push({id:`device-${d.kind}:${d.name}`,kind:d.kind,name:d.name,deviceTitle:d.name,device:d,
        unmatched:['pinpoint','otos'].includes(d.kind)&&robot?.devices?.[d.kind]?.name!==d.name});
    return rows.map(row=>({...row,hardware:T().hash([row.id,row.name,row.device?.tag,row.device?.serial,row.device?.module,
      row.device?.hub,row.device?.bus,row.device?.port])}));
  }

  function deviceReading(row,manifest,frame){
    const actualKind=row.kind==='imu'&&row.device?.tag==='KauaiLabsNavxMicro'?['imu','other']:[row.kind];
    const index=manifest?.i2c?.findIndex(d=>d.n===row.name&&actualKind.includes(d.k));
    if(!(index>=0)||[0,-1].includes(frame?.on?.[index]))return null;
    const d=manifest.i2c[index],{age,v,at}=frame?.i?.[index]||{};
    if(finite(row.device?.module?.address)&&finite(d.h)&&row.device.module.address!==d.h||
      finite(row.device?.bus)&&finite(d.b)&&row.device.bus!==d.b||!finite(age)||age<0||age>staleMs||!v||v.error)return null;
    const fields=row.kind==='imu'?['yaw','pitch','roll','wx','wy','wz']:row.kind==='octoquad'?
      Array.from({length:8},(_,i)=>`e${i}`):row.kind==='pinpoint'?['h']:['x','y','h'];
    if(!fields.every(k=>finite(v[k]))||row.kind==='octoquad'&&!(typeof v.firmware==='string'&&/^([1-9]\d*)\.\d+/.test(v.firmware)))return null;
    return {v,t:finite(at)?at:frame.t-age,exact:finite(at)};
  }

  function deviceStep(row,live){
    const {source,manifest,frame,limelightAvailable}=live,preview=source==='simulation';
    const title={imu:'Stationary IMU readings',webcam:'Camera frame rate',limelight:'Camera pipeline status',octoquad:'Encoder interface readings',pinpoint:'Pinpoint sensor status',otos:'OTOS sensor readings'}[row.kind];
    const detail={imu:'Watch all three angular axes while the chassis is still.',webcam:'Read the frame rate for this webcam from Torque Debug.',
      limelight:'Read the pipeline status from the installed Limelight.',octoquad:'Read the firmware and eight channels. Pod direction and scale need the matching OctoQuad tuner.',
      pinpoint:'Read heading and the sensor’s pod status.',otos:'Read the optical sensor’s position and heading.'}[row.kind];
    let blocked='';
    if(!preview){
      if(row.unmatched)blocked=`${deviceKinds[row.kind]} “${row.name}” is listed on the hub but does not match Setup. Check the position sensor name and I²C bus in Setup → Configure.`;
      else if(!row.name)blocked=`Match ${row.deviceTitle} to one device in Setup → Configure. Check its wiring if it is missing.`;
      else if(!manifest||!frame)blocked='Start Torque Debug to read this sensor.';
      else if(row.kind==='webcam'&&!manifest.cameras?.includes(row.name))blocked=`Torque Debug did not find ${row.name}. Check its USB cable and active configuration.`;
      else if(row.kind==='limelight'&&!limelightAvailable)blocked='Use USB and scan for one Limelight on the selected Control Hub.';
      else if(!['webcam','limelight'].includes(row.kind)&&!deviceReading(row,manifest,frame))blocked=row.kind==='octoquad'?
        'No fresh OctoQuad readings. Check the cable, SDK driver and matching firmware, then restart Torque Debug.':
        `No fresh readings from ${row.name}. Check the driver and port in Setup → Configure, then check wiring and hardware.`;
    }
    return {...row,title,detail,blocked,requiresSetup:!preview&&!row.name};
  }

  function steps(project,{manifest,frame,values={},source,limelightAvailable}={}){
    if(project?.controller!=='ftc')return [];
    const ch=setup(project);
    const device=project.calibration?.hub?.config?.devices?.find(d=>d.name===ch.name);
    const actual=manifest?.i2c?.find(d=>d.n===ch.name);
    const conflict=actual&&device&&(device.kind&&device.kind!==ch.kind||finite(device.bus)&&finite(actual.b)&&device.bus!==actual.b||
      finite(device.module?.address)&&finite(actual.h)&&device.module.address!==actual.h);
    const blocked=travel=>conflict?`${ch.title} “${ch.name}” does not match the hub or I²C bus in Setup → Configure. Check its wiring.`:!manifest||!frame?source==='simulation'?'':'Start Torque Debug to check the configured odometry.':health(ch,manifest,frame,values,travel);
    const label={kind:ch.kind,name:ch.name,deviceTitle:ch.title};
    const localizer=ch.kind?[{...label,id:'odo-heading',title:'Odometry heading',detail:`Watch ${ch.title} at rest and check a marked turn.`,blocked:blocked(false)},
      ...(ch.xy?[{...label,id:'odo-travel',title:'Odometry travel',detail:`Compare ${ch.title} with forward and sideways floor marks.`,blocked:blocked(true)}]:[])]:[];
    return [...installed(project,ch,manifest).map(row=>deviceStep(row,{source,manifest,frame,limelightAvailable})),...localizer];
  }

  function observer(ch,travel){
    const absolute=ch.kind!=='imu',tr=travel?K().tracker(absolute?ch:{...ch,imuLive:1,odo:{...ch.odo,imu:{scale:1}}}):null;
    const readHeading=I().yawReader(absolute?'pinpoint':'hub',ch.name,absolute?undefined:ch.up);
    const readHub=ch.kind==='pinpoint'?I().yawReader('hub',ch.imu,ch.up):null;
    const countKeys=ch.kind==='pinpoint'?{x:`i:${ch.name}:ex`,y:`i:${ch.name}:ey`}:
      Object.fromEntries(ch.pods.map(p=>[p.key,`m:${p.name}:pos`]));
    let origin=null,hubContinuous=true;
    return (v,t)=>{
      const h=readHeading(v,t/1000)*(absolute?1:ch.hubScale);
      const parsed=absolute?v:{...v,[`i:${ch.imu}:yaw`]:h};
      if(tr&&!tr.zeroed&&!tr.zero(parsed))return null;
      const pose=tr?tr.update(parsed):null;
      if(tr&&!pose)return null;
      const counts=Object.fromEntries(Object.entries(countKeys).map(([k,key])=>[k,v[key]]));
      origin??=counts;
      const hubAge=v[`i:${ch.imu}:age`];
      const hubYaw=readHub&&(!finite(hubAge)||hubAge<=staleMs)?readHub(v,t/1000):null;
      if(!finite(hubYaw))hubContinuous=false;
      return {...pose,h,...(hubContinuous?{hubYaw}:{}),
        counts:Object.fromEntries(Object.entries(origin).filter(([,x])=>finite(x)).map(([k,x])=>[k,counts[k]-x]))};
    };
  }

  // Observe the existing IMU turns and four translations. This reader never sends commands.
  function automatic(project,debug,reference){
    const ch=setup(project),configuration=dependency(project,ch),checks=[];
    const slots=['frontLeft','frontRight','backLeft','backRight'];
    const initial=debug.latest()?.manifest;
    const index=initial?.i2c?.findIndex(d=>d.n===ch.name&&d.k===ch.kind);
    let problem='';
    function observe(id){
      if(problem)return;
      const turn=id==='cw'||id==='ccw',strafe=id==='left'||id==='right';
      if(turn?ch.kind==='imu':!ch.xy)return;
      const axis=turn?'heading':strafe?'strafe':'forward',direction=['cw','reverse','right'].includes(id)?-1:1;
      const read=observer(ch,!turn);
      let pose,last,first,deviceAt;
      function sample(frame,values){
        if(problem)return;
        const t=frame?.t;
        if(!finite(t)||t<last||t-last>staleMs){problem='Odometry readings stopped updating. Check the connection in Setup → Debug.';return;}
        if(t===last)return;
        problem=health(ch,initial,frame,values,!turn);
        if(problem)return;
        // Debug can repeat an I²C sample over several new frames. Require an actual sensor update.
        // The I²C stamp is a wall clock. Frame time is elapsed since Debug started.
        const device=frame.i?.[index],stamp=device?.at??(finite(device?.age)?t-device.age:t);
        if(!finite(stamp)||stamp<deviceAt){problem=ch.title+' readings are stale. Check Setup → Debug.';return;}
        deviceAt=stamp;first??=stamp;last=t;pose=read(values,t);
        if(!pose||!finite(pose.h))problem=ch.title+' did not return a usable pose. Check the sensor and its wiring.';
      }
      sample(debug.latest()?.frame,debug.values());
      const off=debug.listen(sample);
      return (pulse,names)=>{
        off();
        if(problem||!pulse)return;
        sample(debug.latest()?.frame,debug.values());
        if(problem)return;
        if(deviceAt===first){problem=ch.title+' did not update during the move. Check the cable and I²C bus.';return;}
        const observed=turn?pose.h:strafe?pose.y:pose.x,cross=strafe?pose.x:pose.y;
        const magnitudeOK=turn&&Math.abs(Math.abs(observed)-Math.abs(pulse.dYaw))<=Math.max(5,Math.abs(pulse.dYaw)*.08);
        const keys=turn||ch.kind==='otos'?[]:ch.kind==='pinpoint'?[strafe?'y':'x']:
          ch.pods.filter(p=>(p.key==='perp')===strafe).map(p=>p.key);
        const quiet=keys.find(k=>!finite(pose.counts[k])||Math.abs(pose.counts[k])<6);
        const straight=!turn&&Math.abs(pose.h)<=5&&Math.abs(cross)<=Math.max(1,Math.abs(observed)*.12);
        const agrees=turn?observed*direction>0&&magnitudeOK:
          straight&&!quiet&&observed*direction>0&&Math.abs(observed)>Math.abs(cross);
        const unit=turn?'degrees':'inches';
        const detail=quiet?ch.title+' '+quiet+' pod did not count. Check the pod cable and wheel contact.':
          !agrees?ch.title+' disagreed during the '+id+' move. Check mounting, pod direction and wiring.':
          ch.title+' · '+id+' measured '+round(observed,2)+' '+unit+'.';
        const row={id:turn?'odo-heading':'odo-travel',axis,direction,grade:agrees?'observed':'mismatch',
          automatic:true,observed:round(observed),unit,counts:pose.counts,agrees,straight,detail};
        if(turn)row.magnitudeOK=magnitudeOK;
        // Only independently calibrated drive counters can supply a distance reference.
        if(!turn&&agrees&&Array.isArray(pulse.e1)&&Array.isArray(pulse.e0)){
          const ticks=names.map((_,i)=>Math.abs(pulse.e1[i]-pulse.e0[i]));
          if(ticks.length===4&&ticks.every(n=>n>=I().LIMITS.encTicks&&Math.abs(n/avg(ticks)-1)<=.1))
            row.driveTicks=round(avg(ticks));
        }
        if(!turn&&reference&&agrees&&row.driveTicks){
          const ticks=slots.map((slot,i)=>{
            const m=reference.motors[slot],j=names.indexOf(m.name);
            return (pulse.e1[j]-pulse.e0[j])*m.sign*(strafe?[-1,1,1,-1][i]:1);
          });
          const distance=avg(ticks)*reference[axis+'InchesPerTick'];
          if(validReference(axis,distance,direction)&&ticks.every(n=>Math.abs(n/avg(ticks)-1)<=.1))
            row.reference=round(distance);
        }
        checks.push(row);
      };
    }
    function result(flipped=false){
      // The core run only resolves a reversed hub after the turn pair.
      if(flipped)for(const c of checks)if(c.axis==='heading'){
        c.direction*=-1;
        c.agrees=c.observed*c.direction>0&&c.magnitudeOK;
        c.grade=c.agrees?'observed':'mismatch';
        c.detail=c.agrees?ch.title+' measured '+c.observed+' degrees.':ch.title+' disagreed with the corrected turn. Check its mounting.';
      }
      const live={...debug.latest(),values:debug.values(),source:'control-hub'};
      const blocked=steps(project,live).find(s=>s.id.startsWith('odo-')&&s.blocked);
      const changed=live.manifest!==initial||configuration!==dependency(project);
      const complete=['heading','forward','strafe'].every(axis=>
        (axis==='heading'?ch.kind==='imu':!ch.xy)||[1,-1].every(d=>checks.some(c=>c.axis===axis&&c.direction===d)));
      const issue=changed?'The sensor setup changed. Run Chassis tuning again.':blocked?.blocked||problem||
        checks.find(c=>!c.agrees)?.detail||(!complete?'Run Chassis tuning to record both directions on each axis.':'');
      const candidate=!issue&&!P().measured(project).localizer&&checks.filter(c=>finite(c.reference)).length===4?proposal(ch,checks):null;
      // Reciprocal travel estimates model wheel slip in simulation only. Never use them to calibrate their own sensor.
      const tracking={hardware:A().dependency(project,'localizer')};
      if(!issue&&ch.xy)for(const axis of ['forward','strafe']){
        const ratios=checks.filter(c=>c.axis===axis&&c.driveTicks>0).map(c=>Math.abs(c.observed)/c.driveTicks);
        const scale=repeat(ratios);
        if(scale)tracking[axis]=scale;
      }
      return {ok:!issue,source:'control-hub',configuration,checks,candidate,tracking,
        text:issue||ch.title+' responded in both directions.'+(ch.xy&&!candidate?' Absolute scale was kept.':'')};
    }
    return {observe,result};
  }

  function demoAdapter(ctx,ch){
    const {demo,debug}=ctx,manifest={i2c:[{n:ch.name,k:ch.kind}],motors:ch.pods.map(p=>p.name)};
    const counts=Object.fromEntries(ch.pods.map(p=>[p.name,0]));
    let before=demo.pose(),stamp=performance.now(),values,ex=0,ey=0;
    const i=q=>`i:${ch.name}:${q}`;
    function sample(t){
      const p=demo.pose(),angle=rad(before.heading),dx=p.x-before.x,dy=p.y-before.y;
      const forward=dx*Math.cos(angle)+dy*Math.sin(angle),left=dy*Math.cos(angle)-dx*Math.sin(angle);
      const turn=wrap(p.heading-before.heading),dt=(t-stamp)/1000;
      for(const pod of ch.pods){
        const inches=pod.key==='perp'?left+pod.x*rad(turn):forward-pod.y*rad(turn);
        counts[pod.name]+=inches*ch.podTicksPerIn;
      }
      const d=ch.kind==='pinpoint'?mm:1,nominal=C().POD_TYPES[ch.odo.pinpoint.pods].ticksPerMm;
      ex+=(forward-ch.odo.pinpoint.xOffset*rad(turn))*mm*nominal;
      ey+=(left+ch.odo.pinpoint.yOffset*rad(turn))*mm*nominal;
      const wx=ch.up.axis==='X'?ch.up.sign*turn/(dt||1):0,wy=ch.up.axis==='Y'?ch.up.sign*turn/(dt||1):0;
      values={[i('x')]:p.x*d,[i('y')]:p.y*d,[i('h')]:p.heading,
        [i('ex')]:Math.round(ex),[i('ey')]:Math.round(ey),[i('yaw')]:p.heading*ch.up.sign,[i('wx')]:wx,[i('wy')]:wy,
        ...Object.fromEntries(Object.entries(counts).map(([n,x])=>[`m:${n}:pos`,Math.round(x)]))};
      stamp=t;before=p;
    }
    sample(stamp);
    const frame=()=>({t:stamp,i:[{v:{status:'READY'}}]});
    return {...ctx,debug:{latest:()=>({manifest,frame:frame()}),values:()=>values,listen(fn){
      return debug.listen(f=>{sample(f.t);fn(frame(),values);});
    }},async simulate({axis,direction,guard}){
      if(!guard())return null;
      const p=demo.pose(),n=axis==='heading'?90:12,angle=rad(p.heading+(axis==='strafe'?90:0));
      demo.place(axis==='heading'?{...p,heading:wrap(p.heading+direction*n)}:
        {...p,x:p.x+Math.cos(angle)*direction*n,y:p.y+Math.sin(angle)*direction*n});
      await ctx.clock.wait(100);
      return direction*n;
    }};
  }

  async function capture(ctx,ch,travel,perform){
    const {debug}=ctx,{manifest,frame}=debug.latest();
    const data=debug.values(),read=observer(ch,travel);
    const now=()=>Date.now();
    let t=frameTime(frame), seen=now(), fresh=false, failure=health(ch,manifest,frame,data,travel);
    let p=finite(t)&&!failure?read(data,t):null,low=0,high=0;
    if(!p)throw Error(failure||'No valid odometry sample. Restart Torque Debug and try again.');
    let failed;
    const fault=new Promise(resolve=>{failed=resolve;});
    function fail(text){
      if(failure)return;
      failure=text;
      ctx.stop?.();
      failed(null);
    }
    const active=()=>ctx.current?.()!==false;
    const guard=()=>{
      if(!active())fail('Odometry check stopped.');
      if(now()-seen>staleMs)fail('Odometry telemetry stopped updating. Repeat the check with Torque Debug running.');
      return !failure;
    };
    const off=debug.listen((f,v)=>{
      const stamp=frameTime(f);
      if(!finite(stamp)||stamp<t||stamp-t>staleMs){fail('Odometry telemetry restarted or has a gap. Repeat the check.');return;}
      if(stamp===t||failure)return;
      const latest=debug.latest();
      const problem=health(ch,latest.manifest,f,v,travel);
      if(problem){fail(problem);return;}
      const next=read(v,stamp);
      if(!next){fail('The odometry sample could not be read.');return;}
      t=stamp;seen=now();fresh=true;p=next;low=Math.min(low,p.h);high=Math.max(high,p.h);
    });
    const timer=setInterval(guard,100);
    try{
      const reference=await Promise.race([perform(guard),fault]);
      if(!guard()||!active())throw Error(failure||'Odometry check stopped.');
      if(reference===null||reference==='stop'||reference===false)throw Error('Odometry check stopped.');
      if(!fresh)throw Error('No new odometry samples arrived during the check.');
      return {reference,pose:p,stillRange:high-low};
    }finally{
      clearInterval(timer);off?.();
    }
  }

  const titleOf=(axis,sign)=>axis==='heading'?'Turn left about the center':axis==='forward'?
    (sign>0?'Push the robot straight forward':'Pull the robot straight back'):
    (sign>0?'Slide the robot straight left':'Slide the robot straight right');
  const validReference=(axis,value,sign)=>finite(value)&&Math.sign(value)===sign&&
    (axis==='heading'?Math.abs(value)>=30&&Math.abs(value)<=1080:Math.abs(value)>=6&&Math.abs(value)<=144);

  function moveCheck(ch,id,axis,direction,run,source){
    const {reference,pose}=run,heading=axis==='heading',observed=heading?pose.h:axis==='forward'?pose.x:pose.y;
    if(!validReference(axis,reference,direction)||!finite(observed))
      throw Error(heading?'Enter the marked angle turned.':'Measure at least 6 inches between the marks and enter that distance.');
    const cross=heading?null:axis==='forward'?pose.y:pose.x;
    const straight=heading||Math.abs(pose.h)<=5&&Math.abs(cross)<=Math.max(1,Math.abs(reference)*.12);
    const channels=heading||ch.kind==='otos'?[]:ch.kind==='pinpoint'?
      [{key:axis==='forward'?'x':'y',name:`Pinpoint ${axis==='forward'?'X':'Y'} pod`}]:
      ch.pods.filter(p=>axis==='strafe'?p.key==='perp':p.key!=='perp').map(p=>({key:p.key,name:p.name}));
    const quiet=channels.filter(p=>!finite(pose.counts[p.key])||Math.abs(pose.counts[p.key])<6);
    const agrees=!quiet.length&&straight&&Math.sign(observed)===direction&&Math.abs(observed-reference)<=Math.max(heading?5:1,Math.abs(reference)*.08);
    return {id,axis,direction,grade:source==='simulation'?'simulated':agrees?'verified':'mismatch',agrees,straight,
      observed:round(observed),reference:round(reference),unit:heading?'degrees':'inches',counts:pose.counts,
      ...(heading?{}:{cross:round(cross),heading:round(pose.h)}),
      ...(heading&&finite(pose.hubYaw)?{hubYaw:round(pose.hubYaw),detail:`The hub IMU read ${round(pose.hubYaw,1)} degrees during the same turn.`}:
        quiet.length?{detail:`${quiet.map(p=>p.name).join(' and ')} did not count during the marked move. Check the pod and cable.`}:{})};
  }

  function repeat(values){
    if(values.length!==2||values[0]*values[1]<=0)return null;
    const mean=avg(values);
    return values.every(x=>Math.abs(x/mean-1)<=.04)?mean:null;
  }

  function proposal(ch,checks){
    const travel=checks.filter(c=>c.id==='odo-travel');
    if(travel.length!==4||!travel.every(c=>c.straight))return null;
    const ratios=(axis,key)=>repeat(travel.filter(c=>c.axis===axis).map(c=>c.counts[key]/c.reference));
    if(ch.kind==='pinpoint'){
      if(!travel.every(c=>Math.sign(c.observed)===c.direction))return null;
      const x=ratios('forward','x'),y=ratios('strafe','y');
      if(!x||!y||Math.abs(Math.abs(x/y)-1)>.06)return null;
      const ticksPerMm=round(avg([Math.abs(x),Math.abs(y)])/mm,5);
      const current=ch.odo.pinpoint.ticksPerMm??C().POD_TYPES[ch.odo.pinpoint.pods].ticksPerMm;
      if(ticksPerMm/current<.5||ticksPerMm/current>2||Math.abs(ticksPerMm/current-1)<.015)return null;
      return {kind:'pinpoint',settings:{ticksPerMm},text:`Use ${ticksPerMm} ticks/mm for the Pinpoint. Both pods agreed in both directions.`};
    }
    if(ch.kind!=='imu')return null;
    const settings={};
    for(const p of ch.pods){
      const axis=p.key==='perp'?'strafe':'forward',rate=ratios(axis,p.key);
      if(!rate)return null;
      const scale=round(ch.podTicksPerIn/Math.abs(rate),5),reversed=rate<0;
      if(scale<.8||scale>1.25)return null;
      if(reversed!==p.reversed||Math.abs(scale/(p.scale||1)-1)>=.015)settings[p.key]={reversed,scale};
    }
    return Object.keys(settings).length?{kind:'pods',settings,text:'Use the measured scale and direction of each tracking wheel.'}:null;
  }

  // A device can fail while Torque Debug continues to report the rest of the robot.
  const deviceFault=text=>Object.assign(Error(text),{deviceFault:true});
  async function watchFrames(ctx,ms,read,start=()=>true){
    const {debug}=ctx,initial=debug.latest(),manifest=initial.manifest;
    let stamp=initial.frame?.t,seen=Date.now(),off,timer;
    if(!manifest||!finite(stamp))throw Error('Torque Debug has no live readings.');
    try{
      return await new Promise((resolve,reject)=>{
        const finish=(error,data)=>error?reject(error instanceof Error?error:Error(error)):resolve(data);
        off=debug.listen(frame=>{
          if(!ctx.current()||debug.latest().manifest!==manifest)return finish('The Torque Debug session changed.');
          if(!finite(frame?.t)||frame.t<stamp||frame.t-stamp>staleMs)return finish('Torque Debug telemetry restarted or has a gap.');
          if(frame.t===stamp)return;
          stamp=frame.t;seen=Date.now();
          try{const result=read(frame,manifest);if(result)finish(null,result);}catch(e){finish(e);}
        });
        const by=Date.now()+ms;
        timer=setInterval(()=>{
          if(!ctx.current())finish('Calibration stopped.');
          else if(Date.now()-seen>staleMs)finish('Torque Debug telemetry stopped updating.');
          else if(Date.now()>=by)finish(deviceFault('The device did not provide usable new readings in time. Check its connection in Setup → Debug.'));
        },50);
        Promise.resolve().then(start).then(ok=>{if(ok===false)finish('Torque Debug could not start the device check.');},e=>finish(e.message));
      });
    }finally{clearInterval(timer);off?.();}
  }

  async function checkDevice(row,ctx){
    const {debug,source}=ctx,kind=row.kind;
    const result=(grade,detail,more={})=>({id:row.id,kind,name:row.name,deviceTitle:row.deviceTitle,hardware:row.hardware,
      grade,agrees:grade==='observed',detail,...more});
    if(source==='simulation')return result('preview','This demo previews the check. Run it on the Control Hub to read the installed device.');
    const ready=deviceStep(row,{...debug.latest(),source,limelightAvailable:typeof ctx.limelight==='function'});
    if(ready.blocked)throw deviceFault(ready.blocked);
    ctx.say?.(`Checking ${row.deviceTitle}. ${kind==='imu'?'Keep the robot still.':''}`.trim());
    if(kind==='limelight'){
      let timeout;
      try{
        const status=await Promise.race([ctx.limelight(row,{current:ctx.current}),new Promise(resolve=>{timeout=setTimeout(()=>resolve(null),3000);})]);
        if(!ctx.current())throw Error('Calibration stopped.');
        const fps=Number(status?.fps);
        if(!(fps>0&&finite(fps)))throw deviceFault('The Limelight did not report a running camera pipeline. Check the camera pipeline before retrying.');
        return result('observed',`Limelight reported ${round(fps,1)} frames per second. Run its camera procedure to measure calibration.`,{observed:round(fps,1),unit:'frames/s'});
      }finally{clearTimeout(timeout);}
    }
    if(kind==='webcam'){
      const {manifest,frame}=debug.latest(),previous=frame.cam?.open||manifest.cameras[0],switching=previous!==row.name;
      const select=name=>debug.send(`W\t${name}`);
      if(!row.name||/[\r\n\t]/.test(row.name)||switching&&(/[\r\n\t]/.test(previous)||!debug.send))throw Error('Open this camera in Onboard camera first.');
      let first=null,last=null,requested=false;
      try{
        const fps=await watchFrames(ctx,5000,f=>{
          const cam=f.cam;
          if(cam?.open!==row.name)return;
          if(cam.state==='ERROR')throw deviceFault(cam.error||`${row.name} could not start streaming. Check the webcam in Onboard camera.`);
          if(cam.state!=='STREAMING'||!(cam.fps>0)||!finite(cam.fps)){first=null;last=null;return;}
          const t=finite(cam.t)?cam.t:f.t;
          if(last===t)return;
          last=t;first??=t;
          if(t-first>=350)return cam.fps;
        },()=>{
          if(!switching)return true;
          if(!ctx.current())return false;
          requested=true;
          return select(row.name);
        });
        return result('observed',`${row.name} streamed at ${round(fps,1)} frames per second on the hub. Lens and robot pose still need a camera calibration.`,{observed:round(fps,1),unit:'frames/s'});
      }finally{
        if(requested&&debug.latest().manifest===manifest&&debug.running?.()!==false&&await select(previous)===false&&ctx.current())
          throw Error('Torque could not restore the original webcam. Select it again in Onboard camera.');
      }
    }
    const initial=debug.latest(),starting=deviceReading(row,initial.manifest,initial.frame);
    let time=starting.t,first=null;
    const readings=[];
    const sensor=await watchFrames(ctx,2200,(frame,manifest)=>{
      const next=deviceReading(row,manifest,frame);
      if(!next||!finite(next.t)||next.t<=time+(next.exact?0:12))return;
      time=next.t;first??=time;readings.push(next.v);
      if(readings.length>=3&&time-first>=(kind==='imu'?650:100))return next.v;
    });
    if(kind==='imu'){
      const span=Math.max(...['yaw','pitch','roll'].map(k=>{
        const angles=readings.map(r=>wrap(r[k]-readings[0][k]));return Math.max(...angles)-Math.min(...angles);
      }));
      const topRate=Math.max(...readings.map(r=>Math.hypot(r.wx,r.wy,r.wz)));
      const detail=`${row.name} varied by ${round(span,2)}° at rest. Peak rotation rate was ${round(topRate,2)}°/s. A marked turn is needed to confirm its mounting and sign.`;
      return result(span<=1.5&&topRate<=5?'observed':'mismatch',detail,{observed:round(span),unit:'degrees',peakRate:round(topRate),samples:readings.length});
    }
    if(kind==='octoquad'){
      const counts=Array.from({length:8},(_,i)=>sensor[`e${i}`]);
      const guidance=sensor.firmware.startsWith('3.')?'Use the matching MK2 driver and Quickstart OctoQuadTuner to check pod roles and scale.':
        'Match the driver to this firmware. MK2 localizer tuning needs firmware 3.x and the matching Quickstart OctoQuadTuner.';
      return result('observed',`Firmware ${sensor.firmware} returned eight channel readings. ${guidance}`,{firmware:sensor.firmware,counts,samples:readings.length});
    }
    const status=sensor.status;
    if(kind==='pinpoint'&&status!=='READY')return result('mismatch',`Pinpoint reported ${status||'no pod status'}. Check the configured pods for travel.`,{observed:round(sensor.h),unit:'degrees',status});
    return result('observed',`${row.name} reported ${round(sensor.h,1)}° of heading. Travel and heading accuracy still need measured marks.`,
      {observed:round(sensor.h),unit:'degrees',status});
  }

  async function runSelected(ids,ctx){
    const {project,source,ask}=ctx;
    const ch=setup(project),configuration=dependency(project,ch),checks=[];
    const result=(ok,text,more)=>({ok,text,source,checks:ok?checks:[],configuration,...more});
    if(!ids.length)return result(true,'');
    const localizer=ids.some(id=>baseIds.includes(id)),manifest=source==='control-hub'?ctx.debug?.latest?.()?.manifest:null;
    const devices=installed(project,ch,manifest),selectedDevices=devices.filter(row=>ids.includes(row.id));
    if(!['control-hub','simulation'].includes(source)||localizer&&(!ch.kind||typeof ask!=='function')||
      ids.some(id=>id==='odo-travel'?!ch.xy:!baseIds.includes(id)&&!selectedDevices.some(row=>row.id===id)))
      return result(false,'A selected sensor check is unavailable with the current setup.');
    const current=()=>ctx.current?.()!==false&&(!localizer||configuration===dependency(project))&&
      (!selectedDevices.length||manifest===(source==='control-hub'?ctx.debug?.latest?.()?.manifest:null)&&
        selectedDevices.every(row=>installed(project,undefined,manifest).some(d=>d.id===row.id&&d.hardware===row.hardware)));
    const context={...(localizer&&source==='simulation'&&ctx.demo?demoAdapter(ctx,ch):ctx),current};
    const cancel=value=>value===null||value===false||value==='stop'||!current();
    try{
      for(const id of [...new Set(ids)].sort((a,b)=>Number(baseIds.includes(a))-Number(baseIds.includes(b)))){
        const device=devices.find(row=>row.id===id);
        if(device){checks.push(await checkDevice(device,{...ctx,current}));continue;}
        const travel=id==='odo-travel';
        if(!travel&&id!=='odo-heading'||travel&&!ch.xy)throw Error('This odometry check is unavailable for the configured sensors.');
        const heading=id==='odo-heading',unit=heading?'degrees':'inches';
        if(heading){
          ctx.say?.(`Keep the robot still while Torque watches ${ch.title}.`);
          const stationary=await capture(context,ch,false,async()=>{
            if(ctx.clock?.wait)await ctx.clock.wait(850);else await new Promise(resolve=>setTimeout(resolve,850));
            return true;
          });
          const agrees=stationary.stillRange<=1.5;
          checks.push({id,axis:'stationary',observed:round(stationary.stillRange),unit,limit:1.5,agrees,
            grade:source==='simulation'?'simulated':agrees?'verified':'mismatch'});
        }
        for(const [axis,direction] of heading?[['heading',1]]:[['forward',1],['forward',-1],['strafe',1],['strafe',-1]]){
          const mark=heading?'Square the robot to a starting line. Mark a left turn of about 90° around the center of the chassis.':
            `Mark a straight path of at least 6 inches for this move. ${titleOf(axis,direction)} during the next step.`;
          const existing=ctx.captures?.find(r=>r.axis===axis&&r.direction===direction&&r.source===source&&r.configuration===configuration&&r.independent);
          if(existing){checks.push(moveCheck(ch,id,axis,direction,existing,source));continue;}
          const simulated=source==='simulation'&&typeof context.simulate==='function';
          const plan=!heading&&source==='control-hub'&&ctx.stop&&ctx.pulse?ctx.poweredReference?.[axis]:null;
          const powerPrompt=`${mark} Put the robot on its starting mark, on the 2 × 2 tiles with room for the move, and keep everyone off the tiles before running the powered move.`;
          const accepted=simulated||await ask({id,phase:'start',axis,direction,
            text:plan?powerPrompt:`${mark} Press Continue when the robot is on its starting mark.`,
            ...(plan?{choices:[['powered','Run short move'],['manual','Move by hand']]}:{})});
          if(cancel(accepted))throw Error('Odometry check stopped.');
          const motion=await capture(context,ch,travel,async guard=>{
            if(simulated)return context.simulate({axis,direction,guard});
            const p=accepted==='powered'&&plan&&await ctx.pulse({axis,direction,guard,...plan});
            if(p&&!p.ok&&!p.unavailable)throw Error(p.text||'The bounded move stopped.');
            const sign=heading?'Use positive degrees for a left turn.':`Use a ${direction>0?'positive':'negative'} distance when the robot moved as asked.`;
            const text=p?.ok?`Measure the actual travel from the marks. ${sign}`:
              `${titleOf(axis,direction)}. Stop at the marked endpoint, then enter the actual ${heading?'angle':'travel'}. ${sign}`;
            return ask({id,phase:'finish',axis,direction,unit:heading?'deg':'in',text});
          });
          checks.push(moveCheck(ch,id,axis,direction,motion,source));
        }
      }
      if(!current())throw Error('The odometry setup changed. Repeat the check.');
      const stock=source==='control-hub'&&P().measured(project).localizer;
      const candidate=source==='control-hub'&&!stock?proposal(ch,checks):null;
      const disagreements=checks.filter(c=>!c.kind&&!c.agrees);
      let text=!localizer?(source==='simulation'?'Installed device checks previewed in simulation.':'The selected device checks finished.'):
        source==='simulation'?'Odometry checked in simulation.':disagreements.length?
        'Odometry disagreed with one or more marks. Check the signed readings before changing the setup.':'Odometry agreed with the marked checks.';
      if(localizer&&stock)text+=' The accepted Quickstart settings are still in use.';
      else if(ch.kind==='otos'&&disagreements.length)text+=' Run the OTOS calibration procedure to check its scalars and mount.';
      else if(ch.kind==='pinpoint'&&disagreements.some(c=>c.id==='odo-travel')&&!candidate)text+=' Run the Pinpoint procedure to check pod type, directions and offsets.';
      return result(true,text,{candidate});
    }catch(e){return result(false,e.message,{recoverable:e.deviceFault===true&&current()});}
  }

  const recordKey=source=>source==='simulation'?'simOdometryChecks':'odometryChecks';
  function applied(project){
    const rec=project.calibration?.chassis?.odometryChecks;
    if(rec?.source!=='control-hub'||!rec.applied)return null;
    const ch=setup(project),{kind,settings}=rec.applied;
    if(rec.hardware!==dependency(project,ch)||!settings)return null;
    if(kind==='pinpoint'&&ch.kind==='pinpoint'&&ch.xy){
      const resolution=settings.ticksPerMm,current=ch.odo.pinpoint.ticksPerMm??C().POD_TYPES[ch.odo.pinpoint.pods].ticksPerMm;
      if(finite(resolution)&&resolution/current>=.5&&resolution/current<=2)return {kind,settings:{ticksPerMm:resolution}};
    }
    if(kind==='pods'&&podLoc(ch.loc)){
      const roles=new Set(ch.pods.map(p=>p.key)),pairs=Object.entries(settings);
      if(pairs.length&&pairs.every(([role,p])=>roles.has(role)&&typeof p?.reversed==='boolean'&&finite(p.scale)&&p.scale>=.8&&p.scale<=1.25))
        return {kind,settings};
    }
    return null;
  }

  function accept(project,result,{apply=false,live}={}){
    const {source,checks,configuration}=result;
    const ch=setup(project);
    if(!result.ok||!Array.isArray(checks)||!checks.length||!['control-hub','simulation'].includes(source))return false;
    const current=dependency(project,ch),devices=installed(project,ch,source==='control-hub'?live?.manifest:null);
    const deviceMatches=c=>devices.some(row=>row.id===c.id&&row.hardware===c.hardware&&
      (source==='simulation'||live?.frame&&!deviceStep(row,{...live,source}).blocked));
    if(checks.some(c=>c.kind?!deviceMatches(c):configuration!==current))return false;
    const record=(project.calibration??={}).chassis??={},key=recordKey(source);
    const candidate=apply&&source==='control-hub'&&!P().measured(project).localizer?proposal(ch,checks):null;
    const previous=record[key],valid=previous?.hardware===current&&Array.isArray(previous.checks);
    const ids=new Set(checks.map(c=>c.id));
    record[key+'Before']=previous||false;
    const kept=(previous?.checks||[]).filter(c=>!ids.has(c.id)&&(c.kind||valid));
    record[key]={source,checks:[...kept,...checks],configuration:current,
      at:new Date().toISOString(),applied:candidate||(valid?previous.applied:null),hardware:current};
    return record[key];
  }

  function undo(project,source='control-hub'){
    const record=project.calibration?.chassis,key=recordKey(source),before=record?.[key+'Before'];
    if(before===undefined||record[key]?.hardware!==dependency(project))return false;
    if(before)record[key]=before;else delete record[key];
    delete record[key+'Before'];return true;
  }
  return {steps,automatic,isStepId,runSelected,accept,undo,dependency,applied,counterName};
});
