(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.DeckCalibrationHistory=api;
})(globalThis,()=>{
  'use strict';
  // Keep bounded evidence separately from the constants the robot accepts.
  function evidence(v,depth=0){
    if(typeof v==='number')return Number.isFinite(v)?v:null;
    if(v===null||typeof v==='boolean')return v;
    if(typeof v==='string')return v.slice(0,400);
    if(depth>9||typeof v!=='object')return undefined;
    if(Array.isArray(v))return v.slice(0,1500).map(x=>evidence(x,depth+1));
    return Object.fromEntries(Object.entries(v).filter(([k])=>k.length>0&&k.length<=200&&!/[\u0000-\u001f]/.test(k)&&!['__proto__','constructor','prototype'].includes(k))
      .slice(0,80).map(([k,x])=>[k,evidence(x,depth+1)]));
  }
  const valid=r=>r&&typeof r.id==='string'&&r.id.length<=64&&['control-hub','simulation','recording'].includes(r.source)&&Number.isFinite(Date.parse(r.at));
  function sanitize(rows){
    if(!Array.isArray(rows))return [];
    const seen=new Set(),kept=[];let size=0;
    for(const raw of rows.slice(-120).reverse()){
      if(!valid(raw))continue;
      const key=raw.id+'/'+raw.source;
      if(seen.has(key)&&(kept.length>=30||size>600000))continue;
      const rec=evidence(raw);
      seen.add(key);kept.push(rec);size+=JSON.stringify(rec).length;
    }
    return kept.reverse();
  }
  function append(project,id,result,source){
    const rec={...result,id,source,version:1,at:new Date().toISOString()};
    if(!valid(rec))throw Error('This run needs a robot, recording or simulation source.');
    const cal=project.calibration??={};
    cal.runs=sanitize([...(cal.runs||[]),rec]);return cal.runs.at(-1);
  }
  const phaseChecks={checks:'imu-still',wheels:'motor-encoder',corners:'wheel-map',hub:'directions',moves:'sample-moves',turn:'turn',xy:'encoder-speed'};
  const date=v=>typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v));
  const states={completed:'done',stopped:'stopped',failed:'failed',incomplete:'incomplete',unavailable:'skipped',skipped:'skipped',blocked:'blocked'};
  const sources=['control-hub','motionmodule','simulation'];
  const fields={
    checks:['still','axis'], wheels:['motors','roles','comp','notes','axis','encoderRoles'], corners:['wheelMap','names','roles','appliedWheelPlan'],
    hub:['hub','axis','directions','roles','signs','summary'], moves:['straight'], turn:['turn'], xy:['motion','comp','motors'],
    devices:['odometry'],odometry:['odometry'],results:['health']
  };
  // A row carries its own measured inputs. Never store the project's undo token, a live link, or a motor command here.
  function readings(id,run={}){
    const r={};
    for(const k of fields[id]||[])if(run[k]!=null)r[k]=evidence(k==='summary'?{wheels:run.summary?.wheels}:run[k]);
    if(run.evidence){
      const keys={checks:['heading'],wheels:['encoders','heading'],corners:['translation'],hub:['heading','translation','wheels'],moves:['heading','translation'],xy:['encoders']}[id]||[];
      r.evidence=Object.fromEntries(keys.filter(k=>run.evidence[k]!=null).map(k=>[k,evidence(run.evidence[k])]));
    }
    if(id.startsWith('test:')&&Array.isArray(run.tests))r.tests=evidence(run.tests.filter(t=>t?.id===id.slice(5)));
    return r;
  }
  function checklist(raw){
    if(!raw?.rows||typeof raw.rows!=='object')return null;
    const rows={};
    for(const [id,row] of Object.entries(raw.rows).slice(0,80)){
      if(!Object.hasOwn(fields,id)&&!/^test:[a-z][a-z0-9-]{0,63}$/.test(id))continue;
      if(!row||row.state!=='todo'&&!Object.values(states).includes(row.state))continue;
      rows[id]={state:row.state,...(typeof row.hubKey==='string'&&row.hubKey.length<=400?{hubKey:row.hubKey}:{}),...(date(row.updatedAt)?{updatedAt:row.updatedAt}:{}),run:readings(id,row.run||{}),...(date(row.measuredAt)?{measuredAt:row.measuredAt}:{}),
        ...(date(row.review?.at)&&Object.values(states).includes(row.review.state)?{review:{at:row.review.at,state:row.review.state}}:{}),...(typeof row.issue==='string'&&row.issue?{issue:row.issue.slice(0,3000)}:{}),
        ...(typeof row.hint==='string'&&row.hint?{hint:row.hint.slice(0,1200)}:{})};
    }
    for(const id of ['wheels','test:motor-encoder']){
      const row=rows[id];
      if(row?.state!=='done')continue;
      const review=recheck(id,row);
      if(review?.state==='done')continue;
      row.state=review?.state||'incomplete';row.issue=review?.issue||'These readings do not verify motor current and encoder movement during the same pulse. Reconnect and run this check again.';
      delete row.review;
      if(rows.results?.state==='done'){rows.results.state='incomplete';rows.results.issue=row.issue;}
    }
    if(!Object.keys(rows).length)return null;
    const options={};
    for(const k of ['checks','odometry','tests'])if(Array.isArray(raw.options?.[k]))options[k]=raw.options[k].filter(s=>typeof s==='string'&&/^[\w.:-]{1,90}$/.test(s)).slice(0,80);
    return {at:typeof raw.at==='string'?raw.at.slice(0,40):'',options,rows};
  }
  function sanitizeProgress(raw){
    const saved={};
    for(const source of sources){const p=checklist(raw?.[source]);if(p)saved[source]=p;}
    return Object.keys(saved).length?saved:null;
  }
  function progress(project,source='control-hub'){
    const cal=project?.calibration;
    if(!sources.includes(source)||!cal)return null;
    if(cal.tuningProgress?.[source])return cal.tuningProgress[source];
    // Older files contain finished runs only. Keep earlier checks when the latest run was a single retry.
    const rows={},options={checks:[]},diagnostics=new Map();let at='';
    for(const run of Array.isArray(cal.runs)?cal.runs:[]){
      if(!run||run.source!==source)continue;
      if(run.id!=='general'){
        if(typeof run.session==='string')diagnostics.set(run.id,run);
        continue;
      }
      for(const test of Array.isArray(run.tests)?run.tests:[]){
        if(!test||typeof test.id!=='string'||!Array.isArray(test.lines))continue;
        const measured=diagnostics.get(test.id);
        // An individually saved test can supply its measurements only for this exact guided run and result.
        const same=measured&&measured.session===run.session&&measured.outcome===test.outcome&&JSON.stringify(measured.lines)===JSON.stringify(test.lines);
        const state={completed:'done',missed:'incomplete',aborted:'stopped',skipped:'skipped',failed:'failed'}[test.outcome];
        if(!state)continue;
        options.tests??=[];if(!options.tests.includes(test.id))options.tests.push(test.id);
        const reading={...test};
        if(same&&!reading.readings){
          const raw={};
          for(const k of ['axis','noise','drift','samples','duration','expected','turned','sign','pose','goal','control','localizer','tolerance','turns','profile','moves','names','roles','motors'])
            if(measured[k]!=null)raw[k]=measured[k];
          reading.readings=raw;
        }
        rows['test:'+test.id]={state,measuredAt:same?measured.at:run.at,issue:test.problem,run:{tests:[reading]}};
      }
      diagnostics.clear();
      for(const [id,check] of Object.entries(phaseChecks)){
        if(!run.checks?.includes(check))continue;
        if(!options.checks.includes(check))options.checks.push(check);
        const state=run.phaseStates?.[id]||states[run.checkResults?.[check]];
        if(state)rows[id]={state,run,measuredAt:run.at,issue:run.phaseIssues?.[id]||(['failed','stopped'].includes(state)?run.summary:'')};
      }
      at=run.at;
    }
    return checklist({at,rows,options});
  }
  // Reevaluate the recorded attempt with the same measurement rules. Missing inputs require a new measurement.
  function recheck(id,row){
    const run=row?.run;if(!run)return null;
    if(id.startsWith('test:')){
      const test=Array.isArray(run.tests)?run.tests.find(t=>t?.id===id.slice(5)):null;
      const hardware=globalThis.DeckRobotHardwareTests||(typeof require==='function'&&require('./robot-hardware-tests.js'));
      const review=hardware.reviewDiagnostic(id.slice(5),test?.readings);
      return review?{...review,run:{tests:[{...test,lines:review.lines,problem:review.issue}]}}:null;
    }
    const imu=globalThis.DeckImuDriveCal||(typeof require==='function'&&require('./imu-drive-cal.js'));
    const tune=globalThis.DeckChassisTune||(typeof require==='function'&&require('./chassis-tune.js'));
    const finite=Number.isFinite,answer=(issue='',state=issue?'failed':'done')=>({state,issue,run});
    if(id==='checks'){
      const still=run.still||run.evidence?.heading?.still;
      if(!still||![still.n,still.rate,still.sd].every(finite))return null;
      return answer(tune.imuProblem(still,{noisyDeg:imu.LIMITS.noisyDeg})||'');
    }
    if(id==='wheels'){
      const names=Object.keys(run.motors||{}),encoders=run.evidence?.encoders,axis=run.axis||run.evidence?.heading?.axis;
      if(names.length!==4||!encoders||!axis||!names.every(n=>encoders[n]))return null;
      if(imu.validReusableCheck('motor-encoder',{axis,motors:run.motors,encoders},names,run.encoderRoles))return answer();
      const mc=globalThis.DeckMotorCheck||(typeof require==='function'&&require('./motor-check.js'));
      const issues=[];let failed=false;
      for(const name of names){
        const m=run.motors[name],raw=m?.current;
        if(!finite(m?.testedPower)||m.testedPower<=0||m.testedPower>1||!Array.isArray(raw?.idle)||!raw.idle.some(finite)||
          !Array.isArray(raw.during)||raw.during.filter(finite).length<2)return null;
        const measured=mc.current(raw),port=m.port?`${name} (${m.port})`:name,at=`${Math.round(100*m.testedPower)}%`;
        const finding=m.rotation?.out?tune.encoderFinding(names,names.indexOf(name),names.map(()=>0),names.map(n=>m.rotation.out[n])):null;
        const portIssue=tune.encoderProblem(name,m.label||name,finding,n=>run.motors[n]?.port);
        if(measured.result==='off'){
          issues.push(`${port} drew no measurable current at ${at}. Check its power cable at both ends.`);
          if(m.testedPower===1)failed=true;
        }else if(measured.result!=='on'){
          issues.push(`Torque could not confirm current for ${port} at ${at}. Check its readings in Setup → Debug.`);
        }else if(portIssue){
          issues.push(portIssue.text);failed=true;
        }else if(m.rotation?.back&&!imu.verifiedCurrent(m.rotation.returnCurrent)){
          const back=m.rotation.returnCurrent;
          if(Array.isArray(back?.idle)&&back.idle.some(finite)&&Array.isArray(back.during)&&mc.current(back).result==='off'){
            issues.push(`${port} drew no measurable return current. Check its motor power connection and rerun the check.`);failed=true;
          }else issues.push(`${port} has no verified return current. Reconnect and rerun Motor and encoder response.`);
        }else if(m.rotation?.back&&!tune.rotationVerified(name,m.rotation,names)){
          const missing=names.filter(n=>![m.rotation.out?.[n],m.rotation.back[n]].every(finite));
          if(missing.length)issues.push(`${port} is missing encoder readings for ${missing.join(', ')}. Reconnect and rerun the check.`);
          else{issues.push(`${port} did not confirm comparable travel in opposite directions. Check its encoder plug and wheel for binding.`);failed=true;}
        }else if(encoders[name].status!=='observed'||!finite(m.encoderTicks)||Math.abs(m.encoderTicks)<imu.LIMITS.encTicks){
          issues.push(`${port} drew ${measured.amps.toFixed(2)} A at ${at}. Check its encoder cable and turn the wheel by hand with drive power off to check for binding.`);
          if(m.testedPower===1&&finite(m.encoderTicks)&&Math.abs(m.encoderTicks)<imu.LIMITS.encTicks&&run.encoderRoles?.[name]==='drive')failed=true;
        }
      }
      return answer(issues.join(' ')||'These readings do not confirm current and matching encoder travel in both directions. Reconnect and run this check again.',failed?'failed':'incomplete');
    }
    if(id==='corners'){
      const m=run.wheelMap,pattern=p=>Array.isArray(p)&&p.length===4&&p.every(s=>s===1||s===-1);
      if(!m||!Array.isArray(m.pairs)||m.pairs.length!==6||!m.pairs.every(p=>p&&finite(p.dYaw)&&Array.isArray(p.travel)&&p.travel.every(finite))||
        !finite(m.minYaw)||!Array.isArray(m.answers)||!m.answers.length||!m.answers.every(a=>a&&pattern(a.pattern))||!Array.isArray(m.before)||m.before.length!==4||
        !Array.isArray(m.wheels)||m.wheels.length!==4||!m.wheels.every(w=>w&&typeof w.name==='string'))return null;
      const pairs=tune.wheelPairs(m.pairs,{minYaw:m.minYaw});
      let layouts;
      if(pairs.ok)layouts=tune.wheelLayouts(pairs);
      else if(pairs.ambiguous&&pattern(m.clockwise))layouts=tune.wheelLayoutsFromTurn(m.clockwise);
      else return pairs.ambiguous?null:answer(pairs.text);
      // A "no" rules out only the proposed direction; it does not assert the robot went the other way.
      for(const a of m.answers){
        const step=(tune.WHEEL_CHECK.find(([move])=>move===a.move)||(a.move==='right'?['right','go','right']:null));
        if(!step)return null;
        const [,kind,want]=step;
        layouts=a.answer==='no'?layouts.filter(l=>tune.wheelWent(l,a.pattern)[kind]!==want):tune.wheelNarrow(layouts,a.pattern,kind,a.answer);
      }
      const layout=layouts[0];
      if(layouts.length!==1)return answer(layouts.length?'The saved directions fit more than one wheel layout. Repeat the direction test.':tune.WHEEL_WRONG,'incomplete');
      return m.before.every((name,i)=>m.wheels.some(w=>w.name===name&&w.key===layout.at[i]&&w.forward===layout.f[i]))&&
        m.imuFlipped===(layout.imu===-1)?answer():answer('The saved wheel positions disagree with the measured movements. Repeat the direction test.');
    }
    if(id==='moves'){
      const t=run.evidence?.heading?.turns,still=run.evidence?.heading?.still,straight=run.straight;
      if(![t?.clockwise,t?.counterClockwise].every(a=>Array.isArray(a)&&a.length===2&&a.every(finite))||
        !Array.isArray(straight)||straight.length!==4||!straight.every(s=>finite(s?.dYaw))||!finite(still?.sd))return null;
      const result=imu.validate({cw:t.clockwise,ccw:t.counterClockwise,straight},still);
      return answer(result.problems.join(' '));
    }
    if(id==='hub'){
      const d=run.directions;
      if(!d?.selection||!d.turns||!Array.isArray(d.names)||d.names.length!==4)return null;
      return imu.validReusableCheck('directions',d,d.names)?answer():answer('The saved turn measurements did not confirm the drive directions. Repeat the direction test.');
    }
    return null;
  }
  return {append,sanitize,readings,progress,sanitizeProgress,phaseChecks,states,recheck};
});
