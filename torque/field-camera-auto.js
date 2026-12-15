(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.DeckFieldAuto=value;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Calibrate → Field camera → Automatic calibration, for a mecanum robot: the chassis checks of Calibrate → Electronics and
  // Calibrate → Mechanisms, with the overhead camera answering instead of a person.
  //
  // It runs live through Torque Debug (the op mode Calibrate already runs), with the same `M name power` and `X` lines that
  // Electronics' Move it and Mechanisms' together moves send. Nothing is pushed to the robot. In order:
  //   1. Home: where the camera sees the robot when Start is pressed.
  //   2. Each drive motor alone, a short burst on positive power, climbing from LIMITS.climbFrom a step at a time up to
  //      LIMITS.maxPower until the camera sees it move (the burst ends as soon as it has), then the same burst on negative power
  //      to bring it back. The least power that moved each motor, and its current there and at LIMITS.climbFrom, are the run's
  //      motor data (DeckImuDriveCal.motorHealth); a motor that needed the climb is driven at least that hard from then on
  //      (liftOf), so a stiff chassis still moves and gets home. Only a motor that never moves at the limit stops the run. A mecanum wheel by itself pushes the robot diagonally and turns it, a different way at each corner, so the
  //      camera's change in forward, left and heading says which corner that motor drives and which way it turns
  //      (fitAssignment). The configuration's names are only the first guess; where they disagree, the motion wins.
  //   3. Together: forward, backward, slide left, slide right and turn left, each driven back home under the camera
  //      (goHome). A move that goes the wrong way is added to what was seen, everything is fitted again and the moves run
  //      again, up to LIMITS.attempts times.
  //   4. The IMU: a turn left and a turn right; the camera's heading change against the IMU's yaw change gives which way
  //      the IMU counts and how far off its scale is.
  //   5. The results are written into the records Electronics, Mechanisms, Simulate and the exports already read
  //      (host.records.write, in ui/simulation.js), with Undo.
  //
  // The only functions that send anything to the robot are sendPowers and sendStop in createRun, both through link.send.
  // Every power goes through clampPower (never above LIMITS.maxPower, the climb's limit) and only while a burst's stop checks
  // are armed.
  //
  // Robot frame: x forward, y left, inches; heading degrees counter-clockwise. Field frame: Field camera's (ui/sim-field-camera.js):
  // inches from the field's bottom-left corner, +X right, +Y up, heading counter-clockwise from +X.
  //
  // With no Control Hub (Calibrate's simulated robot) the commands go to createSimRobot, a mecanum robot with motors that can
  // be swapped or reversed on purpose and an IMU that reads short, and the simulated camera draws the robot where it is.
  // A simulated camera never drives a real robot, and with the camera a real robot is only driven with a real camera (linkChoice).
  //
  // IMU only (Calibrate → General chassis tuning, its own page, made with mode 'imu'): General chassis tuning
  // (ui/chassis-tune.js, run by DeckImuDriveCal.createRun with general: true) instead, through the same Torque Debug link: the
  // checks, which wheel is which (the IMU method of ui/imu-drive-cal.js, with a question about the front and one about a slide),
  // the hub's facing, sample moves, turn tuning, X and Y, then the chassis health score and the compensation. Its only sends
  // are DeckImuDriveCal's (and, on a real robot, IMU tuning's own U job through the host's tuneTurn). With the camera, the IMU's
  // still reading and the two IMU turns are checked by the same rules.
  // A run that stops on a part with something seriously wrong with it (faults) opens the Debug pop-up (ui/debug-prompt.js).
  //
  // Before either moves anything, every drive motor's current is checked (DeckImuDriveCal.motorsOn with the host's motorsOn,
  // ui/motor-check.js on the real robot; the simulated robot has none to check).

  const finite=Number.isFinite,rad=d=>d*Math.PI/180,deg=r=>r*180/Math.PI;
  const wrap=d=>((d+180)%360+360)%360-180;
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  // The IMU method (ui/imu-drive-cal.js), loaded before this file in the app.
  const IMU=()=>globalThis.DeckImuDriveCal||(typeof require==='function'?require('./imu-drive-cal.js'):null);
  // General chassis tuning's decisions (ui/chassis-tune.js), the TeleOp's drive law (compensation, the turn law) and IMU tuning's numbers.
  const TUNE=()=>globalThis.DeckChassisTune||(typeof require==='function'?require('./chassis-tune.js'):null);
  // Hardware diagnostics share the chassis runner and its Stop control.
  const HW=()=>globalThis.DeckRobotHardwareTests||(typeof require==='function'?require('./robot-hardware-tests.js'):null);
  const HISTORY=()=>globalThis.DeckCalibrationHistory||(typeof require==='function'?require('./calibration-history.js'):null);
  const testTitle=id=>HW()?.catalog.find(t=>t.id===id)?.title||id;
  const TELEOP=()=>globalThis.DeckChassisTeleop||(typeof require==='function'?require('./sim-chassis-teleop.js'):null);
  const CHASSIS=()=>globalThis.DeckChassisCal||(typeof require==='function'?require('./sim-chassis-cal.js'):null);
  // turnOf uses forward / left / up. A saved mounting supplies the horizontal axes; gravity alone supplies up.
  function accelerationReader(name,mount){
    const p='i:'+name+':',placement=globalThis.DeckSensorPlace||(typeof require==='function'?require('./sim-sensor-place.js'):null);
    const rotation=mount&&placement?.turnOf(mount);
    return (values,axis)=>{
      const get=k=>values?.[p+k],index=['X','Y','Z'].indexOf(axis);
      if(index<0||get('age')>100)return null;
      const time=get('accelTime'),attitudeTime=get('attitudeTime'),raw=['gx','gy','gz'].map(get);
      const hasReading=finite(time)&&raw.every(finite);
      const pitch=get('pitch'),roll=get('roll'),hasAttitude=finite(attitudeTime)&&finite(pitch)&&finite(roll);
      // Both source stamps are on the hub clock. A delayed read cannot lend a fresh orientation to old acceleration.
      const level=hasAttitude&&(!hasReading||Math.abs(time-attitudeTime)<=.1)
        ?(globalThis.DeckHubMount||(typeof require==='function'?require('./sim-hub-mount.js'):null))?.upOf(pitch,roll):null;
      if(!hasReading&&!level)return null;
      const sample={t:hasReading?time:attitudeTime,axisGravity:level?.[index]??null,raw:hasReading?raw:null,gravity:level};
      const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
      if(!hasReading||!rotation||!level||dot(rotation[2],level)<.97)return {...sample,right:null,forward:null,up:null};
      const [forward,left,up]=rotation.map(row=>dot(row,raw));
      return {...sample,right:-left,forward,up};
    };
  }
  function tuneOnHub({link,listen,clock,away,say,verifyRelative},candidate,ch){
    const pin=ch.imuKind==='pinpoint',up=ch.up||{axis:'Z',sign:1};
    // The hub as the turns found it sitting: the axis the robot turned about, pointing up the way a left turn counts positive.
    // Setup's facing (and any tilt it keeps) only where it says the same.
    const sign=candidate.sign*(pin||candidate.axis===up.axis?up.sign:1),setup=pin?null:globalThis.DeckLinks.setupUp(ch.mount);
    const own=setup&&(candidate.axis!==setup.axis||sign!==setup.sign)?TUNE().facingFor({axis:candidate.axis,sign},ch.mount,globalThis.DeckLinks):null;
    const proto=TELEOP(),id=Math.floor(Math.random()*1e8),mount=own?{logo:own.hubLogo,usb:own.hubUsb}:ch.mount?.quaternion?{quaternion:ch.mount.quaternion}:{logo:ch.mount?.hubLogo,usb:ch.mount?.hubUsb};
    const scale=own?1:sign*(setup?.sign||1);
    const args={heading:{kind:ch.imuKind,name:ch.imu},mount,scale,motors:candidate.names.map((name,i)=>({name,power:candidate.powers[i]}))};
    let stopped=false;
    const current=()=>!stopped&&!away()&&link.running(),interrupted=problem=>({interrupted:true,problem:`Stopped: ${problem}`});
    async function watch(command,jobId,label,timeout){
      let frame=null,last=clock.now();
      const off=listen(f=>{last=clock.now();if(f?.tt?.id===jobId)frame=f.tt;}),began=last;
      try{
        if(!current()||await link.send(command)===false)return interrupted('Torque Debug did not receive the turn.');
        while(current()&&!frame?.fin){
          const now=clock.now();
          if(now-last>.3||!frame&&now-began>1.2)return interrupted('Torque Debug stopped sending turn readings.');
          if(now-began>timeout)return interrupted('turn tuning took too long.');
          if(frame?.state)say(`${label}. ${frame.state}.`);
          await clock.wait(40);
        }
        if(!current())return interrupted('the turn was cancelled or the connection changed.');
        return frame?.result?{raw:frame.result}:interrupted((frame?.state||'the turn did not finish.').replace(/^problem: /,''));
      }finally{off?.();await link.send('X');}
    }
    const done=(async()=>{
      const cmd=proto.turnLineOf({...args,job:'tune',id,most:.75});
      if(cmd.error)return {best:null,problem:cmd.error};
      const run=await watch(cmd.line.replace(/^U\ttune\t/,'U\ttune-auto\t'),id,'Turn tuning',IMU().LIMITS.runS);
      if(run.interrupted)return run;
      const result=proto.turnResultOf(run.raw);
      if(!result)return interrupted('the turn did not return usable readings.');
      const parse=globalThis.DeckRobotHardwareTests?.turnMetrics;
      if(!verifyRelative||!parse||!result.best)return result;
      const p=result.best,turn={top:Math.min(p.power,.45),least:result.least,slowFrom:p.slowFrom,brake:p.brake};
      const check=proto.turnLineOf({...args,job:'check',id:id+1,tolerance:result.tolerance,turn});
      if(check.error)return interrupted(check.error);
      const verify=await watch(check.line.replace(/^U\tcheck\t/,'U\tangles-auto\t')+'\t45',id+1,'Checking a 45° turn each way',16);
      if(verify.interrupted)return verify;
      try{return {...result,relative:{...parse(JSON.parse(verify.raw)),profile:'measured'}};}
      catch{return interrupted('the relative turn did not return usable readings.');}
    })();
    return {done,stop(){stopped=true;link.send('X');}};
  }
  // One Debug prompt lists every part the run found faulty.
  const promptDebug=faults=>{if(faults?.length)globalThis.DeckDebugPrompt?.show(faults);};

  // ---------------------------------------------------------------- limits
  const LIMITS={
    maxPower:1,      // the climb's limit: no power above this is ever sent
    climbFrom:.2,climbStep:.1, // a single motor's burst climbs from this, a step at a time (DeckImuDriveCal.climbLevels)
    clearIn:2,clearDeg:6, // a climbing burst ends once the camera sees it moved this far
    testPower:.25,     // the together moves and IMU turns (each motor at least the least power that moved it)
    homePower:.2,      // the most driving home uses
    homeLeast:.09,     // the least driving home uses while it is still off (less does not move a robot)
    burstS:.6,         // a test burst; above half power it is shorter (burstFor)
    turnDeg:75,        // an IMU turn: until the camera sees this much,
    turnS:2.5,         // or this long at most
    settleS:.5,        // still after every burst before the camera's pose is read; twice this after half power or more
    capS:.5,           // a burst runs at most its time plus this
    lostS:.25,         // the robot's tag unseen this long stops it
    simLostS:1,        // the same on the simulated robot, whose drawn camera reads only a few frames a second
    wallIn:18,         // the robot's centre predicted this close to a wall stops it
    startWallIn:24,    // the robot must start at least this far from every wall
    aheadS:.3,         // how far ahead the wall check looks
    farIn:24,          // more than this from home stops it
    homeIn:1,homeDeg:3,homeCapS:8, // home is within 1 in and 3°, tried for at most 8 s
    readyIn:3,readyDeg:6, // before a burst the robot has to be this close to home
    tickMs:100,        // powers are sent again this often (Torque Debug's watchdog lets go after 300 ms)
    stallS:.5,stallInS:1,stallDegS:4, // powered this long, moving slower than this: stalled
    homeStall:{s:1.5,inS:.25,degS:1}, // the same while driving home, which creeps
    frameGapS:.15,     // with a real robot, the camera has to read the robot's tag at least this often (typical gap)
    movedIn:.6,movedDeg:2.5, // a single wheel that moved less than both made no motion
    match:.8,          // how close a together move's direction must be to the one expected (cosine)
    attempts:3,        // fits tried for the together moves before it gives up
    imuMinDeg:20,      // a turn smaller than this says nothing about the IMU
    imuAgree:.025,     // the two turns' scales agree within this (the camera's heading is good to a few tenths of a degree)
    imuLo:.95,imuHi:1.05 // the scale Setup keeps (ui/sim-config.js): outside it Torque does not write it
  };

  // ---------------------------------------------------------------- the wheels
  // A mecanum's four wheels, Setup's keys (DeckHardware.DRIVE_SLOTS), and `a`: how its rollers turn a slide into its roll.
  // Rolling forward, a wheel pushes the robot forward and sideways: the front left and back right to the right (a = -1),
  // the front right and back left to the left (a = +1), as DeckChassisTeleop.wheelPowers drives them.
  const SLOTS=[{key:'frontLeft',label:'Front left',a:-1},{key:'frontRight',label:'Front right',a:1},{key:'backLeft',label:'Back left',a:1},{key:'backRight',label:'Back right',a:-1}];
  const slotOf=key=>SLOTS.find(s=>s.key===key);
  const DEFAULT_AT={frontLeft:[7,7],frontRight:[7,-7],backLeft:[-7,7],backRight:[-7,-7]};
  // The wheels with where they are: at [{key, x, y}] from Setup (DeckSimConfig.moduleLayout), else 7 in from the middle.
  function wheelsOf(at){const by=Object.fromEntries((at||[]).filter(w=>w&&finite(w.x)&&finite(w.y)).map(w=>[w.key,w]));
    return SLOTS.map(s=>({...s,x:by[s.key]?.x??DEFAULT_AT[s.key][0],y:by[s.key]?.y??DEFAULT_AT[s.key][1]}));}
  // How far a turn's heading counts against a slide when directions are compared: the wheels' mean distance from the middle.
  const reachOf=wheels=>wheels.reduce((t,w)=>t+Math.abs(w.x)+Math.abs(w.y),0)/wheels.length||14;

  // ---------------------------------------------------------------- kinematics
  // A wheel's roll for a robot moving {vx, vy, w (radians a second)}: vx + a·vy + (a·x − y)·w.
  const rowOf=w=>[1,w.a,w.a*w.x-w.y];
  function solve3(A,b){const m=A.map((r,i)=>[...r,b[i]]);for(let c=0;c<3;c++){let p=c;for(let r=c+1;r<3;r++)if(Math.abs(m[r][c])>Math.abs(m[p][c]))p=r;[m[c],m[p]]=[m[p],m[c]];
      if(Math.abs(m[c][c])<1e-12)return [0,0,0];for(let r=0;r<3;r++){if(r===c)continue;const k=m[r][c]/m[c][c];for(let j=c;j<4;j++)m[r][j]-=k*m[c][j];}}
    return [m[0][3]/m[0][0],m[1][3]/m[1][1],m[2][3]/m[2][2]];}
  // The robot's motion from each wheel's roll {slotKey: roll} (any unit a second): {vx, vy, w}, the least-squares fit.
  function twistOf(wheels,rolls){const J=wheels.map(rowOf),s=wheels.map(w=>rolls[w.key]||0),JtJ=[0,1,2].map(i=>[0,1,2].map(j=>J.reduce((t,r)=>t+r[i]*r[j],0))),Jts=[0,1,2].map(i=>J.reduce((t,r,k)=>t+r[i]*s[k],0));
    const [vx,vy,w]=solve3(JtJ,Jts);return {vx,vy,w};}
  // Each wheel's power for a move {forward, left, turn} (each -1..1, left turn positive), the largest 1: the same law as
  // DeckChassisTeleop.wheelPowers for 'mecanum' (tests/field-camera-auto.test.cjs checks they agree).
  function slotPowers(cmd){const f=cmd.forward||0,l=cmd.left||0,t=cmd.turn||0;
    const p={frontLeft:f-l-t,frontRight:f+l+t,backLeft:f+l-t,backRight:f-l+t},top=Math.max(1,...Object.values(p).map(Math.abs));
    for(const k of Object.keys(p))p[k]/=top;return p;}
  // The together moves, as Calibrate → Mechanisms names them (DeckChassisCal.togetherMoves ids), and the turn.
  const MOVES=[{id:'forward',label:'Drive forward',cmd:{forward:1}},{id:'back',label:'Drive backward',cmd:{forward:-1}},{id:'left',label:'Slide left',cmd:{left:1}},{id:'right',label:'Slide right',cmd:{left:-1}},{id:'turn',label:'Turn left',cmd:{turn:1}}];

  // ---------------------------------------------------------------- which motor is which
  // assign: {roles: {slotKey: motor name}, signs: {name: 1 | -1}}. A sign of 1: positive power rolls that wheel forward;
  // -1: it is reversed (Electronics' "reversed", Setup's robot.devices[key].reversed).
  // The power each motor gets for a move at `power`, by what is known: {name: power}.
  function rawPowers(assign,cmd,power){const p=slotPowers(cmd),out={};for(const s of SLOTS){const n=assign.roles[s.key];if(n)out[n]=clampPower(p[s.key]*power*(assign.signs[n]===-1?-1:1));}return out;}
  // What the robot should do with these powers {name: power} if assign is the truth.
  function predict(wheels,assign,raw){const rolls={};for(const s of SLOTS){const n=assign.roles[s.key];if(n&&finite(raw[n]))rolls[s.key]=raw[n]*(assign.signs[n]===-1?-1:1);}return twistOf(wheels,rolls);}
  // A motion as a direction to compare: forward, left, and the heading as the distance it rolls a wheel.
  const vecOf=(d,reach)=>'vx' in d?[d.vx,d.vy,d.w*reach]:[d.dx,d.dy,rad(d.dth)*reach];
  function cosine(a,b){const n=Math.hypot(...a)*Math.hypot(...b);return n>1e-9?(a[0]*b[0]+a[1]*b[1]+a[2]*b[2])/n:0;}
  const PERMS=(()=>{const out=[],go=(left,acc)=>{if(!left.length)return out.push(acc);left.forEach((x,i)=>go([...left.slice(0,i),...left.slice(i+1)],[...acc,x]));};go([0,1,2,3],[]);return out;})();
  // The motors' places and ways round that best explain everything seen: obs [{raw: {name: power}, delta: {dx, dy, dth}}].
  // Every way four motors can sit on four wheels, each either way round (24 × 16), scored by how well what each predicts
  // points the way the robot really went. guess (the names' guess) wins a tie.
  // -> {roles, signs, score, next (the best other fit's score), seen (how many observations it rests on)}
  function fitAssignment(wheels,names,obs,guess){const reach=reachOf(wheels),list=(obs||[]).filter(o=>o&&o.delta&&moved(o.delta));
    const motors=[...names];while(motors.length<4)motors.push(null);
    let best=null,second=-Infinity;
    for(const perm of PERMS){const roles={};SLOTS.forEach((s,i)=>{const n=motors[perm[i]];if(n)roles[s.key]=n;});
      for(let bits=0;bits<16;bits++){const signs={};SLOTS.forEach((s,i)=>{if(roles[s.key])signs[roles[s.key]]=bits>>i&1?-1:1;});
        const a={roles,signs};let score=0;for(const o of list)score+=cosine(vecOf(predict(wheels,a,o.raw),reach),vecOf(o.delta,reach));
        const tie=guess&&SLOTS.every(s=>(guess[s.key]||null)===(roles[s.key]||null))?1e-6:0;score+=tie;
        if(!best||score>best.score){if(best)second=Math.max(second,best.score);best={roles:{...roles},signs,score};}else second=Math.max(second,score);}}
    return {...best,next:second,seen:list.length};}
  // A change seen in a frame turned `deg` degrees (a robot tag turned on the robot turns everything the camera sees).
  function rotateDelta(d,deg){const r=rad(deg),c=Math.cos(r),s=Math.sin(r);return {dx:c*d.dx-s*d.dy,dy:s*d.dx+c*d.dy,dth:d.dth};}
  const sameRoles=(a,b)=>SLOTS.every(s=>(a?.[s.key]||null)===(b?.[s.key]||null));
  // A mecanum looks like itself turned a quarter or half turn, with its motors moved round: a robot tag that faces the wrong
  // way on the robot would make Torque move motors to other wheels when only its idea of the front is wrong. When the fit
  // moves motors away from the names' guess but a turned frame fits the guess about as well, it cannot tell which:
  // -> the turn (90, 180, 270) that fits the guess, or null.
  function turnedTag(wheels,names,obs,guess,fit){if(!guess||!fit||sameRoles(fit.roles,guess))return null;
    for(const turn of [90,180,270]){const f=fitAssignment(wheels,names,obs.map(o=>({...o,delta:rotateDelta(o.delta,turn)})),guess);if(sameRoles(f.roles,guess)&&f.score>=fit.score*.95)return turn;}
    return null;}
  // Whether a burst moved the robot enough to say anything.
  const moved=d=>!!d&&(Math.hypot(d.dx,d.dy)>=LIMITS.movedIn||Math.abs(d.dth)>=LIMITS.movedDeg);
  // Whether a together move went the way it should: its direction close to what slotPowers asks for.
  function moveMatches(wheels,cmd,delta){if(!moved(delta))return false;const want=twistOf(wheels,slotPowers(cmd)),reach=reachOf(wheels);return cosine(vecOf(want,reach),vecOf(delta,reach))>=LIMITS.match;}

  // ---------------------------------------------------------------- poses
  // pose b as seen from pose a, in a's robot frame: {dx forward, dy left, dth}.
  function relative(a,b){const h=rad(a.heading),x=b.x-a.x,y=b.y-a.y;return {dx:Math.cos(h)*x+Math.sin(h)*y,dy:-Math.sin(h)*x+Math.cos(h)*y,dth:wrap(b.heading-a.heading)};}
  const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
  const nearHome=(home,pose,inches,degs)=>!!home&&!!pose&&distance(home,pose)<=inches&&Math.abs(wrap(pose.heading-home.heading))<=degs;

  // ---------------------------------------------------------------- the IMU
  // A turn the camera saw (camDeg, left positive) against the IMU's raw yaw change over the same turn (yawDeg, as Torque
  // Debug reads it). sign: which way the raw yaw counts a left turn (Electronics' left turn record's sign); scale: what the
  // yaw is multiplied by to read true (robot.odometry.imu.scale).
  // -> {ok, sign, scale, inRange, problem?}
  function imuResult(camDeg,yawDeg){
    if(!finite(camDeg)||Math.abs(camDeg)<LIMITS.imuMinDeg)return {ok:false,problem:'The robot turned too little for the camera to judge the IMU.'};
    if(!finite(yawDeg)||Math.abs(yawDeg)<LIMITS.imuMinDeg/4)return {ok:false,problem:'The IMU did not see the turn. Check its name in Setup → Configure, or that the hub lies flat.'};
    const sign=Math.sign(camDeg)===Math.sign(yawDeg)?1:-1,scale=Math.abs(camDeg)/Math.abs(yawDeg);
    return {ok:true,sign,scale:+scale.toFixed(5),inRange:scale>=LIMITS.imuLo&&scale<=LIMITS.imuHi};}
  // Two turns (left, then right) agree when they count the same way round and their scales are within LIMITS.imuAgree.
  function imuAgree(a,b){if(!a?.ok||!b?.ok)return {ok:false};const scale=(a.scale+b.scale)/2;
    return {ok:a.sign===b.sign&&Math.abs(a.scale-b.scale)/scale<=LIMITS.imuAgree,sign:a.sign,scale:+scale.toFixed(5),inRange:scale>=LIMITS.imuLo&&scale<=LIMITS.imuHi};}
  // The change in a reading that wraps at ±180, summed sample to sample.
  function unwrapped(values){let total=0,last=null;for(const v of values){if(!finite(v))continue;if(last!==null)total+=wrap(v-last);last=v;}return total;}

  // A burst at most power `top`: LIMITS.burstS, shorter above half power, never under 0.25 s.
  const burstFor=top=>top>.5?Math.max(.25,LIMITS.burstS*.5/top):LIMITS.burstS;
  // floors: {name: the least power that moved it}, only for motors that needed the climb. raw: powers at `base` (the most any
  // motor gets before this). Each such motor is scaled up so that at full share it gets its floor: what is sent. The fit is
  // always given the powers before this, as the moves asked for them.
  function liftOf(floors,raw,base){const out={};for(const [n,p] of Object.entries(raw)){const f=floors?.[n];out[n]=clampPower(f&&base>0?p*Math.max(1,f/base):p);}return out;}

  // ---------------------------------------------------------------- safety
  // Each check is its own small function; stopReason asks them all, the first that fires wins.
  const clampPower=p=>finite(p)?Math.max(-LIMITS.maxPower,Math.min(LIMITS.maxPower,p)):0;
  // The robot's tag not read for more than LIMITS.lostS (pose.t and now in seconds).
  const tagLost=(pose,now,limit=LIMITS.lostS)=>!pose||!finite(pose.t)||now-pose.t>limit;
  // How far the robot's centre is from the nearest wall.
  const wallDistance=(p,size=144)=>Math.min(p.x,size-p.x,p.y,size-p.y);
  // Where it will be LIMITS.aheadS from now at its speed {vx, vy} (field inches a second).
  const ahead=(p,v)=>({x:p.x+(v?.vx||0)*LIMITS.aheadS,y:p.y+(v?.vy||0)*LIMITS.aheadS});
  // A burst that starts inside the margin (undoing a stop at a wall) may move away from the wall but never closer: its
  // limit is where it started, less half an inch (from: the robot's distance from the wall as the burst began).
  const wallLimit=from=>finite(from)?Math.min(LIMITS.wallIn,from-.5):LIMITS.wallIn;
  const nearWall=(p,v,size=144,from)=>wallDistance(ahead(p,v),size)<wallLimit(from);
  const tooFar=(home,p)=>distance(home,p)>LIMITS.farIn;
  const overTime=(start,now,seconds)=>now-start>seconds+LIMITS.capS;
  // Powered, and for LIMITS.stallS slower than LIMITS.stallInS and LIMITS.stallDegS: it is pushing on something.
  // trail: [{t, x, y, heading}] newest last.
  // lim: {s, inS, degS}, LIMITS.stall* unless given (driving home uses LIMITS.homeStall).
  function stalled(trail,poweredFor,lim={s:LIMITS.stallS,inS:LIMITS.stallInS,degS:LIMITS.stallDegS}){if(poweredFor<lim.s||!trail?.length)return false;const last=trail.at(-1),first=trail.find(s=>s.t>=last.t-lim.s)||trail[0],dt=last.t-first.t;
    if(dt<lim.s*.6)return false;return distance(first,last)/dt<lim.inS&&Math.abs(wrap(last.heading-first.heading))/dt<lim.degS;}
  // s: {stopPressed, away, linkUp, pose, now, home, velocity, start, seconds, trail, poweredFor, stallCheck, size, wallFrom, lostS}
  // -> {why, text} | null
  function stopReason(s){
    if(s.stopPressed)return {why:'stop',text:'Stopped.'};
    if(s.away)return {why:'away',text:'Stopped: Torque was hidden or Calibrate was left.'};
    if(!s.linkUp)return {why:'link',text:'Stopped: the link to Torque Debug dropped.'};
    if(tagLost(s.pose,s.now,s.lostS))return {why:'lost',text:'Stopped: the camera lost the robot’s tag.'};
    if(nearWall(s.pose,s.velocity,s.size,s.wallFrom))return {why:'wall',text:'Stopped: the robot was about to get too close to a wall.'};
    if(s.home&&tooFar(s.home,s.pose))return {why:'far',text:`Stopped: the robot went more than ${LIMITS.farIn} in from where it started.`};
    if(finite(s.start)&&overTime(s.start,s.now,s.seconds))return {why:'time',text:'Stopped: a move ran past its time.'};
    if(s.stallCheck&&stalled(s.trail,s.poweredFor,s.stallCheck===true?undefined:s.stallCheck))return {why:'stall',text:'Stopped: the robot stopped moving while it was powered. It may be touching something.'};
    return null;}
  // Which robot the commands go to. A simulated camera only ever drives the simulated robot (no Control Hub connected);
  // a real camera only a real robot over Torque Debug.
  // -> {kind: 'sim' | 'robot'} | {refuse: sentence}
  // mode 'imu' (IMU only) needs no camera: the real robot when one is connected, else the simulated robot.
  function linkChoice({camera,robotConnected,mode}){
    if(mode==='imu')return {kind:robotConnected?'robot':'sim'};
    if(camera==='sim')return robotConnected?{refuse:'The simulated camera cannot watch a real robot. Pick a real camera in Setup → Camera, or unplug the robot to try this on the simulated robot.'}:{kind:'sim'};
    if(!camera)return {refuse:'Pick a camera in Setup → Camera first.'};
    return robotConnected?{kind:'robot'}:{refuse:'Connect the robot first. Automatic calibration drives it through Torque Debug.'};}
  // What has to be right before anything moves, as sentences ([] when it may start).
  // o: {drivetrain, fieldReady, robotReady, pose, now, size, lostS, real (a real robot), frameGap (typical seconds between
  //     reads of the robot's tag)}
  // mode 'imu': only the drivetrain and an IMU (imu: its name) matter.
  function startProblems(o){
    if(/swerve/i.test(o.drivetrain||''))return ['Automatic calibration works only for mecanum robots for now. This robot is a swerve in Setup: use Calibrate → Robot → Chassis tuning instead.'];
    if(o.drivetrain!=='mecanum')return [`Automatic calibration works only for mecanum robots for now. This robot is set up as ${o.drivetrain?`a ${o.drivetrain}`:'another drivetrain'} in Setup. Use Calibrate → Electronics and Calibrate → Mechanisms instead.`];
    if(o.mode==='imu'&&o.module&&!o.imuReady)return ['General chassis tuning needs live readings from the MotionModule IMU. Check the IMU in Setup → MotionModule and its readings in Setup → Debug.'];
    if(o.mode==='imu')return o.imu?[]:['Control Hub IMU not found. Check its name and I²C bus in Setup → Configure, then check its readings in Setup → Debug.'];
    const out=[];if(!o.fieldReady)out.push('Finish Field setup first.');if(!o.robotReady)out.push('Finish Robot setup first.');
    if(o.fieldReady&&o.robotReady){if(!o.pose||tagLost(o.pose,o.now,o.lostS))out.push('The camera cannot see the robot’s tag. Put the robot on the field where the camera sees it.');
      else if(wallDistance(o.pose,o.size)<LIMITS.startWallIn)out.push(`Move the robot further from the walls: its middle has to be at least ${LIMITS.startWallIn} in from every wall.`);
      if(o.real&&!(o.frameGap<=LIMITS.frameGapS))out.push(`The camera reads the robot’s tag ${finite(o.frameGap)&&o.frameGap>0?`about ${Math.max(1,Math.round(1/o.frameGap))} times a second`:'too seldom'}. To drive the robot safely Torque needs at least ${Math.ceil(1/LIMITS.frameGapS)}: use a smaller picture size or a faster camera.`);}
    return out;}

  // ---------------------------------------------------------------- the run
  // o: {link: {send(line), running(), values() -> {key: value}}, field: {pose()}, clock: {now() s, wait(ms)}, wheels,
  //     names (the four drive motors' names), guess ({slotKey: name}, the names' guess), baseline ({name: reversed} as kept now),
  //     imu (the name of what the robot turns by, or '' for nothing), imuKind ('hub': a hub's IMU, read by its yaw;
  //     'pinpoint': a goBILDA Pinpoint, read by its heading h), size (field inches), away() -> bool,
  //     lostS (the tag-lost limit: LIMITS.lostS on a real robot),
  //     say(text) progress, pause(text) -> Promise<'continue'|'stop'>, ask(question) -> Promise<'yes'|'no'|'stop'>}
  // -> {go() -> Promise<result>, stop(), state()}
  function createRun(o){
    const {link,field,clock,wheels}=o,size=o.size||144,names=o.names.slice(0,4),log=[];
    let home=null,armed=false,stopPressed=false,assign=null,trail=[],phase='',latest=null,floors={};
    const now=()=>clock.now(),pose=()=>{const p=field.pose();return p&&finite(p.x)&&(p.seen!==false||o.simulated&&!tagLost(p,now(),o.lostS))?p:null;};
    const say=t=>{phase=t;o.say?.(t);};

    // ---- the only two functions that send to the robot
    // Each motor's power, clamped; only inside a burst whose stop checks are armed.
    function sendPowers(raw){if(!armed||stopPressed)return false;for(const [name,p] of Object.entries(raw))if(armed&&!stopPressed)link.send(`M\t${name}\t${clampPower(p).toFixed(3)}`);return true;}
    // Everything stops (Torque Debug's X: every output off).
    function sendStop(){armed=false;link.send('X');}

    // Stop pressed: everything stops now, before anything else happens.
    function stop(){stopPressed=true;sendStop();}
    // Where it is going, in the field frame, from the last two poses.
    // Only two fresh poses close together say how it moves: anything older (the pause after a burst) counts as still.
    function velocity(){const a=trail.at(-2),b=trail.at(-1);if(!a||!b||b.t<=a.t||b.t-a.t>.3||now()-b.t>.3)return {vx:0,vy:0};return {vx:(b.x-a.x)/(b.t-a.t),vy:(b.y-a.y)/(b.t-a.t)};}
    function look(){const p=pose();if(p&&(!trail.length||p.t>trail.at(-1).t)){trail.push({t:p.t,x:p.x,y:p.y,heading:p.heading});if(trail.length>60)trail.shift();}latest=p;return p;}
    function check(start,seconds,stallCheck,wallFrom){const v=link.values?.()||{},cut=names.find(n=>v[`m:${n}:cut`]);
      if(cut)return {why:'current',text:`Stopped: the current limit cut power to ${cut}. Switch off the robot and check that its wheel and gears turn freely.`};
      const p=look();return stopReason({stopPressed,away:!!o.away?.(),linkUp:!!link.running(),pose:p,now:now(),home,velocity:velocity(),start,seconds,trail,poweredFor:now()-start,stallCheck,size,wallFrom,lostS:o.lostS});}

    // One burst: the powers sent every tick for `seconds`, every stop check asked before each send, then everything off
    // and LIMITS.settleS still (twice that after half power or more). While it runs, `step` may change the powers (driving
    // home, or ending a climbing burst once it moved): step(pose) -> raw | null (done).
    // -> {delta (robot frame, from where it began), ran (seconds), stopped?: {why, text}, enc: {name: change}, amps: {name: A,
    //    the middle reading while it was powered}}
    async function burst(raw,seconds,{stallCheck=false,step=null}={}){
      const from=look(),start=now(),enc0=link.values?.()||{},wallFrom=from?wallDistance(from,size):undefined,amps={};let stopped=null,sent=raw,top=0,k=0;
      if(!from)return {stopped:{why:'lost',text:'Stopped: the camera lost the robot’s tag.'},delta:null,ran:0,enc:{}};
      if(stopPressed)return {stopped:{why:'stop',text:'Stopped.'},delta:null,ran:0,enc:{}};
      armed=true;
      try{
        while(now()-start<seconds){
          stopped=check(start,seconds,stallCheck,wallFrom);if(stopped)break;
          if(step){sent=step(latest);if(!sent)break;}
          if(k++>0){const v=link.values?.()||{};for(const n of Object.keys(sent))if(finite(v[`m:${n}:amps`]))(amps[n]||(amps[n]=[])).push(v[`m:${n}:amps`]);}
          if(!sendPowers(sent)){stopped={why:'stop',text:'Stopped.'};break;}
          top=Math.max(top,...Object.values(sent).map(x=>Math.abs(clampPower(x))));
          await clock.wait(LIMITS.tickMs);}
      }finally{sendStop();}
      const ran=now()-start;
      const to=await settled(now(),top>=.5),enc1=link.values?.()||{},enc={};
      for(const n of names){const k=`m:${n}:pos`;if(finite(enc0[k])&&finite(enc1[k]))enc[n]=enc1[k]-enc0[k];}
      const mid=l=>{const x=[...l].sort((a,b)=>a-b);return x[x.length>>1];};
      return {delta:to?relative(from,to):null,ran,stopped,enc,amps:Object.fromEntries(Object.entries(amps).map(([n,l])=>[n,mid(l)]))};}

    // Still after a burst: LIMITS.settleS, then two poses read from frames taken after that, a frame apart, that agree (a
    // slow camera's pose can be from a frame taken while it still moved). At most 2 s more; the last pose either way.
    async function settled(stoppedAt,long=false){const s=LIMITS.settleS*(long?2:1);await clock.wait(s*1000);let prev=null;const end=now()+2;
      while(now()<end){const p=look();if(p&&p.t>=stoppedAt+s){if(prev&&p.t>prev.t){if(distance(prev,p)<.1&&Math.abs(wrap(p.heading-prev.heading))<.3)return p;}if(!prev||p.t>prev.t)prev=p;}
        await clock.wait(50);}
      return look();}
    // Back to home under the camera, by the motors as they are known now (assign). Small powers, within LIMITS.homeIn and
    // LIMITS.homeDeg, for at most LIMITS.homeCapS.
    async function goHome(){if(!assign||nearHome(home,look(),LIMITS.homeIn,LIMITS.homeDeg))return {ok:true};
      // Each tick: the way home in the robot's frame, as one move whose largest wheel power is 1, at a power that eases
      // from LIMITS.homePower far out to LIMITS.homeLeast close in.
      const step=p=>{if(!p||nearHome(home,p,LIMITS.homeIn,LIMITS.homeDeg))return null;const e=relative(p,home);
        const cmd={forward:e.dx/6,left:e.dy/6,turn:e.dth/30},most=Math.max(...Object.values(slotPowers(cmd)).map(Math.abs),Math.abs(cmd.forward)+Math.abs(cmd.left)+Math.abs(cmd.turn));
        if(!(most>1e-6))return null;const unit={forward:cmd.forward/most,left:cmd.left/most,turn:cmd.turn/most};
        const s=Math.min(LIMITS.homePower,Math.max(LIMITS.homeLeast,most*LIMITS.homePower));return liftOf(floors,rawPowers(assign,unit,s),s);};
      const r=await burst({},LIMITS.homeCapS,{step,stallCheck:LIMITS.homeStall});return {ok:!r.stopped&&nearHome(home,look(),LIMITS.homeIn*1.5,LIMITS.homeDeg*1.5),stopped:r.stopped};}
    // Undo after a stop: the reverse of what was sent, for as long as it ran, only if it is safe to move at all.
    async function undo(raw,ran){if(stopPressed||o.away?.()||!link.running()||!look()||ran<=.05)return false;
      const back=Object.fromEntries(Object.entries(raw).map(([n,p])=>[n,-p]));const r=await burst(back,Math.min(ran,LIMITS.burstS+LIMITS.capS));return !r.stopped;}

    // A stop in the middle of a step: Stop, a hidden page or a dropped link end the run. Anything else is undone where it
    // can be, then the team is asked to put the robot back and press Continue.
    async function handle(stopped,raw,ran){log.push({step:'stop',why:stopped.why});
      // Stop pressed while another stop (a lost tag, a wall) was being dealt with ends the run too: never a Continue prompt after Stop.
      if(stopPressed||['stop','away','link','current'].includes(stopped.why))throw Object.assign(Error(stopPressed?'Stopped.':stopped.text),{end:true});
      if(stopped.why!=='lost')await undo(raw,ran);
      if(assign&&!stopPressed)await goHome();
      if(nearHome(home,look(),LIMITS.readyIn,LIMITS.readyDeg))return;
      if(stopPressed)throw Object.assign(Error('Stopped.'),{end:true});
      const a=await o.pause?.(o.simulated?`${stopped.text} Return the simulated robot to its starting position to continue.`:`${stopped.text} Put the robot back where it started, clear the way, and press Continue.`);
      if(a!=='continue'||stopPressed)throw Object.assign(Error('Stopped.'),{end:true});
      const p=look();if(!p)throw Object.assign(Error('The camera cannot see the robot’s tag.'),{end:true});
      home={...p};say('Going on from where the robot is now.');}
    // Before each burst: the robot where it should be.
    async function ready(){if(nearHome(home,look(),LIMITS.readyIn,LIMITS.readyDeg))return;if(assign)await goHome();
      if(!nearHome(home,look(),LIMITS.readyIn,LIMITS.readyDeg))await handle({why:'moved',text:'The robot is not where it started.'},{},0);}

    // ---- the steps
    // Each motor alone, climbing until the camera sees it move. -> {obs, quiet: [names that never moved], enc, climbed: [{name,
    // label, breakaway, amps, ampsRef, by}]}
    async function singles(){const obs=[],quiet=[],enc={},climbed=[];
      // A climbing burst ends once the camera sees it clearly moved from where it began.
      const until=(raw,from)=>p=>p&&from&&(distance(from,p)>=LIMITS.clearIn||Math.abs(wrap(p.heading-from.heading))>=LIMITS.clearDeg)?null:raw;
      const one=raw=>{const from=look();return burst(raw,burstFor(Math.abs(Object.values(raw)[0])),{step:until(raw,from)});};
      for(const name of names){const label=SLOTS.find(s=>o.guess?.[s.key]===name)?.label,m={name,label:label||name,breakaway:NaN,amps:NaN,ampsRef:NaN,by:null};climbed.push(m);
        for(const p of IMU().climbLevels().filter(x=>x<=(o.maxPower??LIMITS.maxPower))){say(`Moving the motor named ${name} by itself, at ${Math.round(p*100)} %.`);await ready();const raw={[name]:p};
          // A stop (a wall, the tag lost) is undone or the team puts the robot back, and the burst is tried once more.
          let r=await one(raw);
          if(r.stopped){await handle(r.stopped,raw,r.ran);r=await one(raw);if(r.stopped)await handle(r.stopped,raw,r.ran);}
          if(p===LIMITS.climbFrom)m.ampsRef=r.amps?.[name];
          log.push({step:'single',name,power:p,delta:r.delta,enc:r.enc[name]});
          if(!(r.delta&&moved(r.delta)))continue;
          m.breakaway=p;m.amps=r.amps?.[name];m.by='camera';if(p>LIMITS.climbFrom+1e-9)floors[name]=p;
          obs.push({raw,delta:r.delta,single:name});if(finite(r.enc[name]))enc[name]=r.enc[name];
          // Back: the same burst on negative power, at the power that moved it (the motors are not known yet).
          if(!r.stopped){const back={[name]:-p},b=await burst(back,r.ran||LIMITS.burstS);if(b.stopped)await handle(b.stopped,back,b.ran);else if(b.delta&&moved(b.delta))obs.push({raw:back,delta:b.delta,single:name});}
          break;}
        if(!finite(m.breakaway))quiet.push(name);}
      return {obs,quiet,enc,climbed};}
    // turned: turnedTag's answer. Then after the first Drive forward the team is asked whether the robot drove toward its front.
    async function together(obs,turned){const results={};let tries=0,asked=false;
      for(;;){tries++;let wrong=null;
        for(const m of MOVES.filter(x=>x.id!=='turn')){await ready();
          if(m.id==='forward'&&turned!==null&&!asked&&o.beforeObservation&&!await o.beforeObservation('go'))throw Object.assign(Error('Stopped.'),{end:true});
          say(`${m.label}.`);const raw=rawPowers(assign,m.cmd,LIMITS.testPower),sent=liftOf(floors,raw,LIMITS.testPower);
          const r=await burst(sent,burstFor(Math.max(...Object.values(sent).map(Math.abs))),{stallCheck:true});if(r.stopped)await handle(r.stopped,sent,r.ran);
          const ok=!!r.delta&&moveMatches(wheels,m.cmd,r.delta);results[m.id]=ok;if(r.delta)obs.push({raw,delta:r.delta,move:m.id});log.push({step:'move',id:m.id,ok,delta:r.delta});
          if(ok&&m.id==='forward'&&turned!==null&&!asked){asked=true;const a=await o.ask?.('Did the robot just drive toward its front?');
            if(a==='no')throw Object.assign(Error('The robot’s tag looks turned on the robot, so Torque’s forward is not the robot’s front. Check which way the tag faces in Robot setup, then start again.'),{end:true});
            if(a!=='yes')throw Object.assign(Error('Stopped.'),{end:true});}
          await goHome();if(!ok){wrong=m;break;}}
        if(!wrong)return {ok:true,results,tries};
        const next=fitAssignment(wheels,names,obs,o.guess);
        if(tries>=LIMITS.attempts||same(next,assign))return {ok:false,results,tries,wrong};
        assign={roles:next.roles,signs:next.signs};say('That move went the wrong way. Trying the motors another way.');}}
    // still: the IMU at rest (imuStill); its drift over each turn is taken out, which matters on a stiff chassis that turns slowly.
    async function imuTurns(still){const turns=[];
      for(const [id,dir] of [['left',1],['right',-1]]){say(dir>0?'Turning left to check the IMU.':'Turning right to check the IMU.');await ready();
        const raw=liftOf(floors,rawPowers(assign,{turn:dir},LIMITS.testPower),LIMITS.testPower),yaw=[],read=IMU().yawReader(o.imuKind||'hub',o.imu,{axis:o.up?.axis||'Z',sign:1}),samples=[],from=look();
        const off=o.listen?.((f,v)=>{yaw.push(read(v,now()));samples.push({t:f?.t,v});});yaw.push(read(link.values?.(),now()));const tYaw=now();
        // Turning until the camera sees LIMITS.turnDeg (the power stops there; the coast after it is measured too).
        const r=await burst(raw,LIMITS.turnS,{stallCheck:true,step:p=>p&&from&&Math.abs(wrap(p.heading-from.heading))>=LIMITS.turnDeg?null:raw});yaw.push(read(link.values?.(),now()));off?.();
        if(r.stopped){await handle(r.stopped,raw,r.ran);turns.push(null);continue;}
        const to=look(),cam=from&&to?wrap(to.heading-from.heading):NaN,y=unwrapped(yaw)-(finite(still?.rate)?still.rate*(now()-tYaw):0);
        turns.push({id,cam,yaw:y,samples,result:imuResult(cam,y)});log.push({step:'imu',id,cam,yaw:y});
        await goHome();}
      return turns;}

    // The IMU at rest before anything moves (DeckImuDriveCal.stillOf): its drift and noise, which the two IMU turns are judged by.
    async function imuStill(){const read=IMU().yawReader(o.imuKind||'hub',o.imu,{axis:o.up?.axis||'Z',sign:1}),samples=[],until=now()+IMU().LIMITS.stillS;
      while(now()<until){const v=read(link.values?.(),now());if(finite(v))samples.push({t:now(),yaw:v});await clock.wait(50);}
      return IMU().stillOf(samples);}
    async function go(){let health=null;
      if(!look())return {ok:false,text:'The camera cannot see the robot’s tag.'};
      try{
        // Every drive motor draws current first. Its pulses can nudge the robot, so home is where it is once it is still again.
        say('Checking that every drive motor is on.');
        const cut=names.find(n=>link.values?.()?.[`m:${n}:cut`]);
        if(cut)throw Object.assign(Error(`Stopped: the current limit cut power to ${cut}. Switch off the robot and check that its wheel and gears turn freely.`),{end:true});
        const on=await IMU().motorsOn(names,Object.fromEntries(SLOTS.map(s=>[o.guess?.[s.key],s.label]).filter(([n])=>n)),o.host,()=>!stopPressed&&!o.away?.()&&link.running());
        if(!on.ok&&!on.off?.length)return {ok:false,stopped:true,text:`${on.text} Nothing was changed.`,log};
        if(stopPressed)throw Object.assign(Error('Stopped.'),{end:true});
        const p=on.skipped?look():await settled(now());if(!p)return {ok:false,text:'The camera cannot see the robot’s tag.'};
        home={x:p.x,y:p.y,heading:p.heading};
        const still=o.imu?await imuStill():null;
        const s=await singles();health=IMU().motorHealth(s.climbed);
        if(s.quiet.length&&o.maxPower<LIMITS.maxPower)return {ok:false,text:`The camera could not confirm movement from ${s.quiet.join(', ')} at the controller’s ${Math.round(o.maxPower*100)} % limit. Update MotionModule to a version that can switch programs, then reconnect and run this check again.`,log,...health};
        if(s.quiet.length)return {ok:false,text:`${s.quiet.map(n=>`The camera saw no robot movement from the motor named ${n}, even at ${Math.round(LIMITS.maxPower*100)} %.`).join(' ')} It may be unplugged, on another port than Setup → Configure says, or its wheel jammed. Fix it and start again. Nothing was changed.`,log,...health,
          faults:s.quiet.map(n=>({part:n,kind:'motor',fault:`It made no motion, even at ${Math.round(LIMITS.maxPower*100)} %.`,check:'Check its power cable and port, and turn the wheel by hand to feel for anything jamming it.'}))};
        const fit=fitAssignment(wheels,names,s.obs,o.guess);assign={roles:fit.roles,signs:fit.signs};
        say('Driving back to where it started.');await goHome();
        const t=await together(s.obs,turnedTag(wheels,names,s.obs,o.guess,fit));
        if(!t.ok)return {ok:false,text:`${t.wrong.label} still went the wrong way after ${t.tries} tries, so Torque stopped. Check each wheel in Calibrate → Robot → Electronics. Nothing was changed.`,log,...health};
        const turns=o.imu?await imuTurns(still):[];
        const imu=o.imu?imuAgree(turns[0]?.result,turns[1]?.result):null;
        const leftTurn=turns.find(x=>x?.id==='left');
        // The IMU method's checks on the same two turns: both clear of the IMU's noise, the right way, about the same size.
        let imuCheck=null;if(imu?.ok&&still&&turns[0]&&turns[1]){const v=IMU().validate({cw:[turns[1].yaw*imu.sign],ccw:[turns[0].yaw*imu.sign],straight:[]},still,null);
          imuCheck={ok:v.ok,text:v.ok?'The IMU saw the left and right turns clearly, about the same size each way.':v.problems.join(' ')};
          // And Setup's facing of the hub against what the camera saw: upside down means the IMU-only method would start backward.
          if(o.up?.axis==='Z'&&o.imuKind!=='pinpoint'&&o.imuKind!=='module'&&imu.sign!==o.up.sign)imuCheck.facing=o.up.from==='left'?'The IMU counts turns the other way from the saved left turn. Torque kept what the camera saw.':'The IMU counts turns the other way from the hub’s facing in Setup → Mechanisms. Check that the hub’s logo faces the way Setup says.';}
        await goHome();say('');
        return {ok:true,assign:{roles:{...assign.roles},signs:{...assign.signs}},moves:t.results,enc:s.enc,imu,imuCheck,imuKind:o.imuKind||'hub',imuTurn:leftTurn||null,imuProblem:o.imu&&!imu?.ok?(turns.find(x=>x&&!x.result.ok)?.result.problem||'The two turns did not agree about the IMU, so Torque left it as it was.'):'',log,...health};
      }catch(e){sendStop();if(e?.end)return {ok:false,stopped:true,text:`${e.message} Nothing was changed.`,log,...(health||{})};throw e;}
      finally{sendStop();}}
    const same=(a,b)=>!!a&&!!b&&SLOTS.every(s=>a.roles[s.key]===b.roles[s.key])&&Object.keys(a.signs).every(k=>a.signs[k]===b.signs[k]);
    return {go,stop,state:()=>({phase,home,assign,armed,log})};}

  // ---------------------------------------------------------------- what changed, in words
  // run: go()'s result; before: {roles (the guess), reversed: {name: bool}}; imu: {scaleNow}.
  // -> {lines: [{text, changed}], wheels: [{key, label, name, reversed, enc}]}
  // What the climb measured, when any motor needed more than the first step: the stiff wheels, then each motor's least power.
  function climbLines(run,always=false){const ms=Object.values(run.motors||{});if(!ms.length||!always&&!ms.some(m=>!(m.breakaway<=LIMITS.climbFrom+1e-9)))return [];
    return [...(run.notes||[]).map(text=>({changed:false,text})),{changed:false,text:`The least power that moved each motor, as measured (not a setting): ${ms.map(m=>`${m.label.toLowerCase()} ${Number.isFinite(m.breakaway)?`${Math.round(m.breakaway*100)} %`:'none'}`).join(', ')}.`}];}
  function summary(run,before){const lines=[],wheels=[],what=run.imuKind==='pinpoint'?'Pinpoint':'IMU';
    for(const s of SLOTS){const name=run.assign.roles[s.key],reversed=run.assign.signs[name]===-1,was=before.reversed?.[name];
      const observed=run.evidence?.encoders?.[name],enc=run.general&&run.evidence?
        (observed?.role==='drive'&&observed.status==='observed'?run.assign.signs[name]*observed.sign:undefined):
        finite(run.enc?.[name])&&run.enc[name]!==0?(run.enc[name]<0?-1:1):1;
      wheels.push({key:s.key,label:s.label,name,reversed,enc});
      if(before.roles?.[s.key]!==name)lines.push({changed:true,text:`The motor named ${name} drives the ${s.label.toLowerCase()} wheel. Torque put it there.`});
      if(was===undefined)lines.push({changed:true,text:`${s.label} motor (${name}) ${reversed?'runs reversed':'runs forward'}. Torque set it.`});
      else if(was!==reversed)lines.push({changed:true,text:`${s.label} motor (${name}) was ${was?'reversed when it should not be':'not reversed when it should be'}. Torque flipped it.`});
      else lines.push({changed:false,text:`${s.label} motor (${name}) already turned the right way.`});}
    if(run.general)return {lines:[...lines,...generalLines(run,what)],wheels};
    if(run.mode==='imu'){
      // What the IMU could and could not say, plainly.
      lines.push({changed:false,text:'You saw it drive toward its front. Drive backward runs the same motors the other way. Neither move turned it.'});
      lines.push({changed:false,text:'Slide left and slide right are worked out from the mecanum layout. The IMU cannot see a slide, so check them under All wheels together in Mechanisms.'});
      lines.push({changed:false,text:'The IMU cannot tell which motor is on which wheel, so Torque kept the names in Setup → Configure.'});
      lines.push(run.imuFlipped?{changed:true,text:`The ${what} counts turns the other way from ${run.upFrom==='left'?'the saved left turn':run.imuKind==='pinpoint'?'what Torque had for it':'the hub’s facing in Setup → Mechanisms'}. Torque turned it round.`}:{changed:false,text:`The ${what} counts turns the right way round.`});
      lines.push({changed:false,text:`Torque is ${run.level==='high'?'sure':'fairly sure'} of this (confidence ${Math.round((run.confidence||0)*100)} %). ${(run.reasons||[]).join(' ')}`.trim()});
      lines.push(...climbLines(run));
      return {lines,wheels};}
    lines.push({changed:false,text:'Forward, backward, slide left and slide right all went the right way.'});
    if(run.imuCheck)lines.push({changed:false,text:run.imuCheck.text},...(run.imuCheck.facing?[{changed:false,text:run.imuCheck.facing}]:[]));
    if(run.imu?.ok){const off=Math.round((run.imu.scale-1)*1000)/10;
      lines.push(run.imu.sign<0?{changed:true,text:`The ${what} counts turns the opposite way. Torque turned it round.`}:{changed:false,text:`The ${what} counts turns the right way round.`});
      if(run.imuKind==='pinpoint')lines.push({changed:false,text:Math.abs(off)>=.5?`The Pinpoint reads turns ${Math.abs(off)} % ${off>0?'short':'long'}. Torque does not change a Pinpoint’s own scale: check its pods and how it is mounted.`:'The Pinpoint reads turns the right size.'});
      else if(!run.imu.inRange)lines.push({changed:false,text:`The IMU reads turns ${Math.abs(off)} % ${off>0?'short':'long'}, more than Torque will correct. Check that the hub is screwed down flat. The scale was left as it was.`});
      else if(Math.abs(off)>=.5)lines.push({changed:true,text:`The IMU reads turns ${Math.abs(off)} % ${off>0?'short':'long'}. Torque corrected it.`});
      else lines.push({changed:false,text:'The IMU reads turns the right size.'});}
    else if(run.imuProblem)lines.push({changed:false,text:run.imuProblem});
    lines.push(...climbLines(run));
    return {lines,wheels};}

  // General chassis tuning's own lines, after which motor is on which wheel and which way each one turns.
  const SIDE_WORDS={left:'left',right:'right'};
  function translationFinding(translation){
    const sources=translation?.sources;
    const lateral=sources?.left||(translation?.left==='confirmed'&&!sources?.right)?'left':'right';
    if(sources?.forward==='accelerometer'&&sources[lateral]==='accelerometer')return 'The accelerometer measured forward, backward, left and right.';
    if(sources?.forward==='accelerometer')return `The accelerometer measured forward and backward. You confirmed the ${lateral} slide.`;
    if(sources?.[lateral]==='accelerometer')return 'You confirmed forward. The accelerometer measured the left and right slides.';
    return `You confirmed forward and ${lateral} by watching the robot.`;
  }
  function generalLines(run,what){const out=[],pc=p=>`${Math.round(p*100)} %`,lbl=n=>(run.motors?.[n]?.label||n).toLowerCase();
    const sw=run.swaps||[];if(sw.length){
      const side=SIDE_WORDS[sw[0]];
      out.push({changed:true,text:sw.length>1?'Slide right went left, so the front and back motors were swapped on both sides (or the rollers are mounted the other way round, which looks the same). Torque swapped them.':
        run.slideFromSweep?`The accelerometer verified the slide after the front and back motors on the ${side} side exchanged places. Torque used that order.`:`The front and back motors on the ${side} side were swapped: a slide made the wheels fight each other instead. Torque swapped them.`});
    }
    out.push({changed:false,text:translationFinding(run.evidence?.translation)});
    const module=run.imuKind==='module';
    if(run.evidence?.translation?.wheelCorners==='configured')out.push({changed:false,text:'The wheel positions use the names in Setup → Configure. You can check individual corners in Setup → Debug.'});
    if(run.evidence){const e=Object.entries(run.evidence.encoders),missing=e.filter(([,x])=>x.role!=='pod'&&x.status!=='observed').map(([n])=>n);
      if(missing.length&&!module)out.push({changed:false,text:`No drive encoder counts were confirmed for ${missing.join(', ')}. The heading and motor checks still ran.`});
      for(const [n,x] of e.filter(([,x])=>x.role==='pod'))out.push({changed:false,text:x.status==='observed'?`The tracking pod on ${n}’s encoder port counted during the sample moves.`:
        `The tracking pod on ${n}’s encoder port gave no usable counts. Check the pod’s cable and contact with the floor.`});}
    if(module)out.push({changed:false,text:run.hub?.text||'The MotionModule IMU measured the turns.'});
    else if(run.hub?.text)out.push({changed:run.hub.agree===false,text:run.hub.text});
    else if(run.imuKind==='pinpoint')out.push({changed:false,text:'The Pinpoint supplied the heading for these turns.'});
    else if(run.hub?.agree)out.push({changed:false,text:'The measured turn axis agrees with the Control Hub mounting in Setup.'});
    // A hub whose facing Torque set from the turns counts them the right way round by that facing: nothing is turned round.
    if(!run.hub?.facing)out.push(run.imuFlipped?{changed:true,text:`The ${what} counts turns the other way from ${run.upFrom==='left'?'the saved left turn':module?'its initial heading direction':'the hub’s facing in Setup → Mechanisms'}. Torque turned it round.`}:{changed:false,text:`The ${what} counts turns the right way round.`});
    const t=run.turn;if(t?.best)out.push({changed:true,text:`Turn tuning: the robot turns at up to ${pc(t.best.power)}, starts slowing ${Math.round(t.best.slowFrom)}° before the angle it is turning to, and stopped within ${(+t.best.worst).toFixed(1)}°. ${module||run.headingForExport&&run.headingForExport!==run.imuKind?'Torque saved this turn profile with the chassis results.':'Chassis tuning saved the turn profile.'}`});
    else if(t)out.push({changed:false,text:`Turn tuning did not finish: ${t.problem||'no turn power stopped inside the tolerance'} ${module?'Open Calibrate → Robot to try again.':'Run Turn tuning again in Calibrate → Robot → Chassis tuning.'}`});
    if(t?.relative)for(const text of globalThis.DeckRobotHardwareTests?.resultLines('relative-turn',t.relative)||[])out.push({changed:false,text});
    if(finite(run.still?.sd)&&finite(run.still.rate))out.push({changed:false,text:`At rest, the IMU heading drifted ${run.still.rate.toFixed(2)}°/s with a standard deviation of ${run.still.sd.toFixed(2)}°.`});
    const speeds=list=>(list||[]).filter(x=>finite(x.speed)||finite(x.ticks)).map(x=>{
      const inches=run.motion.unit==='in'&&finite(x.speed);
      return `${inches?x.speed:x.ticks??x.speed} ${inches?'in/s':'ticks/s'} at ${pc(x.power)}`;
    }).join(' and ');
    const f=speeds(run.motion?.forward),r=speeds(run.motion?.strafe);
    if(f||r)out.push({changed:false,text:`Wheel speed estimates from encoder counts. Forward ${f||'unavailable'}. Sideways ${r||'unavailable'}. Inches use the configured wheel scale.`});
    else out.push({changed:false,text:module?'MotionModule has no drive encoders to measure forward or sideways speed.':'Forward and sideways speed were not measured.'});
    if(run.evidence&&!run.evidence.translation?.endpoint)out.push({changed:false,text:'Absolute travel distance and the final stopping position need an independent field mark or a registered field camera.'});
    const c=run.comp,more=Object.entries(c?.kS||{}).filter(([,v])=>v>0),slow=Object.entries(c?.balance||{}).filter(([,v])=>v<1);
    if(more.length||slow.length)out.push({changed:true,text:`Torque ${[more.length?`gives ${more.map(([n,v])=>`the ${lbl(n)} motor ${pc(v)}`).join(' and ')} more power to start`:'',slow.length?`slows ${slow.map(([n,v])=>`the ${lbl(n)} motor to ${pc(v)}`).join(' and ')} of its power`:''].filter(Boolean).join(' and ')}.`});
    out.push(...climbLines(run,true).filter(l=>!/^The .* wheel needs/.test(l.text)));
    return out;}
  function odometryLines(result){
    if(!result?.ok)return [];
    const report=result.checks.map(c=>{
      if(c.kind||c.automatic)return {changed:false,text:c.detail};
      const where=c.axis==='stationary'?'At rest':c.axis==='heading'?'Marked turn':`${c.axis==='forward'?'Forward axis':'Strafe axis'} (${c.direction<0?'negative':'positive'})`;
      const reference=finite(c.reference)?` against ${c.reference} ${c.unit} from the marks`:'';
      return {changed:false,text:`${where} read ${c.observed} ${c.unit}${reference}. ${c.grade==='simulated'?'Simulated reading.':c.agrees?'Within the check tolerance.':'Outside the check tolerance.'}${c.detail?' '+c.detail:''}`};
    });
    return [{changed:false,text:result.text},...report];
  }
  function odometryPulsePlan(reference,verified,accepted){
    if(reference?.source!=='measured'||!SLOTS.every(({key})=>verified?.[key]?.name&&verified[key].name===accepted?.[key]?.name&&
      verified[key].driveSign===accepted[key].driveSign))return {};
    const plan={};
    for(const axis of ['forward','strafe']){
      const trials=reference.trials?.filter(t=>t.axis===axis&&t.kind==='marks'&&t.pulse?.seconds===.5&&t.pulse?.power===.25&&
        Math.abs(t.inches)>=8&&Math.abs(t.inches)<=18)||[];
      if(trials.some(t=>t.inches>0)&&trials.some(t=>t.inches<0))plan[axis]={seconds:.5,power:.25};
    }
    return plan;
  }
  function selectedSummary(run){
    const lines=[],add=text=>lines.push({changed:false,text});
    const status={completed:'completed',reused:'used the robot’s previous result',incomplete:'needs another check',unavailable:'unavailable with the current readings'};
    for(const check of IMU().CHECKS){
      const value=run.checkResults?.[check.id];
      if(status[value])add(`${check.label} ${status[value]}.`);
    }
    const h=run.evidence?.heading;
    if(finite(h?.still?.rate)&&finite(h.still.sd))add(`At rest, heading drifted ${h.still.rate.toFixed(2)}°/s with a standard deviation of ${h.still.sd.toFixed(2)}°.`);
    if(run.checkResults?.directions!=='reused'&&h?.turns&&h.axis)add(`The IMU measured turns on its ${h.axis} axis.`);
    const movement=run.evidence?.translation;
    if(run.checkResults?.directions!=='reused'&&(movement?.left==='confirmed'||movement?.right==='confirmed'))add(translationFinding(movement));
    for(const [name,m] of Object.entries(run.checkResults?.['motor-encoder']==='reused'?{}:run.motors||{})){
      const encoder=run.evidence?.encoders?.[name],by=m.movedBy==='encoder'?'encoder':m.movedBy==='yaw'?'IMU':'motor';
      if(finite(m.breakaway))add(`${name} first showed movement at ${Math.round(m.breakaway*100)}% power from the ${by} reading.`);
      if(encoder?.status==='observed')add(`${name}’s ${encoder.role==='pod'?'tracking pod':'drive encoder'} counted.`);
      else if(encoder?.role!=='none')add(`No encoder response was confirmed for ${name}.`);
    }
    if(run.turn?.relative)for(const text of globalThis.DeckRobotHardwareTests?.resultLines('relative-turn',run.turn.relative)||[])add(text);
    for(const [key,label] of [['forward','Forward'],['strafe','Sideways']]){
      const speeds=run.motion?.[key]?.filter(v=>finite(v.ticks)).map(v=>`${v.ticks} ticks/s at ${Math.round(v.power*100)}% power`);
      if(speeds?.length)add(`${label} wheel speeds were ${speeds.join(' and ')}.`);
    }
    lines.push(...odometryLines(run.odometry));
    return {lines,wheels:[]};
  }

  // ---------------------------------------------------------------- keeping what it found
  // Where a person's answers in Setup → Debug and Mechanisms are kept, written as if the camera were that person.
  // project: the setup Electronics reads (with no robot, the simulated robot's: then sim is true and only its calibration is
  // written, never Setup's robot). r: go()'s result with wheels [{key, name, reversed, enc}], moves, imu, imuTurn, imuName,
  // imuKind. use: {C (DeckSimConfig), L (DeckLinks), K (DeckChassisCal), sim, at,
  //   setNames(devices) (Setup's names from Electronics' wheel picks, simulation.js chassisToSimulate),
  //   setWheel(key, {reversed, enc}) (Electronics' own: Setup's reversed, Mechanisms' wheel checked; it clears the together moves),
  //   setImuReversed(on) (Mechanisms' own: Setup's copy of the IMU's way round)}.
  function keepFound(project,r,use){const {C,L,K,sim}=use,at=use.at||new Date().toISOString(),by=r.by||'field camera';
    const calOf=()=>project.calibration||(project.calibration={}),elOf=()=>calOf().electronics||(calOf().electronics={});
    // Which motor drives each wheel: Electronics' wheel picks, and Setup's names from them.
    const was=elOf().chassis,priorDirections={...elOf().dir},priorMoves=calOf().chassis?.moves;
    const sameWheels=r.wheels.every(w=>was?.slots?.[w.key]?.motor===w.name&&priorDirections[w.name]?.reversed===!!w.reversed);
    elOf().chassis={type:'mecanum',slots:Object.fromEntries(r.wheels.map(w=>[w.key,{...(was?.type==='mecanum'?was.slots?.[w.key]:{}),motor:w.name}]))};
    if(!sim)use.setNames?.(L.simDevices(elOf().chassis,{clear:true}));
    // Each wheel's way round, as Electronics' Yes or No keeps it; Setup's reversed and Mechanisms' wheel checked through
    // Electronics' own setWheel (with no robot, Electronics keeps no Setup copy: Mechanisms' wheel is written here).
    elOf().dir={...elOf().dir};for(const w of r.wheels){const enc=w.enc??priorDirections[w.name]?.enc;elOf().dir[w.name]={reversed:!!w.reversed,...(finite(enc)?{enc}:{}),at,by};}
    // The climb's motor data, kept as measured (no setting reads it): {name: motorHealth's row, at, by}.
    if(r.motors)elOf().breakaway=Object.fromEntries(Object.entries(r.motors).map(([n,m])=>[n,{...m,at,by}]));
    for(const w of r.wheels){
      const general=!!r.evidence,keep=was?.slots?.[w.key]?.motor===w.name&&priorDirections[w.name]?.reversed===!!w.reversed;
      if(!sim)use.setWheel(w.key,{reversed:!!w.reversed,enc:w.enc,...(general?{verified:keep?null:false}: {})});
      else{const ch=calOf().chassis||(calOf().chassis={}),pod={...ch.pods?.[w.key]};
        if(!general)pod.drive=true;else if(!keep){delete pod.drive;delete pod.enc;}
        if(finite(w.enc))pod.enc=w.enc;ch.pods={...ch.pods,[w.key]:pod};}}
    // Mechanisms' together moves (after setWheel, which clears them), as its "Yes, all of them" keeps them.
    const ch=calOf().chassis||(calOf().chassis={});
    ch.moves={...(r.evidence?(sameWheels?priorMoves:null):ch.moves)};
    for(const [id,ok] of Object.entries(r.moves||{}))if(ok)ch.moves[id]=true;
    if(by==='field camera')ch.byCamera={at};else if(by!=='General chassis tuning')ch.byImu={at};
    // General chassis tuning: its compensation (the exported TeleOp drives by it), X and Y, the health score and, on the
    // simulated robot, the turn tuning (a real robot's is kept by IMU tuning itself, as it ran).
    const turnProfile=r.general&&r.turn?.best?TUNE().turnProfile(r.turn,{at,by}):null;
    if(r.general){if(r.comp)ch.comp={...r.comp,at,by};if(r.motion?.forward?.length||r.motion?.strafe?.length)ch.motion={...r.motion,at,by};if(r.health)ch.health={score:r.health.score,grade:r.health.grade,reasons:r.health.reasons,at,by};
      if(turnProfile&&(!r.headingForExport||r.imuKind===r.headingForExport)){ch.turnTune={...(ch.turnTune||{}),standard:turnProfile,v2:true};for(const k of ['use','aggressive','checked','lastCheck','lastTest','testChecked','leftChanged','turnedRight','backwards'])delete ch.turnTune[k];}}
    // General chassis tuning found the Control Hub sitting otherwise than Setup had it (TUNE().hubCheck): Setup → Mechanisms
    // takes the facing the turns found, and the CAD's tilt, which no longer fits, goes.
    const facing=r.general&&r.imuKind!=='pinpoint'&&r.imuKind!=='module'?r.hub?.facing:null;
    if(facing){const SP=globalThis.DeckSensorPlace||require('./sim-sensor-place.js');project.robot=C.robot(SP.place(project.robot||{},'imu',{a:facing.hubLogo,b:facing.hubUsb,q:null},C),project.controller);}
    // The heading: Electronics' left turn (which way it counts), then for the hub's IMU the scale Setup keeps and Setup's copy of
    // its way round. A Pinpoint's own scale is never changed here.
    if(r.imu?.ok&&r.imuName){const mount=C.hubMounting(project.robot||{}),cal=calOf();
      // IMU only measures no scale, and its turn may be about the hub's X or Y (a hub on its side): r.imuAxis.
      const scale=finite(r.imu.scale)?{scale:r.imu.scale}:{};
      const rec=r.imuKind==='pinpoint'?{name:r.imuName,kind:'pinpoint',axis:'heading',sign:r.imu.sign,...scale,turned:+Math.abs(r.imuTurn?.cam||0).toFixed(1),at,by}
        :(()=>{const d=(cal.hub?.readout||[]).find(x=>x?.name===r.imuName),where=r.imuKind==='module'?'MotionModule':L.hubWords(d);return {name:r.imuName,kind:'hub',axis:r.imuAxis||'Z',sign:r.imu.sign,...scale,turned:+Math.abs(r.imuTurn?.cam||0).toFixed(1),where,...(where==='Control Hub'?{mount:L.mountOf(mount)}:{}),at,by};})();
      if(L.leftFlips(cal,rec,mount)&&!r.general)L.leftChanged(cal);L.keepLeft(cal,rec);
      if(!sim&&r.imuKind!=='pinpoint'){if(r.imu.inRange&&finite(r.imu.scale)){const o={...project.robot.odometry};o.imu={...o.imu,scale:r.imu.scale};project.robot=C.robot({...project.robot,odometry:o},project.controller);}
        const left=K.leftSync(project,C);if(left&&left.reversed!==undefined)use.setImuReversed(left.reversed);}}
    if(r.general){const source=sim?'simulation':r.imuKind==='module'?'motionmodule':'control-hub';
      ch.byGeneral={at,source,...(r.odometry?.ok&&r.odometry.tracking?{tracking:r.odometry.tracking}:{}),hardware:use.hardware?.(project)??r.hardware,evidence:{...r.evidence,heading:{...r.evidence?.heading,name:r.imuName,kind:r.imuKind}},...(turnProfile?{turnProfile}:{})};}}
  // The drive motors renamed on the robot by the wheel finder's configuration (DeckWheelMap.plan: rows, each wheel's motor now and
  // the name it gets; renames {name: newName}): Electronics' wheel picks and ways round come from the finder itself, and what
  // was measured on a motor by its name (its climb, its compensation, its encoder) follows that motor to its new name.
  function renameFound(project,plan){const cal=project.calibration??={},el=cal.electronics??={},ch=cal.chassis,to=n=>Object.hasOwn(plan.renames,n)?plan.renames[n]:n;
    const rekey=o=>o&&typeof o==='object'&&!Array.isArray(o)?Object.fromEntries(Object.entries(o).map(([k,v])=>[to(k),v])):o;
    for(const k of ['breakaway'])if(el[k])el[k]=rekey(el[k]);
    if(ch?.comp)for(const k of ['kS','balance'])if(ch.comp[k])ch.comp[k]=rekey(ch.comp[k]);
    const evidence=ch?.byGeneral?.evidence;
    if(evidence?.encoders)evidence.encoders=rekey(evidence.encoders);
    for(const wheel of Object.values(evidence?.wheels||{}))if(wheel?.name)wheel.name=to(wheel.name);
    const was=el.chassis?.type==='mecanum'?el.chassis.slots:null,dir=rekey(el.dir||{});
    el.chassis={type:'mecanum',slots:Object.fromEntries(plan.rows.map(r=>[r.key,{...was?.[r.key],motor:r.to}]))};
    for(const r of plan.rows)dir[r.to]={...dir[r.to],reversed:r.direction==='REVERSE',at:new Date().toISOString(),by:'General chassis tuning'};
    el.dir=dir;}
  // Everything keepFound may change, exactly as it is (a part that is not there stays not there).
  const clone=v=>v===undefined||v===null?null:JSON.parse(JSON.stringify(v));
  // The hub's facing (and the IMU's place, which keeps its tilt) is kept on the simulated robot too: the turns set it there as well.
  const FACING=['hubLogo','hubUsb','sensorPlace'];
  function recordsOf(project,sim){const c=project.calibration||{};return {sim:!!sim,electronics:clone(c.electronics),chassis:clone(c.chassis),
    robot:Object.fromEntries((sim?FACING:['devices','odometry','wiring',...FACING]).map(k=>[k,clone(project.robot?.[k])]))};}
  // Puts them back. C: DeckSimConfig, to make Setup's robot whole again (left out in tests of the calibration alone).
  function recordsBack(project,snap,C){if(!snap)return;const cal=project.calibration||(project.calibration={});
    for(const k of ['electronics','chassis'])if(snap[k]===null)delete cal[k];else cal[k]=clone(snap[k]);
    if(snap.robot){const r={...project.robot};for(const [k,v] of Object.entries(snap.robot))if(v===null)delete r[k];else r[k]=clone(v);project.robot=C?C.robot(r,project.controller):r;}}

  // ---------------------------------------------------------------- the simulated robot
  // A mecanum robot on the field, for Calibrate with no Control Hub. truth: {slots: {name: slotKey} (where each motor really
  // is), signs: {name: 1|-1} (1: positive power rolls it forward)}; imu: {sign (its raw yaw on a left turn), reads (how much
  // of a turn it reads: 0.96 reads 4 % short)}. Takes the lines Torque Debug takes (M, X; others ignored), keeps each power
  // only 300 ms as its watchdog does, stops at the walls.
  // imu.drift (degrees a second) and imu.noise (degrees, one standard deviation, from a seeded generator) make it read like a real one.
  // friction: {name: power} below which that motor does not turn (bearings, rubbing, a tight bevel gear); above it the wheel
  // gets only what is left over. Each motor's current: more for more power, less as it turns freely.
  // imu.mount gives the physical mounting, else imu.axis is the upward sensor axis. imu.sign=-1 flips the hub
  // about its forward axis. Euler yaw is in the world frame; acceleration and angular rates are in the hub frame.
  // rollFree: a wheel with no power is turned by the robot's motion, as on the floor, and its encoder counts it (the wheel finder
  // needs this; off, an unpowered wheel's encoder stays still).
  function createSimRobot({start,wheels,truth,imu={sign:1,reads:1},imuName='imu',top=60,size=144,half=9,friction={},rollFree=false}){
    const p={x:start.x,y:start.y,heading:start.heading},power={},measuredPower={},at={},roll={},enc={},amps={},axis=imu.axis||'Z';let t=0,yaw=0,seed=12345,turnRate=0;
    const placed=imu.mount&&(globalThis.DeckSensorPlace||(typeof require==='function'?require('./sim-sensor-place.js'):null))?.turnOf(imu.mount);
    const up=(placed?.[2]||['X','Y','Z'].map(a=>a===axis?1:0)).map(v=>v*(imu.sign===-1?-1:1)),forward=placed?.[0]||(axis==='Y'?[1,0,0]:[0,1,0]);
    const right=[forward[1]*up[2]-forward[2]*up[1],forward[2]*up[0]-forward[0]*up[2],forward[0]*up[1]-forward[1]*up[0]];
    let velocity=[0,0],acceleration=up.slice();
    const gauss=()=>{const u=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);return Math.sqrt(-2*Math.log(u()+1e-12))*Math.cos(2*Math.PI*u());};
    const read=()=>wrap(yaw+(imu.drift||0)*t+(imu.noise?imu.noise*gauss():0));
    for(const n of Object.keys(truth.slots)){power[n]=0;enc[n]=0;}
    const send=line=>{const [c,name,v]=String(line).split('\t');if(c==='X'){for(const n of Object.keys(power))power[n]=0;return true;}
      if(c==='M'&&name in power){power[name]=Math.max(-1,Math.min(1,Number(v)||0));at[name]=t;}return true;};
    function step(dt){t+=dt;const rolls={};
      for(const n of Object.keys(power)){if(t-(at[n]??-1)>.3)power[n]=0;
        measuredPower[n]=power[n];
        const input=truth.unplugged?.includes(n)?0:power[n],slot=truth.slots[n],b=friction?.[n]||0,eff=Math.sign(input)*Math.max(0,Math.abs(input)-b),want=eff*top*(truth.signs[n]===-1?-1:1);
        amps[n]=+(4*Math.abs(input)-2.5*Math.abs(eff)+.002).toFixed(3);
        roll[slot]=(roll[slot]||0)+(want-(roll[slot]||0))*Math.min(1,dt/.08);rolls[slot]=roll[slot];enc[n]+=roll[slot]*(truth.signs[n]===-1?-1:1)*dt*30;}
      const v=twistOf(wheels,rolls),h=rad(p.heading),before={...p};
      if(rollFree)for(const n of Object.keys(power))if(!power[n]||truth.unplugged?.includes(n)){const w=wheels.find(x=>x.key===truth.slots[n]);if(w){const r=rowOf(w);enc[n]+=(r[0]*v.vx+r[1]*v.vy+r[2]*v.w)*(truth.signs[n]===-1?-1:1)*dt*30;}}
      p.x+=(Math.cos(h)*v.vx-Math.sin(h)*v.vy)*dt;p.y+=(Math.sin(h)*v.vx+Math.cos(h)*v.vy)*dt;p.heading=wrap(p.heading+deg(v.w)*dt);
      if(p.x<half||p.x>size-half||p.y<half||p.y>size-half){p.x=Math.max(half,Math.min(size-half,p.x));p.y=Math.max(half,Math.min(size-half,p.y));}
      if(dt>0){
        const vx=(p.x-before.x)/dt,vy=(p.y-before.y)/dt,scale=.0254/(dt*9.80665);
        const ax=(vx-velocity[0])*scale,ay=(vy-velocity[1])*scale;
        const fwd=Math.cos(h)*ax+Math.sin(h)*ay,rgt=Math.sin(h)*ax-Math.cos(h)*ay;
        acceleration=up.map((gravity,i)=>gravity+forward[i]*fwd+right[i]*rgt);velocity=[vx,vy];
      }
      const dh=wrap(p.heading-before.heading);turnRate=dt>0?dh/dt:0;yaw=wrap(yaw+dh*imu.reads);}
    const rateOn=a=>up['XYZ'.indexOf(a)]*(turnRate*imu.reads+(imu.drift||0))+(imu.noise?imu.noise*gauss():0);
    // The heading sensor reads its turn both ways Torque Debug sends one: a hub IMU's yaw and a Pinpoint's heading h.
    const values=()=>({...Object.fromEntries(Object.keys(enc).flatMap(n=>[[`m:${n}:pos`,Math.round(enc[n])],[`m:${n}:amps`,amps[n]??.002],[`m:${n}:power`,measuredPower[n]||0],[`m:${n}:currentRead`,t]])),[`i:${imuName}:yaw`]:read(),[`i:${imuName}:h`]:read()*(imu.sign===-1?-1:1),[`i:${imuName}:wx`]:rateOn('X'),[`i:${imuName}:wy`]:rateOn('Y'),[`i:${imuName}:wz`]:rateOn('Z'),
      [`i:${imuName}:pitch`]:deg(Math.asin(Math.max(-1,Math.min(1,up[1])))),[`i:${imuName}:roll`]:deg(Math.atan2(-up[0],up[2])),[`i:${imuName}:attitudeTime`]:t,
      [`i:${imuName}:gx`]:acceleration[0],[`i:${imuName}:gy`]:acceleration[1],[`i:${imuName}:gz`]:acceleration[2],[`i:${imuName}:accelTime`]:t});
    function place(at){send('X');for(const key of Object.keys(roll))roll[key]=0;
      yaw=wrap(yaw+wrap(at.heading-p.heading)*imu.reads);
      Object.assign(p,at);turnRate=0;velocity=[0,0];acceleration=up.slice();}
    return {send,step,values,pose:()=>({...p}),time:()=>t,place};}
  // The simulated robot's mistakes, on top of what Calibrate keeps: reverse (slot keys whose motor is really the other way
  // round), swap ([slotKey, slotKey], or a list of such pairs: those motors really drive each other's wheel), imuReads, imuSign,
  // friction ({slotKey: power}: the motor named for that wheel does not turn below it, as on a stiff chassis).
  const SIM_DEFAULT={reverse:['backRight'],swap:null,imuReads:.97,imuSign:1,imuDrift:.2,imuNoise:.05,friction:null};
  let simFaults={...SIM_DEFAULT},sim=null;
  function simTruth(guess,reversed,faults){const slots={},signs={};
    for(const s of SLOTS){const n=guess[s.key];if(!n)continue;slots[n]=s.key;signs[n]=(reversed[n]?-1:1)*((faults.reverse||[]).includes(s.key)?-1:1);}
    const pairs=Array.isArray(faults.swap?.[0])?faults.swap:faults.swap?[faults.swap]:[];
    for(const [a,b] of pairs){const na=guess[a],nb=guess[b];if(na&&nb){slots[na]=b;slots[nb]=a;}}
    const friction={};for(const [k,b] of Object.entries(faults.friction||{}))if(guess[k])friction[guess[k]]=b;
    return {slots,signs,friction,unplugged:(faults.unplugged||[]).map(k=>guess[k]).filter(Boolean)};}

  // ---------------------------------------------------------------- the page
  // Set once by ui/simulation.js (host), before or after the pane is made. Everything from Calibrate is read through it:
  //   drivetrain() -> Setup's drivetrain; wheels() -> [{key, x, y}] (DeckSimConfig.moduleLayout);
  //   robotConnected() -> a Control Hub is connected (else Calibrate's simulated robot);
  //   camera() -> the Field camera's source kind ('sim', 'local', 'pi') or '';
  //   debug: {running(), send(line), values(), listen(fn) -> off} (Torque Debug, the real link); needDebug(on);
  //   chassis() -> {names: [the four], guess: {slotKey: name}, reversed: {name: bool}, imu: name|''};
  //   records: {snapshot() -> token, restore(token), write(result)}; away() -> bool; robotHalf() -> inches
  let host=null;const panes=new Set();
  function useHost(h){host=h;for(const p of panes)p.refresh();}
  // The simulated robot's pose for the simulated camera to draw while it is in use, else null.
  const simPose=()=>sim?.robot?.pose()||null;
  function setSimFaults(f){simFaults={...SIM_DEFAULT,...(f||{})};sim=null;}

  // mode: 'imu' (Calibrate → General chassis tuning: IMU only, no camera) or 'camera' (Calibrate → Field camera → Automatic
  // calibration: the field camera, with the IMU's turns checked too). Each page is one of them, with no switch between.
  // needDebug(on), when given, is this pane's own (else the host's).
  function create({box,field={},mode:fixed='camera',needDebug:ownDebug=null,manual=false}){
    let inputDialog=null,clearanceDialog=null;
    let shown=false,running=null,paused=null,said='',result=null,undoToken=null,undone=false,problem='',pane={refresh},phaseNow='',phasesDone=[],lastOptions={},listOptions={},kept={},testStates={},wheelSaid='',picked='';
    const H=()=>manual?{...host,loadProgress:null,saveProgress:null,runView:null,runFocus:null,runAside:null,diagnostics:null}:host||{};
    const nowS=()=>performance.now()/1000;
    const drivetrain=()=>H().drivetrain?.()||'mecanum';
    // How often the camera reads the robot's tag: the middle of the last 20 gaps between reads (field.onPose), while the pane shows.
    let gaps=[],lastRead=null,offPose=null;const frameGap=()=>{if(gaps.length<5)return NaN;const g=[...gaps].sort((a,b)=>a-b);return g[g.length>>1];};
    // How Torque watches the robot, fixed for the page (see above).
    const mode=()=>fixed==='imu'?'imu':'camera',needDebug=on=>(ownDebug||H().needDebug)?.(on);
    function checks(){const p=field.pose?.(),k=choice().kind;if(mode()==='imu'){const ch=H().chassis?.(mode());return startProblems({drivetrain:drivetrain(),mode:'imu',imu:ch?.imu,module:ch?.imuKind==='module',imuReady:ch?.imuReady});}
      // The simulated camera may still show the old route when its tuning robot first appears in the middle.
      if(k==='sim'&&shown&&!running&&(!sim?.robot||sim.owner!==pane))ensureSim();
      const seen=p&&(k==='sim'?sim?.owner===pane&&p.t>=sim.startedAt:p.seen!==false);
      return startProblems({drivetrain:drivetrain(),fieldReady:!!field.fieldReady?.(),robotReady:!!field.robotReady?.(),pose:seen?p:null,now:nowS(),size:field.fieldSize||144,lostS:k==='sim'?LIMITS.simLostS:LIMITS.lostS,real:k==='robot',frameGap:frameGap()});}
    const target=()=>H().targetKey?.()??null;
    let browseId='',browseFrame=0,shownTarget=Symbol(),checkpoint=null,restored=false,offlineReview='';
    function loadProgress(){
      checkpoint=mode()==='imu'?H().loadProgress?.()||null:null;
      restored=!!checkpoint;
      if(restored){listOptions=checkpoint.options||{};kept=checkpoint.rows||{};}
    }
    function syncTarget(){
      const next=target();if(next===shownTarget)return;
      shownTarget=next;offlineReview='';browseId='';if(!manual&&mode()==='imu')H().runFocus?.(null);stopNow();if(shown)needDebug(choice().kind==='robot');result=null;picked='';undoToken=null;undone=false;problem='';phaseNow='';phasesDone=[];lastOptions={};listOptions={};kept={};testStates={};
      loadProgress();
      if(!running&&sim?.owner===pane)sim=null;
      if(!running&&shown&&choice().kind==='sim')ensureSim();
    }
    function choice(){if(!H().robotConnected?.()&&H().simulationSelected&&!H().simulationSelected())return {refuse:'Connect the selected robot to start tuning.'};return linkChoice({camera:H().camera?.()||'',robotConnected:!!H().robotConnected?.(),mode:mode()});}

    // A single retry keeps the evidence for the other rows.
    const FOR_PHASE=HISTORY().phaseChecks;
    const MARK={done:['✓','passed'],stopped:['–','canceled'],incomplete:['–','failed · needs a retry'],failed:['✗','failed'],skipped:['–','skipped'],blocked:['–','blocked']};
    const passiveSensor=id=>id.startsWith('device-');
    const guided=()=>!!H().guidedDrive?.();
    const testIds=()=>guided()?HW().guidedIds:HW().automaticIds;
    function fullPlan(){
      const module=H().chassis?.('imu')?.imuKind==='module',plan=module?null:H().diagnostics?.();
      return {checks:IMU().CHECKS.filter(c=>!module||c.id!=='wheel-map').map(c=>c.id),
        tests:plan?.tests?.filter(id=>testIds().includes(id))||[],odometry:[...plan?.devices||[],...plan?.localizer||[]].map(s=>s.id)};
    }
    function localizerLabel(){
      const steps=H().diagnostics?.()?.localizer;
      return steps?.length?steps[0].deviceTitle+(steps.length>1?' · heading and travel':' · heading'):'Odometry';
    }
    function phaseRows(){const base=TUNE()?.PHASES||[],ch=H().chassis?.(mode()),failed=result&&!result.ok&&!running,single=!!lastOptions.single,L=single||restored?listOptions:lastOptions;
      const plan=(running||result)&&!single?lastOptions:fullPlan();
      const tests=[...new Set([...(!running&&guided()?fullPlan().tests:[]),...(plan.tests||[]),...(L.tests||[])])].filter(id=>testIds().includes(id)).map(t=>({id:'test:'+t,label:testTitle(t),test:t}));
      // Current Setup determines the sensor rows even if an older file contains other modules.
      const sensors=!running&&!manual&&H().diagnostics?fullPlan().odometry:[...(plan.odometry||[]),...(L.odometry||[])],passive=sensors.some(passiveSensor),marked=sensors.some(id=>!passiveSensor(id));
      const P=[...base.slice(0,-1),...(passive?[{id:'devices',label:'Installed sensor readings'}]:[]),
        ...(marked?[{id:'odometry',label:localizerLabel()}]:[]),...tests,...base.slice(-1)];
      const inRun=x=>!single||!!(running||result)&&(FOR_PHASE[x.id]?!!lastOptions.checks?.includes(FOR_PHASE[x.id]):x.test?!!lastOptions.tests?.includes(x.test):
        (lastOptions.odometry||[]).some(id=>passiveSensor(id)?x.id==='devices':x.id==='odometry'));
      const rows=P.map(x=>{
        const label=IMU().CHECKS.find(c=>c.id===FOR_PHASE[x.id])?.label||x.label;
        if(x.id==='corners'&&ch?.imuKind==='module')return {id:x.id,label,state:'skipped',issue:'Finding wheel positions needs four drive encoders. MotionModule has no drive encoder readings.'};
        if(restored||!inRun(x))return {id:x.id,label,state:'todo',...kept[x.id]};
        if(running&&checkpoint?.rows[x.id]&&(phasesDone.includes(x.id)||x.test&&testStates[x.test])&&x.id!==phaseNow)
          return {id:x.id,label,...checkpoint.rows[x.id]};
        const now=x.id===phaseNow,seen=x.id==='odometry'?!!result?.odometry?.ok:x.id==='results'&&(lastOptions.odometry?.length||lastOptions.tests?.length)?!!result?.ok:phasesDone.includes(x.id);
        const missingXY=result?.evidence?Object.values(result.evidence.encoders||{}).filter(e=>e.role==='drive'&&e.status==='observed').length<4:ch?.imuKind==='module';
        const skipped=x.id==='xy'&&(ch?.imuKind==='module'||phasesDone.includes('xy')&&missingXY);
        const incomplete=x.id==='turn'&&result?.ok&&(!result.turn?.best||result.turn.relative?.turns.some(t=>!t.settled));
        const checkState=result?.checkResults?.[FOR_PHASE[x.id]];
        const reported=HISTORY().states[checkState];
        const state=result?.phaseStates?.[x.id]||(x.test?testStates[x.test]:reported)||(
          now&&failed&&!result.phaseStates?(result.stopped?'stopped':'failed'):now&&running?'now':skipped?'skipped':incomplete?'incomplete':seen?'done':'todo');
        let issue=result?.phaseIssues?.[x.id]||'';
        if(!issue&&['failed','stopped','skipped','incomplete'].includes(state)){
          const test=(result?.tests||[]).find(t=>t.id===x.test);
          if(test)issue=test.problem||test.lines?.at(-1)||'';
          else if(now&&failed)issue=[result.text,...(result.faults||[]).map(f=>f.check)].filter(Boolean).join(' ');
          else if(x.id==='wheels')issue='Torque could not verify every drive encoder. Check that each encoder cable is plugged in beside its motor cable, then run this check again.';
          else if(x.id==='xy')issue='Wheel speed needs four working drive encoders. Check the selected ports in Setup → Configure and run Motor and encoder response again.';
          else if(x.id==='turn')issue=result?.turn?.problem||'The turns did not settle within the target angle. Check that the wheels turn freely and rerun Turn tuning.';
        }
        const hint=issue||(x.id==='wheels'&&state==='done'?result?.notes?.join(' '):'');
        return {id:x.id,label,state,issue,hint,run:result};});
      const odo=rows.find(r=>r.id==='odometry');
      const configuration=odo?.run?.odometry?.configuration;
      if(!running&&odo?.state==='done'&&configuration&&H().project&&globalThis.DeckChassisOdometry&&
          configuration!==globalThis.DeckChassisOdometry.dependency(H().project())){
        odo.state='incomplete';odo.issue='The position sensor setup changed. Run this step again for the current sensor.';
      }
      // Recompute dependencies on every retry so fixing a prerequisite immediately makes its waiting checks available.
      for(const check of IMU().CHECKS){
        const row=rows.find(x=>FOR_PHASE[x.id]===check.id);
        if(!row||row.state!=='todo')continue;
        const prerequisite=rows.find(x=>check.requires.includes(FOR_PHASE[x.id])&&(['failed','stopped','blocked'].includes(x.state)||x.id==='wheels'&&x.state==='incomplete'));
        if(prerequisite){row.state='blocked';row.derivedBlock=true;row.issue=`This check needs ${prerequisite.label}. Open that check for the cause, then run it again after fixing the problem.`;}
      }
      if(result&&!running&&!single&&lastOptions.all){
        const first=rows.find(r=>['failed','incomplete','stopped','blocked'].includes(r.state));
        for(const row of rows){
          if(row.id==='results'){
            row.state=result.stopped?'stopped':!result.ok||first?'failed':'done';
            row.issue=result.stopped?'The run was canceled. Completed readings were kept.':first?'Review '+first.label+'.':!result.ok?result.text:'';
          }else if(row.state==='todo'||row.state==='now'){
            row.state=result.stopped?'stopped':'blocked';
            if(!result.stopped)row.derivedBlock=true;
            row.issue=result.stopped?'The run ended before this check finished.':first?'Finish '+first.label+' first.':result.text||'This check could not start.';
          }
        }
      }
      const end=rows.find(r=>r.id==='results');if(single&&end&&!result?.phaseStates?.results)end.state=!running&&result?.ok&&rows.every(r=>r===end||['done','skipped','incomplete'].includes(r.state))?'done':'todo';
      return rows;}
    function phaseList(){const rows=phaseRows(),readiness=H().checkReadiness?.()||{},unavailable=checks()[0]||choice().refuse;
      const module=H().chassis?.('imu')?.imuKind==='module',blocked=!running&&H().diagnostics?.()?.blocked;
      return `<div data-fca-phases><h3>Checks for this run</h3><ol class="cal-phase-list">${rows.map((x,i)=>{
        const [mark,word]=MARK[x.state]||[String(i+1),x.state==='now'?'running':'not run yet'],offline=!!choice().refuse&&!!H().simulateCheck,
          saved=offline&&HISTORY().recheck(x.id,x),needsRobot=x.id!=='results'&&offline&&!saved&&(x.id.startsWith('test:')||H().canSimulateCheck?.()===false),
          verb=offline?(saved?'Recheck saved readings':'Run in simulation'):['todo','blocked'].includes(x.state)?'Run':'Run again';
        const reason=offline||running?'':unavailable||((x.id==='checks'||x.id==='test:imu-still')?readiness.hub:readiness.motion)||
          (x.id.startsWith('test:')?blocked?.[x.id.slice(5)]:'');
        const again=needsRobot?'<small class="hint">Reconnect the robot to measure this check.</small>':!running&&x.id!=='results'&&!(x.id==='corners'&&module)?`<button type="button" class="secondary" data-fca-rerun="${x.id}" aria-label="${verb}: ${esc(x.label)}"${reason?` disabled title="${esc(reason)}"`:''}>${verb}</button>`:'';
        const open=(!running||x.issue)&&x.state!=='todo'&&!!checkDetail(x.id,x),on=open&&picked===x.id;
        const name=open?`<button type="button" class="text-button" data-fca-detail="${x.id}" aria-pressed="${on}">${esc(x.label)}</button>`:`<span>${esc(x.label)}</span>`;
        return `<li data-phase="${x.id}" data-state="${x.state}"${x.issue||x.hint?` title="${esc(x.issue||x.hint)}"`:''}${x.state==='now'?' aria-current="step"':''}${on?' data-picked':''}><span class="fca-mark" aria-hidden="true">${mark}</span><div class="fca-phase-name">${name}<small>${word}${x.review?.at?' · Rechecked offline '+esc(new Date(x.review.at).toLocaleDateString()):''}</small></div>${again}</li>`;}).join('')}</ol>${(restored||result)&&!running?'<p class="hint" data-fca-detail-hint>Select a check to see its readings or troubleshoot a problem.</p>':''}</div>`;}
    // One check again, with the checks it needs that have no saved result.
    function rerun(id){
      if(id.startsWith('test:')&&!testIds().includes(id.slice(5)))return;
      const test=id.startsWith('test:')?id.slice(5):null;
      const check=FOR_PHASE[id],options=test?{checks:['imu-still','motor-encoder'].includes(test)?[]:['imu-still','motor-encoder','directions'],tests:[test],reused:{directions:true}}:
        check?{checks:[check],reused:{'motor-encoder':true,directions:true},withMissing:true}:
        id==='devices'?{checks:[],odometry:fullPlan().odometry.filter(passiveSensor)}:
        id==='odometry'?{checks:['imu-still','motor-encoder','wheel-map','directions','sample-moves'],odometry:fullPlan().odometry.filter(k=>!passiveSensor(k))}:null;
      if(!options||options.odometry&&!options.odometry.length)return;
      if(choice().refuse&&H().simulateCheck){
        const row=phaseRows().find(r=>r.id===id),review=HISTORY().recheck(id,row);
        if(review){
          if(checkpoint?.rows[id]){
            checkpoint.rows[id].review={at:new Date().toISOString(),state:review.state};
            void H().saveProgress?.(checkpoint,shownTarget);
          }
          offlineReview=`${row.label} · ${MARK[review.state]?.[1]||review.state} using saved readings. ${review.issue||''}`.trim();
          picked=id;paint();return;
        }
        if(id.startsWith('test:')||H().canSimulateCheck?.()===false)return;
        return H().simulateCheck({...options,single:true,simulationOnly:true});
      }
      void start({...options,single:true});
    }
    // Scroll only the preview context. A selected report keeps its own preview, and a live run follows its phase.
    if(!manual&&box.ownerDocument&&mode()==='imu'){
      const doc=box.ownerDocument;
      doc.addEventListener('scroll',e=>{
        if(!shown||running||picked||browseFrame||(e.target!==doc&&e.target!==box&&!e.target.contains?.(box)))return;
        browseFrame=requestAnimationFrame(()=>{
          browseFrame=0;if(!shown||running||picked)return;
          const rows=[...box.querySelectorAll('[data-phase]')];if(!rows.length)return;
          const pane=box.closest('[data-cal-top-panel]'),viewport=pane?.getBoundingClientRect();
          if(!viewport)return;
          const top=Math.max(0,viewport.top),bottom=Math.min(innerHeight,viewport.bottom);
          const preview=pane.querySelector('.hardware-preview')?.getBoundingClientRect();
          // On stacked screens the pinned preview sits above the first readable checklist row.
          const limit=preview&&preview.left<box.getBoundingClientRect().right-5?Math.max(top,preview.bottom):top;
          const line=limit+(bottom-limit)*.3;
          const visible=rows.map(row=>({row,r:row.getBoundingClientRect()})).filter(({r})=>r.bottom>limit&&r.top<bottom);
          const focus=visible.find(({r})=>r.bottom>=line)||visible.at(-1);
          const id=focus?.row.dataset.phase;if(!id||id===browseId)return;
          browseId=id;H().runFocus?.(wheelReview(id)||{id});
        });
      },true);
    }
    function specialistSteps(){
      if(H().hardwareTabs?.()||Array.isArray(lastOptions.checks)||Array.isArray(lastOptions.odometry))return '';
      const plan=H().tuningPlan?.();
      if(!plan)return '';
      const steps=plan.steps.filter(s=>s.id!=='general');
      const faults=plan.faults.map(t=>`<p class="notice warn">${esc(t)}</p>`).join('');
      return `${faults}${steps.length?`<section aria-label="Further calibration"><h3>Next steps for this setup</h3>${steps.map(s=>`<div class="fca-procedure"><button type="button" class="secondary" data-fca-procedure="${esc(s.id)}">${esc(s.title)}</button>${s.detail?`<p class="hint">${esc(s.detail)}</p>`:''}</div>`).join('')}</section>`:''}`;
    }
    function savedRun(open=false){
      const ch=H().savedChassis?.(),sim=H().simulationSelected?.()===true,module=H().chassis?.(mode())?.imuKind==='module';
      const targetSource=sim?'simulation':module?'motionmodule':'control-hub';
      const rec=!ch?.byGeneral?.source||ch.byGeneral.source===targetSource?ch?.byGeneral:null;
      const drive=sim?ch?.simDriveReference:module?null:ch?.driveReference,foresight=sim||module?null:ch?.foresight?.current;
      const ends=(Array.isArray(ch?.endpoints)?ch.endpoints:[]).filter(e=>e?.source===targetSource);
      if(!rec?.at&&!drive&&!foresight&&!ends.length)return '';
      const date=new Date(rec?.at),saved=Number.isFinite(date.getTime())?date.toLocaleString():'';
      const source=({'control-hub':'Control Hub',simulation:'Simulated robot',motionmodule:'MotionModule'})[rec?.source||(!rec&&targetSource)];
      const evidence=rec?.evidence,lines=[];
      if(rec&&finite(ch.health?.score))lines.push(`Chassis health: ${ch.health.score}/100.`);
      for(const slot of SLOTS){
        const w=evidence?.wheels?.[slot.key];if(!w)continue;
        const enc=evidence.encoders?.[w.name],feedback=enc?.role==='drive'&&enc.status==='observed'?'Drive encoder counted.':
          enc?.role==='pod'?(enc.status==='observed'?'Odometry pod counted.':'Odometry pod counts unconfirmed.'):module?'':enc?.role==='none'?'No drive encoder selected.':'Drive encoder unconfirmed.';
        lines.push(`${slot.label}: ${w.name}.${feedback?' '+feedback:''}`);
      }
      const heading=evidence?.heading;
      if(heading?.axis)lines.push(`IMU turn axis: ${heading.axis}.${heading.tuned?' Turn tuning finished.':''}`);
      if(finite(heading?.still?.sd)&&finite(heading.still.rate))lines.push(`At rest, heading drifted ${heading.still.rate.toFixed(2)}°/s with a standard deviation of ${heading.still.sd.toFixed(2)}°.`);
      if(finite(rec?.turnProfile?.worst))lines.push(`The largest stopping error in the accepted turn profile was ${rec.turnProfile.worst.toFixed(1)}°.`);
      if(evidence?.translation?.forward==='confirmed'&&(evidence.translation.left==='confirmed'||evidence.translation.right==='confirmed')){
        const remaining=[!ch.moves?.back&&'backward',!ch.moves?.left&&'left',!ch.moves?.right&&'right'].filter(Boolean);
        lines.push(translationFinding(evidence.translation)+(remaining.length?` Check ${remaining.join(' and ')} under All wheels together in Mechanisms.`:''));
      }
      if(evidence?.translation?.wheelCorners==='configured')lines.push('The wheel positions still need an individual corner check.');
      if(evidence&&!evidence.translation?.endpoint&&!drive&&!ends.some(e=>e.actual))lines.push('Travel distance and the final stopping position need an independent reference.');
      if(rec&&!evidence)lines.push('This older result has no record of which signals were measured.');
      if(finite(drive?.forwardInchesPerTick)&&finite(drive?.strafeInchesPerTick))lines.push(`Saved drive reference: forward ${drive.forwardInchesPerTick.toPrecision(4)} in/tick, strafe ${drive.strafeInchesPerTick.toPrecision(4)} in/tick.`);
      if(foresight?.completed)lines.push(`Pedro Foresight: ${foresight.completed} tuning steps saved.`);
      for(const e of ends)lines.push(`Route ${e.routeId}, leg ${e.leg}: ${finite(e.errorIn)&&finite(e.errorDeg)?`${e.errorIn.toFixed(1)} in and ${e.errorDeg.toFixed(1)}° from the goal`:'endpoint unmeasured'}. Scoring: ${e.scoring||'unknown'}.`);
      return `<details data-fca-saved${open?' open':''}><summary>Saved calibration results${source?' · '+esc(source):''}</summary>${saved?`<p class="hint">${esc(saved)}</p>`:''}
        <ul class="fca-results">${lines.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></details>`;
    }
    function paint(){if(!shown)return;
      const focus=typeof document==='object'&&box.contains(document.activeElement)?document.activeElement:null;
      const savedOpen=box.querySelector?.('[data-fca-saved]')?.open;
      const keepFocus=()=>{
        if(savedOpen)box.querySelector('[data-fca-saved]')?.setAttribute('open','');
        if(!focus)return;
        const button=focus.dataset.fca,step=focus.dataset.fcaProcedure;
        const detail=focus.dataset.fcaDetail,rerun=focus.dataset.fcaRerun;
        const selector=rerun?`[data-fca-rerun="${CSS.escape(rerun)}"]`:detail?`[data-fca-detail="${CSS.escape(detail)}"]`:button?`[data-fca="${CSS.escape(button)}"]`:step?`[data-fca-procedure="${CSS.escape(step)}"]`:focus.matches('[data-fca-number]')?'[data-fca-number]':focus.tagName==='SUMMARY'?'[data-fca-saved] summary':null;
        const kept=selector&&box.querySelector(selector);
        (kept||box.querySelector('[data-fca-answer], [data-fca="stop"], [data-fca="debug"], [data-fca="start"]:not(:disabled), [data-fca="resume"]'))?.focus({preventScroll:true});
      };
      if(manual){
        const readings=odometryLines(result?.odometry);
        box.innerHTML=running?'<p role="status" data-fca-status>'+esc(said||'Preparing the check…')+'</p><button type="button" class="secondary" data-fca="stop">Stop</button>':
          (problem||result&&!result.ok?'<p role="alert">'+esc(problem||result.text)+'</p>':'')+
          (readings.length?'<h3>Measured results</h3><ul data-fca-results>'+readings.map(r=>'<li>'+esc(r.text)+'</li>').join('')+'</ul>':'')+
          (undoToken!==null?'<button type="button" class="secondary" data-fca="undo">Undo these changes</button>':'');
        keepFocus();return;
      }
      const mec=drivetrain()==='mecanum',problems=checks(),pick=choice(),imuOnly=mode()==='imu';
      if(H().tunerActive?.()&&!running){
        box.innerHTML=`<h2>${imuOnly?'General chassis tuning':'Automatic calibration'}</h2><p>The Driver Station tuner has control. Stop it on the Driver Station before resuming Torque.</p><button type="button" class="primary" data-fca="resume">Tuner stopped · resume Torque</button>${imuOnly?savedRun()+specialistSteps():''}`;keepFocus();return;
      }
      const module=imuOnly&&H().chassis?.(mode())?.imuKind==='module';
      const intro=imuOnly?'':`<p>Torque drives the robot in short moves and watches it with the camera. If a wheel is stiff, Torque raises its power a step at a time until it moves, up to ${Math.round(LIMITS.maxPower*100)} %, so the robot can move suddenly. It finds which motor drives each wheel and which way each one turns, checks the robot drives forward, backward and slides both ways, and checks the IMU’s direction and scale. Torque saves the results with the robot.</p>
        <p>This works only for a mecanum robot. Keep everyone clear of the field, and start with the robot at least ${LIMITS.startWallIn} in from every wall. Stop is on screen the whole time.</p><p class="hint" data-fca-imucal>To tune the chassis using just the IMU, open Calibrate → Robot → Chassis tuning.</p>${pick.kind==='sim'?'<p class="hint" data-fca-sim>No robot is connected, so this runs on the simulated robot in the middle of the field. Some of its motors are wired the wrong way on purpose, to show what Torque finds.</p>':''}`;
      let body='';
      // What Torque found and the saved results go beside the run, where the robot's model is while a check runs (H().runAside),
      // when the host has that panel; a failed run keeps the model on the check that failed.
      const aside=imuOnly&&!!H().runAside,ok=result?.ok&&!undone;
      const why=!mec?problems:[...problems,...(pick.refuse?[pick.refuse]:[])];
      const ready=imuOnly&&mec&&H().checkReadiness?.()?.motion;
      if(ready&&!why.includes(ready)&&(!problems.length||!ready.includes('IMU')))why.push(ready);
      const guidance=guided()?'<p>Watch the robot from behind and answer any direction questions.'+
        (pick.kind==='robot'&&!module?' The final motor check needs a stable stand.':'')+'</p>':'';
      const fullRun=imuOnly&&!running&&mec?guidance+`<div class="button-row"><button type="button" class="primary" data-fca="start"${why.length?` disabled data-disabled-reason="${esc(why[0])}"`:''}>${guided()?'Start guided drive':'Run All'}</button></div>`:'';
      const foundList=ok?`<ul class="fca-results" data-fca-results>${result.summary.lines.map(l=>`<li${l.changed?' data-changed':''}>${esc(l.text)}</li>`).join('')}</ul>`:'';
      function foundHint(){return `<p class="hint">${result.partial?'Selected check readings are saved separately from accepted chassis settings.':result.sim?'This was the simulated robot, so only the simulated robot’s checks changed.':result.general?'Chassis tuning saved these settings with the robot.':result.mode==='imu'?'Torque saved these readings with the robot.':'Torque saved the field camera readings with the robot.'}</p>`;}
      const detail=picked?checkDetail(picked):'';
      const setup=paused?.inline?`<div data-fca-setup><p>${esc(paused.text)}</p>${paused.fields||''}</div>`:'';
      if(running)body=`${setup}<p role="status" data-fca-status>${esc(setup?'':paused?'Waiting for your input.':said||'Starting…')}</p>
        <div class="button-row">${setup?'<button type="button" class="primary" data-fca="continue">Continue</button>':''}<button type="button" class="${setup?'secondary':'primary'}" data-fca="stop">Stop</button></div>${imuOnly?phaseList():''}${aside?'':detail}`;
      else if(ok)body=`${imuOnly?phaseList():''}${aside?'':detail||`${wheelMapHtml(result)}${result.general?healthHtml(result.health):''}<h3>What Torque found</h3>${foundList}${foundHint()}`}
        <div class="button-row">${undoToken!==null?'<button type="button" class="secondary" data-fca="undo">Undo these changes</button>':''}${imuOnly?'':'<button type="button" class="secondary" data-fca="start">Run it again</button>'}</div>`;
      else{
        const failedMotors=result?.faults?.filter(f=>f.kind==='motor')||[];
        const failureText=failedMotors.length>1&&failedMotors.length===result.faults.length?
          `Motor checks failed for ${failedMotors.map(f=>f.part).join(', ')}. Select Motor and encoder response to see the readings for each port.`:result?.text;
        body=`${imuOnly&&mec?phaseList():''}${result&&!result.ok?`<p class="notice ${result.stopped?'warn':'bad'}" role="alert" data-fca-said>${esc(failureText)}</p>`:''}${aside?'':detail}${undone?'<p class="hint" data-fca-said>The changes were undone.</p>':''}
          ${problem?`<p class="notice bad">${esc(problem)}</p>`:''}${imuOnly?'':why.map(t=>`<p class="notice warn" data-fca-problem>${esc(t)}</p>`).join('')}
          ${result?.retryPhase&&FOR_PHASE[result.retryPhase]? `<button type="button" class="secondary" data-fca-rerun="${esc(result.retryPhase)}">Check directions again</button>`:''}
          ${result&&!result.ok&&!undone?wheelMapHtml(result):''}
          ${result&&!result.ok&&result.faults?.length?`<div class="button-row"><button type="button" class="secondary" data-fca="debug">${result.faults.length>1?'Inspect faulty parts':'Check '+esc(result.faults[0].part)} in Setup → Debug</button></div>`:''}
          ${mec&&!imuOnly?`<div class="button-row"><button type="button" class="primary" data-fca="start"${why.length?` disabled data-disabled-reason="${esc(why[0])}"`:''}>${result&&!result.ok?'Retry':'Start automatic calibration'}</button></div>`:''}`;}
      if(!running&&result&&!result.ok&&undoToken!==null)body+='<button type="button" class="secondary" data-fca="undo">Undo these changes</button>';
      if(aside)H().runAside(running?detail||null:detail||(ok?`${wheelMapHtml(result)}${foundList}${foundHint()}${result.general?healthHtml(result.health):''}${savedRun()}`:result&&!undone?null:savedRun(true)||null),!running&&detail?wheelReview(picked):null);
      const plan=imuOnly&&!running?H().diagnostics?.():null,devices=plan?.devices;
      const localFault=pick.kind==='robot'&&plan?.localizer?.find(s=>s.blocked)?.blocked;
      const deviceRun=(restored||lastOptions.single&&!lastOptions.odometry?.some(passiveSensor)?kept.devices?.run:result)?.odometry;
      const deviceStatus=d=>{
        const reading=deviceRun?.checks?.find(c=>c.id===d.id);
        if(d.blocked&&pick.kind==='robot')return d.blocked;
        if(reading)return (reading.grade==='preview'?'Skipped':reading.agrees?'Passed':'Failed')+' · '+reading.detail;
        return d.blocked;
      };
      const sensors=devices?.length?`<section class="hardware-group" data-fca-devices><h3>Installed sensors</h3>${devices.map(d=>
        `<p data-fca-device="${esc(d.id)}">${esc(d.deviceTitle)} · ${esc(d.title)}${deviceStatus(d)?`<br><small>${esc(deviceStatus(d))}</small>`:''}</p>`).join('')}</section>`:'';
      const notices=imuOnly&&!running?why.map(t=>`<p class="notice warn" data-fca-problem>${esc(t)}</p>`).join(''):'';
      const sensorIssue=localFault||(phaseNow&&result?.phaseStates?.odometry==='failed'?result.phaseIssues?.odometry:'');
      const review=imuOnly&&!running&&sensorIssue?`<p class="notice warn" data-localizer-problem>${esc(sensorIssue)}</p>`:'';
      box.innerHTML=`${imuOnly?'<h2 class="sr-only">Chassis tuning</h2>':'<h2>Automatic calibration</h2>'}${notices}${review}${fullRun}${running||!mec||result?.ok&&!undone?'':intro}${body}${sensors}
        ${offlineReview?`<p class="notice" role="status" data-fca-rechecked>${esc(offlineReview)}</p>`:''}
        ${module?'<p class="hint" data-fca-encoders>MotionModule has no drive encoders or motor current readings.</p>':''}
        ${imuOnly?'<p class="hint" data-hub-sync role="status"></p>':''}${imuOnly&&!running?`${aside?'':savedRun()}${mec&&!module?specialistSteps():''}`:''}`;keepFocus();}
    // The wheel finder's answer (result.wheelMap): each wheel's motor, where it is plugged in and its way round in code, with
    // Print and, on a robot, a configuration that names each motor for its wheel (DeckWheelMap, the host's putWheelNames).
    function wheelPlanOf(r){if(r?.appliedWheelPlan)return r.appliedWheelPlan;const m=r?.wheelMap;if(!m)return null;
      return H().wheelPlan?.(m)||{rows:m.wheels.map(w=>({...w,to:w.name,hub:'',port:null,direction:w.forward===-1?'REVERSE':'FORWARD'})),renames:{}};}
    function wheelReview(id){
      if(id!=='wheels'&&id!=='corners')return {id,title:IMU().CHECKS.find(c=>c.id===FOR_PHASE[id])?.label||testTitle(id.replace(/^test:/,''))};
      const run=phaseRows().find(row=>row.id===id)?.run||result;
      if(id==='corners'){
        const map=run?.wheelMap;if(!map?.wheels?.length)return null;
        return {id,wheels:Object.fromEntries(map.wheels.map((w,i)=>{
          const expected=map.before?.[i],changed=expected&&expected!==w.name;
          return [w.key,{grade:expected?(changed?'stiff':'free'):null,text:[w.name,w.portLabel,changed?'expected '+expected:''].filter(Boolean).join(' · ')}];
        }))};
      }
      if(!run?.motors)return null;
      const wheels={};
      for(const [n,m] of Object.entries(run.motors)){
        const key=m.setupWheel||SLOTS.find(slot=>slot.label===m.label)?.key;
        if(!key)continue;
        const verified=m.movedBy==='encoder'&&IMU().verifiedCurrent(m.current)&&IMU().verifiedCurrent(m.rotation?.returnCurrent)&&TUNE().rotationVerified(n,m.rotation,Object.keys(run.motors));
        wheels[key]={grade:verified?TUNE().wheelGrade(m.breakaway):'dead',text:verified?`${n} · turned at ${Math.round(m.breakaway*100)} %`:`${n} · unverified`};
      }
      return {id,wheels};
    }
    function wheelMapHtml(r,readOnly=false){const p=wheelPlanOf(r);if(!p)return '';const n=Object.keys(p.renames).length,on=!!r.wheelNamesOn;
      const map=r.wheelMap,changes=(map?.wheels||[]).flatMap((w,i)=>{
        const expected=map.before?.[i];
        return expected&&w.name!==expected?[`${w.label} is driven by ${w.name}${w.portLabel?' ('+w.portLabel+')':''}. Setup expected ${expected}.`]:[];
      });
      const words=on||r.sim||readOnly?'':p.problem||(n?`A new configuration can name each motor for its wheel: ${p.rows.filter(x=>x.to!==x.name).map(x=>`${x.name} becomes ${x.to}`).join(', ')}. The configuration on the robot now stays there as it is.`:r.sim?'':'Each motor’s name already says its wheel.');
      return `<section class="fca-wheels" data-fca-wheels><h3>Which motor is on each wheel</h3>
        <table class="cal-table fca-measurements"><thead><tr><th scope="col">Wheel</th><th scope="col">Motor</th><th scope="col">Plugged into</th><th scope="col">In code</th></tr></thead>
        <tbody>${p.rows.map(x=>`<tr><th scope="row">${esc(x.label)}</th><td data-label="Motor">${esc(on?x.to:x.name)}</td><td data-label="Plugged into">${esc(map?.wheels?.find(w=>w.key===x.key)?.portLabel||(x.port==null?'–':`${x.hub||'Hub'} port ${x.port}`))}</td><td data-label="In code">${esc(x.direction)}</td></tr>`).join('')}</tbody></table>
        ${changes.map(t=>`<p class="notice warn">${esc(t)}</p>`).join('')}${words?`<p class="hint">${esc(words)}</p>`:''}${wheelSaid?`<p class="hint" role="status" data-fca-wheel-said>${esc(wheelSaid)}</p>`:''}
        ${readOnly?'':`<div class="button-row">${n&&!on&&!p.problem&&!r.sim&&H().putWheelNames?'<button type="button" class="primary" data-fca="wheel-names">Put these names on the robot</button>':''}<button type="button" class="secondary" data-fca="wheel-print">Print</button></div>`}</section>`;}
    async function wheelAct(a){const p=wheelPlanOf(result);if(!p)return;
      if(a==='wheel-print'){globalThis.DeckWheelMap?.print(p,{robot:H().robotName?.()||'',configuration:p.configuration||'',date:new Date().toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'}),renamed:!!result.wheelNamesOn});return;}
      // The new configuration restarts the robot, and its reconnection clears the run (syncTarget): the same run is kept across
      // that one switch, so the card and Print stay with the new names.
      if(a==='wheel-names'&&!running){const was={result,phaseNow,phasesDone,lastOptions,listOptions,kept,testStates},r=await H().putWheelNames?.(result.wheelMap);if(!r)return;syncTarget();
        if(r.ok&&r.renamed&&!result&&!running)({result,phaseNow,phasesDone,lastOptions,listOptions,kept,testStates}=was);
        if(result!==was.result)return paint();
        wheelSaid=r.text||'';
        if(r.ok&&r.renamed){result.wheelNamesOn=true;result.appliedWheelPlan=r.plan||p;undoToken=null;}
        paint();}}
    // A finished check's own readings (result), shown when its row in the check list is selected: '' when that check left
    // none. Each says what was measured and what the numbers mean, so a person can see why Torque decided what it did.
    function phaseMeasurements(id,r,issue){const L=IMU().LIMITS,pc=p=>`${Math.round(p*100)} %`,dg=v=>finite(+v)?`${(Math.abs(v)<.05?0:+v).toFixed(1)}°`:'–';
      const say=t=>`<p>${esc(t)}</p>`,list=a=>a.length?`<ul class="fca-results">${a.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`:'';
      const table=(head,rows)=>`<table class="cal-table${head?.length>4?' fca-measurements':''}">${head?`<thead><tr>${head.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>`:''}<tbody>${rows.map(([a,...b])=>`<tr><th scope="row">${a}</th>${b.map((c,i)=>`<td${head?.length>4?` data-label="${esc(head[i+1])}"`:''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      const wheels=()=>r.roles?SLOTS.map(s=>[s.label,r.roles[s.key]]):Object.entries(r.motors||{}).map(([n,m])=>[m.label||n,n]);
      let body='';
      if(id==='checks'){const st=r.still||r.evidence?.heading?.still;if(!finite(st?.sd)||!finite(st?.rate))return '';const axis=r.axis||r.evidence?.heading?.axis;
        body=table(null,[['Drift',`<span class="reading">${st.rate.toFixed(2)}°/s</span>`],['Wobble',`<span class="reading">${st.sd.toFixed(2)}°</span>`],...(finite(st.n)?[['Readings',String(st.n)]]:[]),...(axis?[['Turn axis',esc(axis)]]:[])])+
          say(`Torque held the robot still for ${L.stillS} s and read its heading over and over. Drift is how fast the heading crept while nothing moved. Over a 2 minute 30 second match, ${Math.abs(st.rate).toFixed(2)}°/s adds up to ${Math.round(Math.abs(st.rate)*150)}°, so Torque takes the drift off every turn it measures in this run.`)+
          say(`Wobble is how far single readings jump about. Torque ignores a turn smaller than ${L.noiseK} times the wobble, and never one under ${L.floorDeg}°. An IMU that wobbles more than ${L.noisyDeg}° at rest is too noisy to use.`);}
      else if(id==='wheels'){const M=r.motors||{},enc=r.evidence?.encoders,kS=r.comp?.kS||{};const rows=wheels().filter(([,n])=>M[n]);if(!rows.length)return '';
        const proof=rows.some(([,n])=>M[n].current);
        const port=n=>M[n].port||'';
        body=table(['Wheel in Setup','Motor','Started at',...(proof?['Hub port','Powered current','Encoder travel']:['Encoder']),...(r.comp?['Torque adds to start']:[])],rows.map(([lbl,n])=>{
          const m=M[n],e=enc?.[n],reading=m.current;
          return [esc(SLOTS.find(slot=>slot.key===m.setupWheel)?.label||lbl),esc(n),finite(m.breakaway)?`<span class="reading">${pc(m.breakaway)}</span>`:'Unverified',
            ...(proof?[esc(port(n))||'Unavailable',finite(reading?.amps)?`${reading.amps.toFixed(2)} A out / ${finite(m.rotation?.returnCurrent?.amps)?m.rotation.returnCurrent.amps.toFixed(2)+' A':'–'} back at ${pc(m.testedPower)}`:'Unavailable',
              m.rotation?esc(Object.entries(m.rotation.out||{}).filter(([k,v])=>k===n||Math.abs(v)>=L.encTicks).map(([k,v])=>
                `${k}: ${finite(v)?v:'–'} out / ${finite(m.rotation.back?.[k])?m.rotation.back[k]:'–'} back`).join(' · ')+' ticks'):finite(m.encoderTicks)?`${Math.abs(m.encoderTicks)} ticks`:'Unavailable']:[e?.status==='observed'?'Counted':'Unverified']),
            ...(r.comp?[kS[n]>0?pc(kS[n]):'Nothing']:[])];}))+
          (r.notes||[]).map(t=>`<p class="notice warn">${esc(t)}</p>`).join('')+
          say(`Torque powers one motor at a time. It compares current above idle and travel on all drive encoders. The powered port should lead in both directions and count back toward its starting position. “Started at” is the lowest tested power that overcame static friction and turned the motor.`);}
      else if(id==='corners'){const m=r.wheelMap;if(!m)return '';const was=m.before||[],nm=i=>was[i]||`Motor ${i+1}`;
        const fromPatterns=m.method==='turn-patterns';
        const across=[1,2,3].filter(j=>finite(m.across?.[j])).sort((a,b)=>m.across[a]-m.across[b])[0];
        const words={front:'toward its front',back:'toward its back',left:'to its left',right:'to its right'};
        const explanation=fromPatterns?'The first six pulses left several wheel positions possible. Torque compared 16 motor patterns to identify the wheels.':
          across?`The encoder readings identified ${nm(across)} as the wheel diagonally across from ${nm(0)}.`:'';
        body=wheelMapHtml(r,r!==result).replace(/<h3>[^<]*<\/h3>/,'')+
          (explanation?say(explanation):'')+
          (m.answers?.length?`<h4>Direction checks</h4>`+list(m.answers.map(a=>{
            if(a.answer==='no')return `You answered No when Torque asked about ${a.move==='turnLeft'?'a left turn':a.move==='forward'?'a forward move':'a '+a.move+' slide'}.`;
            if(a.source==='imu')return `The IMU measured a turn to the ${a.answer}.`;
            if(a.source==='accelerometer')return `The accelerometer measured movement ${words[a.answer]}.`;
            const turn=a.move==='turnLeft';
            if(a.answer==='none')return turn?'You saw little or no turn.':'You saw little or no movement.';
            return `You saw the robot ${turn?'turn':'move'} ${words[a.answer]||a.answer}.`;
          })):'')+
          `<h4>Motor pulses</h4>`+table(['Motors together','Same direction','Opposite directions',...(across?['Other wheels rolled']:[])],[1,2,3].map(j=>{
            const two=(m.pairs||[]).filter(p=>p.j===j),a=two.find(p=>p.s===1),b=two.find(p=>p.s===-1);
            return [esc(`${nm(0)} with ${nm(j)}`),dg(a?.dYaw),dg(b?.dYaw),...(across?[finite(m.across?.[j])?`${pc(m.across[j])}${j===across?' (across)':''}`:'–']:[])];
          }));}
      else if(id==='hub'){const t=r.evidence?.heading?.turns,w=r.summary?.wheels||[];if(!t&&!w.length&&!r.hub?.text)return '';
        body=(w.length?table(['Wheel','Motor','In code'],SLOTS.map(s=>w.find(x=>x.key===s.key)).filter(Boolean).map(x=>[esc(SLOTS.find(s=>s.key===x.key).label),esc(x.name),x.reversed?'REVERSE':'FORWARD'])):'')+
          (t?table(['Test turn','First','Second'],[['Clockwise',...[0,1].map(i=>dg(t.clockwise?.[i]))],['Counter-clockwise',...[0,1].map(i=>dg(t.counterClockwise?.[i]))]]):'')+
          (r.hub?.text?say(r.hub.text):'')+
          say('Torque compared wheel patterns in 16 short pulses and measured how far each pulse turned the robot. The pattern that turns it hardest clockwise gives every motor’s way round. Then it turned the robot clockwise and counter-clockwise twice each: the IMU should see the turns about the same size each way, and repeat them closely.');}
      else if(id==='moves'){const st=r.straight||[];if(!st.length)return '';const t=r.evidence?.heading?.turns,all=t?[...(t.clockwise||[]),...(t.counterClockwise||[])].map(Math.abs).filter(finite):[],cap=all.length?L.driftFrac*all.reduce((a,b)=>a+b,0)/all.length:NaN;
        const direction=key=>({front:'Forward',back:'Backward',left:'Left',right:'Right'})[key]||'Unclear';
        body=table(['Move','Heading change','Accelerometer'],st.map(x=>[esc(x.label),dg(x.dYaw),esc(direction(x.measuredDirection))]))+
          say(`A straight move should not turn the robot.${finite(cap)?` Torque lets each one turn it up to ${cap.toFixed(1)}°, ${pc(L.driftFrac)} of a test turn.`:''} A move that turns more than the others points at a wheel that pulls harder, slips or drags.`);}
      else if(id==='turn'){const t=r.turn;if(!t)return '';const rounds=(t.rounds||[]).filter(x=>finite(x?.power)),tol=finite(t.tolerance)?t.tolerance:L.turnTolDeg;
        body=(rounds.length?table(['Turn power','Slows from','Stopped within','Took'],rounds.map(x=>[`${pc(x.power)}${t.best&&x.power===t.best.power?' (kept)':''}`,finite(x.slowFrom)?`${Math.round(x.slowFrom)}° before`:'–',dg(x.worst),finite(x.seconds)?`${x.seconds} s`:'–'])):
            t.best?table(null,[['Turn power',pc(t.best.power)],['Slows from',`${Math.round(t.best.slowFrom)}° before`],['Stopped within',dg(t.best.worst)]]):'')+
          (t.problem?`<p class="notice warn">${esc(t.problem)}</p>`:'')+
          list(t.relative?globalThis.DeckRobotHardwareTests?.resultLines('relative-turn',t.relative)||[]:[])+
          say(`Torque turned the robot to an angle again and again, raising the power and starting to slow down earlier, until it stopped within ${tol}° of the angle. The fastest power that still stopped that close is the one it kept.`);}
      else if(id==='xy'){const mo=r.motion;if(!mo)return '';const inches=mo.unit==='in',val=x=>!x?'–':inches&&finite(x.speed)?`${x.speed} in/s`:finite(x.ticks)?`${x.ticks} ticks/s`:'–';
        const powers=[...new Set([...(mo.forward||[]),...(mo.strafe||[])].map(x=>x.power).filter(finite))].sort((a,b)=>a-b);if(!powers.length)return '';
        const bal=Object.entries(r.comp?.balance||{}).filter(([,v])=>finite(v));
        body=table(['Power','Forward','Sideways'],powers.map(p=>[pc(p),val(mo.forward?.find(x=>x.power===p)),val(mo.strafe?.find(x=>x.power===p))]))+
          (bal.length?`<h4>Matching the wheels</h4>`+table(['Motor','Power it gets'],bal.map(([n,v])=>[esc(`${r.motors?.[n]?.label||n} (${n})`),pc(v)]))+say('Torque slows the faster motors so all four wheels turn at the same speed and the robot drives straight.'):'')+
          say(`Torque drove short moves forward and sideways at two powers, each just above the least that turns the freest motor, and counted the drive encoders. ${inches?'Inches use the Wheel diameter in Setup → Mechanisms → Chassis.':'With no wheel size these stay in encoder ticks.'}`);}
      else if(id==='odometry'||id==='devices'){const checks=r.odometry?.checks?.filter(c=>!!c.kind===(id==='devices'));if(!checks?.length)return '';const a=odometryLines({...r.odometry,checks});if(!a.length)return '';body=list(a.map(x=>x.text));}
      else if(id==='results'){if(!r.health?.score&&r.health?.score!==0)return '';body=healthHtml(r.health).replace('<h3>Chassis health</h3>','');}
      else if(id.startsWith('test:')){const t=(r.tests||[]).find(x=>x.id===id.slice(5));if(!t?.lines?.length&&!t?.problem)return '';body=(t.problem&&t.problem!==issue?`<p class="notice warn">${esc(t.problem)}</p>`:'')+list((t.lines||[]).filter(line=>line!==issue));}
      else return '';
      return body;}
    function checkDetail(id,row=phaseRows().find(x=>x.id===id)){const reviewed=row?.review&&id.startsWith('test:')?HISTORY().recheck(id,row):null,r=reviewed?.run||row?.run||result;if(!r||running&&!row?.issue)return '';
      const problem=row?.issue?`<p class="notice warn" data-fca-issue>${esc(row.issue)}</p>`:'';
      let measurements='';
      if(!running){
        // A portable file can contain an incomplete reading from a different version.
        try{measurements=phaseMeasurements(id,r,row?.issue);}catch{measurements='<p>These readings are incomplete. Run this check again.</p>';}
      }
      const body=problem+measurements;if(!body)return '';
      const date=Date.parse(row?.measuredAt),when=Number.isFinite(date)?`<p class="hint">Recorded ${esc(new Date(date).toLocaleString())}</p>`:'';
      const title=IMU().CHECKS.find(c=>c.id===FOR_PHASE[id])?.label||TUNE()?.PHASES?.find(x=>x.id===id)?.label||(id.startsWith('test:')?testTitle(id.slice(5)):id==='odometry'?localizerLabel():id==='devices'?'Installed sensor readings':id);
      return `<section class="fca-detail" data-fca-detail-view="${esc(id)}"><h3>${esc(title)}</h3>${when}${body}<div class="button-row"><button type="button" class="secondary" data-fca-detail-close>${r.ok?'Back to what Torque found':'Close'}</button></div></section>`;}
    if(typeof document==='object')document.addEventListener('click',e=>{if(mode()==='imu'&&picked&&e.target.closest('[data-run-found] [data-fca-detail-close]')){const id=picked;picked='';paint();box.querySelector(`[data-fca-detail="${CSS.escape(id)}"]`)?.focus({preventScroll:true});return;}
      const b=e.target.closest('[data-run-found] [data-fca-wheels] [data-fca]');if(b&&mode()==='imu'&&result?.wheelMap)void wheelAct(b.dataset.fca);});
    // The chassis health score, its reasons, and that the robot still drives.
    const healthHtml=h=>!h?'':`<h3>Chassis health</h3><p class="fca-health" data-fca-health data-grade="${esc(h.grade)}"><b class="reading">${h.score}</b> out of 100, ${esc(h.grade)}.</p>${h.reasons.length?`<ul class="fca-results" data-fca-health-reasons>${h.reasons.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`:''}<p class="hint">${esc(h.still)}</p>`;

    function confirmFloorSpace(checkId){
      const movements={
        'motor-encoder':'Each motor runs in both directions. The chassis can move as the wheels turn.',
        'wheel-map':'The robot turns and slides to identify which motor drives each wheel.',
        directions:'The robot turns to check its drive directions and IMU orientation.',
        'sample-moves':'The robot drives forward, backs up, and slides to each side.',
        turn:'The robot turns in both directions to measure how accurately it stops.',
        'encoder-speed':'The robot drives forward and sideways to compare wheel speeds.'
      };
      const title=checkId==='observer'?'Verify wheel directions':IMU().CHECKS.find(c=>c.id===checkId)?.label||'Run All';
      const dialog=box.ownerDocument.createElement('dialog');
      dialog.dataset.fcaClearance='';dialog.setAttribute('aria-labelledby','fca-clearance-title');
      dialog.innerHTML=`<h2 id="fca-clearance-title">${esc(title)}</h2><p>Clear a 4 ft × 4 ft area (2 × 2 field tiles). Place the robot in the center.</p>
        <p>${esc(movements[checkId]||'The robot will turn, drive, and slide during tuning.')} Motor power can reach 100%. Keep everyone clear and stay beside Stop.</p>
        <form method="dialog" class="button-row"><button class="secondary" value="cancel" autofocus>Cancel</button><button class="primary" value="run">Space is clear · start</button></form>`;
      clearanceDialog=dialog;box.ownerDocument.body.append(dialog);
      return new Promise(resolve=>{
        dialog.onclose=()=>{const accepted=clearanceDialog===dialog&&dialog.returnValue==='run';
          if(clearanceDialog===dialog)clearanceDialog=null;dialog.remove();resolve(accepted);};
        dialog.showModal();
      });
    }
    async function start(options={}){syncTarget();if(!shown||running||clearanceDialog||H().tunerActive?.())return {ok:false,text:'Calibration is unavailable while another robot procedure is running.'};
      const previous=options.single?Object.fromEntries(phaseRows().map(r=>[r.id,r.derivedBlock?{...r,state:'todo',issue:'',derivedBlock:false}:r])):{};
      const startTarget=target(),sameTarget=()=>target()===startTarget;
      const imuOnly=mode()==='imu',ids=imuOnly&&Array.isArray(options.odometry)?[...new Set(options.odometry)]:[];
      const tests=imuOnly&&Array.isArray(options.tests)?testIds().filter(id=>options.tests.includes(id)):[];
      const checkTarget=imuOnly?H().reusableCheckTarget?.():null;
      const ch=H().chassis?.(mode())||{},names=SLOTS.map(s=>ch.guess?.[s.key]),reused={};
      if(imuOnly&&options.reused){
        const current=H().reusableChecks?.()||{};
        for(const id of ['motor-encoder','directions']){
          if(options.reused[id]&&!options.checks?.includes(id)&&IMU().validReusableCheck(id,current[id],names,ch.encoderRoles))reused[id]=current[id];
        }
      }
      const allowEmpty=ids.length>0||tests.length>0;
      let requested=options.checks;
      if(imuOnly&&choice().kind==='robot'&&Array.isArray(requested)&&
          (requested.some(id=>id!=='imu-still')||tests.some(id=>!['imu-still','imu-orientation','motor-encoder'].includes(id)))){
        delete reused['motor-encoder'];
        requested=['motor-encoder',...requested];
      }
      let selected=imuOnly?IMU().normalizeChecks(requested,{allowEmpty,reused}):{checks:[],problem:''};
      if(options.withMissing&&selected.missing?.length)selected=IMU().normalizeChecks([...selected.missing.map(c=>c.id),...selected.checks],{allowEmpty,reused});
      const runBase=!imuOnly||selected.checks.length>0,powered=runBase&&(!imuOnly||selected.checks.some(id=>id!=='imu-still'));
      const runOptions=imuOnly?{...(options.all?{all:true}:{}),...(Array.isArray(options.checks)?{checks:selected.checks}:{}),...(Array.isArray(options.odometry)?{odometry:ids}:{}),...(tests.length?{tests}:{}),...(options.single?{single:true}:{})}:{};
      const refuse=text=>{problem=text;paint();return {ok:false,text,checks:selected.checks};};
      const optionalId=globalThis.DeckChassisOdometry?.isStepId||((id)=>['odo-heading','odo-travel'].includes(id));
      if(imuOnly&&options.odometry!==undefined&&(!Array.isArray(options.odometry)||ids.some(id=>!optionalId(id))))
        return refuse('A selected sensor check is unavailable.');
      if(selected.problem)return refuse(selected.problem);
      if(options.simulationOnly&&choice().kind!=='sim')return refuse('Select the simulated robot to practice this check.');
      const pick=choice(),problems=runBase?checks():[];
      if(problems.length||pick.refuse)return refuse(problems[0]||pick.refuse);
      if(imuOnly&&runBase){
        const readiness=H().checkReadiness?.(),reason=powered?readiness?.motion:readiness?.hub;
        if(reason)return refuse(reason);
      }
      const targetProject=ids.length?H().project?.():null,installed=globalThis.DeckChassisOdometry;
      const installedSteps=targetProject&&installed?.steps(targetProject,H().debug?.latest?.());
      if(installedSteps&&ids.some(id=>!installedSteps.some(step=>step.id===id)))
        return refuse('A selected sensor check is unavailable with the current setup.');
      if(powered&&new Set((ch.names||[]).filter(Boolean)).size!==4)return refuse('Torque needs four distinct drive motors named in Setup → Configure.');
      const wheels=wheelsOf(H().wheels?.());let link,simTimer=null,clockWait=ms=>new Promise(r=>setTimeout(r,ms)),listen=null,verifyRelative=false,manifest=null;
      if(imuOnly&&runBase&&!ch.imu)return refuse('General chassis tuning needs the IMU the robot turns by, named in Setup → Configure.');
      const module=pick.kind==='robot'&&ch.imuKind==='module',boundedPulse=imuOnly&&pick.kind==='robot'&&!module&&powered;
      if(ids.length&&(!H().runOdometry||!H().commitOdometry||module))return refuse('The selected sensor checks are unavailable on this robot.');
      if(pick.kind==='sim'){
        if(!ensureSim())return refuse('The simulated robot could not be set up. Check the demo drive motors.');
        const robot=sim.robot,listeners=new Set();let last=performance.now();
        simTimer=setInterval(()=>{const n=performance.now(),dt=Math.min(.1,(n-last)/1000);last=n;if(!sameTarget())return;robot.step(dt);const v=robot.values();for(const fn of listeners)fn({t:n},v);},20);
        link={running:sameTarget,send:l=>robot.send(l),values:()=>robot.values()};listen=fn=>{listeners.add(fn);return ()=>listeners.delete(fn);};
      }else{const d=H().debug;needDebug(true);
        if(!d?.running?.())return refuse('Wait for live Torque Debug readings, then run again.');
        manifest=d.latest?.()?.manifest;verifyRelative=manifest?.relativeTurn===true;
        if(boundedPulse&&manifest?.chassisPulse!==true)return refuse('Put the current Torque Debug on the robot in Setup → Debug, then restart live readings.');
        if(imuOnly&&runBase&&!module&&(!manifest?.i2c?.some(d=>d.n===ch.imu)||powered&&!ch.names.every(n=>manifest.motors?.includes(n))))
          return refuse(powered?'Check the drive motor and heading sensor names in Setup → Configure.':'Check the heading sensor name in Setup → Configure.');
        const sameLink=()=>sameTarget()&&(!imuOnly||d.latest?.()?.manifest===manifest);
        link={running:()=>sameLink()&&!!d.running(),send:l=>sameLink()?d.send(l):Promise.resolve(false),values:()=>sameLink()?d.values?.()||{}:{}};
        listen=fn=>d.listen?.(fn)||(()=>{});}
      if(imuOnly&&powered&&pick.kind==='robot'&&box.ownerDocument){
        const only=guided()?'observer':options.checks?.length===1?options.checks[0]:tests.length&&!options.all?'directions':null;
        if(!await confirmFloorSpace(only))return {ok:false,stopped:true,text:'Canceled before tuning started.'};
        if(!shown||!sameTarget()||!link.running()||choice().kind!=='robot'||H().tunerActive?.()||H().checkReadiness?.()?.motion)
          return refuse('The robot connection or setup changed. Check it and start again.');
      }
      const demo=pick.kind==='sim'?sim.robot:null,demoStart=demo?.pose();
      let moveStart=null;
      const observation=(sideways,how)=>{
        if(!moveStart||!demo)return '';
        const {dx,dy}=relative(moveStart,demo.pose()),inches=sideways?-dy:dx,a=Math.abs;
        if(how==='turn'){const t=((demo.pose().heading-moveStart.heading+540)%360)-180;return a(t)<2?'The simulated robot hardly turned.':`The simulated robot turned ${a(t).toFixed(0)}° to its ${t>0?'left':'right'}.`;}
        if(how==='go')return Math.max(a(dx),a(dy))<1?'The simulated robot moved less than an inch.':`The simulated robot moved ${Math.max(a(dx),a(dy)).toFixed(1)} in ${a(dx)>=a(dy)?(dx>0?'toward its front':'toward its back'):(dy>0?'to its left':'to its right')}.`;
        if(sideways&&Math.abs(inches)<1)return 'The simulated robot moved less than an inch sideways.';
        return `The simulated robot moved ${Math.abs(inches).toFixed(1)} in ${sideways?(inches>0?'right':'left'):(inches>0?'forward':'backward')}.`;
      };
      // Keep the same dialog through the run so the operator can watch the robot and answer in one place.
      function closePendingQuestion(){
        if(!inputDialog)return;
        inputDialog.querySelector('[data-input-choices]').replaceChildren();
        inputDialog.querySelector('[data-input-body]').innerHTML='<p data-input-status role="status">Continuing…</p>';
        const title=inputDialog.querySelector('h2');title.removeAttribute('data-fca-paused');
        title.textContent=imuOnly?'Chassis tuning':'Automatic calibration';title.focus({preventScroll:true});
      }
      function showInput(prompt){
        if(!current())return Promise.resolve('stop');
        return new Promise(resolve=>{
          paused={...prompt,resolve};
          // Unit runners can drive the pane without a window.
          if(!box.ownerDocument){paint();return;}
          if(!inputDialog){
            const dialog=box.ownerDocument.createElement('dialog');
            dialog.dataset.fcaInput='';
            dialog.setAttribute('aria-labelledby','fca-input-title');
            dialog.setAttribute('aria-describedby','fca-input-body');
            dialog.innerHTML='<h2 id="fca-input-title" tabindex="-1"></h2><div id="fca-input-body" data-input-body></div><div class="fca-input-actions"><div class="button-row" data-input-choices></div><button type="button" class="secondary" data-watch-stop>Stop</button></div>';
            dialog.oncancel=e=>{e.preventDefault();stopNow();};
            dialog.onclose=()=>{if(inputDialog===dialog)stopNow();};
            dialog.onkeydown=e=>{
              if(e.key==='Enter'&&e.target.matches('[data-fca-number]')){
                e.preventDefault();if(!e.repeat)dialog.querySelector('[data-fca-answer]')?.click();
              }
            };
            dialog.onclick=e=>{
              if(e.target.closest('[data-watch-stop]'))return stopNow();
              const button=e.target.closest('[data-fca-answer], [data-watch-ok]');
              const pending=paused;if(!pending||!button)return;
              if(!current())return stopNow();
              const input=dialog.querySelector('[data-fca-number]');
              if(input&&!input.reportValidity())return;
              const answer=input?input.valueAsNumber:button.hasAttribute('data-watch-ok')?'ready':button.dataset.fcaAnswer;
              paused=null;
              closePendingQuestion();
              pending.resolve(answer);
            };
            box.ownerDocument.body.append(dialog);inputDialog=dialog;
          }
          const title=inputDialog.querySelector('h2');
          const question=prompt.text.endsWith('?');
          title.textContent=question?prompt.text:prompt.number?'Record your measurement':'Your input is needed';
          title.toggleAttribute('data-fca-paused',question);
          inputDialog.querySelector('[data-input-body]').innerHTML=
            (question?'':`<p${prompt.ready?'':' data-fca-paused'}>${esc(prompt.text)}</p>`)+
            (prompt.observation?`<p data-fca-observation>${esc(prompt.observation)}</p>`:'')+
            (prompt.number?`<label>${esc(prompt.number)}<input type="number" step="any" inputmode="decimal" required data-fca-number></label>`:'');
          const buttons=inputDialog.querySelector('[data-input-choices]');
          buttons.innerHTML=prompt.choices.map(([key,label])=>`<button type="button" class="${prompt.choices.length===1?'primary':'secondary'}" ${prompt.ready?'data-watch-ok':`data-fca-answer="${esc(key)}"`}>${esc(label)}</button>`).join('');
          if(!inputDialog.open)inputDialog.showModal();
          (inputDialog.querySelector('[data-fca-number]')||title).focus({preventScroll:true});
          paint();
        });
      }
      const pausing=async text=>{
        const answer=await showInput({text,choices:[['continue',demo?'Return to start and continue':'Continue']]});
        if(answer!=='continue'||!demo||!sameTarget())return answer;
        const placedAt=nowS();demo.place(demoStart);
        while(shown&&sameTarget()&&nowS()-placedAt<2){const p=field.pose?.();if(p?.seen&&p.t>=placedAt)return 'continue';await clockWait(50);}
        return 'stop';
      },asking=text=>showInput({text,observation:observation(false),choices:[['yes','Yes'],['no','No']]});
      const saying=t=>{
        said=t;const s=box.querySelector('[data-fca-status]');if(s)s.textContent=t;else paint();
        const status=inputDialog?.querySelector('[data-input-status]');if(status)status.textContent=t||'Finishing checks…';
      };
      const choosing=(text,choices)=>showInput({text,observation:observation(true,/\bturn\b/i.test(text)?'turn':'go'),choices});
      const retryDirections=async text=>(await showInput({text,choices:[['rerun','Check directions again']]}))==='rerun'&&current();
      const askingOdometry=async prompt=>{
        const number=prompt.number?.label||(prompt.phase==='finish'?(['in','inches'].includes(prompt.unit)?'Signed travel (inches)':'Signed turn (degrees)'):null);
        const answer=await showInput({text:prompt.text,number,choices:prompt.choices||[['continue',number?'Record reading':'Continue']]});
        return answer==='stop'?null:answer;
      };
      const before=imuOnly?H().records?.snapshot?.()??null:null;
      // IMU only: DeckImuDriveCal's General chassis tuning, its names in the wheels' order, its yaw read as Setup (or
      // Electronics' left turn) has the IMU facing until the turns say which hub axis is up.
      const pin=ch.imuKind==='pinpoint',up=ch.up||{axis:'Z',sign:1},watch=!pin?TUNE().axisWatch(ch.imu):null;
      const hubSeen=({axis,flipped})=>{const sign=(axis===up.axis?up.sign:1)*(flipped?-1:1);
        if(module)return {axis,sign,text:`The MotionModule IMU measured the turn about its ${axis} axis.`};
        return pin||!globalThis.DeckLinks?{agree:true,text:'',axis,sign}:{axis,sign,...TUNE().hubCheck({axis,sign},ch.mount,globalThis.DeckLinks)};};
      let stopped=false,pulseRun=null,ownedMotion=false,testStop=null;
      const needsSavedTarget=!!checkTarget&&(Object.keys(reused).length>0||ids.length>0);
      let driveKey=ch.hardware,expectedTarget=checkTarget;
      const clock={now:nowS,wait:clockWait},away=()=>stopped||!shown||!sameTarget()||!!H().away?.()||
        imuOnly&&driveKey!==H().hardware?.()||needsSavedTarget&&H().reusableCheckTarget?.()!==expectedTarget;
      const current=()=>!away()&&link.running();
      let readyToWatch=false;
      async function beforeObservation(kind){
        if(!current())return false;
        if(readyToWatch)return true;
        const motion=kind==='turn'?'turn':'move';
        const why=imuOnly?'The sensors could not confirm every direction. ':'';
        const answer=await showInput({ready:true,text:`${why}Stand outside the tiles, behind the robot. Press OK to watch it ${motion}, then choose what you saw.`,choices:[['ready','OK']]});
        readyToWatch=answer==='ready'&&current();
        return readyToWatch;
      }
      const entered=new Set();
      function saveRow(id,state,run={},issue=''){
        if(!imuOnly||!sameTarget()||!checkpoint||!H().saveProgress)return;
        const wheelPlan=id==='corners'&&run.wheelMap?H().wheelPlan?.(run.wheelMap):null;
        const readings=HISTORY().readings(id,wheelPlan?{...run,appliedWheelPlan:wheelPlan}:run);
        checkpoint.at=new Date().toISOString();
        checkpoint.rows[id]={state,updatedAt:checkpoint.at,run:{...checkpoint.rows[id]?.run,...readings},...(issue?{issue}:{}),
          ...(Object.keys(readings).length?{measuredAt:checkpoint.at}:{})};
        return H().saveProgress(checkpoint,startTarget,[id]);
      }
      function enterPhase(id){
        phaseNow=id;entered.add(id);
        if(sameTarget()&&checkpoint)delete checkpoint.rows[id];
        saveRow(id,'stopped',{},'This check was interrupted before Torque saved a result. Reconnect and run it again.');
      }
      const automaticOnly=imuOnly&&!manual&&!guided();
      const autoOdo=!manual&&ids.some(id=>!passiveSensor(id))&&runBase;
      const tracker=autoOdo&&!demo&&installed&&targetProject?installed.automatic(targetProject,H().debug,H().verifiedDriveReference?.()):null;
      const run=!runBase?null:imuOnly?IMU().createRun({general:true,checks:selected.checks,reused,automaticOnly,observeMotion:tracker?.observe,
          onCheckComplete:(check,sample)=>{
            const id=Object.keys(FOR_PHASE).find(id=>FOR_PHASE[id]===check);
            if(id)return saveRow(id,HISTORY().states[sample.status]||'incomplete',sample,[sample.issue||sample.text,...(sample.faults||[]).map(f=>f.check)].filter(Boolean).join(' '));
          },
          portOf:name=>ch.motorPorts?.[name]||'',
          saveReusableCheck:(id,record)=>{if(current()&&!module)H().saveReusableCheck?.(id,record,demo?'simulation':'control-hub',checkTarget);},
          clearReusableCheck:id=>{if(current()&&!module)H().clearReusableCheck?.(id,demo?'simulation':'control-hub',checkTarget);},
          stillReusable:id=>!!H().reusableChecks?.()?.[id],
          onMove:demo?()=>{moveStart=demo.pose();}:null,
          acceleration:pin||module?null:accelerationReader(ch.imu,ch.accelMount),
          verifiedLeftAxis:ch.verifiedLeftAxis,headingSignFor:axis=>axis===up.axis||pin?up.sign:1,tune:TUNE(),teleop:TELEOP(),turnGains:CHASSIS().turnGains,link,clock,names,kind:'mecanum',host:H(),robot:H().project?.()?.robot,imuName:ch.imu,
          yaw:IMU().yawReader(pin?'pinpoint':'hub',ch.imu,up),...(watch?{upAxis:up.axis,watch:(v,t)=>watch.feed(v,t),axisSums:watch.sums,yawFor:axis=>IMU().yawReader('hub',ch.imu,axis===up.axis?up:{axis,sign:1})}:{}),
          hub:hubSeen,inPerTick:pick.kind==='sim'?H().inPerTick?.():NaN,noEncoders:module,phase:id=>{if(id==='results'&&(ids.length||tests.length))return;enterPhase(id);phasesDone.push(id);H().runView?.({phase:id});const l=box.querySelector('[data-fca-phases]');if(l)l.outerHTML=phaseList();},
          onWheel:(name,grade,power)=>H().runView?.({wheel:SLOTS[names.indexOf(name)]?.key,grade,power}),
          encoderRoles:ch.encoderRoles,boundedPulse,pulseCurrentSupported:!boundedPulse||manifest?.chassisPulseCurrent===true,pulseMax:boundedPulse||module?manifest?.chassisPulseMax??.85:1,listen,imuKind:ch.imuKind,sim:pick.kind==='sim',confirmWheels:pick.kind==='robot',
          tuneTurn:boundedPulse?candidate=>tuneOnHub({link,clock,listen,away,say:saying,verifyRelative},candidate,ch):null,
          away,beforeObservation,retryDirections:automaticOnly?null:retryDirections,say:saying,ask:asking,choose:choosing})
        :createRun({link,field,host:H(),up:ch.up,clock,simulated:pick.kind==='sim',maxPower:module?manifest?.chassisPulseMax??.85:1,lostS:pick.kind==='sim'?LIMITS.simLostS:LIMITS.lostS,wheels,names:ch.names,guess:ch.guess,imu:ch.imu,imuKind:ch.imuKind,size:field.fieldSize||144,listen,
        away,beforeObservation,say:saying,pause:pausing,ask:asking});
      function wheelEvidence(base){
        if(base?.evidence?.wheels)return base.evidence.wheels;
        if(demo){
          const saved=H().savedChassis?.()?.byGeneral;
          return saved?.hardware===ch.hardware&&saved?.source==='simulation'?saved.evidence?.wheels:null;
        }
        const records=H().reusableChecks?.(),directions=records?.directions;
        if(!IMU().validReusableCheck('motor-encoder',records?.['motor-encoder'],names,ch.encoderRoles)||
          !IMU().validReusableCheck('directions',directions,names))return null;
        return Object.fromEntries(SLOTS.map((s,i)=>[s.key,{name:directions.names[i],driveSign:directions.signs[i]}]));
      }
      function odometryPulse(base){
        const verified=wheelEvidence(base),mapped=SLOTS.map(slot=>verified?.[slot.key]);
        if(!mapped.every(w=>w?.name&&(w.driveSign===1||w.driveSign===-1))||new Set(mapped.map(w=>w.name)).size!==4)return undefined;
        if(!demo&&(manifest?.chassisPulse!==true||!mapped.every(w=>manifest.motors?.includes(w.name))||!manifest.i2c?.some(d=>d.n===ch.imu)))return undefined;
        return async({axis,direction,begin,guard,seconds,power})=>{
          const patterns={forward:[1,1,1,1],strafe:[-1,1,1,-1],heading:[-1,1,-1,1]};
          if(!patterns[axis]||![1,-1].includes(direction)||!finite(seconds)||seconds<.1||seconds>.5||!finite(power)||power<.05||power>.4)
            return {ok:false,unavailable:true,text:'This move needs a marked manual reference.'};
          if(!current()||guard?.()===false)return {ok:false,stopped:true,text:'The odometry check stopped.'};
          await begin?.();
          if(!current()||guard?.()===false)return {ok:false,stopped:true,text:'The odometry check stopped.'};
          const measuredAxis=base?.evidence?.heading?.axis||up.axis;
          const measuredSign=(measuredAxis===up.axis?up.sign:1)*(base?.imuFlipped?-1:1);
          const sample=IMU().createRun({general:true,boundedPulse:!demo,sim:!!demo,link,clock,listen,names:mapped.map(w=>w.name),robot:H().project?.()?.robot,
            imuName:ch.imu,imuKind:ch.imuKind,yaw:IMU().yawReader(pin?'pinpoint':'hub',ch.imu,{axis:measuredAxis,sign:measuredSign}),
            away:()=>!current()||guard?.()===false});
          pulseRun=sample;ownedMotion=true;
          try{return await sample.sample(patterns[axis].map((sign,i)=>direction*sign*mapped[i].driveSign),seconds,power);}
          finally{pulseRun=null;}
        };
      }
      const release=H().startUse?.();
      if(release===false){clearInterval(simTimer);return refuse('Another calibration or robot operation is running.');}
      kept=previous;restored=false;
      problem='';result=null;undoToken=null;undone=false;wheelSaid='';picked='';browseId='';if(imuOnly)H().runFocus?.(null);phaseNow='';phasesDone=[];globalThis.DeckDebugPrompt?.close?.();
      lastOptions=runOptions;
      if(!options.single)listOptions=lastOptions;
      else if(Array.isArray(listOptions.checks)&&selected.checks.some(id=>!listOptions.checks.includes(id))){
        listOptions={...listOptions,checks:[...new Set([...listOptions.checks,...selected.checks])]};
      }
      if(options.single)for(const k of ['tests','odometry'])if(runOptions[k]?.length)listOptions={...listOptions,[k]:[...new Set([...(listOptions[k]||[]),...runOptions[k]])]};
      if(!options.single)testStates={};for(const t of tests)delete testStates[t];
      if(imuOnly&&!manual&&H().saveProgress){
        checkpoint={options:listOptions,rows:{...checkpoint?.rows}};
        const reset=Object.keys(FOR_PHASE).filter(id=>!options.single&&selected.checks.includes(FOR_PHASE[id]));
        reset.push('results',...tests.map(id=>'test:'+id));
        if(ids.some(passiveSensor))reset.push('devices');
        if(autoOdo)reset.push('odometry');
        checkpoint.at=new Date().toISOString();
        for(const id of reset)checkpoint.rows[id]={state:'todo',updatedAt:checkpoint.at,run:{}};
        void H().saveProgress(checkpoint,startTarget,reset);
      }
      const source=demo?'simulation':'control-hub';
      running={stop(){stopped=true;run?.stop();pulseRun?.stop();testStop?.();}};
      let connectionStop='';
      const offEnd=!demo?H().debug?.onEnd?.(event=>{
        connectionStop=event?.ended==='lost'?'The connection to the robot dropped. Reconnect in Drive, then open Setup → Debug and check that live readings update.':
          'Torque Debug ended on the robot. Restart it in Setup → Debug and wait for live readings.';
        stopNow();
      }):null;
      const watchPrompt=setInterval(()=>{
        if(!paused)return;
        if(paused.inline)connectionStop=H().checkReadiness?.()?.motion||connectionStop;
        if(connectionStop||!current())stopNow();
      },150);
      paint();if(imuOnly)H().runView?.({start:true,single:!!options.single});
      async function setupPause(text,fields=''){
        closeInput();
        if(!current())return null;
        ownedMotion=true;
        if(await link.send('X')===false){connectionStop='Torque Debug did not acknowledge Stop. Check the connection before starting again.';return null;}
        if(!current())return null;
        return new Promise(resolve=>{
          paused={inline:true,text,fields,resolve};paint();
          const button=box.querySelector('[data-fca="continue"]');
          button?.scrollIntoView({block:'center'});box.querySelector('[data-fca="stop"]')?.focus({preventScroll:true});
        });
      }
      let out,optionalResult;
      try{
        const passive=ids.filter(passiveSensor),marked=ids.filter(id=>!passiveSensor(id));
        const debug={...H().debug,listen,send:link.send,values:link.values,running:link.running,latest:()=>H().debug?.latest?.()||{}};
        const sensorContext={demo,ch,debug,clock,link,listen,source,project:H().project?.(),current,ask:askingOdometry,say:saying,stop:stopNow};
        const phaseIssues={},phaseStates={};
        const deviceProblems=[];
        out=run?await run.go():{ok:true,general:true,partial:true,checks:[],checkResults:{}};
        closeInput();
        // Losing readings while a finished check is being saved stops the run at the boundary.
        const interruptedPhase=()=>{
          const state=HISTORY().states[out?.checkResults?.[FOR_PHASE[phaseNow]]]||testStates[phaseNow.slice(5)];
          return ['done','skipped','incomplete'].includes(state)?'results':phaseNow||'results';
        };
        if(!out.ok&&phaseNow){
          const failure=Object.keys(FOR_PHASE).find(id=>['failed','stopped'].includes(out.checkResults?.[FOR_PHASE[id]]))||interruptedPhase();
          const fixes=new Set((out.faults||[]).map(f=>f.check).filter(f=>f&&!out.text?.includes(f)));
          phaseIssues[failure]=[out.lastAction,out.text,...fixes].filter(Boolean).join(' ');
          phaseStates[failure]=out.needsObserver?'blocked':out.stopped?'stopped':'failed';
        }
        const independentOnly=!out.ok&&out.recoverable===true&&current();
        if(independentOnly)result=Object.assign(out,{phaseIssues,phaseStates});
        if(passive.length&&(out.ok||independentOnly)&&current()){
          let sensorStop;
          enterPhase('devices');H().runView?.({phase:'devices',label:'Installed sensor readings'});paint();
          for(const id of passive){
            const device=H().diagnostics?.()?.devices.find(d=>d.id===id);
            if(device?.blocked){
              deviceProblems.push(device.deviceTitle+' · '+device.blocked);
              continue;
            }
            const reading=await H().runOdometry({...sensorContext,ids:[id],base:null});
            if(!current()||!reading?.ok&&!reading?.recoverable){
              sensorStop=reading?.text||'Sensor checks stopped.';
              break;
            }
            if(reading.ok)optionalResult={...reading,checks:[...(optionalResult?.checks||[]),...(reading.checks||[])]};
            else deviceProblems.push(reading.text);
            for(const check of reading.checks||[])if(check.grade==='mismatch')deviceProblems.push(check.detail);
            await saveRow('devices','incomplete',{odometry:optionalResult},deviceProblems.join(' '));
            if(!current()){sensorStop='Sensor checks stopped. Completed readings were kept.';break;}
          }
          if(sensorStop){
            out={...out,ok:false,stopped:true,text:[out.text,sensorStop].filter(Boolean).join(' ')};
            phaseIssues.devices=sensorStop;phaseStates.devices='stopped';
          }else if(deviceProblems.length){
            phaseIssues.devices=deviceProblems.join(' ');
            phaseStates.devices='failed';
          }else if(demo){
            phaseStates.devices='skipped';phaseIssues.devices='Simulation previews installed sensors without reading physical hardware.';
          }else phasesDone.push('devices');
          await saveRow('devices',phaseStates.devices||'done',{odometry:optionalResult},phaseIssues.devices);
        }
        if(optionalResult?.ok)out.odometry=optionalResult;
        if(autoOdo&&out.ok&&current()){
          enterPhase('odometry');H().runView?.({phase:'odometry',label:localizerLabel()});
          const reading=tracker?.result(out.imuFlipped);
          if(reading?.candidate){
            const prior=H().savedChassis?.()?.byGeneral?.evidence?.wheels,fresh=wheelEvidence(out);
            if(!SLOTS.every(({key})=>fresh?.[key]?.name&&fresh[key].name===prior?.[key]?.name&&
                fresh[key].driveSign===prior[key].driveSign))reading.candidate=null;
          }
          if(demo){
            phaseStates.odometry='skipped';
            phaseIssues.odometry='Connect the robot to measure its position sensor. Simulation cannot verify wiring.';
          }else if(!reading?.ok){
            phaseStates.odometry='failed';
            phaseIssues.odometry=reading?.text||'Odometry readings were unavailable. Check the sensor in Setup → Debug.';
          }else{
            phasesDone.push('odometry');
            optionalResult=out.odometry={...reading,checks:[...(optionalResult?.checks||[]),...reading.checks]};
            if(!automaticOnly&&reading.candidate&&current()){
              const answer=await askingOdometry({text:reading.candidate.text,
                choices:[['apply','Apply measured settings'],['keep','Keep readings only']]});
              if(answer===null)stopNow();
              out.applyOdometry=answer==='apply';
            }
          }
          await saveRow('odometry',phaseStates.odometry||'done',{odometry:reading},phaseIssues.odometry);
        }
        if(!autoOdo&&(out.ok||independentOnly)&&!out.stopped&&marked.length&&current()){
          enterPhase('odometry');H().runView?.({phase:'odometry'});
          const phases=box.querySelector('[data-fca-phases]');if(phases)phases.outerHTML=phaseList();
          saying('Checking odometry against the floor marks.');
          const pulse=independentOnly?undefined:odometryPulse(out);
          const reference=source==='control-hub'&&pulse?H().verifiedDriveReference?.():null;
          const poweredReference=odometryPulsePlan(reference,wheelEvidence(out),wheelEvidence(null));
          const passiveReadings=optionalResult?.checks||[];
          optionalResult=await H().runOdometry({...sensorContext,ids:marked,base:run?out:null,pulse,poweredReference});
          if(optionalResult?.ok&&passiveReadings.length)optionalResult={...optionalResult,checks:[...passiveReadings,...optionalResult.checks]};
          await saveRow('odometry',optionalResult?.ok?'done':stopped?'stopped':'failed',{odometry:optionalResult},optionalResult?.text);
          if(!optionalResult?.ok){
            const issue=optionalResult?.text||'The selected sensor checks did not finish.';
            phaseIssues.odometry=issue;
            phaseStates.odometry=stopped?'stopped':'failed';
            out={...out,ok:false,text:[out.text,issue].filter(Boolean).join(' '),odometry:optionalResult};
          }
          else {
            out.odometry=optionalResult;
            if(out.ok&&optionalResult.candidate?.text&&current()&&!demo){
              const answer=await askingOdometry({text:optionalResult.candidate.text,
                choices:[['apply','Apply measured settings'],['keep','Keep readings only']]});
              if(answer===null)stopNow();
              out.applyOdometry=answer==='apply';
            }
          }
        }
        if(out.ok&&!current())out={...out,ok:false,stopped:true,text:'Calibration stopped. The previous settings were kept.'};
        if(stopped&&!out.ok)out.stopped=true;
        if(!sameTarget())return {...out,ok:false,stopped:true,text:'The selected robot changed. The previous settings were kept.'};
        out.sim=!!demo;
        if(out.ok&&imuOnly&&out.roles)out=out.general?generalFound(out,ch):imuFound(out,ch);
        if(out.ok){
          const was={roles:ch.guess,reversed:ch.reversed};
          out.summary=out.partial?selectedSummary(out):summary(out,was);
          if(out.odometry&&!out.partial)out.summary.lines.push(...odometryLines(out.odometry));
          undoToken=null;
          if(!out.partial||optionalResult){
            undoToken=before??H().records?.snapshot?.()??null;
            try{
              if(optionalResult&&H().commitOdometry(optionalResult,out.applyOdometry===true)===false){
                if(manual)throw Error('the sensor configuration changed');
                const id=autoOdo?'odometry':'devices';
                phaseStates[id]='failed';
                phaseIssues[id]='The sensor configuration changed. Check Setup → Configure and rerun this step.';
              }
              if(!out.partial){
                if(imuOnly&&!current())throw Error('the robot or setup changed');
                H().records?.write?.({...out,wheels:out.summary.wheels,imuName:ch.imu,imuKind:ch.imuKind});
                // This synchronous write can update the wheel assignments on the same project and link.
                driveKey=H().hardware?.();expectedTarget=H().reusableCheckTarget?.();
              }
            }catch(e){
              try{H().records?.restore?.(undoToken);}catch{}undoToken=null;
              out={...out,ok:false,text:`Torque could not save the checks (${e?.message||e}). The previous settings were kept.`};
            }
          }
        }
        // Continue under the original lease. Floor tests share one clearance confirmation.
        if((out.ok||independentOnly&&!phaseIssues.odometry)&&!out.stopped&&tests.length&&current()){
          out.tests=[];
          let blockDrive=independentOnly||out.checkResults?.turn==='incomplete',floorReady=false,inputs={};
          for(const id of tests){
            if(!current())break;
            const phase='test:'+id,stand=id==='motor-encoder',moves=id!=='imu-still';
            const plan=H().diagnostics?.();
            const unsafe=H().checkReadiness?.()?.motion;
            if(unsafe&&!independentOnly){connectionStop=unsafe;stopNow();break;}
            const already=id==='relative-turn'&&out.turn?.relative;
            const blocked=!already&&moves&&blockDrive?'Fix the chassis fault and run the failed check again first.':
              demo?'This check needs a live Control Hub.':!already&&plan?.blocked[id]||
                (id==='odometry-line'&&phaseStates.odometry==='failed'?'Resolve the position sensor fault before measuring a straight line.':'');
            let r;
            if(blocked){
              r={outcome:blockDrive&&moves?'blocked':'skipped',problem:blocked,lines:[blocked]};
            }else if(already){
              // Turn tuning itself sent the 45° pair. Keep its readings without sending the same command twice.
              const passed=already.turns.length===2&&already.turns.every(t=>t.settled);
              r={outcome:passed?'completed':'missed',readings:already,lines:HW().resultLines(id,already),
                problem:passed?'':'Both target turns must settle.',blocksDrive:!passed};
            }else{
              enterPhase(phase);H().runView?.({phase,label:testTitle(id)});saying(testTitle(id)+'.');paint();
              if(moves&&plan&&(stand||!floorReady)){
                const angle=!automaticOnly&&!options.all&&tests.includes('relative-turn')&&!out.turn?.relative&&!plan.blocked['relative-turn'];
                const goal=!automaticOnly&&!options.all&&tests.includes('odometry-line')&&!plan.blocked['odometry-line'];
                const fields=stand?'':(angle?'<label>Turn each way (degrees)<input type="number" name="angle" required min="20" max="90" value="45"></label>':'')+
                  (goal?`<label>Forward goal (inches)<input type="number" name="goal" required min="${plan.min}" max="${plan.max}" step="any" value="${Math.round((plan.min+plan.max)*5)/10}"></label>`:'');
                const answer=await setupPause(stand?'Place the robot on a stable stand with all four wheels off the floor. Keep clear. Each motor will turn in both directions.':
                  'Center the robot on the floor with 3 ft clear on every side. Keep everyone clear and stay beside Stop during the driving checks.',fields);
                if(!answer||answer==='stop'||!current()){stopNow();break;}
                inputs=answer;floorReady=true;
              }
              if(!current())break;
              ownedMotion=ownedMotion||moves;
              r=await H().runHardwareTest(id,{...inputs,say:saying,stopped:()=>stopped,visible:current,
                setStop:fn=>{testStop=fn;}})||{outcome:'skipped',lines:['Connect a Control Hub to run this check.']};
              testStop=null;
            }
            if(!sameTarget())return {ok:false,stopped:true,text:'The selected robot changed. Chassis tuning stopped.'};
            const state=({completed:'done',missed:'incomplete',aborted:'stopped',skipped:'skipped',blocked:'blocked'})[r.outcome]||'failed';
            testStates[id]=state;
            const reason=state==='done'?'':r.problem||r.lines.at(-1)||'Repeat this check.';
            if(reason)phaseIssues[phase]=reason;
            out.tests.push({id,outcome:r.outcome,lines:r.lines,...(r.readings?{readings:r.readings}:{}),...(reason?{problem:reason}:{})});
            if(await saveRow(phase,state,{tests:out.tests},reason)===false){
              connectionStop='Torque could not save this reading. Check disk space and the robot file.';stopNow();break;
            }
            if(!already&&!options.all)out.summary?.lines.push(...r.lines.map(line=>({text:testTitle(id)+' · '+line})));
            if(r.blocksDrive||state==='failed'||state==='incomplete')blockDrive=true;
            if(state==='stopped'){stopped=true;break;}
          }
          if(!current())out={...out,ok:false,stopped:true,text:[out.text,out.tests.at(-1)?.problem,'Chassis tuning stopped. Completed readings were kept.'].filter(Boolean).join(' ')};
          else if(out.ok){
            phaseNow='results';
            if(options.all&&out.summary){
              const passed=out.tests.filter(t=>t.outcome==='completed').length,skipped=out.tests.filter(t=>t.outcome==='skipped').length;
              out.summary.lines.push({text:`Additional readings · ${passed} passed, ${skipped} skipped. Select a check for its readings.`});
            }
            const failed=out.tests.find(t=>['failed','missed','blocked'].includes(t.outcome));
            if(failed)out={...out,ok:false,text:testTitle(failed.id)+' · '+failed.problem};
          }
        }
        if(imuOnly&&options.all&&out.ok&&Object.values(out.checkResults||{}).includes('incomplete'))
          out={...out,ok:false,text:'Some checks need another reading. Review the marked rows before using the results.'};
        if(connectionStop){
          const phase=interruptedPhase();
          phaseIssues[phase]=connectionStop;
          phaseStates[phase]='stopped';
          out={...out,ok:false,stopped:true,text:connectionStop};
        }
        if(out.ok&&[phaseStates.devices,phaseStates.odometry].includes('failed')){
          out={...out,ok:false,text:[phaseIssues.devices,phaseIssues.odometry,'Other completed checks were kept.'].filter(Boolean).join(' ')};
        }
        if(Object.keys(phaseIssues).length){
          out.phaseIssues=phaseIssues;
          out.phaseStates=phaseStates;
        }
        if(imuOnly&&sameTarget()&&!module)H().saveResult?.('general',{outcome:out.ok?'completed':out.stopped?'stopped':'failed',
          summary:out.text||(out.partial?'Selected checks completed.':'Chassis tuning completed.'),hardware:ch.hardware,controller:'Torque Debug',
          checks:out.checks,checkResults:out.checkResults,phaseIssues:out.phaseIssues,phaseStates:out.phaseStates,evidence:out.evidence,motors:out.motors,turn:out.turn,motion:out.motion,odometry:out.odometry,
          ...(out.tests?{tests:out.tests}:{}),session:startTarget},source);
        closeInput();result=out;
        if(!out.ok&&!out.stopped&&out.faults?.length)promptDebug(out.faults);
        return out;
      }catch(e){
        if(!sameTarget())return {ok:false,stopped:true,text:'The selected robot changed. Calibration stopped.'};
        result={ok:false,stopped,text:`Calibration stopped: ${e?.message||e}. The previous settings were kept.`,checks:selected.checks};
        if(imuOnly&&sameTarget()&&!module)H().saveResult?.('general',{outcome:stopped?'stopped':'failed',summary:result.text,checks:selected.checks,session:startTarget},source);
        return result;
      }finally{
        clearInterval(watchPrompt);offEnd?.();
        if(ownedMotion)try{await link.send('X');}catch{/* The hub watchdog handles a lost link. */}
        closeInput();release?.();running=null;paused=null;clearInterval(simTimer);if(imuOnly)H().runView?.({end:true,ok:!!result?.ok});
        if(imuOnly&&!manual&&sameTarget()&&result&&checkpoint&&H().saveProgress){
          checkpoint.at=new Date().toISOString();
          for(const row of phaseRows()){
            const measured=entered.has(row.id)||row.id==='results'||result.phaseStates?.[row.id]||
              (row.id.startsWith('test:')&&result.tests?.some(t=>'test:'+t.id===row.id));
            if(row.state==='todo'||!options.all&&(row.derivedBlock||!measured))continue;
            const readings=HISTORY().readings(row.id,result);
            const recorded=checkpoint.rows[row.id]?.run||{};
            // Use the encoder roles and observations from the motor check itself. Later pod trials can change those readings.
            if(row.id==='wheels'&&recorded.evidence?.encoders)readings.evidence={...readings.evidence,encoders:recorded.evidence.encoders};
            if(recorded.evidence?.heading)readings.evidence={...readings.evidence,heading:{...readings.evidence?.heading,...recorded.evidence.heading}};
            const measuredAt=checkpoint.rows[row.id]?.measuredAt||(Object.keys(readings).length?checkpoint.at:null);
            checkpoint.rows[row.id]={updatedAt:checkpoint.at,state:row.state,issue:row.issue,hint:row.hint,run:{...recorded,...readings},...(measuredAt?{measuredAt}:{})};
          }
          await H().saveProgress(checkpoint,startTarget,options.all?phaseRows().map(row=>row.id):[...entered,'results']);
        }
        if(!sameTarget()){syncTarget();if(sim?.owner===pane)sim=null;if(shown&&choice().kind==='sim')ensureSim();}
        paint();
      }}
    // General chassis tuning's answer in the shape the camera's has, so summary, keepFound, the records and Undo take it: the
    // motors on the wheels the slide found, each one's way round, the IMU's left turn on the axis that turned (its sign from
    // Setup's facing on Setup's own axis, adjusted for a reversal). Each translation keeps the source that verified it.
    function generalFound(r,ch){const up=ch.up||{axis:'Z',sign:1},pin=ch.imuKind==='pinpoint',axis=pin?'heading':r.axis||up.axis||'Z',sign=(axis===up.axis?up.sign===-1?-1:1:1)*(r.imuFlipped?-1:1),turned=r.evidence?.heading?.turns?.counterClockwise?.[0]||0;
      const evidence=r.turn?.relative?{...r.evidence,heading:{...r.evidence.heading,relative:r.turn.relative}}:r.evidence;
      const translation=evidence?.translation,sources=translation?.sources,usesLeft=!!sources?.left||translation?.left==='confirmed';
      return {...r,evidence,mode:'imu',by:'General chassis tuning',upFrom:up.from||'setup',assign:{roles:{...r.roles},signs:{...r.signs}},moves:{forward:true,[usesLeft?'left':'right']:true,...(sources?.forward==='accelerometer'?{back:true}:{}),...((sources?.left||sources?.right)==='accelerometer'?{left:true,right:true}:{})},
        imu:{ok:true,sign,inRange:false},imuAxis:axis,imuKind:ch.imuKind||'hub',imuTurn:{cam:turned},headingForExport:ch.headingForExport};}
    // IMU only's answer in the shape the camera's has, so summary, keepFound, the records and Undo take it as they are:
    // the names' wheels kept, each motor's way round from forward, the IMU's way round on a left turn (its facing's sign,
    // turned over when the robot drove backward on the first forward), Drive forward and backward checked by the person.
    function imuFound(r,ch){const up=ch.up||{axis:'Z',sign:1},sign=(up.sign===-1?-1:1)*(r.imuFlipped?-1:1),turned=Math.abs((r.log||[]).find(x=>x.pattern===IMU().keyOf(r.R.map(v=>-v)))?.dYaw||0);
      return {...r,mode:'imu',by:'IMU',upFrom:up.from||'setup',assign:{roles:{...ch.guess},signs:{...r.signs}},moves:r.front?{forward:true,back:true}:{},
        imu:{ok:true,sign,inRange:false},imuAxis:ch.imuKind==='pinpoint'?'heading':up.axis||'Z',imuKind:ch.imuKind||'hub',imuTurn:{cam:turned}};}
    function closeInput(){
      const dialog=inputDialog;inputDialog=null;
      if(dialog){dialog.close();dialog.remove();}
    }
    function stopNow(){if(clearanceDialog?.open)clearanceDialog.close('cancel');running?.stop();if(paused){const p=paused;paused=null;p.resolve('stop');}closeInput();}
    box.addEventListener('click',e=>{
      const next=e.target.closest('[data-fca-procedure]');if(next&&!running&&H().tuningPlan?.().steps.some(s=>s.id===next.dataset.fcaProcedure))return H().openProcedure?.(next.dataset.fcaProcedure);
      const again=e.target.closest('[data-fca-rerun]');if(again){if(!running)rerun(again.dataset.fcaRerun);return;}
      const look=e.target.closest('[data-fca-detail]');if(look){picked=picked===look.dataset.fcaDetail?'':look.dataset.fcaDetail;paint();return;}
      if(e.target.closest('[data-fca-detail-close]')){picked='';paint();return;}
      const b=e.target.closest('[data-fca]');if(!b)return;syncTarget();const a=b.dataset.fca;
      if(a==='resume'&&H().tunerActive?.()){H().resumeTorque?.();return refresh();}
      if(a==='stop')return stopNow();
      if(a==='continue'&&paused?.inline){
        const inputs=box.querySelectorAll('[data-fca-setup] input');
        for(const input of inputs)if(!input.reportValidity())return;
        const pending=paused;paused=null;
        pending.resolve(Object.fromEntries([...inputs].map(i=>[i.name,i.valueAsNumber])));
        paint();return;
      }
      if(a==='debug')return promptDebug(result?.faults);
      if(a==='start'){
        if(mode()!=='imu')return void start();
        return void start({...fullPlan(),all:true});
      }
      if(a==='wheel-names'||a==='wheel-print')return void wheelAct(a);
      if(a==='undo'&&undoToken!==null){H().records?.restore?.(undoToken);undoToken=null;undone=true;result=null;picked='';paint();}});
    const away=()=>{if(document.visibilityState==='hidden')stopNow();};
    if(typeof document==='object')document.addEventListener('visibilitychange',away);
    function refresh(){syncTarget();if(!running)paint();}
    pane={refresh};panes.add(pane);
    // The simulated robot waits in the middle of the field, facing the way the camera saw it, while the pane shows; the
    // simulated camera draws it there (ui/simulation.js fieldPlan reads simPose). Its mistakes are made once
    // (setSimFaults makes them again), against what Calibrate keeps when it is first made.
    function ensureSim(){const ch=H().chassis?.(mode());if(!ch||ch.names.filter(Boolean).length!==4)return false;
      if(!sim)sim={truth:simTruth(ch.guess,ch.reversed,simFaults)};
      if(!sim.robot||sim.owner!==pane){const seen=field.pose?.(),half=(field.fieldSize||144)/2;
        sim.owner=pane;sim.startedAt=nowS();
        sim.robot=createSimRobot({start:{x:half,y:half,heading:finite(seen?.heading)?seen.heading:90},wheels:wheelsOf(H().wheels?.()),truth:sim.truth,rollFree:true,imu:{sign:simFaults.imuSign,reads:simFaults.imuReads,drift:simFaults.imuDrift,noise:simFaults.imuNoise,mount:ch.accelMount},friction:sim.truth.friction,imuName:ch.imu||'imu',half:H().robotHalf?.()||9,size:field.fieldSize||144});}
      return true;}
    // Torque Debug is asked for while the pane shows with a real robot, so its live readings are up by the time Start is pressed.
    // While it waits, the pane is drawn again when what stops Start changes (the robot seen, Torque Debug up).
    let watch=0,watched='';const rewatch=()=>{syncTarget();if(running)return;
      const imu=mode()==='imu',ready=imu&&H().checkReadiness?.(),plan=imu?H().tuningPlan?.():null;
      const sensors=imu&&!manual&&H().diagnostics?.();
      const k=JSON.stringify([target(),checks(),choice(),ready?.hub,ready?.motion,plan,sensors?.localizer,sensors?.devices?.map(d=>[d.id,d.blocked]),!!H().tunerActive?.()]);if(k!==watched){watched=k;paint();}};
    function shownFn(on){syncTarget();shown=!!on;clearInterval(watch);watch=0;offPose?.();offPose=null;if(!shown){stopNow();needDebug(false);if(!running&&sim?.owner===pane)sim.robot=null;return;}
      watch=setInterval(rewatch,500);gaps=[];lastRead=null;
      offPose=field.onPose?.(p=>{if(!finite(p?.t))return;if(lastRead!==null&&p.t>lastRead){gaps.push(p.t-lastRead);if(gaps.length>20)gaps.shift();}lastRead=p.t;})||null;
      const k=choice().kind;if(k==='robot')needDebug(true);if(k==='sim')ensureSim();paint();}
    function reloadProgress(){if(running)return;syncTarget();loadProgress();paint();}
    return {shown:shownFn,refresh,reloadProgress,start,stop:stopNow,state:()=>({running:!!running,paused:!!paused,result,said})};}

  // What Calibrate keeps now, as Undo would keep it (for tests: the records Electronics reads).
  const records=()=>host?.records?.snapshot?.()||null;
  const chassisNow=mode=>host?.chassis?.(mode)||null;
  return {create,host:useHost,simPose,simFaults:setSimFaults,records,chassisNow,
    // the parts, for tests
    LIMITS,SLOTS,MOVES,wheelsOf,twistOf,slotPowers,rawPowers,predict,fitAssignment,moveMatches,relative,imuResult,imuAgree,unwrapped,
    clampPower,tagLost,wallDistance,nearWall,tooFar,overTime,stalled,stopReason,linkChoice,startProblems,createRun,tuneOnHub,summary,createSimRobot,simTruth,
    rotateDelta,turnedTag,keepFound,renameFound,recordsOf,recordsBack,odometryPulsePlan,accelerationReader};
});
