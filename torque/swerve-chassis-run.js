'use strict';
// Calibrate → Robot → Automatic → Chassis tuning on a swerve: the chassis checks in order with one button, stopping only
// where a person must act (pointing the wheels straight, saying which way something turned). It drives the robot through
// Torque Debug's lines (C crservo power, S servo position, M motor power, Q a steering loop held on the hub, X stop all),
// re-sending every C and M power every 100 ms (Torque Debug drops a power after 300 ms), or the simulated pods
// (DeckSwervePairing.simPods) behind a link that speaks the same lines (simLink), so the whole run works offline.
// It writes the records Calibrate → Robot → Manual tuning → Chassis tuning keeps (ui/sim-chassis-cal.js):
//   calibration.chassis.steer {at, zero:{encoder: volts}, straight:{servo: position}}, pods[module] {sense, servoSense,
//   left, right, drive, enc, pid}, moves; and beside them pairing {at, pairs:{module:{encoder, moved, sure, g}}, problems}
//   and swerveRun {at, sim, rows:{id:{state, text}}, lines} (what the last run did, for the list and Results).
// Rows: pair (find each module's encoder), straight, directions, tune, wheels, together, results; rowsFor says which apply.
(function(root){
  const req=f=>{try{return typeof require==='function'?require(f):null;}catch{return null;}};
  const K=()=>root.DeckChassisCal||req('./sim-chassis-cal.js'),CF=()=>root.DeckSimConfig||req('./sim-config.js'),HW=()=>root.DeckHardware||req('./sim-hardware.js'),WR=()=>root.DeckWiring||req('./sim-wiring.js');
  const wrap=(x,span)=>{let t=x/span;t-=Math.round(t);return t*span;};
  const SWERVE_FAMILIES=['swerve','diffSwerve'];
  // ---- what the robot has: DeckWiring.swerveFeedback (spec contract 2), or the same read from the wiring until it lands ----
  // A position servo's travel: degrees from position 0 to 1 with the pulses the hub sends (the SDK sends 600–2400 µs and
  // Torque Debug sets no PWM range, so an Axon MAX rated 350° over 500–2500 µs turns 315°). DeckChassisTeleop.positionSteer
  // works it out for the exports; DeckActuators.perUnit is the same sum until it is there.
  function servoTravel(project,steer){try{const T=root.DeckChassisTeleop||req('./sim-chassis-teleop.js'),rows=WR()?.state(project)?.rows||[],got=T?.positionSteer?.(rows,HW())?.find(x=>x.servo===steer.name);if(Number.isFinite(got?.range)&&got.range>0)return got.range;}catch{}
    const A=root.DeckActuators||req('./sim-actuators.js'),model=steer.model||project?.robot?.wiring?.devices?.['robot.'+steer.key]?.model,v=A?.perUnit?.({model});return Number.isFinite(v)&&v>0?v:270;}
  function feedback(project){const f=feedbackOf(project);if(f)for(const m of f.modules)if(m.steer?.kind==='servo'&&!Number.isFinite(m.steer.range))m.steer={...m.steer,range:servoTravel(project,m.steer)};return f;}
  function feedbackOf(project){const W=WR();if(W?.swerveFeedback)return W.swerveFeedback(project);
    const r=project?.robot||{},key=r.drivetrain,C=CF(),H=HW(),f=C.familyOf(key);if(!SWERVE_FAMILIES.includes(f.family))return null;
    let rows=[];try{rows=W.state(project).rows||[];}catch{rows=[];}const row=k=>rows.find(x=>x.key==='robot.'+k);
    const sensors=(r.wiring?.sensors||[]).filter(s=>s.use==='position'&&H.SENSOR_MODELS[s.model]?.family==='analog');
    const enc=k=>{const s=sensors.find(x=>x.for==='robot.'+k);return s?{model:s.model,name:s.name,hub:s.hub,port:s.port,voltage:H.SENSOR_MODELS[s.model]?.voltage||3.3}:null;};
    const modules=C.modulesOf(key).map(m=>{const d=row(m.key),s=m.steer&&row(m.steer),b=m.second&&row(m.second);
      return {key:m.key,name:m.name,drive:{key:m.key,name:d?.name||r.devices?.[m.key]?.name||m.key},...(m.second?{second:{key:m.second,name:b?.name||r.devices?.[m.second]?.name||m.second}}:{}),...(m.steer?{steer:{key:m.steer,name:s?.name||r.devices?.[m.steer]?.name||m.steer,kind:s?.kind||'crservo',...(s?.model?{model:s.model}:{})}}:{}),encoder:enc(f.family==='swerve'?m.steer:m.key)};});
    return {family:f.family,modules,outputEncoder:modules.length>0&&modules.every(m=>!!m.encoder)};}
  const isSwerve=project=>SWERVE_FAMILIES.includes(CF()?.familyOf(project?.robot?.drivetrain).family);
  // A module's words: "the front module".
  const modWords=m=>`the ${String(m.name||m.key).toLowerCase()} module`,cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
  // ---- the rows of a run, in order, each with why it is skipped when it is ----
  const LABELS={pair:'Find each module’s encoder',straight:'Point the wheels straight',directions:'Steering directions',tune:'Tune the steering',wheels:'Wheel directions',together:'Wheels together',results:'Results'};
  function rowsFor(fb){if(!fb)return [];const m=fb.modules,diff=fb.family==='diffSwerve',enc=m.some(x=>x.encoder),pos=!diff&&m.some(x=>x.steer?.kind==='servo'),motor=!diff&&m.some(x=>x.steer?.kind==='dcmotor');
    const tuneSkip=diff?'':pos?'Position servos hold their own angle, so there is no steering loop to tune.':motor?'Torque’s steering tuner is built for continuous servos, so it can’t tune a steering motor yet.':!enc?'The steering loop closes on an encoder on each module, and this robot has none.':'';
    const out=[];if(enc)out.push({id:'pair',auto:true});out.push({id:'straight'},{id:'directions'},{id:'tune',auto:true,...(tuneSkip?{skip:tuneSkip}:{})},{id:'wheels'},{id:'together'},{id:'results'});
    // A differential module without an encoder knows how far it has turned only from its tune (ticksPerDeg): Wheels together waits for it.
    const bareDiff=diff&&m.some(x=>!x.encoder);
    return out.map(x=>({...x,label:LABELS[x.id],needs:x.id==='together'&&bareDiff?[...NEEDS.together,'tune']:NEEDS[x.id]}));}
  // Which rows a row needs done first.
  // The steps that hold a module with the hub's steering loop need its sign, which Find each module's encoder measures (withSigns): they
  // wait for it on a robot that has that row, so a loop is never started the wrong way round.
  const NEEDS={straight:[],pair:[],directions:['pair','straight'],tune:['pair','straight','directions'],wheels:['straight'],together:['pair','directions','wheels'],results:[]};
  // Why a row cannot run now ('' when it can): a row it needs (of those this robot has: ids) has not passed, or no module can
  // be used for it.
  function blocked(id,states,usable,ids=null,needs=NEEDS[id]){const need=(needs||[]).find(n=>(!ids||ids.includes(n))&&!['done','skipped'].includes(states[n]?.state));if(need)return `Finish ${LABELS[need]} first.`;
    if(['straight','directions','tune','together'].includes(id)&&usable&&!usable.length)return 'Torque could not find any module’s encoder, so it cannot steer the modules. Check the encoder cables, then run Find each module’s encoder again.';return '';}
  // The modules a step can use: those whose encoder pairing found (or that need none).
  const usableModules=(fb,pairs)=>fb.modules.filter(m=>!m.encoder||!pairs||pairs[m.key]?.encoder&&!/^ap:/.test(pairs[m.key].encoder));
  // ---- pairing: DeckSwervePairing (ui/swerve-pairing.js, spec contract 4) ----
  const DATE=d=>[d.getMonth()+1,d.getDate(),d.getFullYear()%100].map(n=>String(n).padStart(2,'0')).join('-');
  const pairingApi=()=>root.DeckSwervePairing||req('./swerve-pairing.js');
  // ---- a Torque-Debug-like link over the simulated pods: send / values / latest / running / listen / onEnd ----
  // The pods (DeckSwervePairing.simPods) take M, C, S and X with Torque Debug's 300 ms watchdog. On top of them: Q holds a
  // coaxial module at a reading: with the steering law's numbers (Q … S …) the law itself (DeckChassisCal.steerStep, the
  // reference TorqueDebug.java runs), else a plain proportional loop (the simulation is not the robot, so a plain loop's
  // gains are not used). Each drive motor rolls its wheel and counts (m:<motor>:pos), backward where opts.reversed says the
  // motor is mounted so. handTurn(key, degrees) is a person turning a module by hand (simulation only).
  function simLink(sim,fb,{tick=20,auto=true,reversed={}}={}){let t=0,timer=null,alive=true,hand=null;const listeners=new Set(),ends=new Set(),loops=new Map(),drives=new Map(),ticks={};
    const driveOf=name=>fb.modules.find(m=>m.drive?.name===name&&!m.second);
    // A differential module's two motors also count its steering: both the same way, 10 counts a degree here.
    const values=()=>{const v=sim.values(),ang=sim.angles?.()||{};for(const m of fb.modules){const turn=m.second?(ang[m.key]||0)*10:0;v[`m:${m.drive.name}:pos`]=Math.round((ticks[m.key]||0)+turn);if(m.second)v[`m:${m.second.name}:pos`]=Math.round(-(ticks[m.key]||0)+turn);}return v;};
    const step=dt=>{t+=dt*1000;const v=sim.values();
      for(const [n,l] of loops){const now=v['a:'+l.sensor];if(!Number.isFinite(now))continue;if(l.law){sim.send(`C\t${n}\t${K().steerStep(l.state,wrap(l.target-now,l.span),now,dt,l.law).toFixed(3)}`);continue;}
        const deg=wrap(l.target-now,l.span)/l.span*360;sim.send(`C\t${n}\t${Math.abs(deg)<=l.tolDeg?0:Math.max(-.5,Math.min(.5,l.g*(deg/60+Math.sign(deg)*.1))).toFixed(3)}`);}
      if(hand){const m=fb.modules.find(x=>x.key===hand.key),a=sim.angles?.()?.[hand.key],err=hand.target-a;if(!m||!Number.isFinite(a)||Math.abs(err)<.5||t>hand.until){for(const x of [m?.drive,m?.second,m?.steer].filter(Boolean))sim.send(`${x===m.steer&&m.steer.kind!=='dcmotor'?'C':'M'}\t${x.name}\t0`);const done=hand.done;hand=null;done();}
        else{const p=(Math.sign(err)*Math.max(.12,Math.min(.6,Math.abs(err)*.02))).toFixed(3);if(m.second){sim.send(`M\t${m.drive.name}\t${p}`);sim.send(`M\t${m.second.name}\t${p}`);}else if(m.steer)sim.send(`${m.steer.kind==='dcmotor'?'M':'C'}\t${m.steer.name}\t${p}`);}}
      for(const m of fb.modules){const d=drives.get(m.drive.name);let p=d&&t-d.at<=300?d.v:0;if(m.second){const b=drives.get(m.second.name),q=b&&t-b.at<=300?b.v:0;p=(p-q)/2;}ticks[m.key]=(ticks[m.key]||0)+p*dt*2800*(reversed[m.key]?-1:1);}
      sim.step(dt);const vals=values();for(const fn of listeners)try{fn({t},vals);}catch{}};
    const api={send(line){if(!alive)return Promise.resolve(false);const f=String(line).split('\t');
        if(f[0]==='X'){loops.clear();drives.clear();sim.send('X');if(hand){const done=hand.done;hand=null;done();}}
        else if(f[0]==='Q'){const m=fb.modules.find(x=>x.steer?.name===f[1]),span=+f[12]||m?.encoder?.voltage||3.3,n=i=>+f[i];
          const law=f[14]==='S'?{kP:n(5),leadP:n(15),leadN:n(16),cP:n(17),cN:n(18),vP:n(19),vN:n(20),slope:n(21),vmax:n(22),zone:n(23),rP:n(24),rN:n(25),still:n(26),lag:n(27),ease:n(28),tol:n(11),wrap:span}:null;
          loops.set(f[1],{sensor:f[2].replace(/^ana:/,''),target:+f[4],g:Math.sign(+f[5])||1,span,tolDeg:Math.max(1.5,(+f[11]||0)/span*360),...(law?{law,state:K().steerState()}:{})});}
        else{if(f[0]==='C'||f[0]==='M')loops.delete(f[1]);if(f[0]==='M')drives.set(f[1],{v:+f[2],at:t});sim.send(line);}
        return Promise.resolve(true);},
      values,latest:()=>({values:values()}),running:()=>alive,listen(fn){listeners.add(fn);return ()=>listeners.delete(fn);},onEnd(fn){ends.add(fn);return ()=>ends.delete(fn);},
      angles:()=>sim.angles?.()||null,rolled:()=>({...ticks}),step,
      handTurn:(key,deg)=>new Promise(done=>{const a=sim.angles?.()?.[key];if(!Number.isFinite(a))return done();hand={key,target:a+deg,until:t+8000,done};}),
      end(){alive=false;clearInterval(timer);sim.stop?.();for(const fn of ends)try{fn();}catch{}}};
    if(auto)timer=setInterval(()=>step(tick/1000),tick);return api;}
  // ---- a differential module's steering (spec contract 9) ----
  // Motor powers for a steering share s (left +, |s| ≤ maxPower) and a drive share d (forward +): drive motor
  // diffSteer·s + diffDrive·d, second motor diffSteer·s − diffDrive·d, both scaled down together so neither exceeds 1.
  // x: the module's record (pods[key]: diffSteer, diffDrive).
  function diffPowers(x,s,d=0){const ds=x?.diffSteer===-1?-1:1,dd=x?.diffDrive===-1?-1:1,a=ds*s+dd*d,b=ds*s-dd*d,k=Math.max(1,Math.abs(a),Math.abs(b));return [a/k,b/k];}
  // The module's common count: what both motors count together, which follows its steering.
  const commonOf=(m,v)=>((v?.[`m:${m.drive.name}:pos`]??NaN)+(v?.[`m:${m.second?.name}:pos`]??NaN))/2;
  // ticksPerDeg and tickSign from pulses of common power, each [{deg: how far it turned (left +), ticks: how far the common
  // count went}]: the count per degree (a pulse that turned it less than minDeg says nothing), and +1 when the count rises
  // as it turns left. null when the pulses do not agree on a way round, or there are fewer than two.
  function diffTicks(pulses,minDeg=3){const ok=(pulses||[]).filter(p=>Number.isFinite(p.deg)&&Number.isFinite(p.ticks)&&Math.abs(p.deg)>=minDeg&&Math.abs(p.ticks)>0);if(ok.length<2)return null;
    const sign=Math.sign(ok[0].ticks*ok[0].deg);if(!ok.every(p=>Math.sign(p.ticks*p.deg)===sign))return null;const per=ok.map(p=>Math.abs(p.ticks/p.deg)),mean=per.reduce((a,b)=>a+b,0)/per.length;
    return {ticksPerDeg:+mean.toFixed(3),tickSign:sign,spread:+(Math.max(...per)/Math.min(...per)).toFixed(2)};}
  // A full turn by hand: the common count before and after. null when it hardly moved.
  function handTicks(before,after,minTicks=50){const d=after-before;return Number.isFinite(d)&&Math.abs(d)>=minTicks?{ticksPerDeg:+(Math.abs(d)/360).toFixed(3),tickSign:Math.sign(d)}:null;}
  // The module's angle (degrees, left +) from its common count, without an encoder: from the count at straight.
  const diffAngle=(common,atStraight,t)=>t?.tickSign*(common-atStraight)/t?.ticksPerDeg;
  // The steering share Torque's own loop asks for at an angle error (degrees, + to the left): proportional with the least
  // power that turns it from rest added, nothing within the tolerance, never more than maxPower.
  function diffShare(err,g){if(!Number.isFinite(err)||Math.abs(err)<=g.tolDeg)return 0;const p=g.kP*err+Math.sign(err)*g.kS;return Math.max(-g.maxPower,Math.min(g.maxPower,p));}
  // The power (the same on both motors) that turns a differential module back toward where it was, left: what is still to
  // go (its encoder's reading, or without one its common count). With an encoder the reading went the way moved did when
  // the module was sent power of sign way (turnLeft's: its diffSteer then, which the answer may since have flipped); without
  // one, a motor's count follows its own power.
  function backPower(left,{encoder=false,moved=1,way=1}={},power=.15){const s=Math.sign(left)*(encoder?(Math.sign(moved)||1)*(way===-1?-1:1):1);return s?+(power*s).toFixed(3):0;}
  // Gentle numbers for a module that has not been tuned yet: a fifth of power at most.
  const DIFF_GENTLE={kP:.004,kS:.08,maxPower:.2,tolDeg:3},DIFF_MAX=.3;
  // How a set of moves went with one set of gains (stats: DeckChassisCal.stepStats of each move's error trace, degrees),
  // and what to try next: 'ok' (every move settled without swinging far past), 'bounce' (crossed or swung past: less
  // proportional), 'slow' (settled, but slowly: more), 'stall' (stopped short outside the tolerance: more of the power that
  // starts it). -> {verdict, next (gains, or null when this set is good)}
  function diffVerdict(stats,g){const list=(stats||[]).filter(Boolean);if(!list.length)return {verdict:'stall',next:{...g,kS:+Math.min(.25,g.kS+.02).toFixed(3)}};
    const bounce=list.some(x=>x.crossings>2||x.overshoot>Math.max(6,3*g.tolDeg)),late=list.some(x=>x.settle===null),slow=list.some(x=>x.settle!==null&&x.settle>1.5);
    if(bounce)return {verdict:'bounce',next:{...g,kP:+(g.kP*.6).toFixed(5)}};
    if(late)return list.some(x=>x.settle===null&&x.crossings===0)?{verdict:'stall',next:{...g,kS:+Math.min(.25,g.kS+.02).toFixed(3),kP:+(g.kP*1.2).toFixed(5)}}:{verdict:'slow',next:{...g,kP:+(g.kP*1.3).toFixed(5)}};
    if(slow)return {verdict:'slow',next:{...g,kP:+(g.kP*1.3).toFixed(5)}};
    return {verdict:'ok',next:null};}
  // ---- what a step needs from the readings ----
  // A module's steering angle (degrees, left +) from its encoder, zero and sense.
  const angleOf=(volts,zero,span,sense=1)=>K().steerAngle(volts,zero,span,sense);
  // What a pairing run measured, with which way positive power moved each module's encoder (g): +1 rising.
  function withSigns(result,pulses,samples,modules){const out={};for(const [k,v] of Object.entries(result?.pairs||{})){const i=pulses.findIndex(p=>p.module===k),s=samples[i],m=modules.find(x=>x.key===k),span=modules.find(x=>x.encoder?.name===v.encoder)?.encoder?.voltage||m?.encoder?.voltage||3.3;let g=null;
      const key=v.encoder&&(/^ap:/.test(v.encoder)?v.encoder:'a:'+v.encoder),r=s?.reach?.[key];if(key&&s&&(Number.isFinite(r)||Number.isFinite(s.after?.[key])&&Number.isFinite(s.before?.[key]))){const d=Number.isFinite(r)?r:wrap(s.after[key]-s.before[key],span),pw=pulses[i].actuators[0]?.value||1;if(Math.abs(d)>1e-3)g=Math.sign(d)*Math.sign(pw);}
      out[k]={encoder:v.encoder??null,moved:v.moved,sure:!!v.sure,...(g?{g}:{})};}return out;}
  // The configuration problems the end pop-up lists, in plain sentences: what pairing found, and every name Setup gives the
  // chassis that the robot's configuration does not have.
  function configProblems(fb,pairing,readout){const out=[];for(const p of pairing?.problems||[])out.push({kind:p.kind,text:p.text});
    if(Array.isArray(readout)&&readout.length){const has=n=>readout.some(d=>d.name===n);
      for(const m of fb.modules){for(const [part,d] of [['drive motor',m.drive],['second motor',m.second],['steering servo',m.steer]])if(d?.name&&!has(d.name))out.push({kind:'name',text:`Setup calls ${modWords(m)}’s ${part==='steering servo'&&m.steer?.kind==='dcmotor'?'steering motor':part} ${d.name}, but the robot’s configuration has nothing by that name.`});
        const e=m.encoder?.name;if(e&&!has(e)&&!(pairing?.problems||[]).some(p=>p.expected===e))out.push({kind:'name',text:`Setup calls ${modWords(m)}’s encoder ${e}, but the robot’s configuration has nothing by that name.`});}}
    return out;}
  // The Results in plain sentences.
  function resultLines(fb,rec,states,{sim=false}={}){const lines=[],pods=rec?.pods||{},pr=rec?.pairing?.pairs||{};
    if(sim)lines.push('This was the simulated robot. Nothing here is saved as the real robot’s.');
    if(states.pair?.state==='done'||rec?.pairing){const found=fb.modules.filter(m=>pr[m.key]?.encoder);if(found.length)lines.push(`Each module’s encoder: ${found.map(m=>`${m.name} ${pr[m.key].encoder}`).join(', ')}.`);const lost=fb.modules.filter(m=>m.encoder&&pr[m.key]&&!pr[m.key].encoder);if(lost.length)lines.push(`No encoder moved with ${lost.map(m=>m.name.toLowerCase()).join(', ')}.`);}
    const z=rec?.steer?.zero||{},st=rec?.steer?.straight||{};if(Object.keys(z).length||Object.keys(st).length)lines.push(`Straight ahead is set for ${fb.modules.filter(m=>Number.isFinite(z[pr[m.key]?.encoder||m.encoder?.name])||Number.isFinite(st[m.steer?.name])).length} of ${fb.modules.length} modules.`);
    if(states.straight?.session)lines.push('The straight reference is kept only until the robot is turned off: point the wheels straight each time it is turned on.');
    const flipped=fb.modules.filter(m=>(pods[m.key]?.sense??pods[m.key]?.servoSense??1)<0||pods[m.key]?.diffSteer<0);if(states.directions?.state==='done')lines.push(flipped.length?`Steering was the other way round on ${flipped.map(m=>m.name.toLowerCase()).join(', ')}, and Torque corrected it.`:'Every module turns left when it is told to.');
    const tuned=fb.modules.filter(m=>pods[m.key]?.pid?.v&&!m.second),simTuned=tuned.some(m=>pods[m.key].pid.sim);if(tuned.length)lines.push(`Steering tuned${simTuned?' on the simulated robot':''} on ${tuned.map(m=>`${m.name.toLowerCase()} (a quarter turn in ${Number.isFinite(pods[m.key].pid.settle)?(+pods[m.key].pid.settle).toFixed(2):'—'} s)`).join(', ')}.`);
    const diffTuned=fb.modules.filter(m=>m.second&&pods[m.key]?.diffTune);if(diffTuned.length)lines.push(`Steering tuned${diffTuned.some(m=>pods[m.key].diffTune.sim)?' on the simulated robot':''} on ${diffTuned.map(m=>`${m.name.toLowerCase()} (${(+pods[m.key].diffTune.ticksPerDeg).toFixed(1)} motor counts a degree${m.encoder?'':', measured by a full turn by hand'})`).join(', ')}.`);
    const rev=fb.modules.filter(m=>pods[m.key]?.flippedDrive);if(states.wheels?.state==='done')lines.push(rev.length?`The drive motor was reversed on ${rev.map(m=>m.name.toLowerCase()).join(', ')}, so every wheel rolls forward now.`:'Every wheel rolls forward on forward power.');
    if(states.together?.state==='done')lines.push('All the wheels drive together forward, backward and to each side.');
    return lines;}
  // Pairing on the robot (or the simulated pods): each pulse of plan() in turn, its C and M powers sent again every 100 ms
  // while it lasts, every analog input watched (before, after, the most and least it read) and the hub's own port readings
  // kept beside them; then analyze(). null when stopped. -> {result, pairs (withSigns), pulses, samples}
  const pause=ms=>new Promise(r=>setTimeout(r,ms));
  // The hub's own analog port readings (frames' b[].a, about once a second) as ap:<hub address>:<port>, beside a:<name>.
  const withPorts=(v,latest)=>{const out={...(v||{})};for(const h of latest?.frame?.b||latest?.b||[])(h.a||[]).forEach((x,i)=>{const k=`ap:${h.h}:${i}`;if(Number.isFinite(x)&&!(k in out))out[k]=x;});return out;};
  async function measurePairing(link,modules,P,{stopped=()=>false,say=()=>{},sleep=pause,config=null,rawPorts=false}={}){const mods=modules.filter(m=>m.encoder),pulses=P.plan(mods,{rawPorts}),samples=[],spans={};
    for(const m of mods)spans['a:'+m.encoder.name]=m.encoder.voltage||3.3;const outs=pulses.filter(p=>p.phase!=='back').length;let n=0;
    for(const pl of pulses){if(stopped())return null;if(pl.phase!=='back')say(++n,outs,modules.find(x=>x.key===pl.module)||{key:pl.module});
      const smp=P.sampler(spans),read=()=>smp.add(withPorts(link.values(),link.latest?.()));read();const off=link.listen?.(()=>read());
      const cmd=a=>a.kind==='servo'?'S':a.kind==='crservo'?'C':'M',on=pl.actuators.map(a=>`${cmd(a)}\t${a.name}\t${a.value}`),zero=pl.actuators.filter(a=>a.kind!=='servo').map(a=>`${cmd(a)}\t${a.name}\t0`);
      // Sent again a little inside resendMs, so a late timer never lets Torque Debug's 300 ms watchdog come near.
      if(pl.resendMs>0){const every=Math.max(20,pl.resendMs*.8);for(let k=0;k<Math.ceil(pl.seconds*1000/every)&&!stopped();k++){for(const l of on)link.send(l);await sleep(every);}}
      else{for(const l of on)link.send(l);await sleep(pl.seconds*1000);}
      for(const l of zero)link.send(l);await sleep(pl.settle*1000);read();off?.();samples.push(smp.result());}
    link.send('X');if(stopped())return null;const result=P.analyze(mods,pulses,samples,{config,spans});return {result,pairs:withSigns(result,pulses,samples,mods),pulses,samples};}
  const api={diffPowers,backPower,commonOf,diffTicks,handTicks,diffAngle,diffShare,diffVerdict,DIFF_GENTLE,DIFF_MAX,servoTravel,measurePairing,feedback,isSwerve,rowsFor,blocked,usableModules,NEEDS,LABELS,configProblems,resultLines,withSigns,simLink,pairingApi,DATE,angleOf};
  if(typeof module==='object'&&module.exports){module.exports=api;return;}

  // ================= the pane =================
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const MARK={done:['✓','passed'],stopped:['–','canceled'],failed:['✗','failed'],skipped:['–','skipped'],blocked:['–','blocked'],now:[null,'running']};
  // host: {project() (the calibration's target: the simulated robot's own in simulation), realProject(), sim(), debug() (the
  //   robot's Torque Debug: send, values, listen, running), readout(), config() ({name, xml, names}), save(), setWheel(key,
  //   {reversed, enc}), setSteerZero(zero), tune(keys, names) (Promise of {key: {ok, text}}), stopTune(), putConfig({name, xml,
  //   renames}) (Promise of {ok, text}), needDebug(on), openManual(), hasManual() (false: the per-step page has no steps for this robot)}
  function create({box,preview,dialog,host}){
    // simStraight: the simulated pods' angles when Set straight was pressed (the person turning them straight, in simulation).
    let run=null,asking=null,said='',sim=null,simLinkNow=null,popup=null,shown=false,liveTimer=0,simStraight=null;
    const P=()=>pairingApi(),C=()=>CF(),proj=()=>host.project(),fb=()=>feedback(host.realProject?.()||proj());
    const rec=()=>{const p=run?.project||proj(),c=p.calibration||(p.calibration={});return c.chassis||(c.chassis={});},podRec=k=>{const r=rec();r.pods??={};return r.pods[k]??={};};
    const kept=()=>rec().swerveRun||null,states=()=>run?.states||kept()?.rows||{};
    const pairs=()=>rec().pairing?.pairs||null;
    // The link the run drives: the robot's Torque Debug, or the simulated pods when no robot is connected.
    // The simulated robot is wired as Setup says unless a test asks otherwise (__torqueSwerveSim: simPods' options, reversed).
    let simKey='';const link=()=>{if(!host.sim())return host.debug();const f=fb(),o=root.__torqueSwerveSim||{},key=JSON.stringify([f.modules,o]);if(simLinkNow&&key!==simKey&&!run){simLinkNow.end();simLinkNow=null;simStraight=null;}if(!simLinkNow){simKey=key;sim=P().simPods(f.modules,{sense:Object.fromEntries(f.modules.map(m=>[m.key,1])),...o});simLinkNow=simLink(sim,f,{reversed:o.reversed||{}});}return simLinkNow;};
    const send=line=>link()?.send?.(line);
    const encName=m=>pairs()?.[m.key]?.encoder||m.encoder?.name||null;
    const spanOf=m=>m.encoder?.voltage||3.3;
    const reversed=m=>{const x=rec().pods?.[m.key];if(host.sim()&&typeof x?.simReversed==='boolean')return x.simReversed;return !!(host.realProject?.()||proj()).robot?.devices?.[m.key]?.reversed;};
    const servoRange=m=>m.steer?.range||servoTravel(host.realProject?.()||proj(),m.steer||{});
    const say=t=>{said=t;const el=box.querySelector('[data-swr-status]');if(el)el.textContent=t;};
    // A run ends when Stop is pressed, and on a robot when its readings stop (the hub's watchdog has stopped its outputs).
    // A robot plugged in or unplugged mid-run (simulation and the real robot swap) ends it too, so no answer lands on the other one.
    const stopped=()=>{if(!run||run.stop)return true;const swapped=host.sim()!==run.sim;if(swapped||!host.sim()&&!host.debug()?.running?.()){run.stop=true;run.lost=swapped?'swap':true;send('X');if(asking){const a=asking;asking=null;a.res(null);}return true;}return false;};
    // Re-sends a power every 100 ms for ms milliseconds (Torque Debug lets a power go after 300 ms), then 0.
    async function pulse(lines,ms,off){const t0=performance.now();while(!stopped()&&performance.now()-t0<ms){for(const l of lines)send(l);await sleep(80);}for(const l of off)send(l);}
    // Holds a coaxial module at an angle from straight with Torque Debug's loop (DeckChassisCal.steerLoop), or a position servo there.
    function hold(m,deg){const x=rec().pods?.[m.key]||{};
      if(m.steer?.kind==='servo'){const s=rec().steer?.straight?.[m.steer.name]??.5,pos=Math.max(0,Math.min(1,s+(x.servoSense||1)*deg/servoRange(m)));send(`S\t${m.steer.name}\t${pos.toFixed(4)}`);return true;}
      const n=encName(m),z=rec().steer?.zero?.[n];if(!m.steer||!n||!Number.isFinite(z))return false;const span=spanOf(m),target=K().steerTarget(z,deg,span,x.sense||1),g=x.pid?.g??pairs()?.[m.key]?.g??1;
      const pid=x.pid?.v===6&&x.pid.leadP>0?x.pid:undefined;send(K().steerLoop({servo:m.steer.name,name:n},target,g,span,pid,2));return true;}
    const angleNow=(m,v)=>{const n=encName(m),z=rec().steer?.zero?.[n];return n&&Number.isFinite(v['a:'+n])&&Number.isFinite(z)?angleOf(v['a:'+n],z,spanOf(m),rec().pods?.[m.key]?.sense||1):NaN;};
    // Waits until every held module is near its angle, or ms passes.
    async function settle(mods,deg,ms=2500){const t0=performance.now();while(!stopped()&&performance.now()-t0<ms){const v=link().values()||{};if(mods.every(m=>m.steer?.kind==='servo'||!m.encoder||Math.abs(wrapDeg(angleNow(m,v)-deg))<6))break;await sleep(80);}await sleep(250);}
    const wrapDeg=d=>wrap(d,360);
    // The student's answer to the question on screen.
    function ask(q){return new Promise(res=>{asking={...q,res};paint();}).then(a=>stopped()?null:a);}
    function answer(v){const a=asking;asking=null;a?.res(v);paint();}
    // ---- the steps ----
    async function stepPair(f){const mods=f.modules.filter(m=>m.encoder),got=await measurePairing(link(),f.modules,P(),{stopped,config:host.config?.()?.xml||null,rawPorts:!host.sim(),say:(i,n,m)=>say(`Turning ${modWords(m)} a little to see which encoder moves (${i} of ${n})…`)});
      if(!got)return {state:'stopped'};const res=got.result,r=rec();r.pairing={at:new Date().toISOString(),pairs:got.pairs,problems:res.problems||[]};save();
      const lost=mods.filter(m=>!r.pairing.pairs[m.key]?.encoder),bad=res.problems?.length||0;
      return {state:lost.length===mods.length?'failed':'done',text:lost.length?`No encoder moved with ${lost.map(m=>m.name.toLowerCase()).join(', ')}. The steps that steer ${lost.length>1?'those modules':'that module'} leave it out.`:bad?`Found every module’s encoder. ${bad} configuration problem${bad>1?'s':''} kept for the end.`:'Found every module’s encoder, as the configuration names them.'};}
    async function stepStraight(f){const mods=usableModules(f,pairs()),coax=mods.filter(m=>m.steer&&m.encoder),servos=mods.filter(m=>m.steer?.kind==='servo'),diffBare=mods.filter(m=>m.second&&!m.encoder),diffEnc=mods.filter(m=>m.second&&m.encoder);
      for(const m of servos){const s=rec().steer?.straight?.[m.steer.name]??.5;run.servo[m.key]=s;send(`S\t${m.steer.name}\t${s.toFixed(4)}`);}
      send('X');for(const m of servos)send(`S\t${m.steer.name}\t${run.servo[m.key].toFixed(4)}`);
      const a=await ask({id:'straight',kind:'straight',servos:servos.map(m=>m.key)});if(a===null)return {state:'stopped'};
      const v=link().values()||{},r=rec(),zero={...(r.steer?.zero||{})},straight={...(r.steer?.straight||{})};if(host.sim())simStraight=simLinkNow?.angles?.()||null;
      for(const m of [...coax,...diffEnc]){const n=encName(m);if(!Number.isFinite(v['a:'+n]))return {state:'failed',text:`No reading came from ${n}. Check its cable, then run this again.`};zero[n]=+v['a:'+n].toFixed(4);}
      for(const m of servos)straight[m.steer.name]=+run.servo[m.key].toFixed(4);
      if(diffBare.length)run.session=Object.fromEntries(diffBare.map(m=>[m.key,{a:v[`m:${m.drive.name}:pos`],b:v[`m:${m.second.name}:pos`]}]));
      r.steer={...r.steer,at:new Date().toISOString(),zero,...(servos.length?{straight}:{})};for(const m of mods){const x=podRec(m.key);delete x.left;delete x.right;}
      if(!host.sim()&&Object.keys(zero).length)host.setSteerZero?.(zero);save();
      return {state:'done',session:diffBare.length>0,text:diffBare.length?'Kept until the robot is turned off: point the wheels straight each time it is turned on.':`Straight ahead is set for ${mods.length} module${mods.length>1?'s':''}.`};}
    // Turns every module a quarter turn left (or, for a differential module, until its encoder or its motors say so).
    async function turnLeft(mods,deg=90){const loops=[];
      for(const m of mods)if(m.steer)hold(m,deg);
      const diffs=mods.filter(m=>m.second);run.diffWay=Object.fromEntries(diffs.map(m=>[m.key,(rec().pods?.[m.key]?.diffSteer===-1?-1:1)*Math.sign(deg||1)]));if(diffs.length){const v0=link().values()||{},start=Object.fromEntries(diffs.map(m=>[m.key,m.encoder?v0['a:'+encName(m)]:(v0[`m:${m.drive.name}:pos`]+v0[`m:${m.second.name}:pos`])/2]));
        const t0=performance.now(),going=new Set(diffs.map(m=>m.key));while(!stopped()&&going.size&&performance.now()-t0<(deg?1500:2500)){const v=link().values()||{};
          for(const m of diffs){if(!going.has(m.key))continue;const way=run.diffWay[m.key],pw=(.2*way).toFixed(2);
            const moved=m.encoder?Math.abs(wrap(v['a:'+encName(m)]-start[m.key],spanOf(m))/spanOf(m)*360):NaN;if(m.encoder&&moved>=Math.abs(deg||90)||!m.encoder&&performance.now()-t0>500){send(`M\t${m.drive.name}\t0`);send(`M\t${m.second.name}\t0`);going.delete(m.key);run.diffMoved[m.key]=m.encoder?wrap(v['a:'+encName(m)]-start[m.key],spanOf(m)):0;continue;}
            send(`M\t${m.drive.name}\t${pw}`);send(`M\t${m.second.name}\t${pw}`);}await sleep(100);}
        for(const m of diffs){send(`M\t${m.drive.name}\t0`);send(`M\t${m.second.name}\t0`);}}
      await settle(mods.filter(m=>m.steer),deg);return loops;}
    // Back to straight: the coaxial ones are held at 0; a differential one turns back as far as it went.
    async function backStraight(mods){for(const m of mods)if(m.steer)hold(m,0);
      const diffs=mods.filter(m=>m.second);for(const m of diffs){const v0=link().values()||{},enc=m.encoder,start=enc?v0['a:'+encName(m)]:0,want=enc?-(run.diffMoved[m.key]||0):0,ref=run.session?.[m.key];const t0=performance.now();
        while(!stopped()&&performance.now()-t0<2000){const v=link().values()||{};let left;if(enc)left=want-wrap(v['a:'+encName(m)]-start,spanOf(m));else if(ref)left=-(((v[`m:${m.drive.name}:pos`]+v[`m:${m.second.name}:pos`])/2)-(ref.a+ref.b)/2);else break;
          if(Math.abs(left)<(enc?.02:15))break;const pw=backPower(left,{encoder:enc,moved:run.diffSign?.[m.key]||1,way:run.diffWay?.[m.key]||1}).toFixed(2);send(`M\t${m.drive.name}\t${pw}`);send(`M\t${m.second.name}\t${pw}`);await sleep(100);}
        send(`M\t${m.drive.name}\t0`);send(`M\t${m.second.name}\t0`);}
      await settle(mods.filter(m=>m.steer),0);}
    async function stepDirections(f){let mods=usableModules(f,pairs());run.diffMoved={};run.diffSign={};
      for(let round=0;round<2;round++){say(round?'Turning the corrected modules a quarter turn to the left…':'Turning every module a quarter turn to the left…');await turnLeft(mods,90);send('X');if(stopped())return {state:'stopped'};
        for(const m of mods.filter(x=>x.second&&x.encoder))run.diffSign[m.key]=Math.sign(run.diffMoved[m.key]||1);
        const a=await ask({id:'directions',kind:'mark',modules:mods.map(m=>m.key),q:round?'Did these modules turn left now?':'Did every module turn left?',yes:round?'Yes, they did':'Yes, every one',no:'No, some turned right',pick:'Mark the modules that turned right'});
        if(a===null){send('X');return {state:'stopped'};}
        const wrong=new Set(a);for(const m of mods){const x=podRec(m.key);
          if(wrong.has(m.key)){if(m.steer?.kind==='servo')x.servoSense=-(x.servoSense||1);else if(m.second){x.diffSteer=-(x.diffSteer||1);if(m.encoder)x.sense=-(Math.sign(run.diffMoved[m.key]||1));}else x.sense=-(x.sense||1);delete x.left;delete x.right;}
          else{if(m.steer?.kind==='servo')x.servoSense=x.servoSense||1;else if(m.second){x.diffSteer=x.diffSteer||1;if(m.encoder)x.sense=Math.sign(run.diffMoved[m.key]||1);}else x.sense=x.sense||1;x.left=true;x.right=true;}}
        save();
        // Back to straight the way each went (a flipped differential module's own power turned it there).
        await backStraight(mods);if(stopped())return {state:'stopped'};
        if(!wrong.size){send('X');return {state:'done',text:round?'Corrected, and every module turns left now.':'Every module turns left when it is told to.'};}
        mods=mods.filter(m=>wrong.has(m.key));}
      send('X');return {state:'failed',text:`${mods.map(m=>m.name).join(', ')} still turned the wrong way. Check that the encoder turns with the module, then run this again.`};}
    async function stepTune(f){const usable=usableModules(f,pairs()),diffs=usable.filter(m=>m.second);if(diffs.length)return stepTuneDiff(diffs);
      const mods=usable.filter(m=>m.steer?.kind==='crservo'&&m.encoder);if(!mods.length)return {state:'skipped',text:'No module has a continuous servo and an encoder to tune.'};
      if(host.sim()){say('Tuning every simulated module’s steering…');const out=await simTuneCoax(mods);send('X');if(stopped())return {state:'stopped'};const bad=mods.filter(m=>!out[m.key]?.ok);
        return bad.length?{state:'failed',text:bad.map(m=>`${m.name}: ${out[m.key]?.text||'it did not finish.'}`).join(' ')}:{state:'done',text:`Tuned ${mods.length} simulated module${mods.length>1?'s':''}.`};}
      say('Tuning every module’s steering. This takes about two minutes, one module measuring at a time…');
      const names=Object.fromEntries(mods.map(m=>[m.key,encName(m)])),out=await host.tune(mods.map(m=>m.key),names);if(stopped())return {state:'stopped'};
      const bad=mods.filter(m=>!out?.[m.key]?.ok);return bad.length?{state:'failed',text:bad.map(m=>`${m.name}: ${out?.[m.key]?.text||'it did not finish.'}`).join(' ')}:{state:'done',text:`Tuned ${mods.length} module${mods.length>1?'s':''}.`};}
    // ---- Tune the steering on the simulated robot (coaxial): a short tune of its own on the simulated pods, not the robot's
    // two-minute tuner. It measures what that tuner measures (the power that starts each pod, its slowest turn, its top speed
    // and how far it runs on, a push from rest), takes the steering law's numbers from those (DeckChassisCal.steerGains), and
    // checks them with quarter turns held by the law. Saved in the simulated robot's own calibration, marked sim:true.
    async function simTuneCoax(mods){const out={};await Promise.all(mods.map(async m=>{try{out[m.key]=await simTuneOne(m);}catch(e){out[m.key]={ok:false,text:e?.message||String(e)};}}));return out;}
    async function simTuneOne(m){const n=encName(m),span=spanOf(m),per=span/360,key='a:'+n,servo=m.steer.name,read=()=>link().values()?.[key],trav=(a,b)=>wrap(b-a,span);
      // One power for a time (sent again every 100 ms), then off: how far it went, its speed at the end, how far it ran on.
      const burst=async(power,secs)=>{const v0=read(),tr=[],t0=performance.now();let sent=-1e9;while(!stopped()&&performance.now()-t0<secs*1000){if(performance.now()-sent>=90){send(`C\t${servo}\t${power.toFixed(3)}`);sent=performance.now();}await sleep(20);tr.push([(performance.now()-t0)/1000,trav(v0,read())]);}
        send(`C\t${servo}\t0`);const vEnd=read();await sleep(300);const vStop=read(),k=tr.length,mid=tr[Math.floor(k/2)],end=tr[k-1];return {t:trav(v0,vStop),v:end&&mid&&end[0]>mid[0]?(end[1]-mid[1])/(end[0]-mid[0]):0,c:trav(vEnd,vStop)};};
      const startOf=async sign=>{for(let u=.03;u<=.5&&!stopped();u+=.015){const b=await burst(sign*u,.15);if(Math.abs(b.t)>per)return {u:+u.toFixed(3),dir:Math.sign(b.t)};}return {u:0,dir:0};};
      const sP=await startOf(1),sN=await startOf(-1);if(stopped())return {ok:false};if(!sP.u&&!sN.u)return {ok:false,text:'It did not turn at half power.'};
      const creepOf=async(sign,from)=>{let c=from+.01;for(let i=0;i<5&&!stopped();i++,c+=.015){const b=await burst(sign*c,.45);if(Math.abs(b.v)>=20*per)return {c:+c.toFixed(3),v:Math.abs(b.v)};}return {c:+Math.min(.6,c).toFixed(3),v:20*per};};
      const cP=await creepOf(1,sP.u||sN.u),cN=await creepOf(-1,sN.u||sP.u),mids=[];for(const [sign,x] of [[1,cP],[-1,cN]]){const b=await burst(sign*Math.min(1,x.c+.1),.3);mids.push((Math.abs(b.v)-x.v)/.1);}
      const tops=[],stops={1:[],[-1]:[]};for(const sign of [1,-1,1,-1]){const b=await burst(sign,.22);const v=Math.abs(b.v);if(v>40*per){tops.push(v);stops[sign].push(Math.abs(b.c)/v);}}
      const rests={1:[],[-1]:[]};for(const sign of [1,-1]){const b=await burst(sign*(sign>0?cP.c:cN.c),.06);if(Math.abs(b.t)>per*.5)rests[sign].push(Math.abs(b.t)/.06);}
      if(stopped())return {ok:false};if(!tops.length)return {ok:false,text:'It barely moved at full power.'};
      const avg=a=>a.reduce((t,x)=>t+x,0)/a.length,mid=a=>a.length?[...a].sort((x,y)=>x-y)[a.length>>1]:NaN,vmax=avg(tops),slopes=mids.filter(x=>x>50*per),g=sP.dir||-sN.dir||1;
      const pid={...K().steerGains({cP:cP.c,cN:cN.c,vP:Math.min(cP.v,vmax*.5),vN:Math.min(cN.v,vmax*.5),slope:slopes.length?avg(slopes):Math.max(100*per,(vmax-Math.max(cP.v,cN.v))/.3),vmax,stopP:mid(stops[1]),stopN:mid(stops[-1]),rP:rests[1].length?avg(rests[1]):NaN,rN:rests[-1].length?avg(rests[-1]):NaN,span}),g};
      // Quarter turns each way and back, held by the steering law with these numbers.
      const z=rec().steer?.zero?.[n],sense=rec().pods?.[m.key]?.sense||1,settles=[];if(!Number.isFinite(z))return {ok:false,text:'Point the wheels straight first.'};
      for(const deg of [90,0,-90,0]){if(stopped())return {ok:false};const target=K().steerTarget(z,deg,span,sense),tr=[],t0=performance.now();send(K().steerLoop({servo,name:n},target,g,span,pid,2));
        for(;!stopped()&&performance.now()-t0<2500;await sleep(40)){const x=K().steerAngle(read(),target,span);tr.push([(performance.now()-t0)/1000,x]);const st=K().stepStats(tr,2);if(st?.settle!==null&&st?.held>.3)break;}
        const st=K().stepStats(tr,2);if(st?.settle===null)return {ok:false,text:`It did not settle at ${deg}° in the simulation.`};settles.push(st.settle);}
      send(`C\t${servo}\t0`);const x=podRec(m.key);x.pid={...pid,v:6,vmaxDeg:Math.round(vmax/per),settle:+Math.max(...settles).toFixed(2),sim:true};x.left=true;x.right=true;save();return {ok:true};}
    // ---- a differential module's steering, on Torque's side: both motors sent again every 50 ms (spec contract 9) ----
    const DT=50;
    // The gains a module steers by: its tune's, else gentle ones (never more than a fifth of power).
    const diffGains=m=>{const t=rec().pods?.[m.key]?.diffTune;return t&&Number.isFinite(t.kP)&&Number.isFinite(t.kS)?{kP:t.kP,kS:t.kS,maxPower:Math.min(DIFF_MAX,t.maxPower||DIFF_MAX),tolDeg:t.tolDeg||2}:DIFF_GENTLE;};
    // Its angle now (degrees, left +): its encoder's, or its common count's from straight (this run's, run.session).
    function diffAngleNow(m,v){if(m.encoder)return angleNow(m,v);const t=run?.diffTicks?.[m.key]||rec().pods?.[m.key]?.diffTune,ref=run?.session?.[m.key];return t&&ref?diffAngle(commonOf(m,v),(ref.a+ref.b)/2,t):NaN;}
    const diffSend=(m,s,d=0)=>{const [a,b]=diffPowers(rec().pods?.[m.key],s,d);send(`M\t${m.drive.name}\t${a.toFixed(3)}`);send(`M\t${m.second.name}\t${b.toFixed(3)}`);};
    const diffOff=mods=>{for(const m of mods){send(`M\t${m.drive.name}\t0`);send(`M\t${m.second.name}\t0`);}};
    // A steering share for a time on each module (sent again every 100 ms), then off. share(m) or one number for all.
    async function diffPulse(mods,share,ms){const t0=performance.now();while(!stopped()&&performance.now()-t0<ms){for(const m of mods)diffSend(m,typeof share==='function'?share(m):share);await sleep(80);}diffOff(mods);}
    // Holds modules at angles (targets {key: degrees}) with gains {key: gains}, adding a drive share ({key: d}) when asked.
    // Ends once every module has stayed inside its tolerance for a quarter second (untilSettled) or after ms, and stops the
    // motors either way. -> {settled, traces: {key: [[seconds, error]]}}
    async function diffLoop(mods,targets,gains,{ms=3000,drive=null,untilSettled=true}={}){const t0=performance.now(),traces=Object.fromEntries(mods.map(m=>[m.key,[]])),inside={};let settled=false;
      while(!stopped()&&performance.now()-t0<ms){const v=link().values()||{},now=(performance.now()-t0)/1000;let all=true;
        for(const m of mods){const g=gains[m.key],a=diffAngleNow(m,v);if(!Number.isFinite(a)){all=false;diffSend(m,0,drive?.[m.key]||0);continue;}const err=wrapDeg(targets[m.key]-a);traces[m.key].push([now,err]);
          if(Math.abs(err)<=g.tolDeg)inside[m.key]??=now;else delete inside[m.key];if(!(inside[m.key]!==undefined&&now-inside[m.key]>=.25))all=false;diffSend(m,diffShare(err,g),drive?.[m.key]||0);}
        if(untilSettled&&all){settled=true;break;}await sleep(DT);}
      diffOff(mods);return {settled,traces};}
    // Tune the steering, differential: how far the motors count as each module turns (by its encoder, or a full turn by hand),
    // the least power that turns it, then gentle steps to 30° and 90° each way that pick numbers that settle without bouncing.
    async function stepTuneDiff(mods){const ticks={},kS={},fail=text=>{diffOff(mods);send('X');return {state:'failed',text};};run.diffTicks={};
      for(const m of mods.filter(x=>!x.encoder)){send('X');const c0=commonOf(m,link().values()||{});
        const a=await ask({id:'tune',kind:'done',q:`Turn the ${m.name.toLowerCase()} module one full turn to the left by hand, until its wheel points straight ahead again, then press Done.`});if(a===null)return {state:'stopped'};
        say('Reading the motors’ counts…');if(host.sim())await simLinkNow?.handTurn?.(m.key,360);const v1=link().values()||{},got=handTicks(c0,commonOf(m,v1));
        if(!got)return fail(`${m.name}: its motor counts hardly changed in a full turn. Check both motors’ encoder cables, then run this again.`);
        ticks[m.key]=got;run.diffTicks[m.key]=got;run.session={...run.session,[m.key]:{a:v1[`m:${m.drive.name}:pos`],b:v1[`m:${m.second.name}:pos`]}};}
      // The least power that turns each module from rest, each way: short pulses, a little more each time.
      say('Finding the power that starts each module turning…');
      const turned=(m,v0,v1)=>m.encoder?wrapDeg(angleNow(m,v1)-angleNow(m,v0)):diffAngle(commonOf(m,v1),commonOf(m,v0),run.diffTicks[m.key]);
      for(const way of [1,-1]){let left=mods.slice();for(let u=.04;u<=DIFF_MAX+1e-9&&left.length;u+=.02){if(stopped())return {state:'stopped'};const v0=link().values()||{};await diffPulse(left,way*u,250);await sleep(250);const v1=link().values()||{};
          const went=left.filter(m=>Math.abs(turned(m,v0,v1))>=1.5);for(const m of went)kS[m.key]=Math.max(kS[m.key]||0,+u.toFixed(3));left=left.filter(m=>!went.includes(m));}
        if(stopped())return {state:'stopped'};if(left.length)return fail(`${left.map(m=>m.name).join(', ')} did not turn at ${Math.round(DIFF_MAX*100)}% power. Check that the module turns freely, then run this again.`);}
      // With an encoder: the motors' common count against the encoder's angle, pulses each way.
      const enc=mods.filter(m=>m.encoder);if(enc.length){say('Measuring how far each module’s motors count as it turns…');const seen=Object.fromEntries(enc.map(m=>[m.key,[]]));
        for(const way of [1,-1,1,-1]){if(stopped())return {state:'stopped'};const v0=link().values()||{};await diffPulse(enc,m=>way*Math.min(DIFF_MAX,kS[m.key]+.06),350);await sleep(300);const v1=link().values()||{};
          for(const m of enc)seen[m.key].push({deg:wrapDeg(angleNow(m,v1)-angleNow(m,v0)),ticks:commonOf(m,v1)-commonOf(m,v0)});}
        for(const m of enc){const got=diffTicks(seen[m.key]);if(!got)return fail(`${m.name}: its motors’ counts did not follow its encoder. Check both motors’ encoder cables, then run this again.`);ticks[m.key]=got;run.diffTicks[m.key]=got;}}
      // Gentle steps, all modules together: 30° each way until each settles without bouncing, then 90° each way to check.
      const g=Object.fromEntries(mods.map(m=>[m.key,{kP:+(DIFF_MAX/45).toFixed(5),kS:+Math.min(.25,kS[m.key]+.01).toFixed(3),maxPower:DIFF_MAX,tolDeg:2}])),good=new Set();
      const moves=async list=>{const out=Object.fromEntries(mods.map(m=>[m.key,[]]));for(const deg of list){if(stopped())return null;const r=await diffLoop(mods,Object.fromEntries(mods.map(m=>[m.key,deg])),g,{ms:3000});for(const m of mods)out[m.key].push(K().stepStats(r.traces[m.key],g[m.key].tolDeg));}return out;};
      for(let round=0;round<6&&good.size<mods.length;round++){say(`Steering each module to 30° and back, try ${round+1}…`);const st=await moves([30,0,-30,0]);if(!st)return {state:'stopped'};
        for(const m of mods){if(good.has(m.key))continue;const v=diffVerdict(st[m.key],g[m.key]);if(v.verdict==='ok')good.add(m.key);else g[m.key]=v.next;}}
      if(good.size<mods.length)return fail(`${mods.filter(m=>!good.has(m.key)).map(m=>m.name).join(', ')} did not settle at 30° without swinging past. Check that the module turns freely, then run this again.`);
      for(let round=0;round<2;round++){say('Checking 90° each way…');const st=await moves([90,0,-90,0]);if(!st)return {state:'stopped'};const bad=mods.filter(m=>diffVerdict(st[m.key],g[m.key]).verdict!=='ok');if(!bad.length)break;
        if(round)return fail(`${bad.map(m=>m.name).join(', ')} did not settle at 90° without swinging past. Check that the module turns freely, then run this again.`);for(const m of bad)g[m.key]=diffVerdict(st[m.key],g[m.key]).next;}
      if(stopped())return {state:'stopped'};const at=new Date().toISOString();
      for(const m of mods){const x=podRec(m.key),k=g[m.key];x.diffTune={at,sim:host.sim(),ticksPerDeg:ticks[m.key].ticksPerDeg,tickSign:ticks[m.key].tickSign,kP:k.kP,kS:k.kS,maxPower:k.maxPower,tolDeg:k.tolDeg};}save();
      await diffLoop(mods,Object.fromEntries(mods.map(m=>[m.key,0])),g,{ms:2500});send('X');
      return {state:'done',text:`Tuned ${mods.length} ${host.sim()?'simulated ':''}module${mods.length>1?'s':''}.`};}
    async function stepWheels(f){const mods=f.modules;for(const m of mods)if(m.steer)hold(m,0);await settle(mods.filter(m=>m.steer),0,1500);
      const v0=link().values()||{};say('Spinning every wheel slowly forward…');
      const line=(m,p)=>m.second?[`M\t${m.drive.name}\t${(p*(rec().pods?.[m.key]?.diffDrive||1)).toFixed(2)}`,`M\t${m.second.name}\t${(-p*(rec().pods?.[m.key]?.diffDrive||1)).toFixed(2)}`]:[`M\t${m.drive.name}\t${(p*(reversed(m)?-1:1)).toFixed(2)}`];
      run.rolling=true;await pulse(mods.flatMap(m=>line(m,.25)),1000,mods.flatMap(m=>line(m,0)));run.rolling=false;send('X');if(stopped())return {state:'stopped'};
      const v1=link().values()||{},ticks=Object.fromEntries(mods.map(m=>[m.key,(v1[`m:${m.drive.name}:pos`]-v0[`m:${m.drive.name}:pos`])*(m.second?1:reversed(m)?-1:1)]));
      const a=await ask({id:'wheels',kind:'mark',modules:mods.map(m=>m.key),q:'Did every wheel roll forward?',yes:'Yes, every one',no:'No, some rolled backward',pick:'Mark the wheels that rolled backward'});if(a===null){send('X');return {state:'stopped'};}
      const back=new Set(a);for(const m of mods){const x=podRec(m.key),t=ticks[m.key],enc=Number.isFinite(t)&&Math.abs(t)>2?(t<0?-1:1):undefined;
        if(m.second){if(back.has(m.key))x.diffDrive=-(x.diffDrive||1);else x.diffDrive=x.diffDrive||1;x.drive=true;continue;}
        const rev=back.has(m.key)?!reversed(m):reversed(m);if(back.has(m.key))x.flippedDrive=true;else delete x.flippedDrive;
        if(host.sim()){x.simReversed=rev;x.drive=true;if(enc)x.enc=enc;}else host.setWheel(m.key,{reversed:rev,...(enc?{enc}:{})});}
      save();send('X');return {state:'done',text:back.size?`Reversed ${[...back].map(k=>mods.find(m=>m.key===k).name.toLowerCase()).join(', ')}, so every wheel rolls forward now.`:'Every wheel rolls forward on forward power.'};}
    async function stepTogether(f){const diffs=usableModules(f,pairs()).filter(m=>m.second);if(diffs.length)return stepTogetherDiff(diffs);const mods=usableModules(f,pairs()),ch=K().chassisOf(host.realProject?.()||proj(),C()),moves=K().togetherMoves(ch),r=rec();r.moves={};
      for(const mv of moves){if(stopped())return {state:'stopped'};say(`${mv.label}: pointing the wheels…`);for(const m of mods)hold(m,mv.deg||0);await settle(mods,mv.deg||0,2000);
        const pw=mods.map(m=>`M\t${m.drive.name}\t${(.3*(reversed(m)?-1:1)*(mv.wheels.find(w=>w.key===m.key)?.power??1)).toFixed(2)}`);say(`${mv.label}…`);
        run.rolling=true;await pulse(pw,1000,mods.map(m=>`M\t${m.drive.name}\t0`));run.rolling=false;send('X');if(stopped())return {state:'stopped'};
        const a=await ask({id:'together',kind:'yesno',q:`${mv.label}: did every wheel do this? Every wheel ${mv.wheels[0]?.does||'rolls'}.`,yes:'Yes, all of them',no:'No, one did not'});
        if(a===null){send('X');return {state:'stopped'};}if(!a){for(const m of mods)hold(m,0);await settle(mods,0,1500);send('X');save();return {state:'failed',text:`${mv.label}: one wheel did something else. Run Wheel directions again, then this.`};}
        r.moves[mv.id]=true;save();}
      for(const m of mods)hold(m,0);await settle(mods,0,1500);send('X');return {state:'done',text:'Forward, backward, left and right all drive together.'};}
    // Wheels together, differential: each module held at the move's angle by Torque's loop (both motors sent again every
    // 50 ms), then a drive share of 0.3 for about a second, still held; then every output off and the same question.
    async function stepTogetherDiff(mods){const moves=K().togetherMoves(K().chassisOf(host.realProject?.()||proj(),C())),r=rec(),g=Object.fromEntries(mods.map(m=>[m.key,diffGains(m)])),v0=link().values()||{};r.moves={};
      const untuned=mods.filter(m=>!m.encoder&&!run?.diffTicks?.[m.key]&&!rec().pods?.[m.key]?.diffTune);if(untuned.length)return {state:'failed',text:`Run Tune the steering first: without an encoder, Torque needs it to know how far ${untuned.map(m=>m.name.toLowerCase()).join(', ')} turns.`};
      const lost=mods.filter(m=>!Number.isFinite(diffAngleNow(m,v0)));if(lost.length)return {state:'failed',text:`Torque does not know where straight is on ${lost.map(m=>m.name.toLowerCase()).join(', ')}. Without an encoder it knows only until the robot is turned off: run Point the wheels straight again, then this.`};
      const zero=Object.fromEntries(mods.map(m=>[m.key,0]));
      for(const mv of moves){if(stopped())return {state:'stopped'};say(`${mv.label}: pointing the wheels…`);const targets=Object.fromEntries(mods.map(m=>[m.key,mv.deg||0]));
        const at=await diffLoop(mods,targets,g,{ms:3000});if(stopped()){send('X');return {state:'stopped'};}
        if(!at.settled){send('X');return {state:'failed',text:`${mv.label}: the modules did not reach ${mv.deg||0}° within 3 seconds. Run Tune the steering, then this again.`};}
        say(`${mv.label}…`);run.rolling=true;await diffLoop(mods,targets,g,{ms:1000,untilSettled:false,drive:Object.fromEntries(mods.map(m=>[m.key,.3*(mv.wheels.find(w=>w.key===m.key)?.power??1)]))});run.rolling=false;send('X');if(stopped())return {state:'stopped'};
        const a=await ask({id:'together',kind:'yesno',q:`${mv.label}: did every wheel do this? Every wheel ${mv.wheels[0]?.does||'rolls'}.`,yes:'Yes, all of them',no:'No, one did not'});
        if(a===null){send('X');return {state:'stopped'};}if(!a){await diffLoop(mods,zero,g,{ms:2000});send('X');save();return {state:'failed',text:`${mv.label}: one wheel did something else. Run Wheel directions again, then this.`};}
        r.moves[mv.id]=true;save();}
      await diffLoop(mods,zero,g,{ms:2500});send('X');return {state:'done',text:'Forward, backward, left and right all drive together.'};}
    const STEPS={pair:stepPair,straight:stepStraight,directions:stepDirections,tune:stepTune,wheels:stepWheels,together:stepTogether};
    // ---- running ----
    function keep(){const r=rec();r.swerveRun={at:new Date().toISOString(),sim:host.sim(),rows:JSON.parse(JSON.stringify(run.states))};save();}
    const save=()=>host.save();
    async function start(only=null){if(run)return;const f=fb();if(!f)return;popup=null;said='';const rows=rowsFor(f),prev=kept()?.rows||{};
      run={stop:false,only,states:only?{...prev}:{},servo:{},diffMoved:{},session:null,sim:host.sim(),project:proj()};if(!host.sim())host.needDebug?.(true);
      if(!host.sim()&&!host.debug()?.running?.()){run=null;said='Torque Debug is not running on the robot yet. Wait until Calibrate says it is, then press it again.';return paint();}
      for(const row of rows)if(!only||row.id===only){if(row.skip)run.states[row.id]={state:'skipped',text:row.skip};else if(!only)delete run.states[row.id];}
      paint();
      try{for(const row of rows){if(run.stop)break;if(only&&row.id!==only)continue;if(row.skip||row.id==='results')continue;
          const why=blocked(row.id,run.states,row.id==='pair'?null:usableModules(f,pairs()),rows.map(r=>r.id),row.needs);if(why){run.states[row.id]={state:'blocked',text:why};if(only)break;continue;}
          run.now=row.id;run.states[row.id]={state:'now'};paint();let out;try{out=await STEPS[row.id](f);}catch(e){send('X');out={state:'failed',text:`It stopped: ${e?.message||e}`};}
          run.states[row.id]=run.stop?{state:'stopped',text:run.lost==='swap'?(run.sim?'A robot was connected during the simulated run, so Torque stopped it. Press Run Chassis Tuning again.':'The robot was disconnected during the run, so Torque stopped.'):run.lost?'The robot stopped sending readings, so Torque stopped.':'Stopped.'}:out;keep();paint();}
        if(!run.stop&&!only)run.states.results={state:'done'};
      }finally{send('X');const was=run;run=null;asking=null;if(was){if(was.stop)for(const [k,v] of Object.entries(was.states))if(v.state==='now')was.states[k]={state:'stopped',text:'Stopped.'};if(was.lost!=='swap'){const c=was.project.calibration??={};(c.chassis??={}).swerveRun={at:new Date().toISOString(),sim:was.sim,rows:was.states};save();}}
        said='';paint();if(was&&!was.stop&&!only)endPopup();}}
    function stop(){if(!run)return;run.stop=true;send('X');host.stopTune?.();if(asking){const a=asking;asking=null;a.res(null);}paint();}
    // ---- the end pop-up: Torque found an error with your configuration ----
    function endPopup(){const f=fb(),probs=configProblems(f,rec().pairing,host.readout?.());if(!probs.length||!dialog)return;
      const cfg=host.config?.()||null,fixes=cfg?.xml?P().fixes(f.modules,{pairs:rec().pairing?.pairs||{},problems:rec().pairing?.problems||[]},cfg.xml):[],kind=f.family,name=P().configName(kind,new Date(),cfg?.names||[]);
      popup={probs,fixes,name,cfg};showPopup();}
    function showPopup(){if(!popup||!dialog)return;const {probs,fixes,name}=popup,can=fixes.length>0&&!!popup.cfg?.xml;
      dialog.innerHTML=`<form method="dialog"><h2 id="cal-swerve-config-title">Torque found an error with your configuration</h2><ul class="swr-problems">${probs.map(p=>`<li>${esc(p.text)}</li>`).join('')}</ul>
        ${can?`<p>Do you allow it to make its own?</p><p class="hint">Torque puts “${esc(name)}” on the robot, changed this way: ${fixes.map(x=>esc(x.text.replace(/\.$/,''))).join('; ')}. It becomes the active configuration and the robot restarts. “${esc(popup.cfg.name)}” stays on the robot as it is.${host.sim()?' Nothing is written to a robot in simulation.':''}</p>`:'<p class="hint">Torque cannot fix these by itself. Change them in Setup → Configure.</p>'}
        <p class="hint" role="status" data-swr-popup-said></p><div class="button-row">${can?`<button type="button" class="primary" data-swr-popup="make">Make ${esc(name)}</button><button type="button" class="secondary" data-swr-popup="later">Not now</button>`:'<button type="button" class="primary" data-swr-popup="later">Close</button>'}</div></form>`;
      if(!dialog.open)dialog.showModal();dialog.querySelector('[data-swr-popup]')?.focus();}
    async function allow(){if(!popup)return;const {fixes,name,cfg}=popup,el=dialog.querySelector('[data-swr-popup-said]'),btns=[...dialog.querySelectorAll('button')];let xml;
      try{xml=P().fixedConfig(cfg.xml,fixes);}catch(e){if(el)el.textContent=e.message;return;}
      const renames=Object.fromEntries(fixes.filter(x=>x.kind==='rename').map(x=>[x.from,x.to]));
      if(host.sim()){const r=rec();r.wouldWrite={at:new Date().toISOString(),name,xml,renames};remapZero(renames);save();dialog.close();said=`In simulation nothing is written to a robot. On the real robot Torque would put “${name}” on it, changed this way: ${fixes.map(x=>x.text.replace(/\.$/,'')).join('; ')}.`;popup=null;return paint();}
      for(const b of btns)b.disabled=true;if(el)el.textContent=`Putting “${name}” on the robot. The robot restarts…`;
      const out=await host.putConfig({name,xml,renames,fixes,from:{name:cfg.name,xml:cfg.xml}}).catch(e=>({ok:false,text:e?.message||String(e)}));
      if(!out?.ok){for(const b of btns)b.disabled=false;if(el)el.textContent=out?.text||'It was not written.';return;}
      remapZero(renames);if(Object.keys(rec().steer?.zero||{}).length)host.setSteerZero?.(rec().steer.zero);const r=rec();if(r.pairing){r.pairing.problems=[];for(const m of fb().modules){const p=r.pairing.pairs[m.key];if(p?.encoder&&renames[p.encoder])p.encoder=renames[p.encoder];}}save();
      dialog.close();popup=null;said=out.text;paint();}
    // The zero kept by the name an encoder had goes with it to its new name.
    function remapZero(renames){const r=rec(),z=r.steer?.zero;if(!z||!Object.keys(renames).length)return;const next={};for(const [n,v] of Object.entries(z))next[Object.hasOwn(renames,n)?renames[n]:n]=v;r.steer.zero=next;}
    // ---- drawing ----
    function stateWord(x,i,why){const [mark,word]=MARK[x?.state]||[String(i+1),'not run yet'];return [mark||String(i+1),x?.text||word];}
    // On a robot nothing can run until Torque Debug sends its readings.
    const notLive=()=>!host.sim()&&!host.debug()?.running?.()?'Wait until Calibrate says Torque Debug is running on the robot.':'';
    function rowsHtml(f){const rows=rowsFor(f),st=states(),busy=!!run,offline=host.sim();
      return `<div data-swr-phases><h3>Checks for this run</h3><ol class="cal-phase-list">${rows.map((row,i)=>{const x=st[row.id],[mark,word]=stateWord(x,i);
        const why=busy?'A run is going on. Stop it first.':notLive()||blocked(row.id,st,row.id==='pair'?null:usableModules(f,pairs()),rows.map(r=>r.id),row.needs);
        const verb=offline?'Run in simulation':!x||['blocked','skipped'].includes(x.state)?'Run':'Run again';
        const again=row.id==='results'||row.skip?'':busy&&run.now===row.id?'':`<button type="button" class="secondary" data-swr-rerun="${row.id}" aria-label="${esc(verb)}: ${esc(row.label)}"${why?` disabled title="${esc(why)}"`:''}>${esc(verb)}</button>`;
        return `<li data-phase="${row.id}" data-state="${x?.state||'todo'}"${x?.state==='now'?' aria-current="step"':''}><span class="fca-mark" aria-hidden="true">${esc(mark)}</span><div class="fca-phase-name"><span>${esc(row.label)}</span><small>${esc(x?.state==='now'?'running':row.skip&&!x?row.skip:word)}</small></div>${again}</li>`;}).join('')}</ol></div>`;}
    // The question or instruction of the step running now.
    function askHtml(f){if(!asking)return run?`<p role="status" data-swr-status>${esc(said||'Starting…')}</p>`:'';const a=asking,mods=f.modules;
      if(a.kind==='straight'){const servos=mods.filter(m=>a.servos.includes(m.key)),coax=mods.filter(m=>!a.servos.includes(m.key)&&m.encoder),bare=mods.filter(m=>m.second&&!m.encoder);
        return `<div data-swr-ask="straight"><p>${servos.length?'Torque moved each steering servo to its middle. Press Left and Right until every wheel points straight ahead, bevel gears all on the same side, then press Set straight.':'Turn every wheel by hand until it points straight ahead, bevel gears all on the same side, then press Set straight.'}</p>
          ${coax.length?`<ul class="cal-sense-rows">${coax.map(m=>`<li><b>${esc(m.name)}</b> <code>${esc(encName(m))}</code>: <span class="reading" data-swr-volts="${esc(encName(m))}"></span> V</li>`).join('')}</ul>`:''}
          ${servos.length?`<ul class="swr-nudges">${servos.map(m=>`<li><b>${esc(m.name)}</b><div class="button-row"><button type="button" class="secondary" data-swr-nudge="${m.key}" data-by="-5" aria-label="${esc(m.name)}: turn right 5°">Right 5°</button><button type="button" class="secondary" data-swr-nudge="${m.key}" data-by="-1" aria-label="${esc(m.name)}: turn right 1°">Right 1°</button><button type="button" class="secondary" data-swr-nudge="${m.key}" data-by="1" aria-label="${esc(m.name)}: turn left 1°">Left 1°</button><button type="button" class="secondary" data-swr-nudge="${m.key}" data-by="5" aria-label="${esc(m.name)}: turn left 5°">Left 5°</button></div></li>`).join('')}</ul>`:''}
          ${bare.length?'<p class="hint">Without an encoder on the module, Torque keeps the drive motors’ counts as straight until the robot is turned off.</p>':''}
          <div class="button-row"><button type="button" class="primary" data-swr-answer="yes">Set straight</button></div></div>`;}
      if(a.kind==='mark'){const marking=a.marking;return `<div data-swr-ask="${a.id}"><p><b>${esc(a.q)}</b></p>${marking?`<fieldset class="swr-mark"><legend>${esc(a.pick)}</legend>${mods.filter(m=>a.modules.includes(m.key)).map(m=>`<label><input type="checkbox" data-swr-mark="${m.key}"${a.picked?.has(m.key)?' checked':''}> ${esc(m.name)}</label>`).join('')}</fieldset>
          <div class="button-row"><button type="button" class="primary" data-swr-answer="marked"${a.picked?.size?'':' disabled title="Mark at least one module first."'}>Done</button><button type="button" class="secondary" data-swr-answer="unmark">Back</button></div>`
        :`<div class="button-row"><button type="button" class="primary" data-swr-answer="yes">${esc(a.yes)}</button><button type="button" class="secondary" data-swr-answer="no">${esc(a.no)}</button></div>`}</div>`;}
      if(a.kind==='done')return `<div data-swr-ask="${a.id}"><p>${esc(a.q)}</p><div class="button-row"><button type="button" class="primary" data-swr-answer="yes">Done</button></div></div>`;
      return `<div data-swr-ask="${a.id}"><p><b>${esc(a.q)}</b></p><div class="button-row"><button type="button" class="primary" data-swr-answer="yes">${esc(a.yes)}</button><button type="button" class="secondary" data-swr-answer="no">${esc(a.no)}</button></div></div>`;}
    // The robot from above: each module where it is, its wheel at the angle Torque knows (the simulation's own, or the
    // encoder's from straight); a module to mark is a button.
    function previewHtml(f){const r=(host.realProject?.()||proj()).robot||{},lay=C().moduleLayout(r),L=(r.length||17)/2,W=(r.width||17)/2,v=link0()?.values?.()||{},simA=host.sim()?simLinkNow?.angles?.():null,rolled=host.sim()?simLinkNow?.rolled?.():null;
      const s=100/Math.max(L,W,1),marking=asking?.kind==='mark'&&asking.marking;
      const mod=m=>{const at=lay.find(x=>x.key===m.key)||{x:0,y:0},cx=-at.y*s,cy=-at.x*s,deg=simA?simA[m.key]-(simStraight?.[m.key]||0):angleNow(m,v),known=Number.isFinite(deg),pick=marking&&asking.modules.includes(m.key),on=pick&&asking.picked?.has(m.key);
        const spin=run?.rolling&&rolled?Math.sign((rolled[m.key]||0)-(run.rolled0?.[m.key]||0)):0;
        return `<g class="swr-mod${on?' on':''}" transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)})"${pick?` data-swr-pick="${m.key}" role="checkbox" tabindex="0" aria-checked="${on}" aria-label="${esc(m.name)}"`:''}><circle r="22" class="swr-mod-ring"/><g transform="rotate(${known?(-deg).toFixed(1):0})"><rect x="-7" y="-15" width="14" height="30" rx="3" class="swr-wheel${known?'':' unknown'}"/>${spin?`<path d="${spin>0?'M0 -26 l-5 7 h10z':'M0 26 l-5 -7 h10z'}" class="swr-roll"/>`:''}</g><text y="38" text-anchor="middle">${esc(m.name)}</text></g>`;};
      return `<svg viewBox="-150 -150 300 300" role="img" aria-label="The modules from above, front at the top"><rect x="${(-W*s).toFixed(1)}" y="${(-L*s).toFixed(1)}" width="${(2*W*s).toFixed(1)}" height="${(2*L*s).toFixed(1)}" rx="10" class="swr-frame"/><path d="M-8 ${(-L*s-6).toFixed(1)} l8 -10 l8 10" class="swr-front"/>${f.modules.map(mod).join('')}</svg>`;}
    const link0=()=>host.sim()?simLinkNow:host.debug();
    let liveWas=null;
    function paint(){if(!box||!shown)return;const f=fb();if(!f){box.innerHTML='';return;}liveWas=notLive();const offline=host.sim(),rows=rowsFor(f),st=states();
      if(run&&run.rolling&&!run.rolled0)run.rolled0=simLinkNow?.rolled?.();if(run&&!run.rolling)run.rolled0=null;
      const head=`<h2>Chassis tuning</h2>${offline?'<p class="hint" data-swr-sim>No robot is connected, so this runs on the simulated robot. Nothing it measures is saved as the real robot’s.</p>':'<p class="notice" data-swr-stand>Put the robot on a stand so its wheels are off the ground. Torque turns and spins every wheel, so keep hands clear and stay beside Stop.</p>'}`;
      const go=run?`<div class="button-row"><button type="button" class="primary" data-swr="stop">Stop</button></div>`:`<div class="button-row"><button type="button" class="primary" data-swr="start"${host.blocked?.()||notLive()?` disabled title="${esc(host.blocked?.()||notLive())}"`:''}>Run Chassis Tuning</button></div>`;
      const results=!run&&st.results?.state==='done'?`<h3>Results</h3><ul class="fca-results" data-swr-results>${resultLines(f,rec(),st,{sim:offline}).map(l=>`<li>${esc(l)}</li>`).join('')}</ul>`:'';
      const html=`${head}${go}${askHtml(f)}${rowsHtml(f)}${results}${!run&&said?`<p class="notice" role="status" data-swr-said>${esc(said)}</p>`:''}${host.hasManual?.()===false?'':'<p class="hint">Manual tuning → Chassis tuning has these steps one at a time. <button type="button" class="text-button" data-swr="manual">Open it</button></p>'}`;
      if(box.dataset.html!==html){const focus=document.activeElement?.closest?.('[data-swr],[data-swr-answer],[data-swr-rerun],[data-swr-nudge],[data-swr-mark]'),key=focus?[...focus.attributes].filter(a=>a.name.startsWith('data-swr')).map(a=>`[${a.name}="${CSS.escape(a.value)}"]`).join(''):'';box.dataset.html=html;box.innerHTML=html;if(key)box.querySelector(key)?.focus({preventScroll:true});}
      livePaint();}
    // Torque Debug starting or stopping changes which buttons can be pressed: the whole pane is drawn again then.
    function livePaint(){if(!shown)return;if(!run&&notLive()!==liveWas)return paint();const f=fb();if(!f)return;if(preview){const h=previewHtml(f);if(preview._h!==h){preview._h=h;preview.innerHTML=h;}}
      const v=link0()?.values?.()||{};for(const el of box.querySelectorAll('[data-swr-volts]')){const x=v['a:'+el.dataset.swrVolts],t=Number.isFinite(x)?x.toFixed(3):'—';if(el.textContent!==t)el.textContent=t;}}
    function toggleMark(key){if(!asking?.marking)return;const s=asking.picked||(asking.picked=new Set());if(s.has(key))s.delete(key);else s.add(key);paint();}
    box?.addEventListener('click',e=>{const t=e.target.closest('[data-swr],[data-swr-answer],[data-swr-rerun],[data-swr-nudge]');if(!t||t.disabled)return;
      if(t.dataset.swr==='start')return void start();if(t.dataset.swr==='stop')return stop();if(t.dataset.swr==='manual')return host.openManual?.();
      if(t.dataset.swrRerun)return void start(t.dataset.swrRerun);
      if(t.dataset.swrNudge){const m=fb().modules.find(x=>x.key===t.dataset.swrNudge);if(!m||!run)return;run.servo[m.key]=Math.max(0,Math.min(1,(run.servo[m.key]??.5)+(+t.dataset.by)/servoRange(m)*((rec().pods?.[m.key]?.servoSense)||1)));send(`S\t${m.steer.name}\t${run.servo[m.key].toFixed(4)}`);return;}
      const a=t.dataset.swrAnswer;if(!asking)return;
      if(asking.kind==='mark'){if(a==='yes')return answer([]);if(a==='no'){asking.marking=true;asking.picked=new Set();return paint();}if(a==='unmark'){asking.marking=false;return paint();}if(a==='marked')return answer([...asking.picked||[]]);}
      if(a==='yes')return answer(true);if(a==='no')return answer(false);});
    box?.addEventListener('change',e=>{const k=e.target.dataset?.swrMark;if(k)toggleMark(k);});
    preview?.addEventListener('click',e=>{const g=e.target.closest('[data-swr-pick]');if(g)toggleMark(g.dataset.swrPick);});
    preview?.addEventListener('keydown',e=>{const g=e.target.closest('[data-swr-pick]');if(g&&(e.key===' '||e.key==='Enter')){e.preventDefault();toggleMark(g.dataset.swrPick);}});
    dialog?.addEventListener('click',e=>{const b=e.target.closest('[data-swr-popup]');if(!b||b.disabled)return;if(b.dataset.swrPopup==='make')return void allow();popup=null;dialog.close();});
    // The live readings redraw the preview and the volts a few times a second while the pane shows.
    function shownSet(on){on=!!on;if(on===shown)return;shown=on;clearInterval(liveTimer);if(on){liveTimer=setInterval(livePaint,120);paint();}else{stop();if(dialog?.open&&!popup)dialog.close();}
      host.needDebug?.(on&&!host.sim());}
    // respond: the answer to the question on screen, as its buttons give it (true / false, or the modules marked), for tests.
    return {paint,shown:shownSet,start,stop,running:()=>!!run,respond:v=>{if(asking)answer(v);},state:()=>({running:!!run,asking:asking?{id:asking.id,kind:asking.kind}:null,states:states(),popup:popup?{name:popup.name,problems:popup.probs.map(p=>p.text)}:null}),
      // The simulated robot starts afresh (another robot, or the robot connected again).
      reset(){if(run)stop();simLinkNow?.end();simLinkNow=null;sim=null;simStraight=null;}};}
  root.DeckSwerveRun={...api,create};
})(typeof globalThis==='object'?globalThis:this);
