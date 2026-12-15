(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DeckMotorCheck=api;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Is each motor plugged in, and is its encoder on its own port? Torque gives one motor a short, low-power pulse through
  // Torque Debug and reads the current it draws and every motor port's encoder. A motor on its port draws some current even at
  // low power, more when it is held still; a port with no motor on it reads about 0 A. The encoder that moves is the one wired
  // to the motor that turned. Setup → Configure's Check and Check motors and Setup → Debug's Check cables use it, and anything
  // that is about to move the robot can ask first: motorsOn(names) → [{name, result: 'on' | 'off' | 'unknown', amps, why, text,
  // state: 'ok' | 'fix' | 'unknown', encoder: 'own' | 'other' | 'none' | 'unknown', encoderAt: {name, own} | null}].
  // result only ever says what the current did: callers that only ask whether a motor is on (Calibrate) read that.
  // Torque Debug reads one motor's current a loop, in turn, so a frame can carry a reading from an earlier loop. Each motor's
  // row in a frame ends with how many times its current has been read (src/onbot/TorqueDebug.java motorReads), and only a
  // reading whose count has gone up is taken. Row[0] is that port's encoder position, read every frame.
  // A row's place in a frame is the motor's place in the manifest, never its port: names come from the manifest, and the
  // caller's portOf(name) says which port that is.
  // What the readings can and cannot tell apart: a motor whose power cable is crossed with another port's, and a motor whose
  // encoder cable is crossed, read the same (current on the port pulsed, the other port's encoder moves), so the words name
  // both. No current on the port pulsed means nothing on it turned: an encoder that moves then is a wheel still coasting, the
  // robot being moved, or a current reading that is off, and never a crossed power cable.
  // decide() only decides; create() runs it on the robot.
  const POWER=.5,MAX_POWER=.5;// the pulse (half power, so even a stiff motor turns), and the most it may be unless the caller says
  const PICK_MAX=1;
  const retryLevels=()=> (globalThis.DeckImuDriveCal||require('./imu-drive-cal.js')).climbLevels();
  // The quiet presence check (motorsOn's presence: true), before a run that moves the robot on the floor: current only, at
  // PRESENCE_POWER for at least PRESENCE_MS and until two fresh current readings are in. A motor on the port completes the
  // circuit and its current rises even if the wheel hardly moves; an empty port's does not. Amps over the idle median:
  // PRESENCE_ON or more (and four times the idle noise) is plugged in, PRESENCE_OFF or less at its highest (and twice the
  // noise) is nothing on the port, between is Couldn't tell. To be tuned on a real hub: each result carries amps and idleAmps.
  const PRESENCE_POWER=.05,PRESENCE_MS=300,PRESENCE_ON=.03,PRESENCE_OFF=.012;
  const PRESENCE_OFF_WORDS='Nothing on this port. Check its power cable.';
  const MIN_MS=400,MAX_MS=1200;// the pulse lasts at least this, and longer until the motor's current has been read twice, up to MAX_MS
  const RESEND_MS=100;// Torque Debug's watchdog stops a motor 300 ms after it was last told
  const IDLE_MS=1500;// how long the readings before the pulse may take
  // Amps. A port with nothing on it reads 0 to a few hundredths; a motor turning freely at 20 % draws a tenth of an amp or more
  // (goBILDA's no-load current is 0.25 A at 12 V, REV's HD Hex about 0.4 A). Between the two Torque does not guess.
  const ON_AMPS=.1,OFF_AMPS=.04;
  // Encoder ticks. Before the pulse every port's encoder has to be still: over the last SETTLE_MS it changed by SETTLE_TICKS
  // at most (a wheel coasting from the motor before is not). During it an encoder moved when it went MOVE_TICKS from where it
  // was, and four times its idle jitter. The slowest motor Torque knows (goBILDA 188:1, 5281 ticks a turn, 30 RPM) turns about
  // 500 ticks a second at 20 %, so a real turn is far past both; a motor held still moves a few ticks at most.
  const SETTLE_MS=200,SETTLE_TICKS=3,MOVE_TICKS=10;
  const WORDS={on:'Plugged in',off:'Draws no current: check its power cable and port',unknown:'Couldn’t tell'};
  const finite=Number.isFinite;
  const median=list=>{const s=[...list].sort((a,b)=>a-b),n=s.length;return n?n%2?s[(n-1)/2]:(s[n/2-1]+s[n/2])/2:NaN;};
  const lower=s=>s.charAt(0).toLowerCase()+s.slice(1);
  const textOf=(result,why)=>result==='unknown'&&why?`${WORDS.unknown}: ${lower(why)}`:WORDS[result];
  // idle: the motor's fresh current readings (A) just before the pulse, at 0 power. during: those during it, the first one
  // after the power came on left out.
  // on, off: the bands (A over idle); Setup's check uses ON_AMPS and OFF_AMPS, the presence check its own.
  function current({idle=[],during=[]}={},{on:onA=ON_AMPS,off:offA=OFF_AMPS}={}){
    const out=(result,amps,why='')=>({result,amps,why});
    const on=during.filter(finite),still=idle.filter(finite);
    if(on.length<2)return out('unknown',NaN,'Too few current readings came back from the robot.');
    const base=still.length?median(still):0,noise=still.length?Math.max(...still.map(x=>Math.abs(x-base))):0,level=median(on)-base,top=Math.max(...on)-base;
    if(base>OFF_AMPS||noise>OFF_AMPS)return out('unknown',median(on),'It drew current before Torque turned it on. Stop anything else that runs it, then check again.');
    if(level>=Math.max(onA,4*noise))return out('on',median(on));
    if(top<=Math.max(offA,2*noise))return out('off',median(on));
    return out('unknown',median(on),'It drew a little current, too little to be sure. Check again.');}
  // Each port's encoder over one pulse. idle: every port's positions in each frame of the settled window just before it;
  // during: in each frame while the power was on. → [{change, noise, moved, known}], one a port, in the frames' order.
  function encoderMoves({idle=[],during=[]}={}){const n=Math.max(0,...[...idle,...during].map(r=>r?.length||0)),out=[];
    for(let k=0;k<n;k++){const pre=idle.map(r=>r?.[k]).filter(finite),post=during.map(r=>r?.[k]).filter(finite);
      if(!pre.length||post.length<2){out.push({change:NaN,noise:NaN,moved:false,known:false});continue;}
      const base=pre.at(-1),noise=Math.max(...pre)-Math.min(...pre),change=Math.max(...post.map(x=>Math.abs(x-base)));
      out.push({change,noise,known:noise<=SETTLE_TICKS,moved:noise<=SETTLE_TICKS&&change>=Math.max(MOVE_TICKS,4*noise+4)});}
    return out;}
  // The finding for one motor. enc: {idle, during} as encoderMoves takes them (none: the current alone, as before encoders).
  // self: this motor's place in the frames; names: every place's motor name. encoder: what this motor's encoder input should
  // read: true its own encoder, false nothing (no encoder cable), 'other' something else (an odometry pod or an encoder
  // sensor on it), undefined not known (taken as its own). portOf(name): 'port 2', or a hub and port, for the words.
  function decide({idle=[],during=[],enc,self=-1,names=[],encoder,portOf}={}){const c=current({idle,during});
    if(!enc)return {...c,text:textOf(c.result,c.why),state:c.result==='on'?'ok':c.result==='off'?'fix':'unknown',encoder:'unknown',encoderAt:null};
    const at=name=>{const p=portOf?.(name);return p?`${p} (${name})`:`the port of “${name}”`;};
    const moves=encoderMoves(enc),me=moves[self],settled=moves.every(x=>x.known||!finite(x.noise));
    const others=moves.map((x,k)=>({...x,k})).filter(x=>x.k!==self&&x.moved).sort((a,b)=>b.change-a.change).map(x=>names[x.k]).filter(Boolean);
    const travel=moves.map(x=>x.moved?x.change:0),tune=globalThis.DeckChassisTune||(typeof require==='function'&&require('./chassis-tune.js'));
    const seen=!me||!finite(me.noise)||!settled?'unknown':tune.encoderFinding(names,self,travel.map(()=>0),travel,1).seen;
    const encoderAt=seen==='own'?{name:names[self],own:true}:seen==='other'?{name:others[0],own:false}:null;
    const out=(state,text)=>({...c,state,text,encoder:seen,encoderAt,others});
    const list=xs=>xs.length>1?`${xs.slice(0,-1).map(at).join(', ')} and ${at(xs.at(-1))}`:at(xs[0]);
    if(c.result==='unknown')return out('unknown',textOf('unknown',c.why));
    if(seen==='unknown'){const why=!me||!finite(me.noise)?'the robot sent no encoder readings for it.':'an encoder was still moving before Torque turned it on. Keep the robot still, then check again.';
      return c.result==='on'?out('unknown',`Plugged in. Couldn’t tell about its encoder: ${why}`):out('fix',WORDS.off);}
    if(c.result==='on'){
      if(seen==='ambiguous')return out('unknown','Several encoders moved similar distances. Check which part turned and trace its power and encoder cables to the hub.');
      if(seen==='own'){if(encoder===false)return out('fix','Working, and its encoder counts on its own port. Tick Encoder cable plugged in for it in Setup → Configure.');
        if(encoder==='other')return out('fix','Working, but its encoder moved on its own port, where Setup has something else reading. Check which cable is in this port’s encoder input.');
        return out('ok',`Working. Encoder on its own port.${others.length?` The encoder on ${list(others)} moved with it, so they turn together.`:''}`);}
      if(seen==='other')return out('fix',`Runs, but the strongest encoder response came from ${at(others[0])}. If this motor turned, move its encoder cable to its own port. If the motor on ${at(others[0])} turned instead, the power cables of these two are swapped.`);
      if(encoder===false)return out('ok','Working (no encoder).');
      if(encoder==='other')return out('ok','Working. Its encoder input reads something else, so its encoder was not checked.');
      return out('fix','Runs, but no encoder moved. If it turned, check its encoder cable. If it did not turn, something is holding it.');}
    if(seen==='own')return out('fix','Its encoder moved, but Torque read no current on this port. Keep the robot still and check again. If it says this again, the motor works and only its current reading is off.');
    if(seen==='other')return out('fix',`No current on this port, yet the encoder on ${list(others)} moved. Nothing on this port turned it. Check this motor’s power cable and port, keep the robot still, and check again.`);
    return out('fix',WORDS.off);}
  // After a run of several motors: which encoder moved for each, and what to re-plug in one go. results: motorsOn's answer.
  // → {rows: [{name, at, own, text}], fixes: [text]}. Only motors that drew current pair with an encoder.
  function pairing(results,{portOf}={}){const p=name=>portOf?.(name)||`the port of “${name}”`,done=(results||[]).filter(r=>!r.stopped);
    const rows=done.map(r=>{const a=r.result==='on'?r.encoderAt:null;return {name:r.name,at:a?.name||null,own:a?a.own:null,
      text:a?a.own?`${r.name}: ${p(r.name)}, its own`:`${r.name}: ${p(a.name)} (${a.name}), not its own`:r.result!=='on'?`${r.name}: no current, so no encoder to pair`:r.encoder==='none'?`${r.name}: no encoder moved`:`${r.name}: couldn’t tell`};});
    const fixes=[],told=new Set();
    for(const r of rows){if(r.own!==false||told.has(r.name))continue;const back=rows.find(x=>x.name===r.at&&x.at===r.name);told.add(r.name);
      if(back){told.add(back.name);fixes.push(`Swap the encoder cables in ${p(r.name)} and ${p(r.at)} (${r.name} and ${r.at}). If the wrong motors turned instead, swap their power cables.`);}
      else fixes.push(`Move the encoder cable in ${p(r.at)} to ${p(r.name)}, where ${r.name} is. If ${r.at} turned instead, the power cables of ${r.name} and ${r.at} are swapped.`);}
    return {rows,fixes};}
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  // debug: Torque Debug as ui/sim-debug.js gives it: running(), send(line) → Promise<bool>, listen(fn(frame)) → off,
  // latest() → {manifest, frame}, onEnd(fn) → off. One check at a time, one motor at a time, never above MAX_POWER (or the
  // caller's cap, at most 100 %), and every
  // pulse ends with the motor at 0 and then X (every output off), whatever happened. The one-at-a-time holds across every
  // create(): a second caller is told a check is already running, and stop() on any of them stops the one that is.
  let busy=false,stopNow=false;
  function create({debug}){
    // presence: current only (no encoder wait, no encoder finding), at least PRESENCE_MS.
    async function checkOne(name,power,live,{encoder,portOf,presence=false}){
      const m=debug.latest()?.manifest,names=m?.motors||[],i=names.indexOf(name);
      if(i<0)return decideWhy(`The robot’s configuration has no motor named “${name}”. Save the configuration, then check again.`);
      const now=debug.latest()?.frame;if(!now?.m?.[i])return decideWhy('No readings are coming from the robot yet.');
      if(now.m[i].length<6)return decideWhy('The robot’s Torque Debug is older than this Torque. Press Put Torque Debug on again in Setup → Debug.');
      if(now.m[i][4])return decideWhy('The hub cut power to this motor. Check for a jam in Setup → Debug before retrying.');
      if(now.tt||now.m.some(r=>finite(r?.[2])&&Math.abs(r[2])>.01))return decideWhy('Another motor is running on the robot. Stop it, then check again.');
      let seenAt=Date.now(),cut=false,last=now.m[i][5],powered=false,skipped=false;const idle=[],during=[],still=[],moving=[];
      const off=debug.listen(f=>{const r=f?.m?.[i];if(!r)return;seenAt=Date.now();cut||=!!r[4];if(finite(r[2])&&Math.abs(r[2])>.01)powered=true;const pos=f.m.map(x=>x?.[0]);
        if(!powered)still.push({at:Date.now(),pos});else moving.push(pos);
        if(!(r[5]>last))return;last=r[5];if(!powered)idle.push(r[3]);else if(!skipped)skipped=true;else during.push(r[3]);});
      const recent=()=>{const t=Date.now()-SETTLE_MS;return still.filter(x=>x.at>=t).map(x=>x.pos);};
      const settled=()=>{const w=recent();return w.length>=3&&encoderMoves({idle:w,during:[w[0],w[0]]}).every(x=>x.known||!finite(x.noise));};
      let keep=0,idleEnc=[];
      try{
        const t0=Date.now();while(!(idle.length>=2&&(presence||Date.now()-t0>=SETTLE_MS&&settled()))&&Date.now()-t0<IDLE_MS){if(!live())return null;await wait(20);}
        if(!idle.length)return decideWhy('No current readings came back from the robot.');
        if(!presence&&!settled())return {...decideWhy('An encoder was still moving before Torque turned it on. Keep the robot still, then check again.'),encoder:'unknown'};
        if(!live())return null;idleEnc=recent();
        const line=`M\t${name}\t${power.toFixed(3)}`;if(!await debug.send(line))return null;keep=setInterval(()=>{if(live()&&!cut&&Date.now()-seenAt<300)void debug.send(line);},RESEND_MS);
        const least=presence?PRESENCE_MS:MIN_MS;
        const t1=Date.now();while(Date.now()-t1<MAX_MS&&!(Date.now()-t1>=least&&during.length>=2)){if(!live())return null;
          if(cut)return {...decideWhy('The hub cut power to this motor. Check the wheel for binding and inspect the motor current in Setup → Debug.'),stopped:true};
          if(Date.now()-seenAt>=300)return {...decideWhy('Live readings stopped. Reconnect Torque Debug before retrying.'),stopped:true};
          await wait(20);}
      }finally{clearInterval(keep);off();await debug.send(`M\t${name}\t0`);await debug.send('X');
        // Until the robot says the motor is at 0, so whatever runs next starts from still.
        const t2=Date.now();while(debug.running()&&Date.now()-t2<600){const r=debug.latest()?.frame?.m?.[i];if(r&&!(Math.abs(r[2])>.01))break;await wait(20);}}
      if(presence){const c=current({idle,during},{on:PRESENCE_ON,off:PRESENCE_OFF});
        return {...c,idleAmps:median(idle.filter(finite)),text:c.result==='off'?PRESENCE_OFF_WORDS:textOf(c.result,c.why),state:c.result==='on'?'ok':c.result==='off'?'fix':'unknown',encoder:'unknown',encoderAt:null};}
      return decide({idle,during,enc:{idle:idleEnc,during:moving},self:i,names,encoder:encoder?.(name),portOf});}
    function decideWhy(why){return {result:'unknown',amps:NaN,why,text:textOf('unknown',why),state:'unknown',encoder:'unknown',encoderAt:null};}
    // names: the motors, by their names in the robot's configuration. still(): false once the page that asked is left.
    // onStart(name) and onEach(result) as it goes. encoder(name) and portOf(name) as decide() takes them. power: one for every
    // motor, or power(name) for each its own. cap: the most power may be (MAX_POWER unless given, never above 100 %). Each result
    // has power: the pulse it was decided on.
    // presence: the quiet presence check instead (current only, at PRESENCE_POWER unless power is given): Setup → Configure's
    // Check, and what anything about to move the robot on the floor asks first.
    // Every name comes back; those not reached have stopped: true.
    async function motorsOn(names,{still=()=>true,onStart=()=>{},onEach=()=>{},presence=false,climb=false,power=presence?PRESENCE_POWER:POWER,cap=MAX_POWER,encoder,portOf}={}){
      const list=[...names],skip=why=>list.map(name=>({name,stopped:true,...decideWhy(why)}));
      if(busy)return skip('A check is already running.');if(!debug.running())return skip('Torque Debug is not running on the robot.');
      busy=true;stopNow=false;let ended=false;const offEnd=debug.onEnd?.(()=>{ended=true;})||(()=>{});
      const live=()=>!stopNow&&!ended&&debug.running()&&!!still(),out=[],most=Math.min(1,finite(+cap)?+cap:MAX_POWER);
      const pOf=name=>{const v=+(typeof power==='function'?power(name):power);return Math.min(most,Math.max(.05,finite(v)?v:POWER));};
      try{
        for(const name of list){
          if(!live())break;
          const first=pOf(name),levels=climb&&!presence?[first,...retryLevels().filter(p=>p>first&&p<=most)]:[first];
          let done;
          for(const p of levels){
            if(!live())break;
            onStart(name,p);
            const r=await checkOne(name,p,live,{encoder,portOf,presence});
            if(!r){done=null;break;}
            done={name,...r,power:p};
            if(!canRetry(done,encoder?.(name)))break;
          }
          if(!done||!live())break;
          out.push(done);onEach(done);
          if(done.stopped)break;
        }
      }
      finally{offEnd();busy=false;}
      for(const name of list.slice(out.length))out.push({name,stopped:true,...decideWhy('The check stopped before this motor.')});
      return out;}
    return {motorsOn,stop(){stopNow=true;},busy:()=>busy};}
  // Whether a result may be tried again at a higher power: current, but its own encoder did not move, below full power.
  // encoder: what its encoder input should read, as decide() takes it.
  const canRetry=(r,encoder)=>!!r&&!r.stopped&&r.result==='on'&&r.encoder==='none'&&encoder!==false&&encoder!=='other'&&finite(r.power)&&r.power<PICK_MAX-1e-9;
  // The words for the result of that second try, after the first (before).
  function harder(before,r){if(!r||r.stopped)return r;const a=Math.round((before?.power||POWER)*100),b=Math.round((r.power||PICK_MAX)*100);
    if(r.result==='on'&&r.encoder==='own')return {...r,state:'fix',text:`Working at ${b} %, but it did not turn at ${a} %. Encoder on its own port. Check its wheel for rubbing, a tight bevel gear or a bent shaft.`};
    if(r.result==='on'&&r.encoder==='none')return {...r,text:`${r.text} No encoder movement was measured at ${b} %.`};
    return r;}
  return {create,decide,canRetry,harder,current,encoderMoves,pairing,WORDS,POWER,MAX_POWER,PICK_MAX,PRESENCE_POWER,PRESENCE_ON,PRESENCE_OFF,ON_AMPS,OFF_AMPS,MOVE_TICKS,SETTLE_TICKS};
});
