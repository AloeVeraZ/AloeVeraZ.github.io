'use strict';
// Calibrate → Mechanisms starts with the chassis (a swerve's is Calibrate → Robot → Manual tuning → Chassis tuning instead,
// one step at a time, beside the automatic run in ui/swerve-chassis-run.js): the drivetrain Simulate describes, checked on the real robot. Electronics
// already checks what is plugged in where and which way each encoder counts, so nothing here repeats it. The checks are
// the drivetrain's own:
//   a swerve: Point the wheels straight (each module's absolute encoder reading with its wheel straight ahead is its
//     zero), then each pod by itself: Torque turns it a quarter turn left, then right, and spins its wheel, and the student
//     says whether it went that way. A pod that went the other way has its sense, or its motor, turned round;
//   any other drivetrain: Wheels roll forward, each drive motor spun and reversed if it rolled backwards;
//   then, only on a robot that measures where it is (not heading alone): How far it rolls (the encoder ticks in an inch of
//     floor) and Where it is on the field (a live map from a zero the student sets).
// What they measure is written out as a class of constants for the team's own robot code (codeOf).
// Kept in project.calibration.chassis: {steer:{at, zero:{name: volts}}, pods:{key:{left, right, drive, sense, enc}},
// roll:{at, ticksPerIn, rows}, zero?, spots:[{real:{x,y}, read:{x,y,h}}], placed}.
// Frame (Road Runner, Pedro, Deck): x forward, y left, inches; heading degrees counterclockwise.
(function(root){
  const MM=25.4,wrap=d=>((d+180)%360+360)%360-180,rad=d=>d*Math.PI/180;
  const DRIVE_KEYS=['frontLeft','frontRight','backLeft','backRight','left','right'];
  // What the drivetrain runs on, by its kind: the keys of robot.devices it uses.
  const DRIVE_OF={tank2:['left','right'],tank:['frontLeft','backLeft','frontRight','backRight'],kiwi:['frontLeft','frontRight','backLeft'],kiwiSwerve:['front','backLeft','backRight']};
  // Setup's slots for the drivetrain (DeckHardware.DRIVE_SLOTS, what Setup names and the exports use), steering left out:
  // a kiwi's front, back left and back right, a differential swerve's two motors a module. DRIVE_OF only without it.
  const HW=()=>globalThis.DeckHardware||(typeof require==='function'?require('./sim-hardware.js'):null);
  const driveKeys=type=>{const s=HW()?.DRIVE_SLOTS?.[type];return s?s.map(x=>x[0]).filter(k=>!/^steer/.test(k)):DRIVE_OF[type]||['frontLeft','frontRight','backLeft','backRight'];};
  // Which way is left for the heading the robot turns by. Calibrate keeps it in one place, Electronics' left turn
  // (project.calibration.electronics.left, ui/sim-links.js). A robot tuned before there was one had it from IMU tuning:
  // robot.odometry.imu.reversed for the Control Hub's IMU, turnTune.backwards for a Pinpoint. That is read as the same
  // record (from: 'tuning'), with Setup's facing of the hub as it is now, and the chassis page writes it in once (leftSync).
  // A hub's record made with another facing in Setup comes back marked stale (DeckLinks.leftOf): nothing is worked out from it.
  const LK=()=>globalThis.DeckLinks||(typeof require==='function'?require('./sim-links.js'):null);
  function leftFor(project,C,kind,name){const cal=project.calibration||{},mount=C?.hubMounting?.(project.robot||{})||{hubLogo:'up',hubUsb:'forward'},got=LK()?.leftOf(cal,name,kind==='hub'?mount:null);if(got)return got;
    const prof=turnProfiles(cal.chassis),tuned=!!(prof.standard?.at||prof.aggressive?.at),at=prof.standard?.at||prof.aggressive?.at||'';
    if(kind==='pinpoint')return tuned?{name,kind,axis:'heading',sign:prof.backwards?-1:1,from:'tuning',at}:null;
    // Setup's reversed alone, never tuned, is not something a tuning found: no record.
    const rev=project.robot?.odometry?.imu?.reversed===true;if(!tuned)return null;
    const up=LK().setupUp(mount),d=(cal.hub?.readout||[]).find(x=>x?.name===name);
    return {name,kind,axis:up.axis,sign:(rev?-1:1)*up.sign,where:LK().hubWords(d),mount:LK().mountOf(mount),from:'tuning',at};}
  // Everything the chassis needs, from the setup: names as the robot's configuration calls them.
  // project: the setup; C: DeckSimConfig; cpr: drive encoder counts a motor turn.
  function chassisOf(project,C,{cpr=537.7,motorNames={}}={}){
    const r=project.robot||{},dev=k=>r.devices?.[k]?.name||k,type=r.drivetrain||'mecanum',drive=C?.drives?.[type]||{name:type},loc=project.sensors?.localization||'encoders',odo=C?.centredOdometry?C.centredOdometry(r):C?.odometryOf?C.odometryOf(r):{pods:{},pinpoint:{},otos:{},imu:{scale:1}};
    // The pods' places are from the point the robot turns about (DeckSimConfig.turnCentre): a turn rolls each pod by its distance from it.
    // A motor with no direction set yet turns as the exports and the simulated hub turn it: a mecanum or tank robot's left
    // side reversed (ui/sim-ftc.js), anything else forward.
    const sided=type==='mecanum'||type==='tank'||type==='tank2',motors=driveKeys(type).map(k=>({key:k,name:motorNames[k]??dev(k),reversed:typeof r.devices?.[k]?.reversed==='boolean'?r.devices[k].reversed:sided&&/left/i.test(k)}));
    const pods=({odometry:['par','perp'],odometry3:['par_left','par_right','perp']}[loc]||[]).map(k=>({key:k,name:dev(k),...odo.pods[k]}));
    const wheelIn=(r.wheelDiameterMm||104)/MM,alone=!!C?.pinpointAlone?.(r,loc,project.controller);
    // The left turn of the sensor the robot turns by, and what it makes of each heading: imuSign the Control Hub IMU's yaw as
    // the code reads it (told Setup's mounting), imuLive its yaw in the live readings (as the hub lies), pinSign a Pinpoint's.
    // A turn that is out of date (imuStale), or about an axis Setup does not have up (imuFacing), sets neither: the heading
    // then goes by Setup's robot.odometry.imu.reversed, as it did before.
    const L=LK(),mount=C?.hubMounting?.(r)||{hubLogo:'up',hubUsb:'forward'},byHub=['encoders','gyro','odometry','odometry3'].includes(loc)&&!alone,byPin=loc==='fused'||alone;
    const imuLeft=byHub?leftFor(project,C,'hub',dev('imu')):null,pinLeft=byPin?leftFor(project,C,'pinpoint',dev('pinpoint')):null,hs=imuLeft?L.headingSign(imuLeft,mount):null;
    const left={...(imuLeft?{imuLeft,...(hs===1||hs===-1?{imuSign:hs}:{}),...(L.liveSign(imuLeft,mount)!==null?{imuLive:L.liveSign(imuLeft,mount)}:{}),...(hs===0?{imuFacing:true}:{}),...(imuLeft.stale?{imuStale:true}:{})}:{}),...(pinLeft?{pinLeft}:{}),pinSign:pinLeft?.sign===-1?-1:1};
    return {type,name:drive.name,holonomic:!!drive.holonomic,swerve:drive.engine==='swerve',loc,locName:C?.sensors?.[loc]?.name||loc,motors,pods,imu:dev('imu'),pinpoint:dev('pinpoint'),otos:dev('otos'),odo,
      // A Pinpoint alone (no pods) is the IMU: the heading is its own, the way round its left turn found it (pinpointSign), and the
      // distance comes from the drive encoders, or from time.
      ...(alone?{pinpointImu:true,pinpointSign:left.pinSign}:{}),...left,mount,
      nominalTicksPerIn:cpr/(Math.PI*wheelIn),driveTicksPerIn:project.calibration?.chassis?.roll?.ticksPerIn||cpr/(Math.PI*wheelIn),podTicksPerIn:2000/(Math.PI*32/MM)};}
  // The robot's devices the chassis names that Electronics does not see on the robot.
  function missing(ch,devs){const has=n=>devs.actuators.some(a=>a.name===n)||devs.sensors.some(s=>s.name===n);const out=ch.motors.filter(m=>!has(m.name)).map(m=>m.name);
    if((ch.loc==='fused'||ch.pinpointImu)&&!has(ch.pinpoint))out.push(ch.pinpoint);if(ch.loc==='optical'&&!has(ch.otos))out.push(ch.otos);for(const p of ch.pods)if(!has(p.name))out.push(p.name);
    if(['odometry','odometry3','encoders','gyro'].includes(ch.loc)&&!has(ch.imu))out.push(ch.imu);return [...new Set(out)];}
  // The chassis as one unit: every wheel driven at once, four ways, with what each wheel should be seen to do. Each motor
  // by itself (which way it turns) is Electronics' check; this is whether they work together. A chassis that cannot slide
  // sideways turns left and right instead; a swerve points every wheel the way it goes.
  //   -> [{id, label, deg (a swerve's wheel angle, left +), wheels: [{key, name, power (-1..1, + forward), does}]}]
  function togetherMoves(ch){const T=globalThis.DeckChassisTeleop||(typeof require==='function'?require('./sim-chassis-teleop.js'):null),slide=ch.swerve||ch.holonomic;
    const kind=ch.type==='mecanum'?'mecanum':['tank','tank2'].includes(ch.type)?'tank':ch.type,does=v=>Math.abs(v)<.05?'stays still':v>0?'rolls forward':'rolls backward';
    return [['forward','Drive forward',{forward:1},0,1,'points straight and rolls forward'],['back','Drive backward',{forward:-1},0,-1,'points straight and rolls backward'],
      ['left',slide?'Slide left':'Turn left',slide?{left:1}:{turn:1},90,1,'points to the robot’s left and rolls that way'],['right',slide?'Slide right':'Turn right',slide?{left:-1}:{turn:-1},-90,1,'points to the robot’s right and rolls that way']]
      .map(([id,label,cmd,deg,power,says])=>{const p=ch.swerve?ch.motors.map(()=>power):T.wheelPowers(ch.motors,{forward:0,left:0,turn:0,...cmd},kind);
        return {id,label,...(ch.swerve?{deg}:{}),wheels:ch.motors.map((m,i)=>({key:m.key,name:m.name,power:+p[i].toFixed(3),does:ch.swerve?says:does(p[i])}))};});}
  // The heading the code uses, from the Control Hub's IMU: its yaw, the way round Calibrate found it and by its measured scale.
  // The way round is the left turn's (imuSign); a chassis made without one goes by Setup's robot.odometry.imu.reversed.
  const imuFactor=ch=>(ch.odo?.imu?.scale||1)*(ch.imuSign??(ch.odo?.imu?.reversed?-1:1));
  // The same for the yaw in Torque Debug's live readings, which reads the hub as it lies: the left turn's sign on it where the
  // turn was about the hub's Z, else as the code takes it.
  const liveFactor=ch=>(ch.odo?.imu?.scale||1)*(ch.imuLive??(ch.imuSign??(ch.odo?.imu?.reversed?-1:1)));
  // The left turn of the heading the robot turns by, or null where it has not been turned left yet.
  // A turn that is out of date counts as none.
  const headLeft=ch=>{const l=hubHeading(ch)?ch.imuLeft:pinHeading(ch)?ch.pinLeft:null;return l&&!l.stale?l:null;};
  // Whether swapping the left and right drive motors can change which way the robot turns: every drive motor has one on the
  // other side (a mecanum, a tank). A kiwi's front wheel has none, so a swap there only muddles it.
  const MIRROR={Left:'Right',Right:'Left',left:'right',right:'left'},mirrorKey=k=>k.replace(/Left|Right|left|right/,x=>MIRROR[x]);
  const canSwap=ch=>!ch.swerve&&ch.motors.length>1&&ch.motors.every(m=>mirrorKey(m.key)!==m.key&&ch.motors.some(x=>x.key===mirrorKey(m.key)));
  // Which way is left, kept in its one record: a robot tuned before the left turn has what its tuning found written in, a
  // Pinpoint's old turnTune.backwards goes, and Setup's copy of the Control Hub IMU's way round (robot.odometry.imu.reversed,
  // which Simulate and every export read) is worked out from it. Changes project.calibration; returns {changed, reversed}:
  // reversed is what Setup's copy has to be, or undefined where it is right already (or nothing says).
  function leftSync(project,C){const c=chassisOf(project,C),L=LK(),cal=project.calibration||(project.calibration={});let changed=false;
    for(const l of [c.imuLeft,c.pinLeft])if(l?.from==='tuning'&&!l.stale&&!L.leftOf(cal,l.name)){L.keepLeft(cal,l);changed=true;}
    const prof=cal.chassis?.turnTune;if(prof&&typeof prof==='object'&&'backwards' in prof&&headLeft(c)){delete prof.backwards;changed=true;}
    const want=hubHeading(c)&&(c.imuSign===1||c.imuSign===-1)&&(c.imuSign<0)!==!!c.odo?.imu?.reversed?c.imuSign<0:undefined;
    return {changed,reversed:want};}
  // Whether this chassis takes its heading from the Control Hub's IMU (a Pinpoint, with its pods or alone, or an OTOS turns with its own).
  const hubHeading=ch=>['encoders','gyro','odometry','odometry3'].includes(ch.loc)&&!!ch.imu&&!ch.pinpointImu;
  // Whether its heading comes from a goBILDA Pinpoint's IMU: one with its two pods, or a Pinpoint alone.
  const pinHeading=ch=>ch.loc==='fused'||!!ch.pinpointImu;
  // Whether its turning is tuned on the robot: the heading comes from the Control Hub's IMU or from a Pinpoint.
  const imuTuned=ch=>hubHeading(ch)||pinHeading(ch);
  // A quarter turn to the left by hand, squared against a wall before and after: what the IMU's own yaw read (degrees, as
  // the hub gives it, left positive when it is mounted as Setup says). Near +90 it counts the right way; near -90 it counts
  // backwards and the code takes it the other way round; anything else was not a quarter turn.
  function quarterTurn(measured){const m=Math.abs(measured);if(!Number.isFinite(measured)||m<60||m>120)return {problem:`It read ${Number.isFinite(measured)?measured.toFixed(1):'nothing'}°, which is not a quarter turn. Square it against the wall, press Start, turn it 90° to its left, square it again and press Done.`};
    return {ok:true,measured:+measured.toFixed(1),backwards:measured<0,offDeg:+(m-90).toFixed(1)};}
  // ---- turning on the spot ----
  // How the robot's own code turns to an angle: its top turn power far out, less and less from slowFrom degrees in, braked by
  // its own turning speed (brake: power for each degree a second), never under the least power that still turns it, and
  // done inside `done` degrees. Gentle by default; Tune the turning measures the robot and sets them (rec.turnTune).
  // Not tuned, it is gentle (a quarter power): it should never swing past on any robot. IMU tuning runs on the robot and sets them from what it did.
  const TURN_DEFAULT={top:.25,least:.07,slowFrom:60,brake:.002,done:1.5,lag:.02},TURN_WANTS=[1,1.5,2,3,5],TURN_POWERS=[1,.95,.9,.85,.8,.75,.7,.65,.6,.55,.5];
  // The tuning the robot's code turns by: rec.turnTune = {standard, aggressive: each {top, least, slowFrom, brake, done, rounds, at} as IMU tuning
  // found it on the robot, or null where none of its powers landed; use: which of them the code turns by; backwards, only on a robot tuned before Electronics' left turn: see leftFor}. A record from before
  // the two tunings (one flat profile) counts as the standard one.
  const turnProfiles=rec=>{const t=rec?.turnTune;if(!t||typeof t!=='object')return {};if(t.standard||t.aggressive)return t;return Number.isFinite(t.top)&&t.at?{standard:t}:{};};
  // Whether IMU tuning has given the code something to turn by: its tuning a power stopped within the tolerance every time, and nothing since says it no longer holds (which way is left changed,
  // or it turned right when asked to turn left).
  const imuDone=rec=>{const p=turnProfiles(rec);return !!(p.standard?.at&&Number.isFinite(p.standard.top)&&!p.standard.none&&!p.leftChanged&&!p.turnedRight);};
  function turnOf(rec){const p=turnProfiles(rec),t=(p.use==='aggressive'&&p.aggressive?.at&&Number.isFinite(p.aggressive.top)?p.aggressive:p.standard?.at&&Number.isFinite(p.standard.top)?p.standard:null)||{},pick=(k,lo,hi)=>Number.isFinite(t[k])?Math.min(hi,Math.max(lo,t[k])):TURN_DEFAULT[k];
    return {top:pick('top',.15,1),least:pick('least',.03,.25),slowFrom:pick('slowFrom',20,150),brake:pick('brake',0,.01),done:pick('done',.5,10),lag:pick('lag',.005,.2),readMs:Number.isFinite(t.readMs)?t.readMs:NaN,measured:!!t.at,which:t.at?(t===p.aggressive?'aggressive':'standard'):''};}
  // What was measured into those numbers. least: the least power that turned it each way; rate: degrees a second it reached at
  // `top` power; coast: degrees it rolled on after the power was cut at that speed.
  //   least: a fifth over the harder way. slowFrom: where it has to start slowing to stop in time: what it rolls on, twice over
  //   and a half, and a quarter second's turning for the readings' and the link's delay. brake: enough to take nearly half the
  //   top power off at full speed.
  function turnGains(m){const top=Number.isFinite(m?.top)?m.top:TURN_DEFAULT.top,rate=Math.abs(m?.rate),coast=Math.abs(m?.coast),ls=(m?.least||[]).filter(Number.isFinite);
    if(!ls.length||ls.length<(m?.least||[]).length)return {problem:'It did not turn the way it was asked at up to 30% power. Check All wheels together and the quarter turn first, and that it is on the floor with room to turn.'};
    if(!(rate>20))return {problem:`It only reached ${Number.isFinite(rate)?rate.toFixed(0):'0'}° a second at ${Math.round(top*100)}% power: too slow to measure. Is it on the floor, and are the wheels free?`};
    return {top,least:+Math.min(.2,Math.max(.04,1.2*Math.max(...ls))).toFixed(3),slowFrom:Math.round(Math.min(110,Math.max(30,2.5*coast+.25*rate))),brake:+(.45*top/rate).toFixed(4),done:TURN_DEFAULT.done,rate:+rate.toFixed(1),coast:+coast.toFixed(1)};}
  // What it can say about where it is: x, y and heading, or heading only.
  const measures=ch=>ch.swerve&&ch.loc==='encoders'?'heading':['fused','optical','odometry','odometry3','encoders'].includes(ch.loc)?'position':ch.loc==='gyro'?'heading':'nothing';
  // ---- where it is, from Torque Debug's readings (v: {key: value}) ----
  // tracker(ch).zero(v) sets here as (0, 0) facing 0°; update(v) returns {x, y, h} from there.
  function tracker(ch){
    let z=null,pose={x:0,y:0,h:0},last=null;
    // The heading: a Pinpoint alone's, the way round IMU tuning found it, else the Control Hub IMU's yaw as the code takes it.
    const imuH=v=>{if(ch.pinpointImu){const h=v[`i:${ch.pinpoint}:h`];return Number.isFinite(h)?h*(ch.pinSign||1):NaN;}const y=v[`i:${ch.imu}:yaw`];return Number.isFinite(y)?y*liveFactor(ch):NaN;};
    // An absolute sensor (Pinpoint, OTOS): its own x, y, h, made relative to the zero.
    const absolute=v=>{if(ch.loc==='fused'){const n=ch.pinpoint,x=v[`i:${n}:x`],y=v[`i:${n}:y`];return {x:x/MM,y:y/MM,h:v[`i:${n}:h`]};}const n=ch.otos;return {x:v[`i:${n}:x`],y:v[`i:${n}:y`],h:v[`i:${n}:h`]};};
    // A counting one (pods or drive encoders, with the IMU's heading): how far it went forward and sideways since last time.
    function counts(v){const t=k=>v[`m:${k}:pos`];
      if(ch.loc==='odometry'||ch.loc==='odometry3'){const val=p=>t(p.name)*(p.reversed?-1:1)*(p.scale||1)/ch.podTicksPerIn,par=ch.pods.filter(p=>p.key!=='perp'),perp=ch.pods.find(p=>p.key==='perp');
        return {f:par.reduce((a,p)=>a+val(p),0)/par.length,fy:par.reduce((a,p)=>a+(p.y||0),0)/par.length,s:perp?val(perp):0,sx:perp?.x||0};}
      const m=Object.fromEntries(ch.motors.map(x=>[x.key,t(x.name)*(x.reversed?-1:1)/ch.driveTicksPerIn]));
      if(['tank','tank2'].includes(ch.type)){const l=[m.left??m.frontLeft,m.backLeft].filter(Number.isFinite),r=[m.right??m.frontRight,m.backRight].filter(Number.isFinite);return {f:(l.reduce((a,b)=>a+b,0)/l.length+r.reduce((a,b)=>a+b,0)/r.length)/2,s:0,fy:0,sx:0};}
      return {f:(m.frontLeft+m.frontRight+m.backLeft+m.backRight)/4,s:(-m.frontLeft+m.frontRight+m.backLeft-m.backRight)/4,fy:0,sx:0};}
    function read(v){
      if(ch.loc==='fused'||ch.loc==='optical'){const a=absolute(v);if(![a.x,a.y,a.h].every(Number.isFinite))return null;return {abs:a};}
      const h=imuH(v);if(!Number.isFinite(h))return null;if(measures(ch)!=='position')return {h};const c=counts(v);return Number.isFinite(c.f)&&Number.isFinite(c.s)?{h,c}:null;}
    return {
      zero(v){const r=read(v);if(!r)return false;z=r;last=r;pose={x:0,y:0,h:0};return true;},
      get zeroed(){return !!z;},
      update(v){const r=read(v);if(!r||!z)return null;
        if(r.abs){const dx=r.abs.x-z.abs.x,dy=r.abs.y-z.abs.y,c=Math.cos(rad(-z.abs.h)),s=Math.sin(rad(-z.abs.h));pose={x:dx*c-dy*s,y:dx*s+dy*c,h:wrap(r.abs.h-z.abs.h)};return pose;}
        const h=wrap(r.h-z.h);if(!r.c){pose={x:NaN,y:NaN,h};return pose;}
        // A turn rolls a forward pod left of centre backwards (−y·Δθ) and a strafe pod ahead of centre left (+x·Δθ): taken out, the rest is travel.
        const dth=rad(wrap(h-pose.h)),f=r.c.f-last.c.f+r.c.fy*dth,sw=r.c.s-last.c.s-r.c.sx*dth,mid=rad(pose.h)+dth/2;
        pose={x:pose.x+f*Math.cos(mid)-sw*Math.sin(mid),y:pose.y+f*Math.sin(mid)+sw*Math.cos(mid),h};last=r;return pose;}};}
  // ---- the wheels in the CAD ----
  // Each drive wheel the CAD's moving parts found (joints driven by 'wheel', not odometry pods), given to the drivetrain's
  // wheel or module it points at from the robot's centre: front +x, back -x, left +y, right -y from the slot's key. Several
  // wheels on one side (a six-wheel tank) give their middle. slots: [{key}]; joints: kinematics joints, their origins in the CAD's frame;
  // toRobot: CAD point to robot inches (DeckJointsPanel's), else the origins are taken as robot inches already.
  // Returns {key: {x, y, wheels}}.
  function wheelSlots(slots,joints,{toRobot=null}={}){const dirOf=k=>{const w=k.replace(/B$/,'').replace(/([A-Z])/g,' $1').toLowerCase();const x=/front/.test(w)?1:/back/.test(w)?-1:0,y=/left/.test(w)?1:/right/.test(w)?-1:0,n=Math.hypot(x,y)||1;return [x/n,y/n];};
    const wheels=(joints||[]).filter(j=>j?.drive?.signal==='wheel'&&j.kind!=='odometry-pod'&&!/odometry|dead ?wheel/i.test(j.name||'')&&Array.isArray(j.origin)&&Number.isFinite(j.origin[0])&&Number.isFinite(j.origin[1]));
    const out={},list=slots.filter(s=>!/B$/.test(s.key)).map(s=>({key:s.key,d:dirOf(s.key)}));if(!list.length||!wheels.length)return out;
    for(const w of wheels){const [x,y]=toRobot?toRobot(w.origin):w.origin,n=Math.hypot(x,y)||1;let best=null,score=-Infinity;for(const s of list){const v=(x*s.d[0]+y*s.d[1])/n;if(v>score){score=v;best=s;}}(out[best.key]??={xs:[],ys:[],wheels:[]});out[best.key].xs.push(x);out[best.key].ys.push(y);out[best.key].wheels.push(w.id);}
    for(const [k,v] of Object.entries(out))out[k]={x:+(v.xs.reduce((a,b)=>a+b,0)/v.xs.length).toFixed(3),y:+(v.ys.reduce((a,b)=>a+b,0)/v.ys.length).toFixed(3),wheels:v.wheels};return out;}
  // A spot the robot was driven to and measured with a tape: how far off the reading is.
  const spotError=(real,read)=>Math.hypot(read.x-real.x,read.y-real.y);
  const PASS_IN=1,PUSH_IN=48;
  // Wheels that roll the whole distance of a straight push forward: not omni wheels set at an angle to it.
  const rolls=ch=>measures(ch)==='position'&&ch.loc==='encoders'&&!['kiwi','xdrive'].includes(ch.type);
  // ---- a swerve's pods ----
  // Each drive motor with its steering servo and absolute encoder. steer: [{key:'robot.steerFront', servo, name, volts}].
  const podName=key=>key.replace(/([A-Z])/g,' $1').toLowerCase().replace(/^./,c=>c.toUpperCase());
  const podsOf=(ch,steer)=>ch.motors.map(m=>({key:m.key,label:podName(m.key),motor:m,steer:(steer||[]).find(x=>x.key==='robot.steer'+m.key[0].toUpperCase()+m.key.slice(1))||null}));
  // An absolute encoder reads 0 to span volts over one turn. sense: +1 when the reading rises as the wheel turns left
  // (counterclockwise from above). The reading for a wheel angle, and the angle (-180 to 180) for a reading.
  const steerTarget=(zero,deg,span,sense=1)=>(((zero+sense*deg/360*span)%span)+span)%span;
  const steerAngle=(volts,zero,span,sense=1)=>{let t=(volts-zero)/span;t-=Math.round(t);return sense*t*360;};
  // Torque Debug's own loop (Q) holds the pod there: power per volt of error, the short way round the turn.
  // g: +1 when positive servo power raises the reading (Electronics' link says), -1 when it lowers it.
  const TOL_DEG=1.5,STEER={kP:.3,kD:.01,kS:.03};
  // A pod not tuned yet, for the TeleOp: gentle numbers (volts of a 3.3 V encoder) that turn most pods without bouncing.
  const STEER_DEFAULT={kP:8,leadP:.1,leadN:.1,cP:.12,cN:.12,vP:40/360*3.3,vN:40/360*3.3,slope:1500/360*3.3,vmax:400/360*3.3,rP:80/360*3.3,rN:80/360*3.3,zone:8/360*3.3,ease:1/360*3.3,still:12/360*3.3,lag:.14};
  const steerLoop=(st,target,g,span,pid=STEER,tolDeg=TOL_DEG)=>{const tol=(tolDeg*.6/360*span).toFixed(4);
    // Gains from the tuner run the steering law (the "S" fields); a pod not tuned yet gets the plain loop.
    if(pid.leadP>0&&pid.cP>0&&pid.rP>0)return ['Q',st.servo,'ana:'+st.name,'pos',target.toFixed(4),(pid.kP*g).toFixed(3),0,0,0,0,0,tol,span,0,'S',pid.leadP.toFixed(4),pid.leadN.toFixed(4),pid.cP.toFixed(3),pid.cN.toFixed(3),pid.vP.toFixed(4),pid.vN.toFixed(4),pid.slope.toFixed(3),pid.vmax.toFixed(3),pid.zone.toFixed(4),pid.rP.toFixed(4),pid.rN.toFixed(4),(pid.still||0).toFixed(4),(pid.lag||.14).toFixed(3),(pid.ease||0).toFixed(4)].join('\t');
    return ['Q',st.servo,'ana:'+st.name,'pos',target.toFixed(4),(pid.kP*g).toFixed(4),((pid.kI||0)*g).toFixed(3),(pid.kD*g).toFixed(5),0,(pid.kS*g).toFixed(3),0,tol,span,(IZONE_DEG/360*span).toFixed(4)].join('\t');};
  // How far off a turn may stop, set by the team: plus is past the target, minus short of it, the way the wheel was turning.
  const TOLS=[.5,1,1.5,2,3,5],tolOf=rec=>{const t=rec?.tol||{},ok=v=>TOLS.includes(v)?v:TOL_DEG;return {plus:ok(t.plus),minus:ok(t.minus)};},bandOf=rec=>{const t=tolOf(rec);return Math.min(t.plus,t.minus);};
  // ---- the steering law ----
  // One step of the loop that turns a pod to an angle (TorqueDebug.java's steer and the generated TeleOp's Steer run the
  // same steps; this one is the reference they are checked against). It is built on what a real pod measured:
  //   A continuous servo is a speed, not a force. It turns only past a start power, and that power differs each way
  //   (11% one way and 8% the other on the pod this was measured on); from there its speed climbs with the power to a top
  //   speed (465°/s by 40% power), and it does what it is told about 60 ms later, so a wheel at full speed is 25° further
  //   on by the time a stop takes hold. Its smallest step is about a degree.
  //   The encoder's voltage is pushed up while any servo draws current (1.5° at full power, more for an instant as a motor
  //   starts), on every pod at once: a reading taken under power is a little off, and one wild reading means nothing.
  //   It slows down only when its power goes to nothing (it brakes, and stops in the time above); given less power it
  //   just runs on. Easing the power down on the way in does not slow it: it sails past.
  //   From a standstill a pod does not creep, it lurches: a 70 ms push at the creep power moved this one 6°, three times
  //   what its steady speed says. Small corrections cannot be planned from the steady speeds.
  // So:
  //   Approach: from outside the zone. The speed asked for only ever goes up: K times the distance left once the commands
  //         still on their way have played out, full power when far. Then the power is cut, at the point from which the
  //         wheel stops a little short of the target (ease), and that is the approach's one run in. Stopping short is
  //         cheap; going past means coming back.
  //   Push: stopped outside the tolerance but inside the zone, the creep power for a time: the distance over the speed a
  //         push from rest really gives (rP, rN, measured). Then off until the wheel has moved and stopped (or lag passes
  //         with nothing), then again. What each push did corrects the next, each way: nothing moved (a sticky spot),
  //         more power and a little longer; further or less far than aimed, shorter or longer in proportion.
  //   Rest: inside the tolerance the power is off; once it has stayed there, stopped, for 80 ms it is at rest, and stays
  //         off until the reading is 1.6 tolerances out. Stopped within 1.35 tolerances counts too: the tolerance is 0.6
  //         of what the team allows, and a push from there would as likely knock it out as bring it in.
  //   A wheel that gets nowhere for longer than a command takes to show gets more creep power that way (friction is not the
  //   same all the way round), and gives it back as it moves on.
  // e: target minus reading; measured: the reading; dt: seconds since the last step (the real time: loops are not even).
  // k: {kP: K a second, its sign which way power moves the reading; leadP, leadN: seconds a command takes to show when the
  // power is positive, negative; cP, cN: the creep power each way; vP, vN: the steady speed each gives; slope: speed gained
  // per unit of power; vmax; rP, rN: the speed a push from rest gives; tol; zone; ease; still: a speed the noise alone
  // cannot reach; lag: seconds to wait for a push to show; wrap}. Distances in the sensor's units, speeds in those a
  // second. s: the state (steerState()), kept between steps. Returns the power, -1 to 1.
  const steerState=()=>({t:0,raw:[],h:[],pipe:[],rest:false,speed:0,wait:0,lagLeft:0,moved:false,fire:0,firePow:0,fireDir:0,from:NaN,aim:0,gainP:1,gainN:1,boostP:0,boostN:0,tryT:0,tryM:NaN,cmdV:0,cmdLead:0,inT:0,run:false,vm:0,runT:0,runDir:0,pend:0,pendFull:false,stops:0,stopErr:0,stopWay:0,stopFull:false});
  function steerStep(s,e,measured,dt,k){const g=k.kP<0?-1:1,K=Math.abs(k.kP),wrapOf=x=>k.wrap>0?x-k.wrap*Math.round(x/k.wrap):x;
  dt=Math.max(.002,Math.min(.1,dt));s.t+=dt;
  // The middle of the last three readings: one wild reading (a motor starting disturbs the encoder's voltage) is dropped.
  s.raw.push(measured);if(s.raw.length>3)s.raw.shift();let off=0;if(s.raw.length===3){const a=wrapOf(s.raw[0]-measured),b=wrapOf(s.raw[1]-measured);off=Math.max(Math.min(a,b),Math.min(Math.max(a,b),0));}
  const m=measured+off,ef=wrapOf(e-off),a=Math.abs(ef),dir=ef<0?-1:1;
  s.h.push([s.t,m]);if(s.h.length>5)s.h.shift();s.speed=s.h.length<3?0:Math.abs(wrapOf(m-s.h[0][1]))/(s.t-s.h[0][0]);
  // What the commands still on their way will add. A command shows lead seconds after it is given and lasts until the next
  // step, so the last one goes on the list now, with the time it really lasted: [when it starts to show, when it has all
  // shown, how far it carries the wheel].
  if(s.cmdV){s.pipe.push([s.t-dt+s.cmdLead,s.t+s.cmdLead,s.cmdV*dt]);s.cmdV=0;}
  while(s.pipe.length&&s.pipe[0][1]<=s.t)s.pipe.shift();let trav=0,coming=0;for(const p of s.pipe)if(p[1]>s.t){trav+=p[2]*Math.min(1,(p[1]-s.t)/(p[1]-p[0]));coming++;}
  const idle=!coming&&s.speed<=k.still;
  // Where an approach's braking stop left the wheel: short of the target (+) or past it (-). The tuner sets lead by it.
  if(s.pend&&idle){s.stops++;s.stopErr=dir===s.pend?a:-a;s.stopWay=g*s.pend;s.stopFull=s.pendFull;s.pend=0;}
  // At rest it stays off until it is clearly out again: the reading moves a little whenever any servo draws current.
  if(s.rest){if(a<=k.tol*1.6)return 0;s.rest=false;}
  // Inside the tolerance the power is off. It is at rest once it has stayed there, stopped, for 80 ms: a push that only
  // springs the pod (it comes back) or shifts the reading does not count as arriving.
  if(a<=k.tol){s.fire=0;s.tryT=0;s.tryM=NaN;s.inT+=dt;if(idle&&s.inT>=.08){s.rest=true;s.wait=0;s.from=NaN;}return 0;}
  // Stopped a little outside the tolerance but well inside what is allowed (the tolerance is 0.6 of that): left alone. A
  // push from a standstill is a lurch, and would as likely knock it out as bring it in.
  if(a<=k.tol*1.35&&idle&&s.fire<=0&&s.wait<=0){s.tryT=0;s.tryM=NaN;s.inT+=dt;if(s.inT>=.08){s.rest=true;s.from=NaN;}return 0;}
  s.inT=0;
  // Outside the zone it is an approach. An approach gets one run in: once it has cut its power near the target, what is
  // left is done with pushes from a standstill.
  if(a>k.zone){s.wait=0;s.fire=0;s.from=NaN;if(!s.run){s.vm=0;s.runT=0;}s.run=true;}
  // A push under way: the rest of it, then power off until the wheel has moved and stopped (or lag passes with nothing).
  if(s.fire>0){s.fire-=dt;return g*s.fireDir*s.firePow;}
  if(s.wait>0){s.wait-=dt;s.lagLeft-=dt;if(s.speed>k.still)s.moved=true;if(s.wait>0&&(s.moved?s.speed>k.still:s.lagLeft>0))return 0;s.wait=0;}
  if(idle&&a<=k.zone){const od=g*dir;
    // Stopped a little off: a push. From a standstill a pod does not creep, it lurches, further than its steady speed
    // says, so the push is the creep power for a time: the distance over the speed a push from rest really gives (rP,
    // rN, measured). What the last push did corrects that for next time, each way: nothing moved (a sticky spot), more
    // power and a little longer; it moved, half of that extra power back, and further or less far than aimed makes the
    // next one shorter or longer in proportion.
    if(!Number.isNaN(s.from)){const went=s.fireDir*wrapOf(m-s.from),wasP=g*s.fireDir>0,key=wasP?'gainP':'gainN',bk=wasP?'boostP':'boostN';
      if(went<k.tol*.25){s[bk]=Math.min(.25,s[bk]+.025);s[key]=Math.max(.25,s[key]*.8);}
      else{s[bk]*=.5;s[key]=Math.max(.25,Math.min(4,s[key]*Math.pow(Math.max(.5,Math.min(2,went/s.aim)),.7)));}}
    const want=(a-k.tol*.3)/((od>0?k.rP*s.gainP:k.rN*s.gainN)),time=Math.max(.006,Math.min(.12,want));
    s.tryT=0;s.tryM=NaN;s.from=m;s.aim=a-k.tol*.3;s.fireDir=dir;s.firePow=Math.min(1,od>0?k.cP+s.boostP:k.cN+s.boostN);s.fire=time-dt;s.wait=k.lag+.4;s.lagLeft=k.lag;s.moved=false;return g*dir*s.firePow;}
  // The approach. A continuous servo slows down only when its power goes to nothing (it brakes); given less power it just
  // runs on. So the speed asked for only ever goes up (K times the distance left once the commands on their way have
  // played out, full power when far), and then the power is cut, at the point from which the wheel stops a little short
  // of the target (ease): a push finishes it. Stopping short is cheap; going past means coming back.
  s.from=NaN;const ap=ef-trav,A=Math.abs(ap),D=ap<0?-1:1,od=g*D,lead=od>0?k.leadP:k.leadN;
  // Trying for longer than a command takes to show with nothing to show for it: this spot takes more power than was
  // measured, so the creep gets more, that way only, until the wheel moves on; each tolerance of progress takes some back.
  if(Number.isNaN(s.tryM)||Math.abs(wrapOf(m-s.tryM))>k.tol){if(!Number.isNaN(s.tryM)){s.boostP*=.85;s.boostN*=.85;}s.tryM=m;s.tryT=0;}
  s.tryT+=dt;
  if(!s.run)return 0;
  if(A<=k.ease||D!==dir){if(s.runDir){s.pend=s.runDir;s.pendFull=s.vm>=k.vmax*.97;}s.run=false;s.vm=0;s.runDir=0;return 0;}
  if(s.tryT>lead+.08){if(od>0)s.boostP=Math.min(.25,s.boostP+.4*dt);else s.boostN=Math.min(.25,s.boostN+.4*dt);}
  const c=od>0?k.cP:k.cN,vc=od>0?k.vP:k.vN;s.vm=Math.max(s.vm,Math.min(k.vmax,Math.max(vc,K*(A-k.ease))));const full=s.vm>=k.vmax*.97,u=full?1:Math.min(1,c+(od>0?s.boostP:s.boostN)+(s.vm-vc)/k.slope);
  // A crawling wheel stops almost where it is when the power goes; from a sixth of top speed up it runs on for the whole lead.
  s.runDir=D;s.runT+=dt;s.cmdV=D*(full?k.vmax:s.vm);s.cmdLead=lead*Math.max(.3,Math.min(1,s.vm/(k.vmax*.17)));return g*D*u;}
  // The numbers the law starts from, out of what the tuner measured on the robot (volts, volts a second): each way, the
  // creep power with the speed it gave and the seconds the wheel took to stop from top speed (its coast over that speed);
  // the speed gained per unit of power; the top speed. lead is that stop time plus 30 ms (the law reads the middle of three
  // readings, and in a loop the wheel runs on a little longer than after a clean cut); the tune then corrects it from where the braking stops really land.
  const LEAD=[.03,.18];
  function steerGains({cP,cN,vP,vN,slope,vmax,stopP,stopN,rP,rN,noise=0,span=3.3}){const perDeg=span/360,lead=t=>+Math.max(LEAD[0],Math.min(LEAD[1],(Number.isFinite(t)&&t>0?t:.06)+.03)).toFixed(4),vp=Math.max(8*perDeg,vP),vn=Math.max(8*perDeg,vN),rest=(r,v)=>+Math.max(v,Math.min(vmax*.6,Number.isFinite(r)&&r>0?r:v*2)).toFixed(4);
    return {kP:40,leadP:lead(stopP),leadN:lead(stopN),cP:+cP.toFixed(3),cN:+cN.toFixed(3),vP:+vp.toFixed(4),vN:+vn.toFixed(4),slope:+Math.max(100*perDeg,slope).toFixed(3),vmax:+vmax.toFixed(3),rP:rest(rP,vp),rN:rest(rN,vn),
      zone:+(8*perDeg).toFixed(4),ease:+(1*perDeg).toFixed(4),still:+(Math.max(12,noise/perDeg*25)*perDeg).toFixed(4),lag:.14};}
  // ---- tuning a pod's steering by itself ----
  // A steering servo turns at a speed set by its power, after a short wait: the reading's speed is Kv times the power
  // (volts a second at full power), starting L seconds late. Both are read off one short run at a steady power.
  // samples: [[seconds since the power went on, volts travelled since then, the short way round each step]].
  // g is which way positive power moves the reading: measured here over a few degrees, where the reading cannot have
  // come round past its end, which a longer burst's start and end readings can.
  function plantOf(samples,power){const n=samples.length;if(n<4||!power)return null;const end=samples[n-1],mid=samples[Math.floor(n/2)],v=(end[1]-mid[1])/(end[0]-mid[0]);if(!(Math.abs(v)>1e-3))return null;
    return {g:Math.sign(v*power)||1,Kv:Math.abs(v/power),L:Math.min(.3,Math.max(.02,end[0]-end[1]/v))};}
  // Gains for that servo: proportional as high as its wait allows without swinging past (a third of the 1/(Kv·L) where it
  // would), never more than 60% power for a quarter turn; a little derivative; and most of the power it took to start
  // keeping it moving (kS, measured both ways), added in full whenever it is outside the tolerance; and an integral that, 3° off,
  // adds the rest it takes to start (static friction) within 0.3 s. The robot's loop only builds the integral within IZONE_DEG of the target and
  // clears it inside the tolerance or when the wheel crosses the target, so a long turn does not wind it up. Together they
  // close the last few degrees that proportional alone leaves, where friction holds the pod.
  const IZONE_DEG=15;
  // breakaway: the power that starts it turning; keep: the least that keeps it turning (0.8 of breakaway when not measured).
  const FULL_DEG=30;
  function gainsOf({Kv,L,breakaway=0,keep,span=3.3}){const kP=Math.max(.1,Math.min(1/(FULL_DEG/360*span),.5/(Kv*L))),kS=Math.max(0,Number.isFinite(keep)&&keep>0?Math.min(keep,breakaway):breakaway*.8),stick=Math.max(.02,breakaway-kS);
    return {kP:+kP.toFixed(3),kI:+(stick/((3/360*span)*.3)).toFixed(3),kD:+(kP*L*.25).toFixed(4),kS:+kS.toFixed(3)};}
  // One test turn: how far past the target it swung, how many times it crossed it, and when it stayed inside the tolerance.
  // trace: [[seconds, degrees from the target]].
  // noise: how far the reading wanders with the wheel still (degrees, peak to peak). A Control Hub's analog port reads an
  // absolute encoder a few tenths of a degree either way at rest, so smaller wiggles are not the wheel moving: crossing
  // the target and turning back only count beyond it.
  function stepStats(trace,tol=TOL_DEG,noise=0){if(!trace?.length)return null;const hyst=Math.max(tol/3,noise);const from=Math.sign(trace[0][1])||1;let over=0,crossings=0,side=from,settle=null;
    for(const [t,e] of trace){if(-from*e>over)over=-from*e;const now=Math.abs(e)>hyst?Math.sign(e):side;if(now!==side){crossings++;side=now;}if(Math.abs(e)<=tol){if(settle===null)settle=t;}else settle=null;}
    // After it arrived: how long it stayed inside the tolerance (held), how far it still moved there (swing), and how many
    // times it turned back on itself (hunt). A wheel that keeps reversing by a quarter of a degree or more is hunting, even
    // inside the tolerance: gains like that buzz the servo and wear the pod.
    let hunt=0,swing=0,held=0;if(settle!==null){const after=trace.filter(([t])=>t>=settle).map(x=>x[1]),step=Math.max(.25,tol*.2,noise*1.5);held=trace.at(-1)[0]-settle;
      if(after.length>2){const late=after.slice(Math.floor(after.length/2));swing=Math.max(...late)-Math.min(...late);let dir=0,ref=after[0];for(const e of after){const d=e-ref;if(Math.abs(d)>=step){const now=Math.sign(d);if(dir&&now!==dir)hunt++;dir=now;ref=e;}}}}
    return {overshoot:+over.toFixed(2),crossings,settle:settle===null?null:+settle.toFixed(2),held:+held.toFixed(2),hunt,swing:+swing.toFixed(2),...(noise?{noise:+noise.toFixed(2)}:{})};}
  // Oscillating: it crossed the target more than twice on the way in, or it is hunting where it stopped.
  const oscillates=x=>!!x&&(x.crossings>2||(x.hunt||0)>=3&&(x.swing||0)>Math.max(.6,2*(x.noise||0)));
  // Steady: it arrived, stayed there for as long as it was watched (hold seconds), did not swing far past, and is not oscillating.
  const steady=(x,hold=.25)=>!!x&&x.settle!==null&&(x.held??hold)>=hold&&x.overshoot<=3&&!oscillates(x);
  // The search for the quickest gains that stay accurate. tries: [{pid, stats}] of quarter turns so far, each steady or
  // not. From the measured gains it goes up a third at a time until a turn swings past or hunts, and stops there; if the
  // first was already too much it comes down instead. null when there is nothing more to try. The quickest steady one wins.
  const KP_MAX=15;
  // The tuner's version: gains saved by an older one (before friction was measured both ways and the integral zone) are
  // tuned again before Turn it left / right use them, or they stop short where friction holds the pod.
  const PID_V=6,tuned=x=>!!x?.pid&&x.pid.v===PID_V;
  function nextTry(tries,max=9){const last=tries.at(-1);if(!last||tries.length>=max)return null;const scale=k=>({...last.pid,kP:+(last.pid.kP*k).toFixed(3),kD:+(last.pid.kD*k).toFixed(4)});
    if(steady(last.stats))return tries.some(t=>!steady(t.stats))||last.pid.kP>=KP_MAX?null:scale(1.35);
    if(tries.some(t=>steady(t.stats)))return null;
    return last.stats&&last.stats.settle===null&&last.stats.crossings<=1&&last.stats.overshoot<1?{...last.pid,kS:+(last.pid.kS+.02).toFixed(3)}:scale(.6);}
  // ---- the long tune: every gain tried up and down, again and again, keeping whatever made the turn better ----
  // What a quarter turn cost: the seconds it took to settle, more for swinging past and for each time it crossed the
  // target; one that never settled costs more than any that did.
  const costOf=x=>!x?9:x.settle===null||oscillates(x)?5+x.overshoot*.1+x.crossings*.2+(x.hunt||0)*.2:x.settle+x.overshoot*.1+x.crossings*.05+(x.hunt||0)*.08+(x.swing||0)*.1;
  // Coordinate search ("twiddle"): p the gains, dp how far each is moved. One gain at a time goes up by its step; if the
  // turn got no better it goes down instead; if neither helped it goes back and its step shrinks, and a step that helped
  // grows. search.p is what to try next; searchStep takes what that cost.
  const searchStart=(p,dp)=>({p:[...p],dp:[...dp],best:null,bestP:[...p],i:0,phase:'base'});
  function searchStep(state,cost){const s={...state,p:[...state.p],dp:[...state.dp],bestP:[...state.bestP]},n=s.p.length,i=s.i,next=()=>{s.i=s.phase==='base'?0:(i+1)%n;s.p=[...s.bestP];s.p[s.i]+=s.dp[s.i];s.phase='up';};
    if(s.phase==='base'){s.best=cost;next();return s;}
    if(cost<s.best){s.best=cost;s.bestP=[...s.p];s.dp[i]*=1.3;next();return s;}
    if(s.phase==='up'&&s.bestP[i]-s.dp[i]>=0){s.p=[...s.bestP];s.p[i]-=s.dp[i];s.phase='down';return s;}
    s.dp[i]*=.6;next();return s;}
  const bestTry=tries=>tries.filter(t=>steady(t.stats)).sort((a,b)=>a.stats.settle-b.stats.settle)[0]||null;
  // A straight push forward of a measured distance: how many encoder ticks an inch of floor is, and each motor's count.
  // v0, v1: Torque Debug's readings at Start and at Done. A motor that counts backwards, or hardly at all, is named.
  function rollOf(ch,v0,v1,inches=PUSH_IN){
    const rows=ch.motors.map(m=>({name:m.name,ticks:((v1||{})[`m:${m.name}:pos`]-(v0||{})[`m:${m.name}:pos`])*(m.reversed?-1:1)}));
    const none=rows.filter(r=>!Number.isFinite(r.ticks)).map(r=>r.name);if(none.length)return {problem:`No encoder reading came back for ${none.join(', ')}. Check its encoder cable, and that Electronics has it ticked.`};
    const mean=rows.reduce((a,r)=>a+Math.abs(r.ticks),0)/rows.length;if(mean<inches*2)return {problem:'The encoders hardly counted. Press Start, then push the robot the whole distance before pressing Done.'};
    for(const r of rows){r.ticks=Math.round(r.ticks);r.weak=Math.abs(r.ticks)<mean*.5;r.backwards=!r.weak&&r.ticks<0;}
    const good=rows.filter(r=>!r.weak),ticksPerIn=good.reduce((a,r)=>a+Math.abs(r.ticks),0)/good.length/inches;
    return {ticksPerIn:+ticksPerIn.toFixed(3),inches,rows,expected:+ch.nominalTicksPerIn.toFixed(3),errorPct:+((ticksPerIn/ch.nominalTicksPerIn-1)*100).toFixed(2),ok:!rows.some(r=>r.weak||r.backwards)};}
  // What was measured, as a Java class for the team's own robot code. steer: [{name, servo, volts}] (each steering module's
  // absolute encoder); links: Electronics' checked links (which way each encoder counts); rec: calibration.chassis.
  const constant=name=>String(name).replace(/([a-z0-9])([A-Z])/g,'$1_$2').replace(/[^A-Za-z0-9]+/g,'_').replace(/^_+|_+$/g,'').toUpperCase()||'DEVICE';
  // more: {mechs, lens}: the mechanisms' and the camera's lines (DeckTune.constantLines), so the one class holds everything
  // Calibrate measured. The class has no package and nothing but plain Java in it: it builds in OnBot Java as it is.
  // servos: a swerve's position servos that steer without an encoder, [{key (the module's drive key), servo (its configured
  // name), range (degrees from position 0 to 1 with the pulses the hub sends)}]: their straight positions
  // (rec.steer.straight) and which way each turns (rec.pods[key].servoSense), spec contract 6.
  function codeOf({ch,rec={},links=[],steer=[],servos=[],config='',date='',more=null}){
    const link=(cause,key)=>{const l=links.find(x=>x.result?.state==='pass'&&x.effect?.key===key&&x.causes?.some(c=>c.name===cause));return l?(l.effect.dir<0?-1:1):null;};
    const line=(type,name,value,note)=>`    public static final ${type} ${name} = ${value};${note?' // '+note:''}`,scale=imuFactor(ch),pods=rec.pods||{},out=[];
    out.push(`// Measured on the real robot by Torque (Calibrate)${date?', '+date:''}.${config?` Configuration: "${config}".`:''}`,'// Everything Calibrate measured, as one class: put it in OnBot Java (or TeamCode) and read these numbers from your own code,','// as TorqueCalibration.NAME. It has no package, so it builds in OnBot Java as it is.','public final class TorqueCalibration {','    private TorqueCalibration() {}','',
      '    // Heading. Multiply the IMU\'s yaw by this before you use it.',line('double','IMU_HEADING_SCALE',(+scale.toFixed(6)).toString()+(Number.isInteger(scale)?'.0':''),scale===1?'not corrected: Heading, Spin it off a wall measures it':'measured by turning it'));
    // A Pinpoint alone is the IMU the robot turns by (the Control Hub's is used while it does not answer).
    if(ch.pinpointImu)out.push('    // The goBILDA Pinpoint has no pods: it is the IMU the robot turns by. Multiply its heading by this before you use it.',line('double','PINPOINT_HEADING_SCALE',ch.pinpointSign<0?'-1.0':'1.0',ch.pinpointSign<0?'IMU tuning found it counts a turn to the left as a turn to the right':''));
    if(ch.motors.length){out.push('','    // Drive motors. REVERSED: set that motor\'s direction to REVERSE so positive power rolls its wheel forward.','    // ENCODER_SIGN: +1 when its encoder counts up as the wheel rolls forward, -1 when it counts down.');
      for(const m of ch.motors){const x=pods[m.key]||{},g=x.drive?(x.enc||1):link(m.name,`m:${m.name}:pos`);out.push(line('boolean',constant(m.name)+'_REVERSED',String(!!m.reversed),x.drive?'':'not checked yet'),line('int',constant(m.name)+'_ENCODER_SIGN',g??1,g===null?'not checked yet':''));}
      if(measures(ch)==='position'&&ch.loc==='encoders')out.push('    // Inches travelled = ticks / DRIVE_TICKS_PER_INCH.',line('double','DRIVE_TICKS_PER_INCH',(rec.roll?.ticksPerIn||+ch.nominalTicksPerIn.toFixed(3)).toString(),rec.roll?.ticksPerIn?`measured by pushing ${rec.roll.inches||PUSH_IN} in`:'from the motor and wheel size: not measured yet'));}
    if(steer.length){out.push('','    // Swerve steering. ZERO_VOLTS: what each absolute encoder reads with its wheel pointing straight ahead.','    // ENCODER_SIGN: +1 when the reading rises as the wheel turns left (counterclockwise from above), -1 when it falls.','    // SERVO_SIGN: +1 when positive servo power turns the wheel left, -1 when it turns it right.','    // Wheel angle in degrees, left positive = ENCODER_SIGN * (volts - ZERO_VOLTS) / STEER_VOLTS_PER_TURN * 360',line('double','STEER_VOLTS_PER_TURN',(steer[0].volts||3.3).toString()));
      for(const q of podsOf(ch,steer)){const m=q.steer;if(!m)continue;const z=rec.steer?.zero?.[m.name],x=pods[q.key]||{},checked=!!x.left&&!!x.right,sense=x.sense||1,g=link(m.servo,`a:${m.name}`);
        out.push(line('double',constant(m.name)+'_ZERO_VOLTS',Number.isFinite(z)?z.toFixed(4):'0.0',Number.isFinite(z)?'':'not set: Point the wheels straight sets it'),line('int',constant(m.name)+'_ENCODER_SIGN',sense,checked?'':'not checked yet'),line('int',constant(m.servo)+'_SERVO_SIGN',(x.pid?.g??g??1)*sense,checked&&(x.pid||g!==null)?'':'not checked yet'));
        // Tuned on this pod, measured on the robot: how hard it comes in, how long a command takes to show, the creep power and its speed, each way (P: positive power, N: negative).
        // A tune measured on the simulated robot (pid.sim) is not this pod's: its gains are left out, as for a pod not tuned yet.
        if(tuned(x)&&!x.pid.sim&&x.pid.leadP>0&&x.pid.rP>0){const per=(m.volts||3.3)/360,S=constant(m.servo),k=x.pid;out.push(line('double',S+'_GAIN',k.kP,'degrees a second wanted per degree left'),line('double',S+'_LEAD_P_SECONDS',k.leadP,'a command takes this long to show'),line('double',S+'_LEAD_N_SECONDS',k.leadN),
          line('double',S+'_CREEP_P',k.cP,'the least power that keeps it turning'),line('double',S+'_CREEP_N',k.cN),line('double',S+'_CREEP_P_DEGREES_A_SECOND',+(k.vP/per).toFixed(1)),line('double',S+'_CREEP_N_DEGREES_A_SECOND',+(k.vN/per).toFixed(1)),
          line('double',S+'_DEGREES_A_SECOND_PER_POWER',+(k.slope/per).toFixed(1)),line('double',S+'_TOP_DEGREES_A_SECOND',+(k.vmax/per).toFixed(1)),line('double',S+'_PUSH_P_DEGREES_A_SECOND',+(k.rP/per).toFixed(1),'what a push from rest gives'),line('double',S+'_PUSH_N_DEGREES_A_SECOND',+(k.rN/per).toFixed(1)),
          line('double',S+'_ZONE_DEGREES',+(k.zone/per).toFixed(2),'pushes inside this'),line('double',S+'_EASE_DEGREES',+((k.ease||0)/per).toFixed(2),'at the creep by this far out'),line('double',S+'_STILL_DEGREES_A_SECOND',+(k.still/per).toFixed(1),'slower than this is stopped'),line('double',S+'_PUSH_WAIT_SECONDS',k.lag||.14,'a push takes this long to show'));}}}
    if(servos.length){const num=v=>(+v).toString()+(Number.isInteger(+v)?'.0':'');out.push('','    // Swerve steering by position servos. STRAIGHT: the servo position (0 to 1) with the wheel pointing straight ahead.','    // SERVO_SENSE: +1 when a larger position turns the wheel left (counterclockwise from above), -1 when it turns it right.','    // TRAVEL_DEGREES: how far the servo turns from position 0 to 1 with the pulses the hub sends (from its model).','    // Wheel angle in degrees, left positive = SERVO_SENSE * (position - STRAIGHT) * TRAVEL_DEGREES');
      for(const q of servos){const st=rec.steer?.straight?.[q.servo],x=pods[q.key]||{},S=constant(q.servo),sense=x.servoSense===-1?-1:1,checked=x.servoSense===1||x.servoSense===-1;
        out.push(line('double',S+'_STRAIGHT',Number.isFinite(st)?(+st).toFixed(4):'0.5',Number.isFinite(st)?'':'not set: Point the wheels straight sets it'),line('int',S+'_SERVO_SENSE',sense,checked?'':'not checked yet'),...(Number.isFinite(q.range)?[line('double',S+'_TRAVEL_DEGREES',num(+q.range.toFixed(1)))]:[]));}}
    if(steer.length)out.push('',`    public static final double STEER_TOLERANCE_DEGREES = ${bandOf(rec)};`,'',
      '    // The steering loop as tuned here. Make one Steer for each pod with SERVO_SIGN, its numbers from above in that order and','    // STEER_TOLERANCE_DEGREES * 0.6, then every loop (with the hubs\' bulk reads on, about 70 times a second):','    //   double angle = ENCODER_SIGN * (encoder.getVoltage() - ZERO_VOLTS) / STEER_VOLTS_PER_TURN * 360.0;','    //   double error = Steer.wrap(targetDegrees - angle);','    //   servo.setPower(steer.step(error, angle, secondsSinceTheLastStep));','    // Call steer.retarget() when the target jumps. The TeleOp Torque sends (Drive it) runs exactly this.',
      ...((globalThis.DeckChassisTeleop||(typeof require==='function'?require('./sim-chassis-teleop.js'):null))?.steerClass?.()||[]).map(l=>l.replace('    static final class Steer','    public static final class Steer')));
    if(more?.mechs)out.push('','    // ---- Mechanisms: units are each mechanism\'s own (degrees or mm); gains are power per unit. ----',more.mechs);
    if(more?.lens)out.push('','    // ---- Cameras ----',more.lens);
    out.push('}');return out.join('\n');}
  const api={chassisOf,togetherMoves,turnOf,imuDone,turnProfiles,turnGains,TURN_DEFAULT,quarterTurn,hubHeading,pinHeading,imuTuned,imuFactor,liveFactor,headLeft,leftFor,leftSync,canSwap,missing,measures,tracker,spotError,driveKeys,wheelSlots,rolls,rollOf,codeOf,podsOf,steerTarget,steerAngle,steerLoop,steerStep,steerState,steerGains,plantOf,gainsOf,stepStats,steady,oscillates,nextTry,bestTry,costOf,searchStart,searchStep,tolOf,TOLS,TOL_DEG,PASS_IN,PUSH_IN,DRIVE_KEYS};
  if(typeof module==='object'&&module.exports){module.exports=api;return;}

  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const f=(v,d=1)=>Number.isFinite(v)?(+v).toFixed(d):'—';
  // opts: box, debug (running, start, values, listen, send), project(), save(), C (DeckSimConfig), devices() (DeckLinks.devices), cpr(), toElectronics(), toSimulate(),
  // steerEncoders() (each steering servo's absolute encoder), setSteerZero(zero), setReversed(driveKey, on), config()
  // A MotionModule robot (opts.motionModule()): what only a Control Hub's Torque Debug can run says so, and what to use instead.
  const MM_SAID={imu:'For a MotionModule, open Calibrate → Robot to tune with the MotionModule IMU. Put the robot on the floor first.',
    roll:'This counts drive encoder ticks, and a MotionModule has no encoders, so it cannot run here. Torque uses the motor’s and the wheel’s own numbers.'};
  function create(opts){
    const {box,debug}=opts,p=()=>opts.project(),rec=()=>{const c=p().calibration||(p().calibration={});return c.chassis||(c.chassis={});};
    const robotTabs=()=>!opts.motionModule?.()&&p().robot?.drivetrain==='mecanum';
    const electronics=()=>robotTabs()?'Calibrate → Robot → Electronics':'Calibrate → Electronics';
    const imuTuning=()=>robotTabs()?'Calibrate → Robot → Mechanisms → Show all calibration steps → IMU tuning':'Calibrate → Mechanisms → IMU tuning';
    let tuneWait=null,autoTurn=null,tuneRun=null,waitLive=null,leftOpen=null,testAsk=null,testSaid='',tuneN=0,imuSaid='',turnRun=null,codeSending=false,codeSaid='',seenAt=0,track=null,trail=[],pose=null,off=null,queued=false,rollFrom=null,ready='',runs=new Map(),taps=new Map(),told='',sending=false,sent='',spotSaid='';
    const ch=()=>chassisOf(p(),opts.C,{cpr:opts.cpr?.()||537.7,motorNames:opts.motionModule?.()?opts.motionRoles?.():undefined});
    const mapNow=()=>({...(rec().map||{}),field:p().robot?.driveStyle==='field'?'yes':'no'});
    const live=()=>!!debug?.running?.();
    // Why a button that moves the robot is off: every disabled button says why on hover.
    const NOT_LIVE='Connect the robot and wait for its live readings first.',offWhy=why=>` disabled title="${esc(why)}"`;
    const links=()=>(p().calibration?.links||[]);
    // A swerve's position servos (no encoder): each with its module and its travel (DeckChassisTeleop.positionSteer, or
    // DeckActuators.perUnit: degrees from position 0 to 1 with the pulses the hub sends), for the constants class.
    const positionServos=()=>{if(!ch().swerve)return [];let rows=[];try{rows=HW()?.rows?.(p())||[];}catch{rows=[];}let ps=null;try{ps=globalThis.DeckChassisTeleop?.positionSteer?.(rows,HW());}catch{ps=null;}
      return rows.filter(r=>r.role==='steer'&&r.kind==='servo').map(r=>{const k=r.key.replace(/^robot\.steer/,''),got=ps?.find?.(x=>x.servo===r.name),range=Number.isFinite(got?.range)?got.range:globalThis.DeckActuators?.perUnit?.({model:r.model});return {key:k.charAt(0).toLowerCase()+k.slice(1),servo:r.name,...(Number.isFinite(range)?{range}:{})};});};
    // Each steering's absolute encoder, and whether a motor (not a servo) turns that pod (Setup's device for it).
    const steerOf=c=>{if(!c.swerve)return [];const list=opts.steerEncoders?.()||[];let rows=[];try{rows=list.length?HW()?.rows?.(p())||[]:[];}catch{rows=[];}
      return list.map(st=>rows.find(x=>x.key===st.key)?.device==='motor'?{...st,motor:true}:st);};
    // Stops a pod's steering: a continuous servo's power, or a steering motor's.
    const still=st=>send(`${st.motor?'M':'C'}\t${st.servo}\t0`);
    const send=line=>debug?.send?.(line),podRec=key=>{const r=rec();r.pods??={};return r.pods[key]??={};};
    // Which way the servo moves its encoder's reading: Electronics' checked link, else taken as rising.
    const gOf=st=>{const l=links().find(x=>x.result?.state==='pass'&&x.effect?.key==='a:'+st.name&&x.causes?.some(c=>c.name===st.servo));if(l)return l.effect.dir<0?-1:1;
      // Else what Chassis tuning's Find each module's encoder saw (calibration.chassis.pairing), else taken as rising.
      const k=String(st.key||'').replace(/^robot\.steer/,''),key=k?k[0].toLowerCase()+k.slice(1):'';return rec().pairing?.pairs?.[key]?.g===-1?-1:1;};
    // Every step in order, each locked until the one before it passes. A swerve: straight, then a step a pod. Anything
    // else: its wheels. That is all a chassis needs to be good to use: its motors are in the right place and turn the right
    // way, and together. How far it rolls and where it is on the field are not asked here: what the robot senses with (plain
    // motors, their encoders, odometry) is Setup's choice, and the IMU and the odometry are checked by themselves.
    function states(c,devs){const r=rec(),gone=missing(c,devs),steer=steerOf(c),pods=podsOf(c,steer),pr=r.pods||{},podOk=q=>{const x=pr[q.key]||{};return !!x.drive&&(!q.steer||((q.steer.motor||tuned(x))&&!!x.left&&!!x.right));};
      const together=pods.every(q=>!!pr[q.key]?.drive)&&togetherMoves(c).every(m=>!!r.moves?.[m.id]);
      const module=!!opts.motionModule?.(),list=gone.length?[['gone',false]]:[...(steer.length?[['steer',!!r.steer],...pods.map(q=>['pod:'+q.key,podOk(q)])]:[]),['wheels',together],...(!module&&imuTuned(c)&&!c.swerve?[['imu',imuDone(r)]]:[])];
      if(module&&c.type==='mecanum')list.push(['imu',imuDone(r),true]);
      let open=true,podsOpen=true;const s=list.map(([id,ok,extra])=>{const pod=id.startsWith('pod:'),state=extra?(ok?'pass':'optional'):!(pod?podsOpen:open)?'locked':ok?'pass':'todo';if(!ok&&!extra){open=false;if(!pod)podsOpen=false;}return {id,state,...(extra?{extra:true}:{})};});return {gone,s,steer,pods};}
    const pill=s=>`<span class="rs-pill ${s==='pass'?'ok':s==='locked'||s==='optional'?'':'warn'}">${s==='pass'?'Done':s==='locked'?'Locked':s==='optional'?'Optional':'To do'}</span>`;
    function field(){const P=pose,W=144,trailPts=trail.map(q=>`${f(-q.y,2)},${f(-q.x,2)}`).join(' ');
      const grid=Array.from({length:7},(_,i)=>-72+i*24).map(g=>`<line x1="${g}" y1="-72" x2="${g}" y2="72"/><line x1="-72" y1="${g}" x2="72" y2="${g}"/>`).join('');
      const bot=P&&Number.isFinite(P.x)?`<g transform="translate(${f(-P.y,2)} ${f(-P.x,2)}) rotate(${f(-P.h,2)})"><rect x="-9" y="-9" width="18" height="18" rx="2" class="cal-fieldmap-bot"/><path d="M0 -9L-5 -1H5z" class="cal-fieldmap-nose"/></g>`:'';
      return `<svg class="cal-fieldmap" viewBox="${-W/2-2} ${-W/2-2} ${W+4} ${W+4}" role="img" aria-label="The field from the zero point: robot ${P?`${f(P.x)} in forward, ${f(P.y)} in left, heading ${f(P.h)}°`:'not zeroed'}"><g class="cal-fieldmap-grid">${grid}</g><circle r="2" class="cal-fieldmap-zero"/>${trail.length>1?`<polyline points="${trailPts}" class="cal-fieldmap-trail"/>`:''}${bot}</svg>`;}
    // Which way is left in its one record (leftSync), and Setup's copy for the exports written from it, before anything is drawn.
    function syncLeft(){const r=leftSync(p(),opts.C);if(r.reversed!==undefined)opts.setImuReversed?.(r.reversed);if(r.changed||r.reversed!==undefined)setTimeout(()=>opts.save(),0);}
    function paint(){if(!box)return;syncLeft();const c=ch(),devs=opts.devices(),{gone,s,steer,pods}=states(c,devs),r=rec(),what=measures(c),moving=!!track?.zeroed,now=debug?.values?.()||{};if(live())follow();
      // IMU tuning's head is its name and that it is required (and Done once it is); the other steps, their number and state.
      const step=(n,title,state,body,id)=>`<li class="cal-chassis-step" data-chassis-step="${n}" data-state="${state}"><div class="cal-hub-head">${id==='imu'?`<div class="cal-step-title"><h4>${esc(title)}</h4>${opts.motionModule?.()?'':'<span class="tag" data-chassis-required>Required</span>'}</div>${state==='pass'?pill(state):''}`:`<h4>${n} · ${esc(title)}</h4>${pill(state)}`}</div>${state==='locked'?'<p class="hint">Finish the step above first.</p>':body}</li>`;
      // Which part of the robot each missing name is, in words, so the fix is plain: a drive module, the IMU, a pod.
      const role=n=>{const m=c.motors.find(x=>x.name===n);if(m)return c.swerve?`${podName(m.key)} module’s drive motor`:`${podName(m.key)} wheel’s motor`;const q=c.pods.find(x=>x.name===n);if(q)return `${podName(q.key).replace(/^Par/,'Parallel').replace(/^Perp/,'Perpendicular')} odometry pod`;return n===c.imu?'IMU':n===c.pinpoint?'Pinpoint':n===c.otos?'OTOS':'Device';};
      const bGone=opts.motionModule?.()?`<p class="hint">MotionModule has no live entry for ${gone.map(esc).join(', ')}. Check its channels in Setup → MotionModule and the drive wheel assignments in Setup → Configure.</p>`:`<p class="cal-sense-note bad">Setup uses names for these that the Control Hub’s configuration doesn’t have, so Torque can’t drive or read them:</p><ul class="cal-gone-list">${gone.map(n=>`<li><b>${esc(role(n))}</b>: Setup calls it <code>${esc(n)}</code>, but the hub has nothing by that name.</li>`).join('')}</ul>${c.swerve?`<p class="hint">If the robot does not have a part, take it out of Setup → Mechanisms. If it has it under another name, pick the real name for each part in Setup → Configure. For a module’s encoder, Calibrate → Robot → Chassis tuning finds which one moves with each module and offers to make a configuration that matches.</p><div class="button-row"><button type="button" class="secondary" data-chassis="to-sim">Change it in Setup</button></div>`:`<p class="hint">Calibrate → Mechanisms → Control Hub shows each part next to what the robot’s configuration has. If the robot does not have a part, take it out of Setup → Mechanisms. If it has it under another name, press Match them in Electronics and pick the real motor, servo and encoder for each part. Setup then takes those names. If this robot is not a ${esc(c.name.split(' · ')[0])} with ${esc(c.locName)}, change the drivetrain or position sensing in Setup instead.</p><div class="button-row"><button type="button" class="primary" data-chassis="to-elec">Match them in Electronics</button><button type="button" class="secondary" data-chassis="to-sim">Change it in Setup</button></div>`}`;
      // One check on one pod or wheel: Torque moves it, then asks what it did. order: the check before it has passed.
      const check=(q,kind,title,how,go,order)=>{const x=(r.pods||{})[q.key]||{},run=runs.get(q.key),done=kind==='tune'?tuned(x):!!x[kind],on=run&&run.kind===kind,other=kind==='left'?'right':'left',can=live()&&!run&&order;
        const body=on&&run.phase==='moving'?`<div class="button-row"><span class="hint" data-chassis-doing data-pod="${esc(q.key)}">${esc(run.note||'Moving…')}</span><button type="button" class="secondary" data-chassis="stop" data-pod="${esc(q.key)}">Stop</button></div>`
          :on&&kind==='drive'?`<p>${Number.isFinite(run.ticks)?`Its encoder counted ${run.ticks>=0?'up':'down'}. `:''}Did the wheel roll forward?</p><div class="button-row"><button type="button" class="primary" data-chassis="yes" data-pod="${esc(q.key)}">Yes, forward</button><button type="button" class="secondary" data-chassis="no" data-pod="${esc(q.key)}">No, backwards</button></div>`
          :on&&run.reached?`<p><span class="rs-pill ok">${f(Math.abs(run.off),1)}° off</span> Its encoder says a quarter turn. Is the wheel pointing to the robot’s ${kind}?</p><div class="button-row"><button type="button" class="primary" data-chassis="yes" data-pod="${esc(q.key)}">Yes, ${kind}</button><button type="button" class="secondary" data-chassis="no" data-pod="${esc(q.key)}">No, it went ${other}</button></div>`
          :on?`<p class="cal-sense-note bad">It stopped ${f(Math.abs(run.off),1)}° ${run.off>0?'past':'short of'} a quarter turn, and only ${f(run.off>0?tolOf(r).plus:tolOf(r).minus,1)}° is allowed that way. Try again, tune this pod again, or allow more in the settings above.</p><div class="button-row"><button type="button" class="primary" data-chassis="go" data-pod="${esc(q.key)}" data-kind="${kind}">Try again</button><button type="button" class="secondary" data-chassis="stop" data-pod="${esc(q.key)}">Stop</button></div>`
          :`<div class="button-row"><button type="button" class="${done?'secondary':'primary'}" data-chassis="go" data-pod="${esc(q.key)}" data-kind="${kind==='tune'?'deep':kind}"${can?'':offWhy(!live()?NOT_LIVE:run?'This pod is busy. Stop it first.':'Finish the check above first.')}>${kind==='tune'?(done?'Tune it again · 2 min':'Tune it · 2 min'):done?'Again':go}</button></div>`;
        return `<li class="cal-pod-check" data-state="${done?'pass':'todo'}"><b>${done?'<i class="cal-elec-tick" aria-label="done">✓</i> ':''}${esc(title)}</b><p class="hint">${esc(how)}</p>${body}</li>`;};
      const tl=tolOf(r),tolPick=(which,label)=>`<div class="cal-field"><label for="cal-tol-${which}">${label}</label><select id="cal-tol-${which}" data-chassis-tol="${which}">${TOLS.map(v=>`<option value="${v}"${v===tl[which]?' selected':''}>${v}°</option>`).join('')}</select></div>`;
      const allowed=`<div class="cal-fields cal-pod-tol">${tolPick('plus','Allowed past the target')}${tolPick('minus','Allowed short of it')}</div>`;
      // Live readings: what they are doing right now, here where they are needed, not only in Setup → Debug.
      const ds=debug?.state?.()||{},busy=!live()&&(ds.starting||ds.installing),liveSaid=ds.installing?'Putting Torque Debug on the robot. This takes about a minute, once after each Torque update…':busy?(ds.text||'Starting live readings…'):!live()&&ds.kind==='error'&&ds.text?ds.text:'';
      if(busy&&!paint.waiting){paint.waiting=setTimeout(()=>{paint.waiting=0;paint();},600);}
      // Torque Debug starts by itself; what it is doing is said in Calibrate's banner, the same on every tab.
      const blocksStart='';
      const blocks=`<p class="cal-note">Put the robot on a stand so its wheels are off the ground. These checks move it.</p>${blocksStart}${told?`<p class="hint" role="status">${esc(told)}</p>`:''}`;
      // A pod a motor steers: Torque's steering tuner measures continuous servos only, so it is not tuned here; left and right are checked straight away.
      const motorPod=q=>'<li class="cal-pod-check"><p class="hint">A motor steers this pod. Torque’s steering tuner is built for continuous servos, so it can’t tune a steering motor yet: the TeleOp uses gentle starting numbers for it.</p></li>'+check(q,'left','Turn left','Torque turns this wheel a quarter turn to the robot’s left and holds it there. If it goes right instead, answer No and Torque swaps the directions.','Turn it left',true)+check(q,'right','Turn right','Then Torque turns it a quarter turn to the right of straight.','Turn it right',true);
      const bPod=q=>{const x=(r.pods||{})[q.key]||{};return `${blocks}${q.steer?allowed:''}<ul class="cal-pod-checks">${q.steer?.motor?motorPod(q,x):q.steer?check(q,'tune','Tune the steering',x.pid&&!tuned(x)?'This was tuned with an older version of Torque, which could bounce or stop short on a fast servo. Tune it again.':x.pid?(x.pid.quick?'Tuned well enough to use, but the tune was cut short: a quarter turn takes '+f(x.pid.settle,2)+' s. Tune it again for the full two minutes.':`Tuned and checked both ways: 90° in ${f(x.pid.settle,2)} s${Number.isFinite(x.pid.settle45)?`, 45° in ${f(x.pid.settle45,2)} s`:''}${Number.isFinite(x.pid.settle30)?`, 30° in ${f(x.pid.settle30,2)} s`:''}, each stopping within ${bandOf(r)}° and holding there${x.pid.backed?` (the settings were eased ${x.pid.backed} time${x.pid.backed>1?'s':''} so it holds)`:''}. This pod is ready to use.`):'Point the wheel straight first. Over about two minutes, Torque measures this pod’s friction and speed, then snaps it to 90°, 45° and 30° each way, faster each time, and keeps the fastest settings that stop within the allowed degrees and stay there. When it finishes, the pod is ready to use.','Tune it',true)+check(q,'left','Turn left','The tune already checked this. To see it yourself, Torque turns this wheel a quarter turn to the robot’s left and holds it there. If it goes right instead, answer No and Torque swaps the directions.','Turn it left',tuned(x))+check(q,'right','Turn right','Then Torque turns it a quarter turn to the right of straight.','Turn it right',tuned(x)):(positionServos().some(x=>x.key===q.key)?'<li class="cal-pod-check"><p class="hint">A position servo steers this pod. Calibrate → Robot → Automatic tuning → Chassis tuning sets its straight position and which way it turns.</p></li>':'<li class="cal-pod-check"><p class="hint">Setup gives this pod no absolute encoder, so its steering can’t be checked.</p></li>')}${c.swerve?check(q,'drive',`Drive motor · ${q.motor.name}`,`Torque points this wheel straight and spins it slowly forward. If it rolls backward, answer No and Torque reverses the motor.${x.drive&&q.motor.reversed?' It runs reversed now, so positive power rolls the wheel forward.':''}`,'Spin it',true):`<li class="cal-pod-check" data-state="${x.drive?'pass':'todo'}"><b>${x.drive?'<i class="cal-elec-tick" aria-label="done">✓</i> ':''}Drive motor · ${esc(q.motor.name)}</b><p class="hint">${x.drive?`Checked in Electronics.${q.motor.reversed?' It runs reversed, so positive power rolls the wheel forward.':''}`:'Which way it turns is checked on the Electronics page: press Check it in Electronics, move it there and say whether the wheel rolled forward.'}</p>${x.drive?'':'<div class="button-row"><button type="button" class="primary" data-chassis="to-elec">Check it in Electronics</button></div>'}</li>`}</ul>`;};
      // All the wheels at once, four ways. Each motor by itself is Electronics' check: until every one is done there, nothing moves here.
      const moves=togetherMoves(c),unchecked=pods.filter(q=>!(r.pods||{})[q.key]?.drive),anyRun=runs.size>0;
      const moveItem=m=>{const run=runs.get('move:'+m.id),done=!!r.moves?.[m.id],same=new Set(m.wheels.map(w=>w.does)).size===1;
        const look=same?`<p class="hint">Every wheel ${esc(m.wheels[0].does)}.</p>`:`<ul class="cal-sense-rows">${m.wheels.map(w=>`<li><b>${esc(podName(w.key))}</b> <code>${esc(w.name)}</code> ${esc(w.does)}</li>`).join('')}</ul>`;
        const body=run?.phase==='moving'?`<div class="button-row"><span class="hint">Moving…</span><button type="button" class="secondary" data-chassis="move-stop" data-move="${m.id}">Stop</button></div>`
          :run?.phase==='ask'?`<p><b>Did every wheel do that?</b></p><div class="button-row"><button type="button" class="primary" data-chassis="move-yes" data-move="${m.id}">Yes, all of them</button><button type="button" class="secondary" data-chassis="move-no" data-move="${m.id}">No, one did not</button></div>`
          :`<div class="button-row"><button type="button" class="${done?'secondary':'primary'}" data-chassis="move-go" data-move="${m.id}"${live()&&!anyRun?'':offWhy(!live()?NOT_LIVE:'Another check is moving the robot. Wait for it to finish.')}>${done?'Again':esc(m.label)}</button></div>`;
        return `<li class="cal-pod-check" data-move-check="${m.id}" data-state="${done?'pass':'todo'}"><b>${done?'<i class="cal-elec-tick" aria-label="done">✓</i> ':''}${esc(m.label)}</b>${look}${body}</li>`;};
      const bWheels=unchecked.length&&c.swerve?`<p class="hint">First spin each module’s wheel in its own step above. Then come back here to drive them all together.</p><p class="cal-note">Not spun yet: ${unchecked.map(q=>`${esc(q.label)} (${esc(q.motor.name)})`).join(', ')}.</p>`:unchecked.length?`<p class="hint">First check each motor by itself on the Electronics page (Check them in Electronics, below): move it there and say whether its wheel rolled forward. Then come back here to drive them all together.</p><p class="cal-note">Not checked yet: ${unchecked.map(q=>`${esc(q.label)} (${esc(q.motor.name)})`).join(', ')}.</p><div class="button-row"><button type="button" class="primary" data-chassis="to-elec">Check them in Electronics</button></div>`
        :`<p class="hint">Each motor turns the right way on its own. Now check the whole chassis: Torque drives all the wheels for a second in each of four directions, and you say whether every wheel did what is written.</p>${r.byCamera&&moves.every(m=>!!r.moves?.[m.id])?'<p class="hint" data-chassis-by-camera>The field camera checked these in Calibrate → Field camera → Automatic calibration.</p>':''}${r.byGeneral&&!r.byCamera&&moves.every(m=>!!r.moves?.[m.id])?'<p class="hint" data-chassis-by-general>Checked by General chassis tuning.</p>':''}${blocks}<ul class="cal-pod-checks">${moves.map(moveItem).join('')}</ul>`;
      const spots=r.spots||[],lastSpot=spots.at(-1);
      const b3=what==='nothing'?'<p class="hint">Nothing on this robot measures where it is: add odometry pods, a Pinpoint or an OTOS in Setup → Mechanisms.</p>':
        `<p class="hint">Put the robot on the field, lined up with a tile seam, and press Set zero here: that spot is (0, 0) facing 0°. Then drive or push it around: the map follows it from its sensors (${esc(c.locName)}).${what==='heading'?' This robot only measures its heading.':''}</p>

        <div class="cal-chassis-map"><div class="cal-fieldmap-box" data-chassis-fieldmap></div><div class="cal-chassis-now"><dl class="cal-stats"><div><dt>Forward</dt><dd data-chassis-now="x"></dd></div><div><dt>Left</dt><dd data-chassis-now="y"></dd></div><div><dt>Heading</dt><dd data-chassis-now="h"></dd></div></dl>
          <div class="button-row"><button type="button" class="secondary" data-chassis="zero"${live()?'':' disabled'}>${moving?'Set zero again':'Set zero here'}</button>${trail.length>1?'<button type="button" class="secondary" data-chassis="clear">Clear the trail</button>':''}</div>
          ${what==='position'?`<p class="hint">Drive it to a spot you can measure from the zero, then type where it really is.</p><div class="cal-fields"><div class="cal-field"><label for="cal-spot-x">Really forward · in</label><input id="cal-spot-x" type="number" step="0.5" data-slider="off" value="${esc(r.draftX??'')}"></div><div class="cal-field"><label for="cal-spot-y">Really left · in</label><input id="cal-spot-y" type="number" step="0.5" data-slider="off" value="${esc(r.draftY??'')}"></div></div>
          <div class="button-row"><button type="button" class="secondary" data-chassis="spot"${moving?'':' disabled'}>Compare</button></div>${spotSaid?`<p class="cal-sense-note bad" role="status">${esc(spotSaid)}</p>`:''}`:''}
          ${lastSpot?`<p class="${spotError(lastSpot.real,lastSpot.read)<=PASS_IN?'hint':'cal-sense-note bad'}">It read ${f(lastSpot.read.x)}, ${f(lastSpot.read.y)} for ${f(lastSpot.real.x)}, ${f(lastSpot.real.y)}: ${f(spotError(lastSpot.real,lastSpot.read),2)} in off.${spotError(lastSpot.real,lastSpot.read)<=PASS_IN?'':' More than an inch: calibrate the heading and pods in Electronics, or check the wheel size in Simulate.'}</p>`:''}
          <div class="button-row">${r.placed?'':`<button type="button" class="primary" data-chassis="placed"${what==='position'?(lastSpot&&spotError(lastSpot.real,lastSpot.read)<=PASS_IN?'':' disabled'):moving?'':' disabled'}>Where it is looks right</button>`}</div></div></div>`;
      const start='',volts=m=>now['a:'+m.name];
      const bSteer=`<p class="hint">Turn each pod by hand until its wheel points straight ahead, all the same way round (gears on the same side), then press They all point straight. Torque takes those readings as each pod’s zero.</p>${start}
        <ul class="cal-sense-rows">${steer.map(m=>`<li><b>${esc(m.label)}</b> <code>${esc(m.name)}</code>: now <span data-chassis-volts="${esc(m.name)}"></span> V${Number.isFinite(r.steer?.zero?.[m.name])?` · zero kept at ${f(r.steer.zero[m.name],3)} V`:''}</li>`).join('')}</ul>
        <div class="button-row"><button type="button" class="${r.steer?'secondary':'primary'}" data-chassis="steer"${live()&&steer.every(m=>Number.isFinite(volts(m)))?'':offWhy(!live()?NOT_LIVE:'Waiting for a reading from every encoder.')}>${r.steer?'Set straight again':'They all point straight'}</button></div>`;
      // The IMU, tuned on the robot by Torque Debug (the live readings Electronics runs: TorqueDebugTurn), so nothing is sent to the robot:
      // live heading, a short drive each way to see it follow, the tunings, then four quarter turns by what was found, which the team says land.
      const tt=turnOf(r),want=TURN_WANTS.includes(r.turnWant)?r.turnWant:2,prof=turnProfiles(r),canRun=live()&&!tuneRun&&!runs.size;
      // After a run: the power it kept and how close it stopped, or that none landed (with the robot's one line of what to change).
      const said=x=>!x?'':x.none?`<p class="cal-sense-note bad" data-chassis-imu-result>No power stopped within ±${+(+x.done).toFixed(1)}°.${x.problem?' '+esc(x.problem):''}</p>`:`<p class="cal-sense-result" data-chassis-imu-result>It kept ${Math.round(x.top*100)}% turn power and stopped within ${f(x.worst,1)}° of each target.${x.by==='General chassis tuning'?' Checked by General chassis tuning.':''}</p>`;
      const doing=job=>job==='tune'&&autoTurn?`<div class="button-row"><span class="hint" role="status" data-chassis-auto-left>Turning the robot to its left by itself. Keep clear of it.</span><button type="button" class="secondary" data-chassis="tune-stop">Stop</button></div>`:job==='tune'&&leftOpen?handBody():tuneRun?.job===job?`<div class="button-row"><span class="hint" role="status" data-chassis-tune-state>${esc(tuneRun.state||'Starting…')}</span><button type="button" class="secondary" data-chassis="tune-stop">Stop</button></div>`:'';
      const handBody=()=>`<div class="button-row"><span class="hint" role="status">Turn the robot to its left by hand, as the pop-up says.</span><button type="button" class="secondary" data-chassis="tune-stop">Cancel</button></div>`;
      const starting=!live()&&(waitLive||ds.starting||ds.installing),startSaid='';/* What Torque Debug is doing is said once, in Calibrate's banner (simulation.js debugBanner). */
      const runRow=(mode,label)=>doing(mode)||`<div class="button-row"><button type="button" class="${prof.standard?'secondary':'primary'}" data-chassis="tune-${mode}"${!tuneRun&&!runs.size&&!starting?'':' disabled'}>${starting?'Connecting…':prof.standard?'Run test again':label}</button></div>${startSaid?`<p class="hint${ds.kind==='error'&&!starting?' cal-sense-note bad':''}" role="status">${esc(startSaid)}</p>`:''}`;
      const hl=headLeft(c),lw=globalThis.DeckLinks?.leftWords?.(hl,c.mount)||{said:'',note:''},where=pinHeading(c)?c.pinpoint:c.imu,stale=hubHeading(c)&&c.imuStale;
      const leftSaid=hl?(lw.note?`<p class="cal-sense-note bad" data-chassis-left>${esc(lw.note)}</p>`:'')
        :stale?`<p class="cal-sense-note bad" data-chassis-left="stale">${esc(globalThis.DeckLinks.leftWords(c.imuLeft,c.mount).said)} Run test asks for it first, or do it in ${electronics()} → ${esc(where)}. Turn it left again turns the robot by itself, so put it on the floor with room to turn.</p><div class="button-row"><button type="button" class="secondary" data-chassis="left-again">Turn it left again</button></div>`
        :`<p class="hint" data-chassis-left="none">Torque doesn’t know which way is left on this robot yet. Run test first turns the robot to its left by itself and reads the ${pinHeading(c)?'Pinpoint':'IMU'}, so put it on the floor with room to turn. If that turn is unclear, Torque asks you to turn it by hand. You can also turn it by hand in ${electronics()} → ${esc(where)}.</p>`;
      // The left turn finds only which way is left. Every drive motor's direction as well is Calibrate → General chassis tuning (ui/field-camera-auto.js).
      const imuCalSaid=hl||c.type!=='mecanum'?'':'<p class="hint" data-chassis-imucal>To check all four motors and tune the chassis together, open <button type="button" class="text-button" data-cal-general>Chassis tuning</button>.</p>';
      // Asked to turn left, it turned right (in a tuning, or the check): what Torque saw and what may cause it, and a button for each fix. Nothing is changed for the team.
      const right=prof.turnedRight,swap=canSwap(c);
      // What may cause it. A record carried over from an earlier tuning had no turn by hand, so that is not named. The check landing every
      // turn but turning right first means the record of left and the motors are both the wrong way round: both fixes, in order.
      // The Run test button reads Run test again once there is a tuning: the advice names it as it shows.
      const RUN=prof.standard?'Run test again':'Run test',hand=!!hl&&hl.from!=='tuning',leftCause=hand?`the turn by hand in ${electronics()} may have gone to the right`:'the heading Torque took from an earlier IMU tuning may be the wrong way round';
      const rightText=!right?null:right.check?{saw:'It stopped on every turn, but its first turn was to the right. So Torque’s record of which way is left and the drive motors are both the wrong way round.',
          what:swap?`Press Turn it left again, then press Swap the left and right drive motors, then press ${RUN}.`:`Press Turn it left again, then check which motor is on each wheel in ${electronics()}, then press ${RUN}.`}
        :{saw:`${right.away?'Torque stopped a turn that drove the robot away from where it was asked to go.':'Asked to turn left, the robot turned right.'} ${swap?`The left and right drive motors may be swapped in Setup → Configure, ${leftCause}, or the hub may have been turned round on the robot since then.`:`It may be that ${leftCause}, or that the hub has been turned round on the robot since then. Also check which motor is on each wheel in ${electronics()}.`}`,
          what:swap?`If the motors are swapped, press Swap the left and right drive motors, then press ${RUN}. Pressing it a second time puts them back. ${hand?'If the turn by hand went the wrong way':'To make sure of which way is left'}, press Turn it left again.`:`Press Turn it left again, then press ${RUN}.`};
      const changedSaid=prof.leftChanged&&!prof.turnedRight&&!tuneRun?'<p class="cal-sense-note bad" data-chassis-left-changed>Which way is left changed since IMU tuning ran, so its tuning no longer counts. Press Run test again.</p>':'';
      const rightSaid=changedSaid+(rightText&&!tuneRun?`<div data-chassis-right><p class="cal-sense-note bad">${esc(rightText.saw)}</p><p class="hint">${esc(rightText.what)} Turn it left again turns the robot by itself, so put it on the floor with room to turn.</p>
        <div class="button-row"><button type="button" class="secondary" data-chassis="left-again">Turn it left again</button>${swap?'<button type="button" class="secondary" data-chassis="swap-sides">Swap the left and right drive motors</button>':''}</div></div>`:'');
      // IMU tuning: how close a turn has to end, the turn power the test starts at (100% or 80% until a test has finished once, then
      // 50% to 100%), and Run test. While it runs, what it is doing and Stop; after, one line of what it kept; a problem only when
      // there is something to do about it.
      const powers=prof.standard?.at?TURN_POWERS:[1,.8],most=powers.includes(r.turnMost)?r.turnMost:1;
      const bImu=`<div class="cal-fields"><div class="cal-field"><label for="cal-turn-want">The turn ends within</label><select id="cal-turn-want" data-chassis-turn-want${tuneRun?' disabled':''}>${TURN_WANTS.map(v=>`<option value="${v}"${v===want?' selected':''}>±${v}°</option>`).join('')}</select></div>
        <div class="cal-field"><label for="cal-turn-most">Turn power</label><select id="cal-turn-most" data-chassis-turn-most${tuneRun?' disabled':''}>${powers.map(v=>`<option value="${v}"${v===most?' selected':''}>${Math.round(v*100)}%</option>`).join('')}</select></div></div>
        ${runRow('tune','Run test')}${tuneRun?'':said(prof.standard)}${hl&&!lw.note?'':leftSaid}${imuCalSaid}${rightSaid}${imuSaid?`<p class="hint" role="status" data-chassis-imu-said>${esc(imuSaid)}</p>`:''}`;
      const rr=r.roll,rollRows=rr?.rows?`<ul class="cal-sense-rows">${rr.rows.map(x=>`<li>${x.weak||x.backwards?'<span class="rs-pill warn">Fix it</span>':'<span class="rs-pill ok">Good</span>'} <b>${esc(x.name)}</b>: ${x.ticks} ticks${x.weak?'. It hardly counted: check its encoder cable.':x.backwards?'. It counts backwards: reverse this motor in Setup → Mechanisms, or in your code.':''}</li>`).join('')}</ul>
        <p class="cal-sense-result"><b>${f(rr.ticksPerIn,2)}</b> ticks an inch. The motor and wheel size say ${f(rr.expected,2)}: ${f(Math.abs(rr.errorPct),1)}% ${rr.errorPct>=0?'more':'fewer'}${Math.abs(rr.errorPct)>15?'. That far apart, check the drive motor and wheel size in Setup → Mechanisms':''}.</p>`:rr?.problem?`<p class="cal-sense-note bad">${esc(rr.problem)}</p>`:'';
      const bRoll=`<p class="hint">Optional: without it Torque uses the motor’s and the wheel’s own numbers. Put the robot on the floor${c.swerve?' with its wheels pointing straight ahead':''}, its back on a tile seam. Press Start, push it straight forward ${PUSH_IN} in (two tiles), then press Done. Torque counts the encoder ticks in an inch of floor, which is what makes a distance in autonomous come out right.</p>${start}
        <div class="button-row">${rollFrom?`<button type="button" class="primary" data-chassis="roll-done">Done</button><button type="button" class="secondary" data-chassis="roll-cancel">Cancel</button><span class="hint">Counted about <span data-chassis-rolled>0.0</span> in</span>`:`<button type="button" class="${rr?.ok?'secondary':'primary'}" data-chassis="roll-start"${live()?'':' disabled'}>${rr?'Measure again':'Start'}</button>`}</div>${rollFrom?'':rollRows}`;
      const code=codeOf({ch:c,rec:r,links:links(),steer,servos:positionServos(),config:opts.config?.()||'',date:new Date().toLocaleDateString('en-CA'),more:opts.moreCode?.()||null});
      const bCode=`<li class="cal-chassis-step" data-chassis-step="code" data-state="info"><div class="cal-hub-head"><h4>Use it in your code</h4></div><p class="hint">Everything Calibrate measured for the chassis, mechanisms and cameras, in one Java class for your own robot code. It builds in OnBot Java as it is: put it on the robot, or save it as a file. A number that hasn’t been checked yet says so in a comment beside it.</p><pre class="cal-cam-code cal-chassis-code" data-chassis-code>${esc(code)}</pre><div class="button-row">${opts.sendCode?`<button type="button" class="primary" data-chassis="send-code"${codeSending?' disabled':''}>${codeSending?'Sending…':'Put it on the robot (OnBot Java)'}</button>`:''}${opts.saveFile?'<button type="button" class="secondary" data-chassis="save-code">Save as a file…</button>':''}<button type="button" class="secondary" data-chassis="copy">Copy</button><span class="hint" role="status" data-chassis-saved>${esc(codeSaid)}</span></div></li>`;
      const T=globalThis.DeckChassisTeleop,tele=T?teleop(c,steer):null,map=T?T.mapOf(mapNow()):{},pickMap=(k,label)=>`<div class="cal-field"><label for="cal-map-${k}">${label}</label><select id="cal-map-${k}" data-chassis-map="${k}">${Object.entries(T.MAP[k]).map(([v,t])=>`<option value="${v}"${map[k]===v?' selected':''}>${esc(t)}</option>`).join('')}</select></div>`;
      const bDrive=!T?'':`<li class="cal-chassis-step" data-chassis-step="drive" data-state="info"><div class="cal-hub-head"><h4>Drive it</h4></div><p class="hint">A TeleOp for just this chassis, written from everything checked here. Choose what the controller does, then press Send to the robot. It shows up in Drive as “${esc(T.OP_MODE)}”. For a TeleOp that runs your mechanisms too, use Export → TeleOp.</p>
        <div class="cal-fields cal-drive-map">${pickMap('drive','Drive with')}${pickMap('turn','Turn with')}${pickMap('field','Forward means')}${pickMap('spin','Spin on the spot')}${c.swerve?pickMap('lock','Lock the wheels'):''}${pickMap('slow','Slow button')}${pickMap('reset','Set heading to 0')}</div>
        ${tele.error?`<p class="cal-sense-note bad">${esc(tele.error)}</p>`:s.every(x=>x.state==='pass')?'':'<p class="cal-note">Some checks above aren’t done yet, so the TeleOp uses Torque’s guesses for what they would set.</p>'}
        <div class="button-row"><button type="button" class="primary" data-chassis="send"${tele.error||sending?' disabled':''}>${sending?'Sending…':'Send to the robot'}</button>${sent?`<span class="hint" role="status">${esc(sent)}</span>`:''}</div>
        ${tele.source?`<details class="usb-facts"><summary>See the code</summary><pre class="cal-cam-code cal-chassis-code">${esc(tele.source)}</pre></details>`:''}</li>`;
      const podOf=id=>pods.find(q=>'pod:'+q.key===id),title=id=>({gone:opts.motionModule?.()?'A name in Setup is missing on MotionModule':'A name in Setup is not on the Control Hub',steer:'Point the wheels straight',wheels:'All wheels together',imu:'IMU tuning',roll:'How far it rolls',field:'Where it is on the field'})[id]||`${podOf(id).label} pod`,body=id=>(opts.motionModule?.()&&MM_SAID[id]?`<p class="hint" data-chassis-mm="${id}">${esc(MM_SAID[id])}</p>`:null)??({gone:bGone,steer:bSteer,wheels:bWheels,imu:bImu,roll:bRoll,field:b3})[id]??bPod(podOf(id));
      const html=`<section class="cal-card cal-chassis"><div class="cal-hub-head"><h2>Chassis</h2>${s.filter(x=>!x.extra).every(x=>x.state==='pass')?`<span class="rs-pill ok">${s.every(x=>x.state==='pass')?'Calibrated':'Good to use'}</span>`:''}</div><ol class="cal-chassis-steps">${s.map((x,i)=>step(i+1,title(x.id),x.state,x.state==='locked'?'':body(x.id),x.id)).join('')}${gone.length?'':bCode+bDrive}</ol></section>`;
      if(box.dataset.html!==html){const focus=document.activeElement?.id;box.dataset.html=html;box.innerHTML=html;if(focus)document.getElementById(focus)?.focus();}
      livePaint();}
    // What moves with every reading (the map, where it is, the steering encoders' volts), drawn into its place. The steps
    // around it are rebuilt only when something else changes, so a box being typed in keeps its caret and Calibrate's list
    // keeps one step showing.
    function livePaint(){if(!box)return;const map=box.querySelector('[data-chassis-fieldmap]');if(map){const svg=field();if(map._svg!==svg){map._svg=svg;map.innerHTML=svg;}}
      for(const [k,unit] of [['x',' in'],['y',' in'],['h','°']]){const el=box.querySelector(`[data-chassis-now="${k}"]`);if(el){const t=`${f(pose?.[k])}${unit}`;if(el.textContent!==t)el.textContent=t;}}
      const now=debug?.values?.()||{};for(const el of box.querySelectorAll('[data-chassis-volts]')){const t=f(now['a:'+el.dataset.chassisVolts],3);if(el.textContent!==t)el.textContent=t;}}
    // Live: the pose follows every reading; the map redraws once a frame at most.
    function follow(){if(off||!debug?.listen)return;off=debug.listen((_f,v)=>{
      seenAt=performance.now();for(const fn of taps.values())fn(v,_f);if(_f?.tt)turnFrame(_f.tt);
      {const el=box.querySelector('[data-chassis-heading]');if(el){const t=headingText(v);if(el.textContent!==t)el.textContent=t;}}
      for(const el of box.querySelectorAll('[data-chassis-volts]'))el.textContent=f(v['a:'+el.dataset.chassisVolts],3);
      if(turnRun){const y=v[turnRun.key];if(Number.isFinite(y)){let d=y-turnRun.last;d-=360*Math.round(d/360);turnRun.total+=d;turnRun.last=y;const el=box.querySelector('[data-chassis-turned]');if(el)el.textContent=f(turnRun.total,1);}}
      if(rollFrom){const el=box.querySelector('[data-chassis-rolled]'),x=rollOf(ch(),rollFrom,v);if(el)el.textContent=f(Number.isFinite(x.ticksPerIn)?x.ticksPerIn*PUSH_IN/ch().nominalTicksPerIn:0);}
      // A pod on its way to a quarter turn: there once its encoder has stayed within the tolerance, or not after 6 s.
      for(const [podKey,run] of runs){if(run.phase!=='moving'||run.kind==='drive'||run.kind==='tune'||run.kind==='move')continue;const d=steerAngle(v['a:'+run.name],run.target,run.span,run.sense)*(run.kind==='right'?-1:1),t=tolOf(rec());/* d: past the target (+) or short of it (-), the way it was turning */run.hits=d<=t.plus&&d>=-t.minus?run.hits+1:0;
        if(run.hits>=10||performance.now()-run.at>6000){runs.set(podKey,{...run,phase:'ask',reached:run.hits>=10,off:d});if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;paint();});}}}
      const was=ready;ready=steerOf(ch()).map(m=>Number.isFinite(v['a:'+m.name])?1:0).join('');if(ready!==was&&!queued){queued=true;requestAnimationFrame(()=>{queued=false;paint();});}
      if(!track?.zeroed)return;const q=track.update(v);if(!q)return;pose=q;const last=trail.at(-1);if(Number.isFinite(q.x)&&(!last||Math.hypot(q.x-last.x,q.y-last.y)>.5)){trail.push({x:q.x,y:q.y});if(trail.length>600)trail.shift();}
      if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;paint();});}});}
    const save=()=>{opts.save();paint();};
    // The chassis as the TeleOp needs it: each pod with what was checked on it, or each drive motor.
    // What the chassis TeleOp is written from (DeckChassisTeleop.teleopOf's input): the TeleOp tab adds the mechanisms to it.
    function teleopIn(c,steer){const r=rec(),robot=p().robot||{},L=robot.length||17,W=robot.width||17,at=k=>({x:/front/i.test(k)?L/2:/back/i.test(k)?-L/2:0,y:/left/i.test(k)?W/2:/right/i.test(k)?-W/2:0});
      // Calibrate's measured mounting, else the exact turn Setup → Mechanisms found in the CAD for a hub off square (DeckSensorPlace.exactMount).
      const exact=globalThis.DeckSensorPlace?.exactMount?.(p().robot||{},opts.C)||null;
      const measured=r.mount?.[c.imu],setup=opts.C?.hubMounting?.(p().robot||{}),found=measured&&(!setup||measured.logo===setup.hubLogo&&measured.usb===setup.hubUsb)?measured:null,common={robot,imu:{name:c.imu,scale:imuFactor(c),...(globalThis.DeckHubMount&&(found||exact)?{mount:globalThis.DeckHubMount.javaOf(found||exact)}:{})},...(c.pinpointImu&&!steer.length?{pinpoint:{name:c.pinpoint,scale:c.pinpointSign||1}}:{}),map:mapNow(),turn:turnOf(r),config:opts.config?.()||'',date:new Date().toLocaleDateString('en-CA')};
      // A differential swerve: each module's two motors, with what Chassis tuning measured on it (DeckChassisTeleop.diffPods).
      if(/^diffSwerve/.test(c.type||'')){const d=globalThis.DeckChassisTeleop?.diffPods?.(p(),r);if(d)return {...common,kind:'swerve',pods:d};}
      // A module a position servo steers (no encoder on its output shaft) is sent to positions: Calibrate's straight and servoSense for it.
      // A steering tune measured on the simulated robot (pid.sim) is never the real pod's: such a pod gets the gentle untuned numbers.
      let rows=[];try{rows=c.swerve?HW()?.rows?.(p())||[]:[];}catch{rows=[];}const held=globalThis.DeckChassisTeleop?.positionSteer?.(rows,HW())||[],heldOf=q=>held.find(h=>h.key==='robot.steer'+q.key[0].toUpperCase()+q.key.slice(1));
      if(steer.length||held.length)return ({...common,kind:'swerve',tolerance:+(bandOf(r)*.6).toFixed(2),pods:podsOf(c,steer).map(q=>{const sv=heldOf(q);if(sv)return {label:q.label,drive:q.motor.name,reversed:q.motor.reversed,...at(q.key),steer:'servo',servo:sv.servo,range:sv.range,speed:sv.speed,straight:r.steer?.straight?.[sv.servo],servoSense:(r.pods||{})[q.key]?.servoSense};const st=q.steer,x=(r.pods||{})[q.key]||{},per=(st?.volts||3.3)/360,k0=STEER_DEFAULT,pid=tuned(x)&&!x.pid.sim&&x.pid.leadP>0&&x.pid.rP>0?x.pid:{...k0,g:x.pid?.g,vP:k0.vP/3.3*(st?.volts||3.3),vN:k0.vN/3.3*(st?.volts||3.3),slope:k0.slope/3.3*(st?.volts||3.3),vmax:k0.vmax/3.3*(st?.volts||3.3),rP:80*per,rN:80*per,zone:8*per,ease:1*per,still:12*per},sense=x.sense||1;
        return {label:q.label,drive:q.motor.name,reversed:q.motor.reversed,servo:st?.servo,encoder:st?.name,...(st?.motor?{motor:true}:{}),...at(q.key),zero:r.steer?.zero?.[st?.name],encoderSign:sense,servoSign:(pid.g??(st?gOf(st):1))*sense,gain:pid.kP,leadP:pid.leadP,leadN:pid.leadN,creepP:pid.cP,creepN:pid.cN,creepSpeedP:+(pid.vP/per).toFixed(1),creepSpeedN:+(pid.vN/per).toFixed(1),
          slope:+(pid.slope/per).toFixed(1),top:+(pid.vmax/per).toFixed(1),pushP:+(pid.rP/per).toFixed(1),pushN:+(pid.rN/per).toFixed(1),zone:+(pid.zone/per).toFixed(2),ease:+((pid.ease||0)/per).toFixed(2),still:+(pid.still/per).toFixed(1),lag:pid.lag||.14,volts:st?.volts||3.3};})});
      return ({...common,kind:c.type==='mecanum'?'mecanum':['tank','tank2'].includes(c.type)?'tank':c.type,motors:c.motors,...(r.comp?{comp:r.comp}:{})});}
    const teleop=(c,steer)=>globalThis.DeckChassisTeleop.teleopOf(teleopIn(c,steer));
    // One choice of the controller mapping: kept with the chassis's calibration (which way is forward lives in Setup).
    const setMap=(k,v)=>{const r=rec();if(k==='field'){const robot=p().robot;if(robot)robot.driveStyle=v==='yes'?'field':'robot';}else r.map=globalThis.DeckChassisTeleop.mapOf({...r.map,[k]:v});sent='';save();};
    // Holds a pod's wheel at an angle from straight (left positive) with Torque Debug's loop; null with no encoder or no zero.
    function hold(q,deg,pid){const st=q.steer,z=rec().steer?.zero?.[st?.name];if(!st||!Number.isFinite(z))return null;const x=podRec(q.key),span=st.volts||3.3,target=steerTarget(z,deg,span,x.sense||1);pid=pid||(tuned(x)?x.pid:null);send(steerLoop(st,target,pid?.g??gOf(st),span,pid||STEER,bandOf(rec())));return {target,span,name:st.name,sense:x.sense||1};}
    // A pod tunes itself: the least power that moves it and which way (a few degrees), its speed at a steady power, gains
    // from those, then test turns of 45° that are slowed down until one neither swings past nor hunts.
    // A tune never ends silently: if the robot's live readings stop for 3 s, or anything goes wrong, it stops the servo,
    // says why and frees the other checks. The quick search's gains are kept as soon as they are found, so a long tune cut
    // short still leaves the pod tuned (and Turn it left / right open).
    const NO_READINGS='NO_READINGS',noReadings=()=>{if(!live()||performance.now()-seenAt>3000)throw Error(NO_READINGS);};
    // Readings that stop in a tune's first seconds usually mean the robot's program was restarted under it (Torque puts a
    // newer Torque Debug on the robot by itself): the tune waits for them to come back, steadily, and starts again.
    // Not after the connection to the robot was lost, though: a cable that came out and went back in must not start the servo
    // turning again with nobody pressing for it. That tune is over, and says so.
    const lostSince=t=>{const end=debug?.state?.().ended;return !!end&&end.why==='lost'&&end.at>=t;};
    const flowing=async(run,began)=>{let since=0;for(const t0=performance.now();performance.now()-t0<75000;){await new Promise(r=>setTimeout(r,150));if(runs.get(run.pod)!==run||lostSince(began))return false;
      if(live()&&performance.now()-seenAt<500){since||=performance.now();if(performance.now()-since>2500)return true;}else since=0;}return false;};
    async function tune(q,long=false){for(let attempt=0;;attempt++){const t0=performance.now();try{await tuneBody(q,long);return;}catch(e){const run=runs.get(q.key);if(!run||run.kind!=='tune')return;const st=q.steer;if(st)still(st);freeFloor(q.key);taps.delete(q.key);
      if(e?.message===NO_READINGS&&attempt<2&&performance.now()-t0<25000&&!lostSince(t0)){run.note='Waiting for the robot’s readings to come back…';paint();if(await flowing(run,t0))continue;if(runs.get(q.key)!==run)return;}
      runs.delete(q.key);
      const kept=!!podRec(q.key).pid;told=q.label+': '+(e?.message===NO_READINGS?`The robot stopped sending readings partway through, so tuning stopped.${kept?' The settings found so far are kept.':''} Once Calibrate says nothing about Torque Debug above, tune the pod again.`:`Tuning stopped: ${e?.message||e}.${kept?' The settings found so far are kept.':''} Tune it again.`);paint();return;}}}
    // One pod at a time has the floor. A servo drawing current pushes every pod's encoder voltage up (1.5° at full power,
    // more for an instant), so a pod is measured and judged only while the others are still: pods tuned together take
    // turns, move by move, and each one's two minutes count only its own.
    const floor=[],freeFloor=key=>{const i=floor.indexOf(key);if(i>=0)floor.splice(i,1);};
    const takeFloor=async(key,alive)=>{floor.push(key);const t0=performance.now();for(;;){while(floor.length&&floor[0]!==key&&!runs.has(floor[0]))floor.shift();if(floor[0]===key||!alive())break;await new Promise(r=>setTimeout(r,25));}return performance.now()-t0;};
    let burstId=Math.floor(performance.now())%100000;
    async function tuneBody(q,long=false){const st=q.steer,span=st.volts||3.3,per=span/360,key='a:'+st.name,mine={pod:q.key,kind:'tune',phase:'moving',note:'Reading the encoder at rest…'};runs.set(q.key,mine);const T={},began=performance.now();let waited=0;taps.set(q.key,(v,fr)=>T.tap?.(v,fr));told='';follow();paint();
      const alive=()=>runs.get(q.key)===mine,sleep=ms=>new Promise(r=>setTimeout(r,ms)),short=(a,b)=>{let t=(b-a)/span;t-=Math.round(t);return t*span;},say=t=>{mine.note=t;const el=box.querySelector(`[data-chassis-doing][data-pod="${CSS.escape(q.key)}"]`);if(el)el.textContent=t;};
      const fail=text=>{if(!alive())return;still(st);freeFloor(q.key);taps.delete(q.key);runs.delete(q.key);told=q.label+': '+text;paint();};
      // Right after Torque Debug is put on the robot again (an update does it) the readings take a few seconds to start.
      if(performance.now()-seenAt>1000){say('Waiting for the robot’s readings to start…');for(const t0=performance.now();alive()&&performance.now()-seenAt>1000&&performance.now()-t0<45000;)await sleep(100);if(!alive())return;
        if(performance.now()-seenAt>1000)return fail('The robot is not sending readings. Check the cable, wait until Calibrate says nothing about Torque Debug above, then tune it again.');await sleep(600);}
      if(floor.length)say('Waiting for the other pod to finish measuring…');waited+=await takeFloor(q.key,alive);if(!alive())return freeFloor(q.key);
      // First the encoder at rest (servo off): wiggles that small are the encoder, not the wheel.
      say('Reading the encoder at rest…');const still=[];T.tap=v=>{if(Number.isFinite(v[key]))still.push(v[key]);};await sleep(700);T.tap=null;if(!alive())return;
      const noise=still.length>3?Math.min(3,(Math.max(...still.map(x=>short(still[0],x)))-Math.min(...still.map(x=>short(still[0],x))))/per):0,moveV=Math.max(1,noise*2)*per;
      // Then the pod itself, measured on the robot (a burst: one power for a set time, then off), where the timing is exact;
      // through the cable the readings come tens of ms late. v: the reading's speed as the power went off; c: how far it
      // went on after; t: how far in all.
      const burst=async(power,secs)=>{const id=++burstId;let got=null;T.tap=(_v,fr)=>{const b=fr?.bu?.find?.(x=>x.n===id&&x.a===st.servo);if(b?.done)got=b;};
        send(['B',st.servo,'ana:'+st.name,power.toFixed(3),secs,moveV.toFixed(5),span,id].join('\t'));for(const t0=performance.now();alive()&&!got&&performance.now()-t0<secs*1000+1800;await sleep(20))noReadings();T.tap=null;return got;};
      const noBurst='The robot did not answer a test burst. Put Torque Debug on the robot again in Setup → Debug, then tune it again.';
      // The power that starts it, each way: short bursts, 1.5% more each time, until one turns the wheel.
      const startOf=async sign=>{for(let u=.03;u<=.5&&alive();u+=.015){const b=await burst(sign*u,.15);if(!b)return null;if(Math.abs(b.t)>moveV)return {u:+u.toFixed(3),dir:Math.sign(b.t)};}return {u:0,dir:0};};
      say('Finding the power that starts it turning…');const sP=await startOf(1);if(!alive())return;if(!sP)return fail(noBurst);const sN=await startOf(-1);if(!alive())return;if(!sN)return fail(noBurst);
      if(!sP.u&&!sN.u)return fail(`${st.servo} did not move ${st.name} at half power. Check their cables, or run Calibrate → Robot → Chassis tuning to find which encoder moves with this module.`);
      const g=sP.u?sP.dir:-sN.dir;
      // The creep: 1% over that, for half a second from rest. It has to keep the wheel turning (20°/s or more), or it gets
      // more. It is kept low: the nudges use it, and a gentle push makes the smallest step.
      const creepOf=async(sign,from)=>{let c=from+.01;for(let i=0;i<5&&alive();i++,c+=.015){const b=await burst(sign*c,.45);if(!b)return null;if(Math.abs(b.v)>=20*per)return {c:+c.toFixed(3),v:Math.abs(b.v)};}return {c:+Math.min(.6,c).toFixed(3),v:20*per};};
      say('Measuring its slowest turn…');const cP=await creepOf(1,sP.u||sN.u);if(!alive())return;if(!cP)return fail(noBurst);const cN=await creepOf(-1,sN.u||sP.u);if(!alive())return;if(!cN)return fail(noBurst);
      // Its speed a tenth of power over the creep (how much speed power buys), then flat out three times each way: the top speed,
      // and how long it takes to stop from it (how far it went on after the power went off, over that speed).
      say('Measuring how fast it turns and stops…');const mids=[];for(const [sign,x] of [[1,cP],[-1,cN]]){const b=await burst(sign*Math.min(1,x.c+.1),.3);if(!alive())return;if(!b)return fail(noBurst);mids.push((Math.abs(b.v)-x.v)/.1);}
      const tops=[],stops={1:[],[-1]:[]};for(const sign of [1,-1,1,-1,1,-1]){const b=await burst(sign,.22);if(!alive())return;if(!b)return fail(noBurst);const v=Math.abs(b.v);if(v>40*per){tops.push(v);stops[sign].push(Math.abs(b.c)/v);}}
      if(!tops.length)return fail(`${st.name} barely moved at full power. Check that the encoder turns with the wheel, then tune it again.`);
      // A push from rest: the creep power for 60 ms, twice each way, turn about. How far the wheel went in all, over that time.
      say('Measuring a push from rest…');const rests={1:[],[-1]:[]};for(const sign of [1,-1,1,-1]){const c=sign>0?cP.c:cN.c;let b=await burst(sign*c,.06),t=.06;if(!alive())return;if(b&&Math.abs(b.t)<=moveV){b=await burst(sign*c,.12);t=.12;if(!alive())return;}if(!b)return fail(noBurst);if(Math.abs(b.t)>moveV)rests[sign].push(Math.abs(b.t)/t);}
      const avg=a=>a.reduce((t,x)=>t+x,0)/a.length,mid=a=>a.length?[...a].sort((x,y)=>x-y)[a.length>>1]:NaN,vmax=avg(tops),slopes=mids.filter(x=>x>50*per),slope=slopes.length?avg(slopes):Math.max(100*per,(vmax-Math.max(cP.v,cN.v))/.3);
      const band=bandOf(rec()),lead0={},base={...steerGains({cP:cP.c,cN:cN.c,vP:Math.min(cP.v,vmax*.5),vN:Math.min(cN.v,vmax*.5),slope,vmax,stopP:mid(stops[1]),stopN:mid(stops[-1]),rP:rests[1].length?avg(rests[1]):NaN,rN:rests[-1].length?avg(rests[-1]):NaN,noise:noise*per,span}),g,trimP:0,trimN:0};lead0.P=base.leadP;lead0.N=base.leadN;
      freeFloor(q.key);
      // Snap tests: the pod is sent straight to each angle at once, as the stick sends it, and has to get there inside the
      // band and stay. One move: over once it has stayed inside the band for watch seconds, 1.6 s more at most. It is judged
      // on the middle of each three readings, while it has the floor.
      let n=0;const med3=(a,b,c)=>Math.max(Math.min(a,b),Math.min(Math.max(a,b),c));
      const turn=async(pid,watch=.3,deg=0)=>{waited+=await takeFloor(q.key,alive);if(!alive()){freeFloor(q.key);return null;}
        const h=hold(q,deg,pid);n++;const raw=[],trace=[],t0=performance.now();let stop=null;T.tap=(v,fr)=>{const x=fr?.ql?.find?.(k=>k.a===st.servo)?.x;if(x&&x[0]>=1&&!stop&&performance.now()-t0>80)stop={err:x[1]/per,way:x[2]>0?'P':'N',full:!!x[3]};if(!Number.isFinite(v[key]))return;raw.push(steerAngle(v[key],h.target,span));const k=raw.length;trace.push([(performance.now()-t0)/1000,k<3?raw[k-1]:med3(raw[k-3],raw[k-2],raw[k-1])]);};
        seenAt=Math.max(seenAt,t0);try{for(;alive()&&performance.now()-t0<1600+watch*1000;await sleep(40)){noReadings();const now=stepStats(trace,band,noise);if(now&&now.settle!==null&&now.held>watch)break;}}finally{T.tap=null;freeFloor(q.key);}
        const stats=stepStats(trace,band,noise);return stats&&{...stats,stop};};
      // A set of moves with one set of gains, counted by its worst move (the slowest to settle, the furthest past, the most
      // crossings): a pod is as quick as its slowest turn, big or small, left or right.
      const worstOf=list=>!list||list.some(x=>!x)?null:{overshoot:Math.max(...list.map(x=>x.overshoot)),crossings:Math.max(...list.map(x=>x.crossings)),settle:list.some(x=>x.settle===null)?null:Math.max(...list.map(x=>x.settle)),held:Math.min(...list.map(x=>x.held)),hunt:Math.max(...list.map(x=>x.hunt||0)),swing:Math.max(...list.map(x=>x.swing||0)),...(noise?{noise:+noise.toFixed(2)}:{})};
      const moves=async(pid,list,watch=.3)=>{const out=[];for(const d of list){if(!alive())return null;const far=Math.abs(d-at0)>=80,way=wayOf(d),x=await turn(pid,watch,d);if(!x)return null;out.push({...x,way,far});}return out;};
      // A move landed when it got inside the band and stayed for as long as it was watched, without swinging far past or
      // going back and forth. Coming back from a little past still counts: what matters is how soon it is there for good.
      // (This pod's smallest step is about a degree, so a landing is sometimes one nudge long.)
      const far=Math.max(6,band*3),landed=(x,hold)=>!!x&&x.settle!==null&&(x.held??hold)>=hold&&x.overshoot<=far&&x.crossings<=4&&!((x.hunt||0)>=4&&(x.swing||0)>Math.max(.6,2*(x.noise||0)));
      const cost1=(x,hold)=>!x?9:!landed(x,hold)?5+x.overshoot*.1+x.crossings*.2:x.settle+Math.max(0,x.overshoot-band)*.04;
      const good=(list,watch)=>!!list&&list.length>0&&list.every(x=>landed(x,watch*.8)),costSet=(list,watch)=>!list?9:!list.length?0:(good(list,watch)?0:5)+Math.max(...list.map(x=>cost1(x,watch*.8)))*.5+list.reduce((t,x)=>t+cost1(x,watch*.8),0)/list.length*.5,costWay=(list,watch,way)=>costSet(list.filter(x=>x.way===way),watch);
      // What the search moves: a trim on each way's stop time (a longer one brakes sooner). Which way a move needs the
      // servo's power is known from its angles, so each set of moves scores the two trims separately.
      const S90=[90,0,-90,0],S45=[45,0,-45,0],S30=[30,0,-30,0],TRIM=[-.03,.06],sense=podRec(q.key).sense||1;
      const gains=(pid,tP,tN)=>{const c=t=>+Math.max(TRIM[0],Math.min(TRIM[1],t)).toFixed(4),lead=x=>+Math.max(LEAD[0],Math.min(LEAD[1],x)).toFixed(4);tP=c(tP);tN=c(tN);return {...pid,trimP:tP,trimN:tN,leadP:lead(lead0.P+tP),leadN:lead(lead0.N+tN)};};
      let at0=0;const wayOf=deg=>{const w=g*sense*Math.sign(deg-at0)>=0?'P':'N';at0=deg;return w;};
      const log=(what,pid,stats)=>{(globalThis.__torqueTuneLog??=[]).push({pod:q.key,t:+((performance.now()-began)/1000).toFixed(1),what,pid:pid&&{K:pid.kP,trim:`${pid.trimP}/${pid.trimN}`,leadP:pid.leadP,leadN:pid.leadN},stats});};log('measured',base,{sP,sN,cP,cN,rests,mids:mids.map(x=>+(x/per).toFixed(0)),tops:tops.map(x=>+(x/per).toFixed(0)),stops,noise,base});
      await turn(base,.2,0);if(!alive())return;
      // The stop times are corrected straight from where the braking stops land (the robot reports each one): a full-speed
      // approach should leave the wheel a degree short, where one small push or none finishes it. Each way's stop time
      // moves by the miss over the top speed, part of the way each time, so one odd stop does not throw it.
      const AIM=1,fix=(pid,list,part)=>{const t={P:pid.trimP,N:pid.trimN};for(const w of ['P','N']){const errs=list.filter(x=>x.stop&&x.stop.full&&x.stop.way===w).map(x=>x.stop.err);if(errs.length)t[w]+=Math.max(-.012,Math.min(.012,part*(AIM-avg(errs))*per/vmax));}return gains(pid,t.P,t.N);};
      // First, numbers that land the quarter turns at all, correcting as it goes.
      let first=null,lastSet=null;
      for(let pid=base,i=0;i<7&&alive();i++){say(`Quarter turns, try ${i+1}…`);const list=await moves(pid,S90,.3);if(!alive()||!list)return;lastSet=worstOf(list);log('first '+(i+1),pid,{stops:list.filter(x=>x.stop?.full).map(x=>x.stop.way+f(x.stop.err,1)).join(' '),set:list});
        if(good(list,.3)){first={pid,stats:lastSet,cost:costSet(list,.3),list};break;}
        pid=fix(pid,list,.8);}
      if(!alive())return;
      if(!first){hold(q,0,base);return fail(`It could not stop within ${band}° and stay there: the last turn went ${f(lastSet?.overshoot,1)}° past and crossed the target ${lastSet?.crossings??0} times. This pod’s smallest step seems bigger than ${band}°. Allow more in the settings above (try ${Math.min(5,band*2)}°), or check that it turns freely and its encoder is tight, then tune it again.`);}
      // Kept at once, and the pod is good to go from here: it has just turned a quarter turn each way, landed inside the
      // band and stayed, which is what Turn left and Turn right check. A tune cut short after this still leaves it working.
      const keep=(pid,more)=>{const {trimP,trimN,...k}=pid;return {...k,v:PID_V,vmaxDeg:Math.round(vmax/per),turns:n,noise:+noise.toFixed(2),...more};};
      {const x=podRec(q.key);x.pid=keep(first.pid,{settle:first.stats.settle,overshoot:first.stats.overshoot,quick:true});x.left=true;x.right=true;opts.save();}
      // Then three stages inside the two minutes: quarter turns, then 45°, then 30° (each with a quarter turn in every
      // test), the stop times corrected after every set, by less each stage as they close in.
      const at=()=>(performance.now()-began-waited)/1000,left=()=>Math.max(0,Math.ceil(120-at()));
      let top={pid:fix(first.pid,first.list,.6),stats:first.stats,cost:first.cost};
      for(const [name,list,until,part] of [['90°',S90,44,.5],['45°',[...S45,90,0],66,.35],['30°',[...S30,-90,0],88,.25]]){if(!alive())return;
        while(alive()&&at()<until){say(`Snapping to ${name} and back · ${left()} s left · slowest move ${f(top.stats.settle,2)} s`);
          const set=await moves(top.pid,list,.25);if(!alive()||!set)return;log('stage '+name,top.pid,{cost:costSet(set,.25).toFixed(2),stops:set.filter(x=>x.stop?.full).map(x=>x.stop.way+f(x.stop.err,1)).join(' '),set});
          top={pid:fix(top.pid,set,part),stats:worstOf(set),cost:costSet(set,.25)};}}
      if(!alive())return;
      // The last word: every move again with the chosen numbers, each watched for a good half second after it arrives. If
      // any does not land and stay, the stop times are corrected once more and it is checked again; the set that did best is kept.
      const ALL=[...S90,...S45,...S30],CHECK=[...S90,...S30];let done=null,backed=0,tried=[];
      for(let pid=top.pid;alive()&&backed<=2;backed++){
        say(`Checking that every move holds${backed?` again`:''}…`);const set=await moves(pid,backed?CHECK:ALL,.7);if(!alive()||!set)return;log('check '+backed,pid,set);
        const missed=set.filter(x=>!landed(x,.5)).length;tried.push({pid,set,missed,cost:costSet(set,.7),full:!backed});if(!missed)break;
        pid=fix(pid,set,.5);}
      if(!alive())return;
      done=tried.sort((a,b)=>a.missed-b.missed||a.cost-b.cost)[0];backed=tried.indexOf(done);const slowOnes=done.set.filter(x=>!landed(x,.5));
      // Done: the pod is good to go (it has been since the quarter turns first landed). When a move was still slow to
      // settle in the last check, the pod is tuned all the same, and it says so, so the team can look at that spot.
      const settled=list=>list.filter(x=>x.settle!==null),slow=list=>settled(list).length?Math.max(...settled(list).map(x=>x.settle)):null,st90=slow(done.set.slice(0,4)),st45=done.full?slow(done.set.slice(4,8)):null,st30=slow(done.set.slice(done.full?8:4)),all=worstOf(done.set);
      const x=podRec(q.key);x.pid=keep(done.pid,{...(st90!==null?{settle:+st90.toFixed(2)}:{}),...(st45!==null?{settle45:+st45.toFixed(2)}:{}),...(st30!==null?{settle30:+st30.toFixed(2)}:{}),overshoot:all.overshoot,hunt:all.hunt,swing:all.swing,...(backed?{backed}:{}),...(slowOnes.length?{slow:slowOnes.length}:{}),secs:Math.round(at())});
      x.left=true;x.right=true;hold(q,0);freeFloor(q.key);taps.delete(q.key);runs.delete(q.key);
      if(slowOnes.length)told=`${q.label}: tuned and ready to use. ${slowOnes.length} of the last ${done.set.length} test moves took longer than usual to settle within ${band}°, which a tight spot in the pod’s turn can cause. If it should be quicker, tune it again or allow more in the settings above.`;
      save();}
    // Stopping one pod stops only its servo and motor; with no pod, everything (the TeleOp send, leaving the page).
    const stop=key=>{if(key){const r=runs.get(key);if(!r)return;clearInterval(r.timer);runs.delete(key);taps.delete(key);freeFloor(key);if(r.kind==='move')return void send('X');const c=ch(),q=podsOf(c,steerOf(c)).find(x=>x.key===key);if(q?.steer)still(q.steer);if(q)send(`M\t${q.motor.name}\t0`);return;}
      for(const r of runs.values())clearInterval(r.timer);runs.clear();taps.clear();floor.length=0;send('X');if(tuneRun){clearInterval(tuneRun.timer);tuneRun=null;}};
    // Each pod's checks run on their own: several pods can be tuned, turned or spun at once.
    function go(q,kind){told='';if(runs.has(q.key))return;if(kind==='tune'||kind==='deep')return q.steer?.motor?undefined:void tune(q,kind==='deep');
      if(kind!=='drive'){const h=hold(q,kind==='left'?90:-90);if(!h)return;runs.set(q.key,{pod:q.key,kind,phase:'moving',hits:0,at:performance.now(),...h});follow();return paint();}
      // The wheel, straight, at a third of its power for about a second; the power is sent again before the robot's watchdog lets go.
      hold(q,0);const m=q.motor,dir=m.reversed?-1:1,key=`m:${m.name}:pos`,from=debug.values()[key];let n=0;const mine={pod:q.key,kind,phase:'moving'};runs.set(q.key,mine);
      mine.timer=setInterval(()=>{if(runs.get(q.key)!==mine){clearInterval(mine.timer);return;}if(++n<=8)return void send(`M\t${m.name}\t${(.3*dir).toFixed(2)}`);
        clearInterval(mine.timer);send(`M\t${m.name}\t0`);runs.set(q.key,{...mine,phase:'ask',ticks:(debug.values()[key]-from)*dir});paint();},120);paint();}
    // One move of the whole chassis: a swerve's pods turn to the way it goes first; then every wheel at a third of its power
    // for about a second (sent again before the robot's watchdog lets go), and the student says what they saw.
    function goMove(id){told='';if(runs.size)return;const c=ch(),mv=togetherMoves(c).find(x=>x.id===id);if(!mv)return;const key='move:'+id,pods=podsOf(c,steerOf(c)),wait=c.swerve?10:0,mine={kind:'move',phase:'moving',move:id};let n=0;
      if(c.swerve)for(const q of pods)hold(q,mv.deg);runs.set(key,mine);
      const all=v=>{for(const w of mv.wheels){const m=c.motors.find(x=>x.key===w.key);send(`M\t${m.name}\t${(v*w.power*(m.reversed?-1:1)).toFixed(2)}`);}};
      mine.timer=setInterval(()=>{if(runs.get(key)!==mine){clearInterval(mine.timer);return;}if(++n<=wait)return;if(n<=wait+9)return all(.3);
        clearInterval(mine.timer);all(0);if(c.swerve)for(const q of pods)hold(q,0);runs.set(key,{...mine,phase:'ask'});paint();},120);paint();}
    function answerMove(yes,id){const r=rec();runs.delete('move:'+id);r.moves={...r.moves};if(yes)r.moves[id]=true;else{delete r.moves[id];told=ch().swerve?'One wheel did something else, so spin that module’s wheel again in its step above and say which way it rolled. Then drive them all together again.':'One wheel did something else, so check that motor again in Electronics: move it and say which way its wheel rolled. Then drive them all together again.';}save();}
    // What the robot wrote, into this robot's calibration: the turn power to use and what goes with it, the tolerance, and which way the heading counts.
    // The same result read twice changes nothing more (the way round is only turned over once for a run).
    // What a tuning found on the robot, into this robot's calibration as its one profile (standard): the highest power that landed. Each run is written with the
    // heading as the left turn has it.
    function takeTurnResult(text){syncLeft();const T=globalThis.DeckChassisTeleop,res=T.turnResultOf(text),r=rec();if(!res)return 'It finished without a result.';
      // Which way is left is known before a tuning starts (the left turn). A tuning that saw a turn to the left counted as a turn to the right
      // means the robot turned right when asked to turn left. That is kept (turnedRight) and the step says what may cause it; Setup is not changed.
      const b=res.best,at=new Date().toISOString(),tol=Number.isFinite(res.tolerance)?res.tolerance:2,prof={...turnProfiles(r)};
      const lag=Number.isFinite(res.readMs)?+((res.readMs+5)/1000).toFixed(4):undefined;
      prof[res.mode]=b?{top:b.power,least:res.least,slowFrom:b.slowFrom,brake:b.brake,done:tol,...(lag?{lag,readMs:res.readMs}:{}),rate:b.rate,coast:b.coast,worst:b.worst,seconds:b.seconds,repeats:res.repeats,rounds:res.rounds,at}:{done:tol,rounds:res.rounds,repeats:res.repeats,none:true,problem:res.problem,at};
      if(res.mode==='standard'&&!b)delete prof.use;delete prof.backwards;if(res.backwards)prof.turnedRight={at};else delete prof.turnedRight;delete prof.leftChanged;prof.v2=true;delete prof.checked;delete prof.lastCheck;delete prof.lastTest;delete prof.testChecked;delete prof.aggressive;delete prof.use;r.turnTune=prof;
      // The step's own result line says what it kept, or that none landed.
      return '';}
    // IMU turning in Torque Debug (DeckChassisTeleop.turnLineOf): one U line, and the robot does the rest while the live readings
    // keep coming; each frame's "tt" says how it goes, and its result (a tuning, or the check's four turns) ends it.
    function turnLine(job){const c=ch(),r=rec(),T=globalThis.DeckChassisTeleop,want=TURN_WANTS.includes(r.turnWant)?r.turnWant:2,prof=turnProfiles(r),tn=turnOf(r);
      const kind=c.type==='mecanum'?'mecanum':['tank','tank2'].includes(c.type)?'tank':c.type,turn=T.wheelPowers(c.motors,{forward:0,left:0,turn:1},kind);
      // Which way the Control Hub faces comes from Setup → Mechanisms (the hub as it is placed on the robot's CAD), so the turn is read on the hub's axis that points up on the robot.
      // A hub found off square in the CAD sends its exact turn (DeckSensorPlace.exactMount), as the robot's code takes it.
      const setup=opts.C?.hubMounting?.(p().robot||{})||{},exact=globalThis.DeckSensorPlace?.exactMount?.(p().robot||{},opts.C),mount=exact?{quaternion:exact.quaternion}:{logo:setup.hubLogo||'up',usb:setup.hubUsb||'forward'};
      const pin=pinHeading(c);
      const by=job==='check'||job==='test';
      return T.turnLineOf({job,id:++tuneN,most:job==='tune'?(TURN_POWERS.includes(rec().turnMost)?rec().turnMost:1):undefined,tolerance:by?tn.done:want,turn:by?tn:undefined,heading:pin?{kind:'pinpoint',name:c.pinpoint}:{kind:'hub',name:c.imu},mount,scale:pin?c.pinSign:imuFactor(c),
        motors:c.motors.map((m,i)=>({name:m.name,power:turn[i]*(m.reversed?-1:1)}))});}
    // The turn test (Calibrate → Mechanisms → IMU turn test) runs here too, as the test job: what it shows is told to that page (opts.onTurnTest).
    const testChanged=()=>{try{opts.onTurnTest?.();}catch{}};
    // While the robot turns right when asked to turn left (turnedRight), nothing turns it by the numbers: each turn would drive away from its target.
    // Which way is left changed since the tuning (leftChanged) holds it too, until Run test runs again.
    const held=prof=>!!(prof.turnedRight||prof.leftChanged);
    function runTurn(job){if(tuneRun||runs.size||leftOpen||autoTurn||!live())return;told='';if((job==='check'||job==='test')&&held(turnProfiles(rec()))){if(job==='test'){testSaid=`IMU tuning has something to sort out first. Open ${imuTuning()}.`;return testChanged();}return paint();}if(job==='test'){testSaid='';testAsk=null;}else{imuSaid='';}const t=turnLine(job);if(t.error){if(job==='test'){testSaid=t.error;return testChanged();}imuSaid=t.error;return paint();}
      tuneRun={job,id:tuneN,state:'Starting on the robot…',rows:[],p:0,h:NaN,at:performance.now(),seen:false};send(t.line);follow();if(job==='test')testChanged();
      // Live readings stopping, or the robot never taking it up (a Torque Debug from before IMU turning), ends it here.
      tuneRun.timer=setInterval(()=>{const run=tuneRun;if(!run){return;}if(!live())return endTurn('The live readings stopped, so the robot stopped turning.');
        if(!run.seen&&performance.now()-run.at>4000)endTurn('The robot did not start the turn. Stop live readings and start them again, so Torque can put its newest Torque Debug on the robot first.');},500);paint();}
    // Run test: live readings start by themselves when they are not running. Which way is left comes from Electronics' left
    // turn; a robot that has none is asked for it first, in the same pop-up, and the tuning starts once it is kept.
    function runTest(){if(tuneRun||runs.size||waitLive||leftOpen||autoTurn)return;const go=()=>headLeft(ch())?tuneOrHold():askLeft(tuneOrHold);if(live())return go();imuSaid='';debug?.start?.();const t0=performance.now();
      waitLive=setInterval(()=>{const ds=debug?.state?.()||{};if(live()){clearInterval(waitLive);waitLive=null;return go();}
        if(performance.now()-t0>3000&&!ds.starting&&!ds.installing||performance.now()-t0>150000){clearInterval(waitLive);waitLive=null;if(!ds.text)imuSaid=`Torque could not reach the robot. Check that it is on and connected, then press ${turnProfiles(rec()).standard?'Run test again':'Run test'}.`;paint();}},300);paint();}
    // A turn about another of the hub's axes than Setup has up (imuFacing): the tuning would read an axis that barely moves, so it
    // does not start. The facing note above says what to change in Setup → Mechanisms.
    const FACING='Run test waits until the hub’s facing in Setup → Mechanisms matches the turn, as the note above says.';
    function tuneOrHold(){const c=ch();if(hubHeading(c)&&c.imuFacing){imuSaid=FACING;return paint();}runTurn('tune');}
    // Which way is left. Once All wheels together has passed (every motor checked in Electronics, so a left turn command
    // really turns it left), Torque turns the robot left by itself and the IMU's reading says which way it counts
    // (autoLeft); before that, or when the turn says nothing clear, the person turns it by hand (handLeft).
    function askLeft(then){const c=ch(),wheels=states(c,opts.devices()).s.find(x=>x.id==='wheels');
      if(!c.swerve&&wheels?.state==='pass'&&globalThis.DeckImuDriveCal&&globalThis.DeckChassisTeleop&&live()&&debug?.listen)return autoLeft(then);return handLeft(then);}
    // The robot turns itself about 45° to its left at a quarter power, each motor the way Electronics checked it, and the record
    // is the one the turn by hand keeps (DeckLinks.leftTurn on the same readings), marked by:'Torque'.
    // The only sends are DeckImuDriveCal.leftTurnRun's (M lines and X).
    function autoLeft(then){const c=ch(),L=globalThis.DeckLinks,I=globalThis.DeckImuDriveCal,T=globalThis.DeckChassisTeleop,pin=pinHeading(c),name=pin?c.pinpoint:c.imu;
      const kind=c.type==='mecanum'?'mecanum':['tank','tank2'].includes(c.type)?'tank':c.type,p0=T.wheelPowers(c.motors,{forward:0,left:0,turn:1},kind),powers={},labels={};
      c.motors.forEach((m,i)=>{powers[m.name]=p0[i]*(m.reversed?-1:1);labels[m.name]=podName(m.key);});
      imuSaid='';autoTurn={ctl:null};paint();
      I.leftTurnRun({link:{send,running:live},listen:fn=>debug.listen(fn),clock:{now:()=>performance.now()/1000,wait:ms=>new Promise(r=>setTimeout(r,ms))},powers,labels,host:opts,
        measure:x=>L.leftTurn(pin?'pinpoint':'hub',name,x),away:()=>document.visibilityState==='hidden'||!box?.offsetParent,control:k=>{if(autoTurn)autoTurn.ctl=k;}})
        .then(r=>{autoTurn=null;if(!r.ok){imuSaid=r.text;return paint();}const x=r.rec;
          if(!x?.ok){imuSaid='Torque could not tell from the IMU which way the robot turned, so turn it to its left by hand.';return handLeft(then);}
          const d=(p().calibration?.hub?.readout||[]).find(y=>y?.name===name),where=pin?'':L.hubWords(d);
          const rec={name,kind:pin?'pinpoint':'hub',axis:x.axis,sign:x.sign,turned:+x.turned.toFixed(1),...(where?{where}:{}),...(!pin&&c.mount&&(!where||where==='Control Hub')?{mount:L.mountOf(c.mount)}:{}),...(c.pinpointImu?{alone:true}:{}),at:new Date().toISOString(),by:'Torque'};
          // A turn that says left is the other way from the one IMU tuning ran with is never kept without a person: by hand, as the pop-up asks.
          if(L.leftFlips(p().calibration,rec,c.mount)){imuSaid='The robot’s own turn says left is the other way from the turn Torque tuned with. Turn it to its left by hand to make sure.';return handLeft(then);}
          const cal=p().calibration||(p().calibration={});L.keepLeft(cal,rec);const prof=cal.chassis?.turnTune;if(prof)delete prof.backwards;imuSaid=`The robot turned itself ${Math.round(x.turned)}° to its left, and Torque now knows which way the ${pin?'Pinpoint':'IMU'} counts.`;opts.save();paint();then?.();})
        .catch(e=>{autoTurn=null;send('X');imuSaid=`The turn stopped: ${e?.message||e}`;paint();});}
    // The left turn's pop-up (DeckLinks.leftDialog), for the sensor the robot turns by: what it finds is kept where Electronics keeps it.
    function handLeft(then){const c=ch(),L=globalThis.DeckLinks,pin=pinHeading(c),name=pin?c.pinpoint:c.imu;
      if(!L?.leftDialog||!debug?.listen){imuSaid=`Torque can’t watch the robot turn from here. Turn it left in Calibrate → Electronics → ${name}.`;return paint();}
      if(!live()){debug?.start?.();imuSaid='Torque Debug isn’t running on the robot yet, so Torque can’t watch the turn. It is starting now. Press Turn it left again once it is running.';return paint();}
      imuSaid='';const d=(p().calibration?.hub?.readout||[]).find(x=>x?.name===name);
      leftOpen=L.leftDialog({listen:fn=>debug.listen(fn),kind:pin?'pinpoint':'hub',name,where:pin?'':L.hubWords(d),mount:pin?null:c.mount,alone:!!c.pinpointImu,
        flips:x=>L.leftFlips(p().calibration,x,c.mount),done:(x,{flipped}={})=>{leftOpen=null;const cal=p().calibration||(p().calibration={});L.keepLeft(cal,x);if(flipped)L.leftChanged(cal);const prof=cal.chassis?.turnTune;if(prof)delete prof.backwards;opts.save();paint();then?.();},
        cancel:()=>{leftOpen=null;paint();}});paint();}
    // Torque Debug stopped a turn that drove away from its target: kept as turnedRight, so the step says what may cause it and holds Check it.
    function endTurn(why){if(!tuneRun)return;const test=tuneRun.job==='test';clearInterval(tuneRun.timer);tuneRun=null;if(why&&tuneWait){tuneWait({rounds:[],best:null,problem:why});tuneWait=null;}
      // The step's own advice says it then, so it is not said twice; the turn test says it short and points here.
      if(/^The robot turned away from where it was asked to go/.test(why||'')){const r=rec(),prof={...turnProfiles(r)};prof.turnedRight={at:new Date().toISOString(),away:true};delete prof.checked;r.turnTune=prof;why=test?'The robot turned away from where it was asked to go, so Torque stopped it. See IMU tuning in Calibrate → Mechanisms.':'';}if(why){if(test)testSaid=why;else imuSaid=why;}save();if(test)testChanged();}
    // A frame's "tt": the run this page started (by its id) going on, or done.
    function turnFrame(x){const run=tuneRun;if(!run||!x||x.id!==run.id)return;run.seen=true;run.state=/^problem: /.test(x.state||'')?x.state.slice(9):x.state==='starting'?'Starting on the robot…':x.state;run.rows=Array.isArray(x.rows)?x.rows:run.rows;run.p=x.p;run.h=x.h;
      if(run.job==='test'){if(!x.fin)return testChanged();if(!x.result)return endTurn(/^problem: /.test(x.state||'')?x.state.slice(9):x.state==='stopped'?'Stopped.':'It stopped before it finished.');
        let res=null;try{res=JSON.parse(x.result);}catch{}const r=rec(),prof={...turnProfiles(r)};prof.lastTest={rows:run.rows.slice(),turns:res?.turns||[],at:new Date().toISOString()};delete prof.testChecked;r.turnTune=prof;testAsk={rows:run.rows.slice()};return endTurn('');}
      if(!x.fin){const st=box.querySelector('[data-chassis-tune-state]');if(st&&st.textContent!==run.state)st.textContent=run.state;const pw=box.querySelector('[data-chassis-tpower]');if(pw)pw.textContent=f(run.p,2);
        const ul=box.querySelector('[data-chassis-tune-rows]');if(ul){const h=run.rows.map(y=>`<li>${esc(y)}</li>`).join('');if(ul.innerHTML!==h)ul.innerHTML=h;}else if(run.rows.length&&!queued){queued=true;requestAnimationFrame(()=>{queued=false;paint();});}return;}
      if(!x.result)return endTurn(/^problem: /.test(x.state||'')?x.state.slice(9):x.state==='stopped'?'Stopped.':'It stopped before it finished.');
      imuSaid=takeTurnResult(x.result);const res=globalThis.DeckChassisTeleop.turnResultOf(x.result);endTurn();tuneWait?.(res||{rounds:[],best:null,problem:'It finished without a result.'});tuneWait=null;}
    // The swap the step offers: the team's choice, and pressing it again puts them back.
    function swapSides(){const names=opts.swapSides?.();imuSaid=names?`Torque swapped ${names} in Setup → Configure. Press Run test again. If that was wrong, press Swap the left and right drive motors again to put them back.`:'There were no left and right drive motors to swap. Check which motor is on each wheel in Calibrate → Electronics.';save();}
    // The turn test's answer: yes, it faced each way and stopped there; no, and what to do next.
    function answerTest(yes){if(!testAsk)return;const r=rec(),prof={...turnProfiles(r)};testAsk=null;
      if(yes){prof.testChecked={at:new Date().toISOString()};testSaid='';}else{delete prof.testChecked;testSaid=`Tune the IMU again in ${imuTuning()}, then run the turn test again.`;}
      r.turnTune=prof;save();testChanged();}
    // A short drive of the whole chassis, to see the heading follow: about a second at a quarter of its power, sent again before the robot's watchdog lets go.
    function nudge(kind){if(tuneRun||runs.size||!live())return;const c=ch(),T=globalThis.DeckChassisTeleop,k=c.type==='mecanum'?'mecanum':['tank','tank2'].includes(c.type)?'tank':c.type;
      const cmd={forward:{forward:1},back:{forward:-1},left:{turn:1},right:{turn:-1}}[kind];if(!cmd)return;const pw=T.wheelPowers(c.motors,{forward:0,left:0,turn:0,...cmd},k),key='nudge',mine={kind:'move',phase:'moving'};let n=0;
      const all=v=>c.motors.forEach((m,i)=>send(`M\t${m.name}\t${(v*pw[i]*(m.reversed?-1:1)).toFixed(2)}`));runs.set(key,mine);
      mine.timer=setInterval(()=>{if(runs.get(key)!==mine){clearInterval(mine.timer);return;}if(++n<=8)return all(.25);clearInterval(mine.timer);all(0);runs.delete(key);paint();},120);paint();}
    // The heading now: a turning's own (it reads the sensor itself), else the live reading, the way round the code takes it.
    function headingText(v=debug?.values?.()||{}){if(tuneRun&&Number.isFinite(tuneRun.h))return f(tuneRun.h,1);const c=ch();
      if(pinHeading(c)){const h=v[`i:${c.pinpoint}:h`];return f(Number.isFinite(h)?h*c.pinSign:NaN,1);}
      const y=v[`i:${c.imu}:yaw`];return f(Number.isFinite(y)?y*liveFactor(c):NaN,1);}
    function answer(yes,key){const run=runs.get(key),c=ch(),q=podsOf(c,steerOf(c)).find(x=>x.key===key);if(!q||!run)return;const x=podRec(q.key),kind=run.kind;
      if(kind==='drive'){if(yes){x.drive=true;x.enc=Number.isFinite(run.ticks)&&run.ticks<0?-1:1;opts.setReversed?.(q.motor.key,!!q.motor.reversed);}else{delete x.drive;opts.setReversed?.(q.motor.key,!q.motor.reversed);told=`${q.label}: ${q.motor.name} is reversed now. Spin it again to check.`;}}
      // Turned the other way: Torque had this pod's left and right swapped. Its sense is turned round and both turns are checked again.
      else if(yes)x[kind]=true;else{x.sense=-(x.sense||1);delete x.left;delete x.right;told=`${q.label}: left and right were swapped for this pod, and Torque has corrected it. Turn it left again to check.`;}
      runs.delete(key);if(kind!=='drive')hold(q,0);else send(`M\t${q.motor.name}\t0`);save();}
    box?.addEventListener('change',e=>{const k=e.target.dataset?.chassisMap;if(k)return setMap(k,e.target.value);
      if(e.target.dataset?.chassisTurnUse!==undefined){const r=rec(),p={...turnProfiles(r)};if(e.target.value==='aggressive'&&p.aggressive?.at&&!p.aggressive.none)p.use='aggressive';else delete p.use;r.turnTune=p;save();return;}
      if(e.target.dataset?.chassisTurnMost!==undefined){const r=rec(),v=+e.target.value;if(TURN_POWERS.includes(v)){r.turnMost=v;save();}return;}
      if(e.target.dataset?.chassisTurnWant!==undefined){const r=rec(),v=+e.target.value;if(TURN_WANTS.includes(v)){r.turnWant=v;save();}return;}
      const which=e.target.dataset?.chassisTol;if(!which)return;const r=rec();r.tol={...tolOf(r),[which]:+e.target.value};for(const x of Object.values(r.pods||{})){delete x.left;delete x.right;}save();});
    box?.addEventListener('input',e=>{const r=rec();if(e.target.id==='cal-spot-x')r.draftX=e.target.value;if(e.target.id==='cal-spot-y')r.draftY=e.target.value;});
    box?.addEventListener('click',e=>{const b=e.target.closest('[data-chassis]');if(!b)return;const r=rec(),a=b.dataset.chassis;
      if(a==='go'){const c=ch(),q=podsOf(c,steerOf(c)).find(x=>x.key===b.dataset.pod);return q?go(q,b.dataset.kind):undefined;}
      if(a==='yes'||a==='no')return answer(a==='yes',b.dataset.pod);if(a==='stop'){stop(b.dataset.pod);return paint();}
      if(a==='move-go')return goMove(b.dataset.move);if(a==='move-yes'||a==='move-no')return answerMove(a==='move-yes',b.dataset.move);if(a==='move-stop'){stop('move:'+b.dataset.move);return paint();}
      if(a==='send'){const c=ch(),t=teleop(c,steerOf(c));if(t.error||sending)return;stop();sending=true;sent='';paint();
        return void Promise.resolve(opts.sendTeleop?.(t)).then(text=>{sent=text||'Sent.';},e=>{sent=`It was not sent: ${e?.message||e}`;}).finally(()=>{sending=false;paint();});}
      if(a==='to-sim')return opts.toSimulate?.();if(a==='to-elec')return opts.toElectronics?.();if(a==='live')return void debug?.start?.();
      if(a==='zero'){spotSaid='';track=tracker(ch());if(!track.zero(debug.values()))return void(b.textContent='No readings yet. Try again');pose={x:0,y:0,h:0};trail=[{x:0,y:0}];delete r.placed;follow();return save();}
      if(a==='clear'){trail=pose&&Number.isFinite(pose.x)?[{x:pose.x,y:pose.y}]:[];return paint();}
      if(a==='spot'){const blank=v=>v===undefined||v===null||String(v).trim()==='',bx=blank(r.draftX),by=blank(r.draftY);
        if(!pose||!Number.isFinite(pose.x)){spotSaid='Set zero first, then drive it to the spot.';return paint();}
        if(bx&&by){spotSaid='Type how far forward (and left) it really is first.';paint();return void box.querySelector('#cal-spot-x')?.focus();}
        const x=bx?0:+r.draftX,y=by?0:+r.draftY;if(!Number.isFinite(x)||!Number.isFinite(y)){spotSaid='Type the distances in inches, as numbers.';return paint();}spotSaid='';r.spots=[...(r.spots||[]),{real:{x,y},read:{x:+pose.x.toFixed(2),y:+pose.y.toFixed(2),h:+pose.h.toFixed(1)},at:new Date().toISOString()}].slice(-10);return save();}
      if(a==='placed'){r.placed=new Date().toISOString();return save();}
      if(a==='steer'){const v=debug.values(),zero={};for(const m of steerOf(ch())){if(!Number.isFinite(v['a:'+m.name]))return void(b.textContent='No readings yet. Try again');zero[m.name]=+v['a:'+m.name].toFixed(4);}
        r.steer={at:new Date().toISOString(),zero};for(const x of Object.values(r.pods||{})){delete x.left;delete x.right;}opts.setSteerZero?.(zero);return save();}
      if(a==='tune-tune')return runTest();if(a==='tune-stop'){if(autoTurn){autoTurn.ctl?.stop();return;}if(leftOpen){leftOpen.close();leftOpen=null;return paint();}send('X');return endTurn('Stopped.');}
      if(a==='swap-sides')return swapSides();if(a==='left-again')return autoTurn||leftOpen?undefined:askLeft();if(a==='nudge')return nudge(b.dataset.nudge);
      if(a==='roll-start'){rollFrom={...debug.values()};follow();return paint();}
      if(a==='roll-cancel'){rollFrom=null;return paint();}
      if(a==='roll-done'){const c=chassisOf({...p(),calibration:{}},opts.C,{cpr:opts.cpr?.()||537.7});r.roll={...rollOf(c,rollFrom,debug.values()),at:new Date().toISOString()};rollFrom=null;return save();}
      if(a==='send-code'){const t=box.querySelector('[data-chassis-code]')?.textContent||'';if(!t||codeSending)return;codeSending=true;codeSaid='';paint();return void Promise.resolve(opts.sendCode(t)).then(x=>{codeSaid=x||'On the robot.';},e=>{codeSaid=`It was not sent: ${e?.message||e}`;}).finally(()=>{codeSending=false;paint();});}
      if(a==='save-code'){const t=box.querySelector('[data-chassis-code]')?.textContent||'',note=box.querySelector('[data-chassis-saved]');return void Promise.resolve(opts.saveFile('TorqueCalibration.java',t)).then(f=>{if(note)note.textContent=f?`Saved to ${f}`:'';},e=>{if(note)note.textContent=`It was not saved: ${e?.message||e}`;});}
      if(a==='copy'){const t=box.querySelector('[data-chassis-code]')?.textContent||'';return void navigator.clipboard?.writeText(t).then(()=>{b.textContent='Copied';},()=>{b.textContent='Select it and copy';});}});
    const checked=()=>{const r=rec();return !!(r.steer||r.roll?.ok||Object.values(r.pods||{}).some(x=>x.drive||x.pid));};
    // General chassis tuning's turn tuning on a real robot (ui/imu-drive-cal.js o.tuneTurn): IMU tuning's own tune job, as Run
    // test runs it, with the left turn that run measured kept first (left, as DeckLinks keeps it), so the tune reads the heading
    // the right way round. A hub whose facing in Setup → Mechanisms is about another axis is not tuned (the U line would read
    // that axis). The only send is runTurn's U line (and X to stop). -> {done: Promise<turnResultOf's shape, or {problem}>, stop()}
    function tuneForGeneral(left){const no=problem=>({done:Promise.resolve({rounds:[],best:null,problem}),stop(){}});
      if(opts.motionModule?.())return no(MM_SAID.imu);
      if(tuneRun||tuneWait)return no('IMU tuning is already running.');
      if(left){const cal=p().calibration||(p().calibration={});globalThis.DeckLinks.keepLeft(cal,left);syncLeft();}
      const c=ch();if(hubHeading(c)&&c.imuFacing)return no('Torque did not tune the turn, because the hub’s facing in Setup → Mechanisms is about another axis than the robot turns about. Change it in Setup → Mechanisms, then run General chassis tuning again.');
      const done=new Promise(resolve=>{tuneWait=resolve;});runTurn('tune');
      if(!tuneRun){const w=tuneWait;tuneWait=null;w?.({rounds:[],best:null,problem:imuSaid||'IMU tuning could not start. Check that Torque Debug is running.'});}
      return {done,stop(){if(tuneRun?.job==='tune'){send('X');endTurn('Stopped.');}}};}
    // Calibrate → Robot → Chassis tuning's Tune the steering (ui/swerve-chassis-run.js): the long tune of each pod named, all at
    // once (they take turns measuring). names: the encoder each module really turns, where pairing found another than Setup's.
    // -> Promise of {key: {ok, text}}.
    function swerveTune(keys,names={}){const c=ch(),list=podsOf(c,steerOf(c)).filter(q=>keys.includes(q.key)&&q.steer&&!q.steer.motor).map(q=>names[q.key]&&names[q.key]!==q.steer.name?{...q,steer:{...q.steer,name:names[q.key]}}:q);told='';
      // ok only when this tune saved its final setting (a failure keeps the earlier or the quick one, x.pid.quick).
      return Promise.all(list.map(q=>{const before=podRec(q.key).pid;return tune(q,true).then(()=>{const x=podRec(q.key),ok=tuned(x)&&x.pid!==before&&!x.pid.quick&&!runs.has(q.key);return [q.key,{ok,text:told.startsWith(q.label+':')?told.slice(q.label.length+2):ok?'':'It did not finish.'}];});})).then(Object.fromEntries);}
    return {refresh:paint,tune:tuneForGeneral,swerveTune,stopAll:()=>{stop();paint();},code:()=>{const more=opts.moreCode?.()||null;if(!checked()&&!more?.mechs&&!more?.lens)return null;const c=ch();return codeOf({ch:c,rec:rec(),links:links(),steer:steerOf(c),servos:positionServos(),config:opts.config?.()||'',date:new Date().toLocaleDateString('en-CA'),more});},
      // For the TeleOp tab: what the chassis part is written from, its controller mapping, and whether it steers its wheels.
      // turn: how the code turns on the spot, and for a Pinpoint alone that counts backwards, backwards (the autonomous takes its heading the other way round).
      teleopInput:()=>{const c=ch();return c?teleopIn(c,steerOf(c)):null;},turn:()=>{const c=ch(),t=turnOf(rec());return c?.pinpointImu&&c.pinpointSign<0?{...t,backwards:true}:t;},map:()=>globalThis.DeckChassisTeleop.mapOf(mapNow()),setMap,swerve:()=>!!ch()?.swerve,values:()=>JSON.parse(JSON.stringify(rec())),busy:()=>runs.size>0||!!tuneRun,
      // The turn test, for Calibrate → Mechanisms → IMU turn test: run in Torque Debug (the U line's test job), then the team says whether it faced each way.
      turnTest:{state:()=>{const prof=turnProfiles(rec()),run=tuneRun?.job==='test'?tuneRun:null;return {live:live(),pinpoint:!!pinHeading(ch()),busy:!run&&(runs.size>0||!!tuneRun),running:run?{state:run.state,rows:run.rows.slice(),h:run.h}:null,ask:testAsk,said:testSaid,last:prof.lastTest||null,checked:prof.testChecked||null};},
        run:()=>runTurn('test'),stop:()=>{if(tuneRun?.job!=='test')return;send('X');endTurn('Stopped.');},answer:yes=>answerTest(!!yes),start:()=>debug?.start?.()},needsImu:()=>{const c=ch();return !opts.motionModule?.()&&!!c&&imuTuned(c)&&!c.swerve&&!imuDone(rec());}};}
  root.DeckChassisCal={...api,create};
})(typeof globalThis==='object'?globalThis:this);
