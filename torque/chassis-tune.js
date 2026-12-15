(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.DeckChassisTune=value;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Calibrate → General chassis tuning: the decisions, with nothing here that talks to a robot. The run itself is
  // DeckImuDriveCal.createRun with general: true (ui/imu-drive-cal.js). The page uses field-camera-auto.js in 'imu' mode.
  //
  // The phases, in order (PHASES), each a step in the page's list that ticks off as it passes:
  //   1. Checks: every drive motor draws current (the quiet presence check), the IMU gives live, steady readings at rest, and
  //      each motor alone, increasing its power until it moves, up to 100 %, and observing its encoder (encoderFinding).
  //      Crossed ports and unresponsive wheels are recorded before the remaining independent checks.
  //   2. Which wheel is which: the paired motor and encoder measurements constrain the possible layouts. Opposite launch
  //      impulses and turns identify the directions the sensors can resolve. Each remaining observation is a yes/no question.
  //   3. Hub placement: the hub axis the turns were read about (pickAxis), and which way it counts once forward has been
  //      confirmed, against Setup → Mechanisms' facing of the Control Hub (hubCheck). Only the facing can be
  //      measured: a gyro reads the same turn wherever it sits on the robot, so the hub's place is never checked.
  //   4. Sample moves: forward, backward, slide left and slide right. Check yaw drift and any resolved acceleration directions.
  //   5. Turn tuning: IMU tuning's tune job (Torque Debug's U line) on a real robot; on the simulated robot the same law
  //      (DeckChassisTeleop.turnStep) in JavaScript.
  //   6. X and Y: each move's speed and how fast it gets there, from the drive encoders (motionOf).
  //   7. Results: the chassis health score (healthScore) and the compensation (compensation) the exported code drives by.

  const finite=Number.isFinite;
  const pct=p=>`${Math.round(p*100)} %`;
  const median=l=>{const s=l.filter(finite).sort((a,b)=>a-b),n=s.length;return n?n%2?s[(n-1)/2]:(s[n/2-1]+s[n/2])/2:NaN;};
  const lower=s=>String(s||'').charAt(0).toLowerCase()+String(s||'').slice(1);
  const join=l=>l.length>1?`${l.slice(0,-1).join(', ')} and ${l.at(-1)}`:l[0]||'';

  // corners: the wheel finder (wheelPairs below), only in a run that has it.
  const PHASES=[{id:'checks',label:'Checks'},{id:'wheels',label:'Which wheel is which'},{id:'corners',label:'Which motor is on each wheel',optional:true},{id:'hub',label:'Hub placement'},{id:'moves',label:'Sample moves'},
    {id:'turn',label:'Turn tuning'},{id:'xy',label:'X and Y'},{id:'results',label:'Results'}];
  // Whether a list of phase ids ran in PHASES' order (each at most once, none skipped before the last but an optional one).
  function inOrder(ids){const order=PHASES.filter(p=>!p.optional||ids.includes(p.id)).map(p=>p.id);return ids.every((id,i)=>order[i]===id);}

  const LIMITS={
    encTicks:20,     // an encoder that moved this far in a check pulse turned
    restRate:2,      // degrees a second: an IMU drifting faster than this at rest is not steady
    axisLead:2,      // the hub axis the turns were about has at least this many times the next axis's turning
    axisMinDeg:6,    // ... and at least this much in all
    stiffRatio:1.5,  // a motor needing this many times the others' least power is stiff (also motorHealth's two steps)
    ampsRatio:1.5,   // ... drawing this many times the others' current at the reference power costs battery
    driftShare:.15,  // a straight move that turns it more than this share of a test turn pulls to one side
    balanceSpread:.03, // wheels within this of each other's speed are left even
    balanceLeast:.75, // a wheel is never slowed below this share: one that cannot keep up (a stiff wheel at the power limit) is reported, not made up for by slowing the robot down
    deadband:.02     // a power this small is no power: compensation keeps 0 at 0
  };

  // ---------------------------------------------------------------- 1. checks
  // A check pulse on motor `self` (names in the run's order): which encoders moved, from each port's position before (e0)
  // Compare all eligible drive encoders. Rolling across the floor can back-drive an idle wheel.
  function encoderFinding(names,self,e0,e1,ticks=LIMITS.encTicks){
    const active=names.map((name,i)=>({i,name,travel:finite(e0?.[i])&&finite(e1?.[i])?Math.abs(e1[i]-e0[i]):0}))
      .filter(row=>row.travel>=ticks).sort((a,b)=>b.travel-a.travel);
    if(!finite(e0?.[self])||!finite(e1?.[self]))return {seen:'unknown',other:active[0]?.name||null};
    if(!active.length)return {seen:'none',other:null};
    const [first,second]=active;
    if(second&&first.travel<2*second.travel)return {seen:'ambiguous',other:null};
    return first.i===self?{seen:'own',other:null}:{seen:'other',other:first.name};
  }
  // Compare signed travel on equal-power pulses, scaled by their actual durations. Allow substantial
  // friction and load differences. Outside this broad envelope the pair cannot verify repeatable rotation.
  function rotationVerified(name,rotation,expected){
    if(!rotation)return false;
    const {out,back,seconds,returnSeconds}=rotation;
    if(!out||!back||!finite(seconds)||!finite(returnSeconds)||seconds<=0||returnSeconds<=0)return false;
    const names=expected||Object.keys(out),i=names.indexOf(name),zero=names.map(()=>0);
    if(i<0||[out,back].some(row=>!names.every(n=>finite(row[n]))||encoderFinding(names,i,zero,names.map(n=>row[n])).seen!=='own'))return false;
    const ratio=-back[name]*seconds/(out[name]*returnSeconds);
    return ratio>=.25&&ratio<=4;
  }
  function encoderProblem(name,label,f,portOf){
    if(f?.seen==='ambiguous'){
      const port=portOf?.(name),reason=`Torque powered ${name}${port?' on '+port:''}, but multiple drive encoders moved similar distances.`;
      const check='With drive power off, trace its power and encoder leads to the hub. Use Chassis tuning with the wheels clear to isolate the motor.';
      return {text:reason+' '+check,fault:{part:name,kind:'motor',port,fault:reason,check}};
    }
    if(f?.seen!=='other')return null;
    const from=portOf?.(name),to=portOf?.(f.other);
    return {text:`Torque powered the ${lower(label)} motor (${[name,from].filter(Boolean).join(', ')}) and saw counts on the port of ${f.other}${to?' ('+to+')':''}. Check which wheel moved and where each encoder and motor cable is plugged in.`,
      fault:{part:name,kind:'motor',port:from,encoder:{part:f.other,port:to},fault:`Torque powered ${name}${from?' on '+from:''}. The encoder for ${f.other}${to?' on '+to:''} showed the strongest movement.`,check:'Check which wheel turns and follow the cables to their ports.'}};}
  // still: DeckImuDriveCal.stillOf over the readings at rest. -> sentence | null
  function imuProblem(still,{noisyDeg=1}={}){if(!still||still.n<5)return 'The IMU gives no reading. Check its name in Setup → Configure.';
    if(!(still.sd<=noisyDeg))return `The IMU wanders ${finite(still.sd)?still.sd.toFixed(1):'a lot'}° with the robot still. Check that the hub is screwed down and nothing touches the robot.`;
    if(Math.abs(still.rate)>LIMITS.restRate)return `The IMU drifts ${Math.abs(still.rate).toFixed(1)}° a second with the robot still. Keep the robot still while Torque reads it, or restart the robot so the IMU starts again.`;
    return null;}

  // ---------------------------------------------------------------- 3. which hub axis turned
  // An IMU's turning about each hub axis, added up as it goes (degrees, size only): feed(values, t) from Torque Debug's wx,
  // wy and wz. -> {feed, sums() -> {X, Y, Z}}
  // From the IMU's orientation (quatIn, from its yaw, pitch and roll), else its raw turn rates.
  function axisWatch(name){const sums={X:0,Y:0,Z:0};let last=null,lastQ=null;
    return {feed(v,t){const q=quatIn(v,name);if(q){if(lastQ)turnBetween(lastQ,q).forEach((d,i)=>{sums['XYZ'[i]]+=Math.abs(d);});lastQ=q;return;}lastQ=null;
      const r=['wx','wy','wz'].map(k=>v?.[`i:${name}:${k}`]);if(!r.every(finite)||!finite(t)){last=null;return;}if(last&&t>last.t){const dt=t-last.t;['X','Y','Z'].forEach((a,i)=>{sums[a]+=Math.abs((r[i]+last.r[i])/2)*dt;});}last={t,r};},
      sums:()=>({...sums})};}
  // The IMU's orientation as a unit quaternion [w, x, y, z] from Torque Debug's yaw, pitch and roll: the SDK's intrinsic Z, X, Y
  // angles of one fused reading (YawPitchRollAngles), so turned back into that rotation nothing is lost. | null
  const qmul=([aw,ax,ay,az],[bw,bx,by,bz])=>[aw*bw-ax*bx-ay*by-az*bz,aw*bx+ax*bw+ay*bz-az*by,aw*by-ax*bz+ay*bw+az*bx,aw*bz+ax*by-ay*bx+az*bw];
  function quatIn(v,name){const a=['yaw','pitch','roll'].map(k=>v?.[`i:${name}:${k}`]);if(!a.every(finite))return null;
    const [z,x,y]=a.map(d=>d*Math.PI/360);return qmul(qmul([Math.cos(z),0,0,Math.sin(z)],[Math.cos(x),Math.sin(x),0,0]),[Math.cos(y),0,Math.sin(y),0]);}
  // The turn from fused orientation a to b about each of the hub's own axes, in degrees [x, y, z], right-handed (a left turn
  // about an axis pointing up is positive). The fusion reads the gyro far faster than Torque Debug sends, so a motor's
  // vibration between readings adds nothing, as it would to raw turn rates added up.
  function turnBetween(a,b){const [aw,ax,ay,az]=a,[bw,bx,by,bz]=b;let w=aw*bw+ax*bx+ay*by+az*bz,x=aw*bx-ax*bw-ay*bz+az*by,y=aw*by+ax*bz-ay*bw-az*bx,z=aw*bz-ax*by+ay*bx-az*bw;
    if(w<0){w=-w;x=-x;y=-y;z=-z;}const s=Math.hypot(x,y,z);if(!(s>1e-12))return [0,0,0];const k=2*Math.atan2(s,w)*180/Math.PI/s;return [x*k,y*k,z*k];}
  // A wheel from the least power that turned it in Motor and encoder response (DeckImuDriveCal's LIMITS.ladder): 'free' at
  // up to 20 %, 'stiff' up to 50 %, 'bad' above that, 'dead' when nothing turned it.
  const wheelGrade=b=>!finite(b)?'dead':b<=.2+1e-9?'free':b<=.5+1e-9?'stiff':'bad';
  // The axis the robot turned about: one that clearly leads the others. -> {axis, clear}
  function pickAxis(sums){const l=['X','Y','Z'].map(a=>({a,v:finite(sums?.[a])?sums[a]:0})).sort((x,y)=>y.v-x.v);
    return {axis:l[0].a,clear:l[0].v>=LIMITS.axisMinDeg&&l[0].v>=LIMITS.axisLead*l[1].v};}
  // A facing of the Control Hub ({hubLogo, hubUsb}) with rec's hub axis pointing up its way (L.setupUp), as close to Setup's
  // (mount) as it can be: the turns only say which axis is up, and how the hub is turned about it does not change the heading.
  const DIRS=['up','down','forward','backward','left','right'];
  function facingFor(rec,mount,L){const fits=[];
    for(const hubLogo of DIRS)for(const hubUsb of DIRS){if(DIRS.indexOf(hubLogo)>>1===DIRS.indexOf(hubUsb)>>1)continue;const u=L.setupUp({hubLogo,hubUsb});if(u.axis===rec.axis&&u.sign===rec.sign)fits.push({hubLogo,hubUsb});}
    return fits.find(f=>f.hubUsb===(mount?.hubUsb||'forward'))||fits.find(f=>f.hubLogo===(mount?.hubLogo||'up'))||fits[0];}
  // The measured left turn (rec: {axis, sign, ...} as DeckLinks keeps it) against Setup's facing of the Control Hub (mount:
  // DeckSimConfig.hubMounting). L: DeckLinks. -> {agree, text, facing}: where they differ, Torque goes by the turns, and keepFound
  // puts facing in Setup → Mechanisms.
  // A side of the robot as Mechanisms names it (Top, Front...).
  const cube=d=>(globalThis.DeckSensorPlace||(typeof require==='function'?require('./sim-sensor-place.js'):null))?.cubeName?.(d)||d;
  function hubCheck(rec,mount,L){const up=L.setupUp(mount),agree=rec.axis===up.axis&&rec.sign===up.sign;if(agree)return {agree:true,text:''};
    const facing=rec.axis==='Z'?`its logo faces ${cube(rec.sign>0?'up':'down')}`:rec.axis==='Y'?`its USB ports face ${cube(rec.sign>0?'up':'down')}`:'its logo and its USB ports both face sideways';
    const setup=`Setup → Mechanisms had the Control Hub with its logo facing ${cube(mount?.hubLogo||'up')} and its USB ports facing ${cube(mount?.hubUsb||'forward')}`,f=facingFor(rec,mount,L);
    return {agree:false,facing:f,text:`${setup}, but the robot’s turns say ${facing}. Torque goes by the turns and sets the hub in Setup → Mechanisms to its logo facing ${cube(f.hubLogo)} and its USB ports facing ${cube(f.hubUsb)}.`};}

  // ---------------------------------------------------------------- 2. front and back, from a slide
  // The motors in the run's order (front left, front right, back left, back right) with the front and back of one side
  // swapped: 'left' swaps 0 and 2, 'right' 1 and 3. Works on any list in that order (names, signs).
  function swapSide(list,side){const o=list.slice();const [a,b]=side==='left'?[0,2]:[1,3];[o[a],o[b]]=[o[b],o[a]];return o;}
  // What to do after a slide to the right. state: {left, right (swapped so far), tries}; answer: 'right' (it slid right),
  // 'left' (it slid left), 'none' (it hardly moved). -> {state, swap: ['left'|'right', ...] to apply now, done?, fail?}
  // Slid left: front and back are swapped on both sides (or the rollers are mounted the other way round, which looks the same
  // and is put right the same way). Hardly moved: swapped on one side; the left side is tried first, then the right.
  function slideNext(state,answer){const s={left:!!state?.left,right:!!state?.right,tries:(state?.tries||0)+1};
    if(answer==='right')return {state:s,swap:[],done:true};
    if(s.tries>3)return {state:s,swap:[],fail:true};
    if(answer==='left'&&!s.left&&!s.right)return {state:{...s,left:true,right:true},swap:['left','right']};
    if(answer==='none'&&!s.left&&!s.right)return {state:{...s,left:true},swap:['left']};
    if(answer==='none'&&s.left&&!s.right)return {state:{...s,left:false,right:true},swap:['left','right']};
    return {state:s,swap:[],fail:true};}
  // ---------------------------------------------------------------- 2a. which motor is on each wheel (the wheel finder)
  // Nothing about the motors' names or ports is trusted. A mecanum with its rollers toward the middle seen from above, in the
  // run's order of corners: each wheel's roll, in its own forward turns, for the robot moving forward, to its left and turning
  // to its left (counter-clockwise from above). The robot's motion from the rolls is Σ row · roll / 4 (the rows are orthogonal).
  const CORNERS=['frontLeft','frontRight','backLeft','backRight'],DIAGONAL={frontLeft:'backRight',backRight:'frontLeft',frontRight:'backLeft',backLeft:'frontRight'};
  const ROLL={frontLeft:[1,-1,-1],frontRight:[1,1,1],backLeft:[1,1,-1],backRight:[1,-1,1]};
  // A layout: {at: [the corner of motor 0..3, in the run's motor order], f: [1 when that motor's positive power rolls its wheel
  // forward, else -1], imu: [1 when the run's yaw counts a left turn up, else -1]}. Every one there could be (24 × 16 × 2).
  const LAYOUTS=(()=>{const perms=a=>a.length<2?[a]:a.flatMap((x,i)=>perms([...a.slice(0,i),...a.slice(i+1)]).map(p=>[x,...p])),out=[];
    for(const at of perms(CORNERS))for(let b=0;b<16;b++)for(const imu of [1,-1])out.push({at,f:[0,1,2,3].map(i=>b>>i&1?-1:1),imu});return out;})();
  // The robot's motion {forward, left, turn} for powers (one a motor, in the run's order) on a layout, and each wheel's roll in
  // it: what a wheel with no power is turned by.
  function wheelMotion(lay,powers){const v=[0,0,0];lay.at.forEach((c,m)=>{const s=lay.f[m]*(powers[m]||0);for(let k=0;k<3;k++)v[k]+=ROLL[c][k]*s/4;});return {forward:v[0],left:v[1],turn:v[2]};}
  function wheelRolls(lay,powers){const v=wheelMotion(lay,powers);return lay.at.map(c=>ROLL[c][0]*v.forward+ROLL[c][1]*v.left+ROLL[c][2]*v.turn);}
  // Each motor's power sign for a forward move, lateral slide or left turn on a layout.
  const MOVE_ROW={forward:[1,0,0],right:[0,-1,0],left:[0,1,0],turnLeft:[0,0,1]};
  const wheelPattern=(lay,move)=>lay.at.map((c,m)=>lay.f[m]*Math.sign(ROLL[c].reduce((t,x,k)=>t+x*MOVE_ROW[move][k],0)));
  // Where a pattern takes the robot on a layout: go 'front' | 'back' | 'left' | 'right' | 'none', and turn 'left' | 'right' | 'none'.
  function wheelWent(lay,pattern){const v=wheelMotion(lay,pattern),a=Math.abs;
    return {go:a(v.forward)+a(v.left)<1e-9?'none':a(v.forward)>=a(v.left)?(v.forward>0?'front':'back'):(v.left>0?'left':'right'),turn:a(v.turn)<1e-9?'none':v.turn>0?'left':'right'};}
  // The pair pulses: motor 0 with motor j (1, 2, 3) at the same power, j each way round. pairs: [{j, s (j's power sign), dYaw,
  // travel: [ticks each motor's encoder moved, in the run's order]}]. The way round that turns the robot more adds the two motors'
  // turns; the other cancels them, and then only motor 0's diagonal partner leaves the other two wheels still: a diagonal pair
  // at the same speed slides the robot along the other two wheels' rollers, any other pair makes them roll.
  // -> {ok, yaw0 (the run's yaw sign for motor 0 alone), rel: [, s1, s2, s3] (motor j turns the robot the way motor 0 does at
  //    power sign s), partner (j), still: [, ratio1, ratio2, ratio3] (the other wheels' travel over the pair's, cancelled)} or
  //    {ok: false, text}
  function wheelPairs(pairs,{minYaw=2,minTicks=LIMITS.encTicks}={}){const rel=[],still=[],yaws=[];let unclear='';
    for(const j of [1,2,3]){const two=pairs.filter(p=>p.j===j&&finite(p.dYaw));if(two.length!==2)return {ok:false,text:'Torque did not finish the test pulses.'};
      const [add,cancel]=two.sort((a,b)=>Math.abs(b.dYaw)-Math.abs(a.dYaw));
      const weak=Math.abs(add.dYaw)<minYaw,tied=Math.abs(cancel.dYaw)>Math.abs(add.dYaw)/2;
      if(weak||tied){
        if(!two.some(p=>p.travel?.length===4&&p.travel.every(finite)&&(Math.abs(p.travel[0])+Math.abs(p.travel[j]))/2>=minTicks))
          return {ok:false,text:'Torque could not confirm movement from the wheel encoders during the paired motor test. Check that the wheels turn freely and the drive encoder cables are plugged in. Then run the wheel check again.'};
        unclear||=weak?'The robot hardly turned when Torque ran two motors together.':'The two motors turned the robot about the same amount in both tests.';
        continue;
      }
      rel[j]=add.s;yaws.push(Math.sign(add.dYaw));
      const t=cancel.travel||[],pair=(Math.abs(t[0])+Math.abs(t[j]))/2,rest=[1,2,3].filter(k=>k!==j).map(k=>Math.abs(t[k]));
      if(!(pair>=minTicks)||!rest.every(finite))return {ok:false,text:'The wheels hardly turned in the test pulses. Check that every drive motor’s encoder cable is plugged in beside its power cable.'};
      still[j]=(rest[0]+rest[1])/2/pair;}
    if(unclear)return {ok:false,ambiguous:true,text:unclear};
    if(new Set(yaws).size!==1)return {ok:false,ambiguous:true,text:'The robot turned one way in one test pulse and the other way in another with the same motor, so Torque could not tell which way it turns it. Check that nothing slipped, then run it again.'};
    const order=[1,2,3].sort((a,b)=>still[a]-still[b]),[lo,next]=[still[order[0]],still[order[1]]];
    if(!(next>=.15&&lo<=next/2.5))return {ok:false,ambiguous:true,text:'Torque could not tell which wheels are across from each other: the other wheels turned about the same with every pair. Check that all four wheels touch the floor and are mecanum wheels, then run it again.'};
    return {ok:true,yaw0:yaws[0],rel,partner:order[0],still};}
  // Every layout that fits the pair pulses (16 when they are clean: which side is the front, a mirror image, and the IMU's way
  // up are not in them). A person's three answers narrow them to one.
  const yawOf=(lay,m)=>lay.f[m]*ROLL[lay.at[m]][2];
  const wheelLayouts=p=>LAYOUTS.filter(l=>l.imu*yawOf(l,0)===p.yaw0&&[1,2,3].every(j=>yawOf(l,j)*yawOf(l,0)===p.rel[j])&&l.at[p.partner]===DIAGONAL[l.at[0]]);
  // A measured clockwise pattern fixes each motor’s contribution to yaw, even if the pairs did not reveal a diagonal.
  // All surviving layouts agree which patterns turn and which translate. Some translations can leave the wheels pushing
  // against each other, so a stationary robot is a possible observation until the final three movement checks.
  const wheelLayoutsFromTurn=clockwise=>LAYOUTS.filter(l=>clockwise.every((sign,i)=>l.imu*yawOf(l,i)===-sign));
  // Ask the yes/no question that eliminates the most candidates in the worst case.
  const WHEEL_CHECK=[['forward','go','front'],['left','go','left'],['turnLeft','turn','left']];
  const WHEEL_MOVES=WHEEL_CHECK;
  function wheelAsk(list,canUse){let best=null;const seen=new Set();
    for(const [move,kind,want] of WHEEL_CHECK)for(const l of list){
      const pattern=wheelPattern(l,move),key=move+pattern.join(',');
      if(seen.has(key))continue;seen.add(key);
      if(canUse&&!canUse(pattern,kind))continue;
      const yes=list.filter(x=>wheelWent(x,pattern)[kind]===want).length;
      const most=Math.max(yes,list.length-yes);
      if(most<list.length&&(!best||most<best.most))best={pattern,kind,move,want,most};
    }
    return best;}
  const wheelNarrow=(list,pattern,kind,answer)=>list.filter(l=>wheelWent(l,pattern)[kind]===answer);
  const WHEEL_WRONG='The direction checks did not agree. You can repeat them with the motor readings from this run.';
  const WHEEL_FAIL='The robot’s moves fit no layout of four mecanum wheels. Check that each wheel’s rollers point toward the middle of the robot seen from above, and that nothing slipped, then run it again.';

  // The sentence for a slide that never went right.
  const SLIDE_FAIL='The robot still did not slide to its right after Torque tried the front and back motors both ways round. Check which motor is on each wheel in Setup → Debug, and that each mecanum wheel’s rollers point toward the middle of the robot seen from above.';

  // ---------------------------------------------------------------- 7. health
  // m: motorHealth's motors ({name: {label, breakaway, ampsAtRef, vsOthers: {breakaway, ampsAtRef}, stiff}}); straight:
  // [{label, dYaw}] the sample moves; turnDeg: a test turn's size; turn: {ok, worst, tolerance} | null (the turn tuning).
  // -> {score 0..100, grade 'good'|'fair'|'poor', reasons: [sentence], parts: [{part, kind, fault, check}] (what the
  //    Debug pop-up may point at), still: sentence}
  function healthScore({motors={},straight=[],turnDeg=NaN,turn=null}={}){let score=100;const reasons=[],parts=[];
    for(const [name,h] of Object.entries(motors)){const label=lower(h.label||name);
      const r=h.vsOthers?.breakaway;if(h.stiff||finite(r)&&r>=LIMITS.stiffRatio){const pen=Math.min(30,Math.max(10,Math.round(20*((finite(r)?r:2)-1))));score-=pen;
        reasons.push(`The ${label} wheel needs ${finite(h.breakaway)?pct(h.breakaway):'more power'} to start turning, ${finite(r)?`${r.toFixed(1)} times`:'well over'} what the others need. Something there rubs or binds: a tight bevel gear, a worn bearing or a bent shaft.`);
        parts.push({part:name,kind:'motor',fault:`It needs ${finite(h.breakaway)?pct(h.breakaway):'much more power'} to start turning.`,check:'Turn the wheel by hand. Check the bevel gear mesh, the bearings and the shaft for rubbing.'});}
      const a=h.vsOthers?.ampsAtRef;if(finite(a)&&a>=LIMITS.ampsRatio){score-=8;reasons.push(`The ${label} motor draws ${a.toFixed(1)} times the current of the others at ${pct(h.refPower||.2)}. That costs battery over a match. Check it for rubbing.`);}}
    const most=Math.max(2,LIMITS.driftShare*(finite(turnDeg)?turnDeg:0));// 2°: the least a pulse's turn says anything (DeckImuDriveCal.LIMITS.floorDeg)
    for(const s of straight){if(!finite(s.dYaw)||Math.abs(s.dYaw)<=most)continue;score-=6;
      reasons.push(`${s.label} turned the robot ${Math.abs(s.dYaw).toFixed(1)}° to the ${s.dYaw>0?'left':'right'}.`);}
    if(turn&&!turn.ok){score-=10;reasons.push('Turn tuning could not make the robot stop inside its tolerance every time. It may slide on this floor, or a wheel drags.');}
    else if(turn&&finite(turn.worst)&&finite(turn.tolerance)&&turn.worst>turn.tolerance){score-=4;reasons.push(`The tuned turns stopped up to ${turn.worst.toFixed(1)}° off, a little more than the ${turn.tolerance}° allowed.`);}
    score=Math.max(0,Math.min(100,Math.round(score)));const grade=score>=85?'good':score>=60?'fair':'poor';
    const still=reasons.length?'This score reflects the responses seen in the chassis tests.':'The chassis tests found no large response differences.';
    return {score,grade,reasons,parts,still};}

  // ---------------------------------------------------------------- 7. compensation
  // motors: motorHealth's motors; speeds: {name: encoder ticks a second, every motor at one power in Drive forward} (optional).
  // kS: how much more power each motor needs to start than the freest one (its least power over the freest one's), so a
  // stiff wheel starts with the rest. balance: each wheel's power times this (1 or less), so the faster wheels slow to the
  // slowest one's speed and the robot drives straight. -> {kS: {name}, balance: {name}}
  function compensation(motors={},speeds=null){const names=Object.keys(motors),b=names.map(n=>motors[n].breakaway).filter(finite),least=b.length?Math.min(...b):NaN,kS={},balance={};
    for(const n of names){const x=motors[n].breakaway;kS[n]=finite(x)&&finite(least)?+Math.max(0,x-least).toFixed(3):0;balance[n]=1;}
    const v=names.map(n=>Math.abs(speeds?.[n])).filter(x=>finite(x)&&x>0);
    if(speeds&&v.length===names.length&&names.length){const lo=Math.min(...v),hi=Math.max(...v);if((hi-lo)/hi>LIMITS.balanceSpread)for(const n of names)balance[n]=+Math.max(LIMITS.balanceLeast,lo/Math.abs(speeds[n])).toFixed(3);}
    return {kS,balance};}
  // Whether compensation changes anything.
  const compensates=c=>!!c&&(Object.values(c.kS||{}).some(x=>x>0)||Object.values(c.balance||{}).some(x=>x!==1));

  // ---------------------------------------------------------------- 6. X and Y
  // trace: [{t seconds, pos: [ticks, one a motor]}] while a move was powered; signs: each motor's direction in it. -> {speed
  // (ticks a second, the mean of the motors' last half), accel (ticks a second², from rest to 63 % of that speed), each: [ticks a second]}
  function motionOf(trace,signs){const T=(trace||[]).filter(x=>finite(x?.t)&&Array.isArray(x.pos));if(T.length<4)return {speed:NaN,accel:NaN,each:[]};
    const n=T[0].pos.length,t0=T[0].t,t1=T.at(-1).t,mid=T.find(x=>x.t>=t0+(t1-t0)/2)||T[Math.floor(T.length/2)],each=[];
    for(let i=0;i<n;i++){const a=mid.pos[i],b=T.at(-1).pos[i];each.push(finite(a)&&finite(b)&&T.at(-1).t>mid.t?(b-a)/(T.at(-1).t-mid.t)*(signs?.[i]<0?-1:1):NaN);}
    const speed=median(each.map(Math.abs));if(!(speed>0))return {speed:NaN,accel:NaN,each};
    // How long the mean wheel took to reach 63 % of that speed.
    const meanAt=k=>{const s=T[k],p=T[k-1];return s.pos.reduce((acc,x,i)=>acc+Math.abs((x-p.pos[i])/(s.t-p.t||1)),0)/n;};
    let reach=NaN;for(let k=1;k<T.length;k++)if(meanAt(k)>=.63*speed){reach=T[k].t-t0;break;}
    return {speed,accel:finite(reach)&&reach>0?.63*speed/reach:NaN,each};}

  // ---------------------------------------------------------------- 5. the turn tuning's record
  // res: DeckChassisTeleop.turnResultOf's shape ({mode, least, tolerance, repeats, rounds, best, problem}) -> the standard
  // profile as Calibrate → Mechanisms → IMU tuning keeps it (ui/sim-chassis-cal.js takeTurnResult), with by.
  function turnProfile(res,{at=new Date().toISOString(),by='General chassis tuning'}={}){const b=res?.best,tol=finite(res?.tolerance)?res.tolerance:2;
    return b?{top:b.power,least:res.least,slowFrom:b.slowFrom,brake:b.brake,done:tol,rate:b.rate,coast:b.coast,worst:b.worst,seconds:b.seconds,repeats:res.repeats,rounds:res.rounds,at,by}
      :{done:tol,rounds:res?.rounds||[],repeats:res?.repeats,none:true,problem:res?.problem||'',at,by};}

  return {PHASES,LIMITS,inOrder,encoderFinding,rotationVerified,encoderProblem,imuProblem,axisWatch,quatIn,turnBetween,wheelGrade,pickAxis,facingFor,hubCheck,swapSide,slideNext,SLIDE_FAIL,
    CORNERS,LAYOUTS,wheelMotion,wheelRolls,wheelPattern,wheelWent,wheelPairs,wheelLayouts,wheelLayoutsFromTurn,WHEEL_MOVES,wheelAsk,wheelNarrow,WHEEL_CHECK,WHEEL_WRONG,WHEEL_FAIL,healthScore,compensation,compensates,motionOf,turnProfile,join};
});
