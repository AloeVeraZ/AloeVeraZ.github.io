'use strict';
// Calibrate → Electronics. Step 4 after Setup, Configure and Debug, and it needs nothing from Simulate: it ties each thing
// that turns to the sensors it moves, on the real robot. Laid out like Simulate's robot: the chassis and every device in
// the robot's configuration as tiles on the left, the picked one on the right, and under them a board that joins each
// motor or servo to what it moves, as lines a student taps to draw.
//  - Setup comes first, in two steps. Wheels: the drivetrain (the same setting as Simulate's) and which motor, steering servo
//    and steering encoder is each wheel, with Configure's word on each encoder cable. Its links are planned from that: a
//    drive motor counts on its own encoder port (unless Configure says its encoder cable is out), a steering servo moves its
//    steering encoder. Links: the board, only on a robot with something to link beyond its drivetrain (needsLinks).
//  - The heading sensors (each hub's IMU, a Pinpoint) are listed together under IMUs, each turned left by hand.
//  - Each motor or servo is moved in a burst at its own speed, direction and length (a continuous servo gets a short
//    wake-up pulse first; a positional servo is enabled first), while every encoder, digital, analog and I2C reading is
//    watched. A motor's own encoder counting is checked off by itself; anything else that followed is linked with a tap.
//  - A sensor nothing turns, a game piece may: the student puts one in by hand while Torque watches.
//  - What Debug's checks found moving together can be taken in.
// This only chains a cause to an electrical component. Grouping them into mechanisms is Mechanisms' (physical calibration).
// Links are kept with the setup in project.calibration.links:
//   {id, causes:[{name, kind:'motor'|'crservo'|'servo'|'piece', dir:1|-1}], effect:{key, dir:1|-1|0}, planned?, result?}
//   planned: drawn on the board or from the chassis, not yet seen: any change in its sensor passes it, and sets which way.
// result: {state:'pass'|'backwards'|'none'|'moved'|'other', text, at, others?}
// project.calibration.electronics: {zeroedAt, none:[moved, and moved no sensor], spins:[motors with no encoder seen to turn],
//   skipped:[devices the student chose not to check], moved:{name:{ok, at, rows:[{label, unit, before, after, moved}], status?}}
//   (an IMU, Pinpoint or OTOS moved by hand: what each reading was before and after),
//   settings:{name:{dir, speed, secs} or {from, to, secs}}, chassis:{slots:{key:{motor, servo, encoder}}}}.
(function(root){
  // ---- devices ----
  // What each kind of sensor reads (Torque Debug's value keys) and the words for each way it can go.
  const UPDOWN=['counts up','counts down'],MORELESS=['reads more','reads less'],TURN=['turns left (heading goes up)','turns right (heading goes down)'];
  const I2C={imu:[['yaw','heading',TURN,1.5]],pinpoint:[['ex','X pod',UPDOWN,5],['ey','Y pod',UPDOWN,5],['h','heading',TURN,1.5]],
    otos:[['x','X',MORELESS,.2],['y','Y',MORELESS,.2],['h','heading',TURN,1.5]],color:[['a','brightness',MORELESS,8],['d','distance',MORELESS,1]],distance:[['d','distance',MORELESS,1]],
    octoquad:Array.from({length:8},(_,i)=>[`e${i}`,`encoder ${i}`,UPDOWN,5])};
  const ACT=new Set(['motor','crservo','servo']),PIECE='game piece';
  // readout: DeckHubSetup.readout of the active configuration ([{name, kind}]); manifest: what Torque Debug reported
  // ({motors, servos, crservos, digital, touch, analog:[{n}], i2c:[{n,k}]}). Either may be missing.
  function devices(readout,manifest){
    const seen=new Map(),add=(name,kind)=>{if(typeof name==='string'&&name&&kind&&!seen.has(name))seen.set(name,kind);};
    const m=manifest||{};
    for(const n of m.motors||[])add(n,'motor');for(const n of m.crservos||[])add(n,'crservo');for(const n of m.servos||[])add(n,'servo');
    for(const n of m.touch||[])add(n,'touch');for(const n of m.digital||[])add(n,'digital');for(const a of m.analog||[])add(a?.n,'analog');for(const d of m.i2c||[])add(d?.n,d?.k);
    for(const d of readout||[])add(d?.name,d?.kind==='touch'?'touch':d?.kind);
    const actuators=[],sensors=[];
    for(const [name,kind] of seen){
      if(ACT.has(kind))actuators.push({name,kind});
      if(kind==='motor')sensors.push({key:`m:${name}:pos`,name,label:`${name} · encoder`,kind,words:UPDOWN,min:5});
      else if(kind==='analog')sensors.push({key:`a:${name}`,name,label:`${name} · analog`,kind,words:MORELESS,min:.05});
      else if(kind==='digital')sensors.push({key:`d:${name}`,name,label:`${name} · digital`,kind,words:['goes HIGH','goes LOW'],min:.5});
      // Torque Debug reads a pressed touch sensor as LOW.
      else if(kind==='touch')sensors.push({key:`d:${name}`,name,label:`${name} · touch`,kind,words:['is released','is pressed'],min:.5});
      else for(const [k,what,words,min] of I2C[kind]||[])sensors.push({key:`i:${name}:${k}`,name,label:`${name} · ${what}`,kind,words,min,angle:k==='yaw'||k==='h'});}
    return {actuators,sensors};}
  function electronicsReadings(readout,evidence){
    if(!evidence?.manifest||!evidence.frame)return null;
    const {manifest,frame,values={}}=evidence;
    const seen=devices([],manifest),pending=[],read=[],configured=[];
    for(const {name,kind} of readout){
      if(seen.actuators.some(a=>a.name===name&&a.kind===kind)){configured.push(name);continue;}
      const sensors=seen.sensors.filter(s=>s.name===name&&s.kind===kind);
      const i=manifest.i2c?.findIndex(d=>d.n===name&&d.k===kind)??-1;
      const absent=i>=0&&([0,-1].includes(frame.on?.[i])||!Object.keys(frame.i?.[i]?.v||{}).length);
      if(absent||!sensors.some(s=>Number.isFinite(values[s.key])))pending.push(name);
      else read.push(name);
    }
    return {read,configured,pending};
  }
  const wordsOf=(s,dir)=>dir===0?'stays the same':s?.words?.[dir>0?0:1]||(dir>0?'goes up':'goes down');
  const dirWords=(kind,dir)=>kind==='piece'?'goes in':kind==='servo'?(dir>0?'moves toward 1':'moves toward 0'):(dir>0?'gets positive power':'gets negative power');
  const causeWords=c=>dirWords(c.kind,c.dir);
  const causeName=c=>c.kind==='piece'?'a game piece':c.name;
  function sentence(link,devs){const s=devs.sensors.find(x=>x.key===link.effect?.key);const who=(link.causes||[]).map(c=>link.planned&&c.kind!=='piece'?c.name+' moves':`${causeName(c)} ${causeWords(c)}`);
    return `If ${who.length?who.join(' and '):'nothing'}, then ${s?s.label:link.effect?.key||'nothing'} ${link.planned?'changes':wordsOf(s,link.effect?.dir)}.`;}
  let seq=0;const newId=()=>`l${Date.now().toString(36)}${(seq++).toString(36)}`;
  // What the configuration says about a reading moved by a cause: a motor's encoder is on its own port, so a motor
  // counting on its own encoder matches it ('own'), and counting on another motor's means a swapped cable ('other').
  // Nothing in a configuration says what an analog, digital or I2C sensor is on (null).
  function configured(cause,key){const m=/^m:(.+):pos$/.exec(key||'');if(!m||cause?.kind!=='motor')return null;return m[1]===cause.name?'own':'other';}
  // A link names devices by name: one the robot no longer has is marked, never dropped (a cable out is not a link gone).
  const missing=(link,devs)=>[...(link.causes||[]).filter(c=>c.kind!=='piece'&&!devs.actuators.some(a=>a.name===c.name)).map(c=>c.name),...(devs.sensors.some(s=>s.key===link.effect?.key)?[]:[link.effect?.key])].filter(Boolean);
  // ---- what changed ----
  const wrap=d=>((d+180)%360+360)%360-180;
  // How far a reading went from where it rested (before) to the furthest it got (during), or 0 inside its noise, or null unread.
  function change(s,before,during){const pre=before.map(v=>v[s.key]).filter(Number.isFinite),post=during.map(v=>v[s.key]).filter(Number.isFinite);if(!pre.length||!post.length)return null;
    const base=pre.reduce((a,b)=>a+b,0)/pre.length,d=x=>s.angle?wrap(x-base):x-base,noise=Math.max(0,...pre.map(x=>Math.abs(d(x))));
    const peak=post.reduce((a,x)=>Math.abs(d(x))>Math.abs(a)?d(x):a,0);return Math.abs(peak)>Math.max(s.min,noise*3)?peak:0;}
  // Every reading that followed a move: [{key, label, delta, dir}].
  const changes=(devs,before,during)=>devs.sensors.map(s=>({key:s.key,label:s.label,delta:change(s,before,during)})).filter(x=>x.delta).map(x=>({...x,dir:Math.sign(x.delta)}));
  // Judging a link's check: pass, backwards, none (nothing answered), other (another reading answered and this one did not),
  // moved (it should have stayed the same). A planned link passes on any change: the check says which way.
  function judge(link,devs,before,during){
    const target=devs.sensors.find(s=>s.key===link.effect?.key);if(!target)return {state:'none',delta:null,others:[],unread:true};
    const delta=change(target,before,during),self=new Set((link.causes||[]).map(c=>`m:${c.name}:pos`));
    const others=changes(devs,before,during).filter(x=>x.key!==target.key&&!self.has(x.key));
    if(delta===null)return {state:'none',delta:null,others,unread:true};
    if(link.planned)return delta?{state:'pass',delta,dir:Math.sign(delta),others}:{state:others.length?'other':'none',delta,others};
    const want=link.effect.dir;
    if(want===0)return {state:delta?'moved':'pass',delta,others};
    if(!delta)return {state:others.length?'other':'none',delta,others};
    return {state:Math.sign(delta)===want?'pass':'backwards',delta,others};}
  const fix2=v=>Math.abs(v)>=10?Math.round(v):(+v).toFixed(2);
  function resultText(r,link,devs){const s=devs.sensors.find(x=>x.key===link.effect?.key),name=s?.label||link.effect?.key,also=r.others?.length?` ${r.others.map(o=>o.label).join(', ')} also changed.`:'',piece=link.causes?.some(c=>c.kind==='piece');
    if(r.unread)return `Torque Debug gets no reading from ${name}. Check that it is in the active configuration and plugged in.`;
    if(r.state==='pass')return link.effect.dir===0&&!link.planned?`It stayed the same, as the link says.${also}`:`It ${wordsOf(s,r.dir||link.effect.dir)} (${fix2(r.delta)}).${also}`;
    if(r.state==='moved')return `It changed by ${fix2(r.delta)}, but the link says it stays the same.${also}`;
    if(r.state==='backwards')return `It ${wordsOf(s,-link.effect.dir)} (${fix2(r.delta)}), the opposite of what the link says. If the link is right, the motor or the sensor is reversed: reverse it in your code with setDirection, or swap the motor’s power wires. If the robot is right, press Match the robot.${also}`;
    if(r.state==='other')return `${name} did not change, but ${r.others.map(o=>o.label).join(' and ')} did, so the cables may be in each other’s ports. Check the ports in Setup → Configure.`;
    if(piece)return `${name} did not change while Torque watched. Put the game piece right where the sensor should see it, and check its cable.`;
    return `Nothing changed. If the ${link.causes.length>1?'motors and servos':link.causes[0]?.kind==='servo'?'servo':'motor'} did not move, try more speed or a longer burst. If it moved, check ${name}’s cable.`;}
  // ---- moved by hand ----
  // An IMU, a goBILDA Pinpoint or an OTOS has nothing on the robot that turns it by itself, so the student moves it: picks
  // the robot up and turns or tilts it (an IMU), rolls each odometry pod or pushes the robot (a Pinpoint). Torque reads it
  // at rest, watches, and says what each reading was before and after. need: 'any' reading moving passes, or these keys all must.
  // Each reading: [key, label, unit, least change that counts, an angle (wraps at 180°)].
  // pinpointImu: a Pinpoint alone (no pods, sim-config's pinpointAlone) is the robot's IMU, so only its heading is checked.
  const BY_HAND={imu:{need:'any',list:[['yaw','Heading (yaw)','°',1.5,1],['pitch','Pitch','°',1.5,1],['roll','Roll','°',1.5,1]]},
    pinpoint:{need:['ex','ey'],list:[['ex','X pod','counts',5],['ey','Y pod','counts',5],['x','X','mm',2],['y','Y','mm',2],['h','Heading','°',1.5,1]]},pinpointImu:{need:['h'],list:[['h','Heading','°',1.5,1]]},
    otos:{need:'any',list:[['x','X','in',.2],['y','Y','in',.2],['h','Heading','°',1.5,1]]}};
  const byHand=kind=>Object.hasOwn(BY_HAND,kind);
  // What moving it did, from readings at rest (before) and while it was moved (during): {rows:[{k, key, label, unit, before,
  // after, peak, moved} or {..., unread}], ok, missing:[labels of needed readings that did not change], unread: none read at all}.
  function handCheck(kind,name,before,during){const spec=BY_HAND[kind];if(!spec)return null;
    const rows=spec.list.map(([k,label,unit,min,angle])=>{const key=`i:${name}:${k}`,pre=before.map(v=>v[key]).filter(Number.isFinite),post=during.map(v=>v[key]).filter(Number.isFinite);
      if(!pre.length&&!post.length)return {k,key,label,unit,unread:true};
      const base=pre.length?pre.reduce((a,b)=>a+b,0)/pre.length:post[0],d=x=>angle?wrap(x-base):x-base,noise=Math.max(0,...pre.map(x=>Math.abs(d(x)))),peak=post.reduce((a,x)=>Math.abs(d(x))>Math.abs(a)?d(x):a,0);
      return {k,key,label,unit,before:base,after:post.length?post[post.length-1]:base,peak,moved:Math.abs(peak)>Math.max(min,noise*3)};});
    const read=rows.filter(r=>!r.unread),needed=spec.need==='any'?null:rows.filter(r=>spec.need.includes(r.k));
    return {rows,ok:needed?needed.every(r=>r.moved):read.some(r=>r.moved),missing:needed?needed.filter(r=>!r.moved).map(r=>r.label):[],unread:!read.length};}
  // A Pinpoint's own status (getDeviceStatus), in words, when it says something is wrong.
  const PINPOINT_STATUS={NOT_READY:'It is still starting up.',CALIBRATING:'It is calibrating its IMU. Keep the robot still for a moment.',FAULT_NO_PODS_DETECTED:'It can’t find its odometry pods. Plug them into its X and Y ports.',FAULT_X_POD_NOT_DETECTED:'It can’t find its X pod. Plug the forward pod into its X port.',FAULT_Y_POD_NOT_DETECTED:'It can’t find its Y pod. Plug the sideways pod into its Y port.',FAULT_IMU_RUNAWAY:'Its IMU is drifting. Turn the robot off and on again, and keep it still while it starts.',FAULT_BAD_READ:'The Control Hub got a bad reading from it. Check its I2C cable.'};
  const statusWords=s=>PINPOINT_STATUS[String(s||'').toUpperCase()]||'';
  // The same for a Pinpoint alone: it has no pods, so a status that only says so is nothing to fix.
  const aloneWords=s=>/POD/.test(String(s||'').toUpperCase())?'':statusWords(s);
  // ---- which way is left ----
  // The robot turned a quarter turn to its left by hand, flat on the floor, seen by the heading sensor itself: which way it
  // counts a turn to the left (counterclockwise seen from above). Right is the other way. Torque Debug reads a hub's IMU as
  // the hub lies, logo up and USB forward (TorqueDebug.java), so its rates wx, wy and wz are the hub's own X (to its right),
  // Y (out of its USB end) and Z (out of its logo): the axis the turn went about is the one pointing up through the robot,
  // and its sign says which way. A Pinpoint has one heading, h. A hub IMU with no rates is read by its yaw, about Z.
  //  - The gyro's offset is what it reads at rest before the turn (the pop-up opens with the robot still), taken off every rate.
  //  - Only the turn itself is added up: from the last still reading (under STILL once the offset is off) before the first that
  //    moves faster than MOVING, to the first still one after the last, so its slow ends count and waiting adds nothing.
  //  - A turn about Z slower than MOVING all the way is read from the yaw.
  //  - A gap in the readings (the link, a busy robot) is filled from the yaw where the turn is about Z.
  //  - The axis it turned about most is the one it turned about, however much the others turned: a team may lift the robot or
  //    hold it tipped while it turns. Its own share is what `turned` says (a quarter turn held 30° off level still counts about
  //    78° on it). Only a near tie, the next axis within a tenth of it, says nothing for sure: that turn is not kept (unclear).
  //  - About Z, the yaw is in every reading too: a rate and a yaw that disagree about the way it went are not kept.
  // samples: [{t (ms, the robot's clock), v (values)}]
  // -> {ok, axis:'X'|'Y'|'Z'|'heading', sign:1|-1, turned (degrees, the turn's size), unread?, unclear?, disagree?}
  const TIE=.9,LEFT_MIN=20,MOVING=5,STILL=1,REST=1.5,GAP_S=.1,AXES=[['X','wx'],['Y','wy'],['Z','wz']];
  function leftTurn(kind,name,samples){const list=(samples||[]).filter(s=>s&&s.v&&Number.isFinite(s.t)),val=(s,k)=>s.v[`i:${name}:${k}`],none={ok:false,unread:true,turned:0};
    const unwrap=(from,to,k)=>{let last=null,total=0,seen=false;for(let i=from;i<=to;i++){const x=val(list[i],k);if(!Number.isFinite(x))continue;seen=true;if(last!==null)total+=wrap(x-last);last=x;}return seen?total:null;};
    const out=(axis,total)=>({ok:Math.abs(total)>=LEFT_MIN,axis,sign:total<0?-1:1,turned:Math.abs(total)});
    if(!list.length)return none;
    if(kind==='pinpoint'){const h=unwrap(0,list.length-1,'h');return h===null?none:out('heading',h);}
    const rated=AXES.filter(([,k])=>list.some(s=>Number.isFinite(val(s,k))));
    if(!rated.length){const y=unwrap(0,list.length-1,'yaw');return y===null?none:out('Z',y);}
    const rate=(s,k)=>{const r=val(s,k);return Number.isFinite(r)?r:0;};
    let quiet=list.findIndex(s=>rated.some(([,k])=>Math.abs(rate(s,k))>REST));if(quiet<0)quiet=list.length;
    const rest=list.slice(0,quiet),bias=Object.fromEntries(rated.map(([,k])=>[k,rest.length>=3?rest.reduce((t,s)=>t+rate(s,k),0)/rest.length:0]));
    const over=(s,lim)=>rated.some(([,k])=>Math.abs(rate(s,k)-bias[k])>lim),start=list.findIndex(s=>over(s,MOVING));
    if(start<0){const y=rated.some(([a])=>a==='Z')?unwrap(0,list.length-1,'yaw'):null;return y===null?{ok:false,axis:'Z',sign:1,turned:0}:out('Z',y);}
    let end=list.length-1;while(end>start&&!over(list[end],MOVING))end--;
    let from=start;while(from>0&&over(list[from],STILL))from--;let to=end;while(to<list.length-1&&over(list[to],STILL))to++;
    const sums=rated.map(([axis,k])=>{let total=0;for(let i=from+1;i<=to;i++){const a=list[i-1],b=list[i],dt=(b.t-a.t)/1000;if(!(dt>0))continue;
        if(dt>GAP_S&&axis==='Z'){const y0=val(a,'yaw'),y1=val(b,'yaw');if(Number.isFinite(y0)&&Number.isFinite(y1)){total+=wrap(y1-y0);continue;}}
        total+=(rate(a,k)-bias[k]+rate(b,k)-bias[k])/2*dt;}return {axis,total};}).sort((x,y)=>Math.abs(y.total)-Math.abs(x.total));
    const best=sums[0],r=out(best.axis,best.total);
    if(Math.abs(best.total)>=3&&sums[1]&&Math.abs(sums[1].total)>=Math.abs(best.total)*TIE)return {...r,ok:false,unclear:true};
    if(best.axis==='Z'){const y=unwrap(from,to,'yaw');if(y!==null&&Math.abs(y)>=LEFT_MIN/2&&Math.abs(best.total)>=LEFT_MIN/2&&Math.sign(y)!==Math.sign(best.total))return {...r,ok:false,disagree:true};}
    return r;}
  // Which of the hub's axes Setup → Mechanisms has pointing up through the robot, and which way: {axis, sign}. The hub's Z
  // is out of its logo, Y out of its USB end, X = Y × Z. mount: DeckSimConfig.hubMounting ({hubLogo, hubUsb}).
  const VEC={forward:[1,0,0],backward:[-1,0,0],left:[0,1,0],right:[0,-1,0],up:[0,0,1],down:[0,0,-1]};
  function setupUp(mount){const z=VEC[mount?.hubLogo]||VEC.up,y=VEC[mount?.hubUsb]||VEC.forward,x=[y[1]*z[2]-y[2]*z[1],y[2]*z[0]-y[0]*z[2],y[0]*z[1]-y[1]*z[0]];
    for(const [axis,v] of [['Z',z],['Y',y],['X',x]])if(Math.abs(v[2])>.5)return {axis,sign:v[2]>0?1:-1};return {axis:'Z',sign:1};}
  // A hub's left turn is kept with Setup's facing of the hub when it was made (mount: {logo, usb}). Setup's facing changed
  // since (the hub turned round on the robot, and Setup told) means the turn no longer says anything: it is out of date
  // until it is made again, and nothing is worked out from it. A record with no facing kept, or a Pinpoint's, never is.
  const mountOf=m=>({logo:m?.hubLogo||'up',usb:m?.hubUsb||'forward'});
  // Setup has a facing for the Control Hub only: an Expansion Hub's IMU is never checked against it.
  const ownHub=left=>!left.where||left.where==='Control Hub';
  const staleIn=(left,mount)=>!!left&&left.kind==='hub'&&ownHub(left)&&!!left.mount&&!!mount&&(left.mount.logo!==mountOf(mount).logo||left.mount.usb!==mountOf(mount).usb);
  // What the left turn means for a heading read as the robot's code reads it (a hub IMU told Setup's mounting, a Pinpoint
  // as it is): 1 when that heading counts left as positive, -1 when it counts it as negative, 0 when Setup has another of the
  // hub's axes pointing up, so that heading barely moves on a turn (Setup's facing is wrong). null: no turn, or out of date.
  function headingSign(left,mount){if(!left||(left.sign!==1&&left.sign!==-1)||left.stale||staleIn(left,mount))return null;if(left.kind==='pinpoint')return left.sign;if(!ownHub(left))return null;const up=setupUp(mount);return left.axis===up.axis?left.sign*up.sign:0;}
  // The sign of a live reading (Torque Debug's yaw, a Pinpoint's h) on a left turn: the yaw is the hub's Z as it lies, so it
  // follows the turn only when the turn was about Z. null where the reading does not follow the turn, or the turn is out of date.
  const liveSign=(left,mount)=>!left||(left.sign!==1&&left.sign!==-1)||left.stale||staleIn(left,mount)?null:left.kind==='pinpoint'||left.axis==='Z'?left.sign:null;
  // project.calibration.electronics.left: [{name, kind:'hub'|'pinpoint', axis, sign, turned, where, mount?, at, alone?, from?}],
  // one for each heading sensor turned left. The one place every part of Calibrate reads which way is left. With Setup's
  // facing of the hub now (mount), a hub's that is out of date comes back marked stale.
  function leftOf(cal,name,mount){const l=(Array.isArray(cal?.electronics?.left)?cal.electronics.left:[]).find(x=>x&&x.name===name&&(x.sign===1||x.sign===-1))||null;return l&&staleIn(l,mount)?{...l,stale:true}:l;}
  function keepLeft(cal,rec){const e=cal.electronics||(cal.electronics={}),{stale,...keep}=rec;e.left=[...(Array.isArray(e.left)?e.left:[]).filter(x=>x?.name!==keep.name),keep];return keep;}
  // Whether a new left turn says the heading counts the other way from the one IMU tuning ran with (a tuned robot, the same
  // sensor): a turn made the wrong way, or a bad reading, would otherwise flip a robot that was checked without a word.
  function leftFlips(cal,rec,mount){const t=cal?.chassis?.turnTune,landed=x=>!!x?.at&&!x.none;if(!(landed(t?.standard)||landed(t?.aggressive)))return false;const old=leftOf(cal,rec.name,mount);if(!old||old.stale)return false;
    const a=headingSign(old,mount),b=headingSign(rec,mount);return (a===1||a===-1)&&(b===1||b===-1)&&a!==b;}
  // A left turn kept that flips the heading: IMU tuning's check is no longer true, so it is un-ticked, and Run test has to run again
  // (turnTune.leftChanged holds Check it until it has).
  function leftChanged(cal){const c=cal.chassis||(cal.chassis={}),t={...(c.turnTune||{})};delete t.checked;t.v2=true;t.leftChanged={at:new Date().toISOString()};c.turnTune=t;}
  // The hub a device is on, in words, from the configuration Setup read (d: {hub, hubName}).
  const hubWords=d=>d?.hub==='control'?'Control Hub':d?.hub?`Expansion Hub${/\d/.test(d.hub)?' '+d.hub.replace(/\D/g,''):''}`:d?.hubName||'Control Hub';
  // The left turn in words: what it found, and what is wrong with Setup's facing when it does not agree.
  const cube=d=>(globalThis.DeckSensorPlace||(typeof require==='function'?require('./sim-sensor-place.js'):null))?.cubeName?.(d)||d;
  const facingOf=left=>left.axis==='Z'?`its logo faces ${cube(left.sign>0?'up':'down')}`:left.axis==='Y'?`its USB ports face ${cube(left.sign>0?'up':'down')}`:`its logo and its USB ports both face sideways`;
  function leftWords(left,mount){if(!left)return {said:'',note:'',stale:false};const hub=left.where||'Control Hub';
    if(left.stale||staleIn(left,mount))return {said:`The ${hub}’s facing in Setup → Mechanisms changed since you turned the robot left. Turn it left again.`,note:'',stale:true};
    const way=left.sign>0?['positive','negative']:['negative','positive'],counts=`which counts a turn to the left as ${way[0]} and a turn to the right as ${way[1]}`;
    const said=left.kind==='pinpoint'?`Torque knows which way is left on this robot. It reads the Pinpoint’s heading, ${counts}.`:`Torque knows which way is left on this robot. On the ${hub}, ${facingOf(left)}, so Torque reads its ${left.axis} axis, ${counts}.`;
    if(left.kind==='pinpoint'||!ownHub(left))return {said,note:'',stale:false};
    const m={hubLogo:mount?.hubLogo||'up',hubUsb:mount?.hubUsb||'forward'},up=setupUp(m),s=headingSign(left,m),has=`Setup → Mechanisms has the hub with its logo facing ${cube(m.hubLogo)} and its USB ports facing ${cube(m.hubUsb)}`;
    const fix=left.axis==='X'?'In Setup → Mechanisms, set its logo and its USB ports to the sides of the robot they face (Front, Back, Left or Right).':'Change it in Setup → Mechanisms.';
    const note=s===0?`${has}, so Torque reads its ${up.axis} axis, where this turn barely registered. The hub’s facing in Setup is probably wrong: this turn says ${facingOf(left)}. ${fix}`
      :s<0?`${has}, but this turn says ${facingOf(left)}. The hub’s facing in Setup is probably upside down. Until you change it in Setup → Mechanisms, Torque counts the heading the other way round.`:'';
    return {said,note,stale:false};}
  // ---- the chassis ----
  // Each wheel (or swerve module) of a drivetrain, as Simulate keys it (DeckHardware.DRIVE_SLOTS): its drive motor's key,
  // the key of its steering (a swerve module), what it is called, and the words of its key a configuration name may use.
  const HW=()=>globalThis.DeckHardware||(typeof require==='function'?require('./sim-hardware.js'):null);
  const keyWords=k=>k.replace(/B$/,'').replace(/([A-Z])/g,' $1').toLowerCase().split(' ').filter(Boolean);
  function slotsOf(type){const list=HW()?.DRIVE_SLOTS?.[type]||HW()?.DRIVE_SLOTS?.mecanum||[],out=[];
    for(const [key,label] of list){if(/^steer/.test(key)){const last=out[out.length-1];if(last)last.steerKey=key;continue;}
      out.push({key,label:String(label).replace(/ drive motor$/,'').replace(/,? motor (\d)$/,' $1'),words:keyWords(key)});}
    return out.map(x=>({...x,steer:!!x.steerKey}));}
  // The words of a configuration name: "frontLeftDrive" and "front_left_drive" both give front, left, drive; "rear" reads "back".
  const ABBR={fl:['front','left'],fr:['front','right'],bl:['back','left'],br:['back','right'],lf:['front','left'],rf:['front','right'],lb:['back','left'],rb:['back','right']};
  const wordsIn=name=>String(name).replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/[_\-.]+/g,' ').toLowerCase().split(/\s+/).filter(Boolean).flatMap(w=>ABBR[w]||[w==='rear'?'back':w]);
  // How well a name fits a wheel: how many of the wheel's words it has, less what it has of another side (0: not this wheel).
  const OPP={left:'right',right:'left',front:'back',back:'front'};
  const fit=(name,slot)=>{const w=wordsIn(name),hits=slot.words.filter(x=>w.includes(x)).length,clash=slot.words.some(x=>OPP[x]&&w.includes(OPP[x])&&!slot.words.includes(OPP[x]));return hits&&!clash?hits:0;};
  // Which device is each wheel, from the configuration's names: a drive motor, and for swerve its steering servo and the
  // analog encoder on it. The best fits are taken first, so "leftFront" goes to Front left, not Back left.
  function guessChassis(type,devs){const slots=slotsOf(type),out=Object.fromEntries(slots.map(x=>[x.key,{motor:''}]));
    const assign=(field,list,prefer=()=>0)=>{const pairs=[];for(const sl of slots){if(field!=='motor'&&!sl.steer)continue;for(const d of list){const f=fit(d.name,sl);if(f)pairs.push([f+prefer(d)*.5,sl,d]);}}
      pairs.sort((x,y)=>y[0]-x[0]);const used=new Set(),done=new Set();for(const [,sl,d] of pairs){if(used.has(d.name)||done.has(sl.key))continue;used.add(d.name);done.add(sl.key);out[sl.key][field]=d.name;}
      if(field!=='motor')for(const sl of slots)if(sl.steer&&!out[sl.key][field])out[sl.key][field]='';};
    assign('motor',devs.actuators.filter(a=>a.kind==='motor'));
    // No name says which wheel it is (motors called 1, 2, 3, 4): a guess all the same, in their numbers' order or else the configuration's, for the check at the end to prove or correct.
    if(!slots.some(sl=>out[sl.key].motor)){const ms=devs.actuators.filter(a=>a.kind==='motor'),num=a=>/^\D*(\d+)\D*$/.exec(a.name)?.[1],order=ms.length&&ms.every(num)?[...ms].sort((a,b)=>num(a)-num(b)):ms;slots.forEach((sl,i)=>{if(order[i])out[sl.key].motor=order[i].name;});}
    assign('servo',devs.actuators.filter(a=>a.kind!=='motor'),d=>/s(ervo)?$|steer|turn/i.test(d.name)?1:0);
    assign('encoder',devs.sensors.filter(x=>x.kind==='analog'),d=>/e(nc(oder)?)?$|abs|pos/i.test(d.name)?1:0);
    return {type,slots:out};}
  // The chassis as Simulate's devices: {key: configuration name}, drive motors and steering.
  // clear: a wheel (or steering) set to "Not on this robot" comes out as '', which Simulate takes as no name of the robot's own.
  function simDevices(chassis,{clear=false}={}){const out={},slots=slotsOf(chassis?.type);for(const sl of slots){const s=chassis.slots?.[sl.key]||{};if(s.motor||clear)out[sl.key]=s.motor||'';if(sl.steerKey&&(s.servo||clear))out[sl.steerKey]=s.servo||'';}return out;}
  // What a chassis plans: each drive motor counting on its own encoder (unless Configure says its encoder cable is out),
  // and each steering servo moving its steering encoder. encoderOf(name): false when Configure says there is none.
  function chassisLinks(chassis,devs,encoderOf=()=>undefined){const out=[];
    for(const [,s] of Object.entries(chassis?.slots||{})){const m=devs.actuators.find(a=>a.name===s.motor&&a.kind==='motor');if(m&&encoderOf(m.name)!==false)out.push({causes:[{name:m.name,kind:'motor',dir:1}],effect:{key:`m:${m.name}:pos`,dir:1},planned:true});
      const sv=devs.actuators.find(a=>a.name===s.servo&&a.kind!=='motor'),en=devs.sensors.find(x=>x.key===`a:${s.encoder}`);if(sv&&en)out.push({causes:[{name:sv.name,kind:sv.kind,dir:1}],effect:{key:en.key,dir:1},planned:true});}
    return out;}
  // What Electronics keeps about a chassis is about one robot's configuration. A pick that names a motor, servo or encoder
  // this configuration does not have was made with another robot plugged in (a swerve's frontPod on a mecanum's hub), so it
  // is not this robot's: the chassis is guessed again from the names that are here. Nothing read yet says nothing.
  function staleChassis(chassis,devs){if(!chassis?.slots||!devs?.actuators?.length)return false;const act=n=>devs.actuators.some(a=>a.name===n),enc=n=>devs.sensors.some(x=>x.key===`a:${n}`);
    return Object.values(chassis.slots).some(x=>!!x&&(!!x.motor&&!act(x.motor)||!!x.servo&&!act(x.servo)||!!x.encoder&&!enc(x.encoder)));}
  // Setup → Electronics has a second step, Links, only when the robot has something to link beyond its drivetrain: a motor
  // that drives no wheel, a servo that steers none, or a sensor other than a drive motor's own encoder, a wheel's steering
  // encoder and the heading sensors (an IMU, a Pinpoint, an OTOS), which are turned by hand and need no link.
  const HEADING=new Set(['imu','pinpoint','otos']);
  function needsLinks(chassis,devs){const sl=Object.values(chassis?.slots||{}).filter(Boolean),motors=new Set(sl.map(s=>s.motor).filter(Boolean)),steer=new Set(sl.map(s=>s.servo).filter(Boolean)),enc=new Set(sl.map(s=>s.encoder).filter(Boolean));
    return (devs?.actuators||[]).some(a=>a.kind==='motor'?!motors.has(a.name):!steer.has(a.name))||(devs?.sensors||[]).some(s=>s.kind==='motor'?!motors.has(s.name):s.kind==='analog'?!enc.has(s.name):!HEADING.has(s.kind));}
  // A heading sensor's title in Electronics' list, by where it is: "Control Hub IMU", "Expansion Hub 2 IMU", "Pinpoint".
  // d: a readout device ({kind, hub, hubName}) or a hub the scan found ({hub}).
  const imuTitle=d=>d?.kind==='pinpoint'?'Pinpoint':`${hubWords(d)} IMU`;
  // The links without those that were never tried and name something this configuration does not have: they were planned
  // for another robot. One that was tried stays, as what was seen on the robot it was seen on.
  function hereLinks(links,devs){if(!devs?.actuators?.length)return links;const act=n=>devs.actuators.some(a=>a.name===n),sen=k=>devs.sensors.some(x=>x.key===k);
    return links.filter(l=>l.result?.state&&!l.planned||((l.causes||[]).every(c=>c.kind==='piece'||act(c.name))&&sen(l.effect?.key)));}
  // A link between this cause and this sensor already, whichever way.
  const joined=(links,name,key)=>links.find(l=>l.effect?.key===key&&l.causes?.length===1&&l.causes[0].name===name);
  // Planned links added for what has none yet; returns the new list.
  function plan(links,wanted){const out=[...links];for(const w of wanted)if(!joined(out,w.causes[0].name,w.effect.key))out.push({id:newId(),...w});return out;}
  // What Debug's checks found ([{name, kind, key, dir}]) as links: one seen counting a way passes, one whose way is not known is planned.
  function fromDebug(links,found,devs){const out=[...links];let added=0;
    for(const f of found||[]){const a=devs.actuators.find(x=>x.name===f.name),s=devs.sensors.find(x=>x.key===f.key);if(!a||!s||joined(out,a.name,s.key))continue;added++;
      out.push(f.dir?{id:newId(),causes:[{name:a.name,kind:a.kind,dir:1}],effect:{key:s.key,dir:f.dir},result:{state:'pass',text:`In Debug’s check, it ${wordsOf(s,f.dir)} when ${a.name} ${dirWords(a.kind,1)}.`,at:new Date().toISOString()}}:{id:newId(),causes:[{name:a.name,kind:a.kind,dir:1}],effect:{key:s.key,dir:1},planned:true});}
    return {links:out,added};}
  // What is checked off: a motor once its encoder counts (or, with no encoder, once seen to turn), anything else once it
  // moves a sensor or is said to move none; a sensor once something moves it.
  function progress(links,devs,e={},encoderOf=()=>undefined,mount=null){const ok=links.filter(l=>l.result?.state==='pass'&&!l.planned),none=e.none||[],spins=e.spins||[],skipped=new Set(e.skipped||[]),moved=e.moved||{};
    const acts=devs.actuators.map(a=>{const mine=ok.filter(l=>l.causes.some(c=>c.name===a.name&&c.kind!=='piece')),noEnc=a.kind==='motor'&&encoderOf(a.name)===false;
      return {...a,links:mine,none:none.includes(a.name),noEncoder:noEnc,spins:spins.includes(a.name),skipped:skipped.has(a.name),done:mine.length>0||none.includes(a.name)||noEnc&&spins.includes(a.name)||skipped.has(a.name)};});
    // A sensor is done once something moves it, once it was moved by hand (a Pinpoint or OTOS: all its readings; an IMU: its turn
    // to the left, not the old watch while it was moved), or skipped.
    const sens=devs.sensors.map(s=>({...s,links:ok.filter(l=>l.effect.key===s.key),hand:byHand(s.kind)&&(s.kind!=='imu'&&!!moved[s.name]?.ok||turnedLeft(e,s,mount)),skipped:skipped.has(s.name)})).map(s=>({...s,done:s.links.length>0||s.hand||s.skipped}));
    return {acts,sens,done:acts.filter(a=>a.done).length+sens.filter(s=>s.done).length,total:acts.length+sens.length};}
  // An IMU's own check is its left turn; a Pinpoint's is its pods rolling, or its left turn when it has no pods (alone).
  // One carried over from an earlier IMU tuning is not ticked: a turn by hand confirms it.
  const turnedLeft=(e,s,mount)=>{const l=leftOf({electronics:e},s.name,mount);return !!l&&!l.stale&&l.from!=='tuning'&&(s.kind==='imu'||!!l.alone);};
  // What Calibrate has checked about how a robot can know where it is, for Setup's choices (motors only, drive encoders, a
  // Pinpoint). Debug is for looking at the robot: nothing here reads what it saw.
  //   cal: project.calibration; drive: [{key, name}] the drive motors (key as Setup keys them: frontLeft...);
  //   pinpoint: Setup's name for the Pinpoint.
  // -> {encoders, fused: true (checked and it works) | false (checked, it does not) | undefined (not checked yet),
  //     wheels (Mechanisms saw every wheel roll forward), noPinpoint (the robot's configuration has none)}
  function sensingOf(cal,drive,pinpoint='pinpoint'){const c=cal||{},ls=Array.isArray(c.links)?c.links:[],e=c.electronics||{},names=(drive||[]).map(d=>d.name).filter(Boolean);
    // A drive motor's encoder counted when Electronics moved it (a checked link to its own encoder); it did not when the
    // motor moved and nothing counted.
    const counted=n=>{const mine=ls.filter(l=>l.effect?.key===`m:${n}:pos`&&l.causes?.some(x=>x.name===n));
      if(mine.some(l=>!l.planned&&['pass','backwards'].includes(l.result?.state)))return true;
      return mine.some(l=>l.result?.state==='none'&&!l.result.unread)||(e.none||[]).includes(n)||(e.spins||[]).includes(n)?false:undefined;},enc=names.map(counted);
    // The Pinpoint by the robot's own name for it: every one its configuration has, or Setup's name before a hub is read.
    const read=Array.isArray(c.hub?.readout)?c.hub.readout:null,pins=read?read.filter(d=>d?.kind==='pinpoint').map(d=>d.name):[pinpoint],moved=pins.map(n=>leftOf(c,n)?.alone?true:e.moved?.[n]?.ok),pods=c.chassis?.pods||{};
    return {encoders:enc.some(v=>v===false)?false:names.length>0&&enc.every(v=>v===true)?true:undefined,
      fused:moved.some(v=>v===true)?true:(!!read&&!pins.length)||(moved.length>0&&moved.every(v=>v===false))?false:undefined,
      wheels:(drive||[]).length>0&&drive.every(d=>!!pods[d.key]?.drive),noPinpoint:!!read&&!pins.length};}
  const api={electronicsReadings,needsLinks,imuTitle,sensingOf,staleChassis,hereLinks,devices,sentence,judge,changes,configured,resultText,missing,wordsOf,newId,progress,slotsOf,guessChassis,chassisLinks,plan,fromDebug,wordsIn,simDevices,byHand,handCheck,statusWords,aloneWords,BY_HAND,PIECE,leftTurn,setupUp,headingSign,liveSign,leftOf,keepLeft,leftWords,hubWords,staleIn,mountOf,leftFlips,leftChanged,LEFT_MIN};
  if(typeof module==='object'&&module.exports){module.exports=api;return;}

  // ---- the panel ----
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const SPEEDS=[10,20,30,40,50,60,70,80,90,100],BURSTS=[.2,.3,.5,.75,1,1.5,2],POSITIONS=Array.from({length:21},(_,i)=>+(i*.05).toFixed(2));
  const DEFAULTS={motor:{dir:1,speed:50,secs:.5},crservo:{dir:1,speed:50,secs:.5},servo:{from:.2,to:.8,secs:.75}};
  const settingsOf=(kind,raw)=>{const d=DEFAULTS[kind]||{},r=raw&&typeof raw==='object'?raw:{},pick=(v,list,def)=>list.includes(+v)?+v:def;
    return kind==='servo'?{from:pick(r.from,POSITIONS,d.from),to:pick(r.to,POSITIONS,d.to),secs:pick(r.secs,BURSTS,d.secs)}:{dir:r.dir===-1?-1:1,speed:pick(r.speed,SPEEDS,d.speed),secs:pick(r.secs,BURSTS,d.secs)};};
  const KIND_WORD={motor:'Motor',crservo:'Continuous servo',servo:'Servo',analog:'Analog',digital:'Digital',touch:'Touch sensor',imu:'IMU',pinpoint:'Pinpoint',otos:'OTOS',color:'Color sensor',distance:'Distance sensor',octoquad:'OctoQuad'};
  const GROUPS=[['Motors',d=>d.kind==='motor'],['Servos',d=>d.kind==='servo'||d.kind==='crservo'],['Digital',d=>d.kind==='digital'||d.kind==='touch'],['Analog',d=>d.kind==='analog'],['I2C',d=>!IMUS.has(d.kind)&&(d.bus!==undefined||['otos','color','distance','octoquad'].includes(d.kind))],['IMUs',d=>IMUS.has(d.kind)]];
  // Setup's two steps: Wheels (CHASSIS, '@setup' as it always was) and Links. A hub's IMU the scan found and the configuration
  // does not name is listed under IMUs as SCAN_IMU and its hub's id.
  const CHASSIS='@setup',LINKS='@links',SCAN_IMU='@imu:',IMUS=new Set(['imu','pinpoint']);
  // opts: box, debug (DeckLiveDebug: running, start, send, listen, latest, found), project(), save(), readout(), config(),
  // encoder(name) (whether its encoder cable is plugged in: false when out), setCable(name, on) (sets it for Configure and Setup
  // too, never on the robot: what that changed, or why not), drives ({type: name}), setChassis({type, names}), toConfigure(),
  // hubImus() (each hub's IMU the scan found that the configuration does not name: [{hub}])
  function create(opts){
    const {box,debug}=opts,p=()=>opts.project(),cal=()=>p().calibration||(p().calibration={}),el=()=>cal().electronics||(cal().electronics={});
    // zeroed: said this session (it is physical); picked: the tile on the right; seen: what followed its last move;
    // enabled: servos powered now; tapped: the cause picked on the board, waiting for what it moves.
    // cableSaid: what the last encoder cable tick in Wheels changed in Setup (how the route is followed), or why it could not.
    let cableSaid='',zeroed=false,checking=null,busy=null,picked='',seen=null,stopWatch=null,ready=false,tapped='',pressing=false,pending=false;const enabled=new Set();
    const read=()=>opts.readout?.()||[];
    // Only what the configuration has: what Torque Debug found besides is Debug's to show.
    const devs=()=>{const r=read(),d=devices(r,r.length?null:debug?.latest?.()?.manifest||null);
      // A heading's words follow the left turn: a yaw (or a Pinpoint's heading) that counts a left turn down turns right going up.
      for(const s of d.sensors){if(!(s.kind==='imu'&&s.key.endsWith(':yaw')||s.kind==='pinpoint'&&s.key.endsWith(':h')))continue;if(liveSign(leftOf(cal(),s.name,mountNow()))===-1)s.words=[s.words[1].replace('goes down','goes up'),s.words[0].replace('goes up','goes down')];}
      return d;};
    const mountNow=()=>globalThis.DeckSimConfig?.hubMounting?.(p().robot||{})||{hubLogo:'up',hubUsb:'forward'};
    // The heading sensor the robot turns by, as IMU tuning reads it (DeckChassisCal.chassisOf): a Pinpoint on a fused robot or one
    // with no pods, else the hub IMU Setup → Configure names. '' when it turns by neither.
    const turnsBy=()=>{const K=globalThis.DeckChassisCal,c=K?.chassisOf?.(p(),globalThis.DeckSimConfig);if(!c)return '';return K.pinHeading(c)?c.pinpoint:K.hubHeading(c)?c.imu:'';};
    const links=()=>Array.isArray(cal().links)?cal().links:[];
    const encoderOf=name=>opts.encoder?.(name);
    const live=()=>!!debug?.running?.()&&!opts.blocked?.();
    // What Torque Debug is doing, or what went wrong, is said once for every tab, in Calibrate's banner (simulation.js debugBanner).
    const undo=[],redo=[],snap=()=>JSON.stringify({links:links(),electronics:el()});
    const edit=fn=>{const was=snap();fn();if(snap()!==was){undo.push(was);if(undo.length>100)undo.shift();redo.length=0;}opts.save();paint();};
    // Undoing or redoing a change of wheels tells Simulate too, as the change itself did.
    const restore=(from,to)=>{if(!from.length)return false;to.push(snap());const was=JSON.stringify(el().chassis??null),cables=el().cables,v=JSON.parse(from.pop());cal().links=v.links;cal().electronics={...v.electronics};if(cables)cal().electronics.cables=cables;else delete cal().electronics.cables;seen=null;
      if(JSON.stringify(el().chassis??null)!==was)opts.setChassis?.({devices:simDevices(chassis(),{clear:true})});opts.save();paint();return true;};
    const set=(name,kind)=>settingsOf(kind,el().settings?.[name]);
    const setSet=(name,kind,change)=>{el().settings={...el().settings,[name]:{...set(name,kind),...change}};opts.save();};
    const opt=(v,t,on)=>`<option value="${esc(v)}"${on?' selected':''}>${esc(t)}</option>`;
    const pill=(state,text)=>`<span class="rs-pill ${state==='pass'?'ok':state?'warn':''}">${esc(text)}</span>`;
    const stateWords={pass:'Works',backwards:'Backwards',none:'No change',other:'Wrong port?',moved:'Changed'};
    const hubOf=d=>d.hub==='control'?'Control Hub':d.hub?`Expansion Hub${/\d/.test(d.hub)?' '+d.hub.replace(/\D/g,''):''}`:d.hubName||'Hub',place=d=>{const hub=hubOf(d);return d.bus!==undefined?`${hub} · I2C ${d.bus}`:Number.isInteger(d.port)?`${hub} · port ${d.port}`:hub;};
    const chassis=()=>{const c=el().chassis,type=p().robot?.drivetrain||'mecanum',d=devs();return c?.type===type&&c.slots&&Object.values(c.slots).some(x=>x?.motor)&&!staleChassis(c,d)?c:guessChassis(type,d);};
    // By default the chassis is the guess from the names, put on the board as planned links with nothing pressed: once for a configuration and drivetrain, so a link taken
    // off stays off. Nothing is trusted yet: each planned link still has to be moved and seen, which is the check a person does at the end.
    // Another robot plugged in (what is kept names devices this one does not have) is a new configuration whatever it is called: it is guessed again, and Setup takes its names.
    let autoQueued=false;
    function autoChassis(d){const c=chassis(),mark=`${opts.config?.()||''}|${c.type}`,same=x=>el().chassisAuto===mark&&!staleChassis(el().chassis,x);if(autoQueued||same(d)||!Object.values(c.slots).some(x=>x?.motor))return;const wanted=chassisLinks(c,d,encoderOf);if(!wanted.length)return;
      autoQueued=true;setTimeout(()=>{autoQueued=false;const now=devs();if(same(now))return;const use=chassis();opts.setChassis?.({devices:simDevices(use)});edit(()=>{el().chassisAuto=mark;el().chassis=use;cal().links=plan(hereLinks(links(),now),chassisLinks(use,now,encoderOf));});},0);}
    // The configuration's devices as rows: each actuator, and each sensor with its readings.
    function rows(d,pr){const r=read(),by=turnsBy(),list=r.length?r:[...d.actuators.map(a=>({name:a.name,kind:a.kind})),...[...new Set(d.sensors.filter(s=>s.kind!=='motor').map(s=>s.name))].map(n=>({name:n,kind:d.sensors.find(s=>s.name===n).kind}))];
      return list.filter(x=>ACT.has(x.kind)||d.sensors.some(s=>s.name===x.name)).map(x=>{const act=pr.acts.find(a=>a.name===x.name),sens=pr.sens.filter(s=>s.name===x.name&&!(x.kind==='motor'&&s.key===`m:${x.name}:pos`));
        const skip=(el().skipped||[]).includes(x.name),hand=byHand(x.kind)&&el().moved?.[x.name],left=byHand(x.kind)&&leftOf(cal(),x.name,mountNow()),turned=!!left&&!left.stale&&(x.kind==='imu'||!!left.alone),old=turned&&left.from==='tuning';
        // An IMU (or a Pinpoint alone, the robot's IMU) is done by its left turn by hand, as IMU tuning reads it: a motor that moved its heading says nothing about which way is left.
        const byLeft=x.kind==='imu'||x.kind==='pinpoint'&&handKind(x)==='pinpointImu',
          // The Pinpoint the robot turns by, with its pods: its pods rolling and its own left turn, both. Its heading is the one IMU tuning turns with.
          headPin=x.kind==='pinpoint'&&!byLeft&&x.name===by,leftOk=!!left&&!left.stale&&left.from!=='tuning',
          done=byLeft?skip||turned&&!old:headPin?skip||sens.length>0&&sens.every(s=>s.done)&&leftOk:act?act.done:sens.length>0&&sens.every(s=>s.done),what=skip?'skipped':old?'left from an earlier IMU tuning; turn it left by hand to confirm':turned?'turned left by hand':hand?.ok&&x.kind!=='imu'?'moved by hand':act?(act.links.length?`→ ${act.links.map(l=>d.sensors.find(s=>s.key===l.effect.key)?.label||l.effect.key).join(', ')}`:act.none?'no sensor on it':act.noEncoder?(act.spins?'turns · no encoder':'no encoder'):''):sens.filter(s=>s.done).map(s=>`← ${s.links.map(l=>l.causes.map(causeName).join(' and ')).join(', ')}`).join(' ');
        // A wheel's motor is done once its own check is and the student has said which way its wheel rolled (or skipped it).
        const wheel=x.kind==='motor'?wheelOf(x.name):null,done2=wheel&&act&&!skip?done&&!!dirOf(x.name):done;
        // What the tile says while it is not done: skipped, no encoder (Configure says so), or to do.
        const state=skip?'skipped':done2?'':act?.noEncoder?'no encoder':'to do';
        return {...x,act:!!act,wheel,done:done2,skipped:skip,state,what};});}
    const badge=x=>x.bus!==undefined?`I2C ${x.bus}`:Number.isInteger(x.port)?`${{motor:'M',servo:'S',crservo:'S',digital:'D',touch:'D',analog:'A'}[x.kind]||''}${x.port}`:'—';
    // A tile: what it is (the wheel for a drive motor, else its kind) and, while it is not done, its state. A done one has a tick.
    const tile=x=>`<button type="button" class="sim-tile cal-elec-tile${x.done&&!x.skipped?' done':''}" data-elec-pick="${esc(x.name)}" aria-pressed="${x.name===picked}"><span class="cal-elec-badge" aria-hidden="true">${esc(x.badge??badge(x))}</span><span class="sim-tile-text"><b>${x.done&&!x.skipped?'<i class="cal-elec-tick" aria-label="done">✓</i> ':''}${esc(x.title||x.name)}</b><small>${esc([x.sub??(KIND_WORD[x.kind]||x.kind),x.state].filter(Boolean).join(' · '))}</small></span></button>`;
    // Wheels, Setup's first step, is done once every wheel has its drive motor (and a swerve module its steering) and each
    // wheel's motor has been checked.
    function wheelsDone(d,all){const c=chassis(),slots=slotsOf(c.type).filter(s=>c.slots?.[s.key]?.motor);if(!slots.length)return false;
      return slots.every(s=>{const x=c.slots[s.key],m=all.find(r=>r.name===x.motor&&r.kind==='motor');return !!m&&m.done&&(!s.steer||!!x.servo);});}
    // Links, the second step, is done once every link on the board has been seen to work.
    const linksDone=()=>links().length>0&&links().every(l=>!l.planned&&l.result?.state==='pass');
    // A hub's IMU the robot reported that the configuration does not name (opts.hubImus: [{hub}]), by its hub's id.
    const scanImus=d=>{const named=new Set(d.sensors.filter(s=>s.kind==='imu').map(s=>read().find(x=>x.name===s.name)).filter(Boolean).map(hubWords));return (opts.hubImus?.()||[]).filter(h=>h?.hub&&!named.has(hubWords(h)));};
    // The IMUs in order: the Control Hub's, each Expansion Hub's by its number, then a Pinpoint.
    const imuRank=x=>x.kind==='pinpoint'?100:x.hub==='control'?0:/^expansion/.test(x.hub||'')?+(/\d+$/.exec(x.hub)?.[0]||1):50;
    // A device's title in the list: an IMU's is where it is.
    const titleOf=name=>{const x=read().find(r=>r.name===name)||devs().sensors.find(s=>s.name===name);return x&&IMUS.has(x.kind)?imuTitle(x):name;};
    // On a robot with more than one hub each tile says which hub its port is on: M0 on the Control Hub is not M0 on an Expansion Hub.
    function listHtml(d,pr){const all=rows(d,pr),many=new Set(all.map(hubOf)).size>1,drive=opts.drives?.[p().robot?.drivetrain]||p().robot?.drivetrain||'',two=needsLinks(chassis(),d),w=wheelsDone(d,all),by=turnsBy();
      const steps=tile({name:CHASSIS,title:'Wheels',badge:two?'1':'SET',sub:drive.split(' · ')[0],done:w,state:w?'':'to do'})+(two?tile({name:LINKS,title:'Links',badge:'2',sub:'Motors to sensors',done:linksDone(),state:linksDone()?'':'to do'}):'');
      const shown=x=>IMUS.has(x.kind)?{...x,title:imuTitle(x),sub:x.name+(x.name===by?' · the robot’s heading':'')}:x.wheel?{...x,sub:x.wheel.label+(many?` · ${hubOf(x)}`:'')}:many?{...x,sub:`${KIND_WORD[x.kind]||x.kind} · ${hubOf(x)}`}:x;
      const scanned=scanImus(d).map(h=>tile({name:SCAN_IMU+h.hub,title:imuTitle(h),badge:'IMU',sub:'Not in the configuration',done:false}));
      return `<h3>Setup</h3><div class="sim-garage-rail">${steps}</div>`+GROUPS.map(([title,test])=>{const g=all.filter(test);if(title==='IMUs')g.sort((x,y)=>imuRank(x)-imuRank(y));const more=title==='IMUs'?scanned:[];if(!g.length&&!more.length)return '';return `<h3>${title}</h3><div class="sim-garage-rail">${g.map(x=>tile(shown(x))).join('')}${more.join('')}</div>`;}).join('');}
    function linkHtml(l,d){const gone=missing(l,d),r=l.result,on=checking===l.id,c=l.causes[0],conf=configured(c,l.effect.key),pieceNow=on&&c?.kind==='piece';
      return `<li class="cal-link" data-link="${esc(l.id)}"><div class="cal-link-head">${on?pill('','Checking…'):l.planned?pill('','Planned'):r?pill(r.state,stateWords[r.state]||r.state):pill('','Not checked')}<span>${esc(sentence(l,d))}</span>${conf==='own'?'<span class="rs-pill ok" title="A motor’s encoder is on its own port in the configuration">Matches Configure</span>':''}</div>
        ${gone.length?`<p class="cal-sense-note bad">The robot’s configuration no longer has ${esc(gone.join(' or '))}.</p>`:''}${pieceNow?`<p class="hint" role="status" data-elec-ready="${ready?1:0}">${ready?'Put the game piece in now. You have 30 s.':'Keep everything still while Torque takes a first reading…'}</p>`:''}${r&&!on&&r.state!=='pass'?`<p class="cal-sense-note bad">${esc(r.text)}</p>`:''}
        <div class="button-row"><button type="button" class="secondary" data-link-check${!live()||checking||busy||gone.length?' disabled':''}>${c?.kind==='piece'?'Check with a game piece':l.planned?'Check':'Check again'}</button>${r?.state==='backwards'?'<button type="button" class="secondary" data-link-match>Match the robot</button>':''}<button type="button" class="secondary" data-link-delete>Delete</button></div></li>`;}
    // Readings that changed on a move, each with Link it (or Linked once it is): [{key, label, delta, dir}].
    function changedList(c,list,d){const has=key=>{const l=joined(links(),c.name,key);return l&&!l.planned&&l.result?.state==='pass';};
      return `<ul class="cal-seen-list">${list.map(x=>{const s=d.sensors.find(y=>y.key===x.key);
        return `<li data-seen-key="${esc(x.key)}"><span><b>${esc(x.label)}</b> ${esc(wordsOf(s,x.dir))} (${fix2(x.delta)})</span>${has(x.key)?'<span class="rs-pill ok">Linked</span>':`<button type="button" class="secondary" data-seen-link="${esc(x.key)}">Link it</button>`}</li>`;}).join('')}</ul>`;}
    // What followed a servo's, continuous servo's or game piece's move.
    function seenHtml(d){if(!seen)return '';const c=seen.cause,who=causeName(c);
      if(seen.error)return `<p class="cal-sense-note bad">${esc(seen.error)}</p>`;
      if(!seen.changes.length)return `<div class="cal-seen" data-seen><p>${c.kind==='piece'?'Nothing changed while Torque watched for a game piece.':`Nothing changed when ${esc(who)} ${esc(causeWords(c))}. If it moved, press It has no sensor.`}</p>${c.kind==='piece'?'':'<div class="button-row"><button type="button" class="secondary" data-seen-none>It has no sensor</button></div>'}</div>`;
      return `<div class="cal-seen" data-seen><p>Link what ${esc(who)} really moves.</p>${changedList(c,seen.changes,d)}</div>`;}
    // What followed a motor's move: what its own encoder did, then which way it went. A motor counting on another motor's
    // encoder means the cables may be swapped. Other readings that changed show only when there are any.
    function motorSeen(a,d){if(!seen||seen.cause.name!==a.name)return '';if(seen.error)return `<p class="cal-sense-note bad">${esc(seen.error)}</p>`;
      const c=seen.cause,enc=encoderOf(a.name),own=seen.changes.find(x=>x.key===`m:${a.name}:pos`),swapped=seen.changes.filter(x=>configured(c,x.key)==='other'),rest=seen.changes.filter(x=>x!==own),wheel=wheelOf(a.name);
      const said=own?`<p data-elec-enc-said>Its encoder ${esc(wordsOf(d.sensors.find(s=>s.key===own.key),own.dir).replace(/^counts/,'counted'))} ${Math.abs(Math.round(own.delta))}.</p>`
        :enc===false?`<p data-elec-enc-said>Its encoder cable is not plugged in.</p>${(el().spins||[]).includes(a.name)?'':'<div class="button-row"><button type="button" class="secondary" data-elec-spins>It turned</button></div>'}`
        :swapped.length?`<p class="cal-sense-note bad" data-elec-enc-said>Its encoder did not count, but ${esc(swapped.map(x=>x.key.split(':')[1]).join(' and '))}’s did, so the encoder cables may be swapped. Check the ports in Setup → Configure.</p>`
        :`<p class="cal-sense-note bad" data-elec-enc-said>Its encoder did not count. If ${wheel?'the wheel':'it'} turned, check the encoder cable in this motor’s port. If not, try more speed or a longer burst.</p>`;
      const ask=`<div data-elec-dir-ask><p><b>${wheel?`Did the ${esc(wheel.label.toLowerCase())} wheel roll forward?`:'Did it go forward: up, out or in?'}</b></p><div class="button-row"><button type="button" class="primary" data-elec-dir="yes">Yes</button><button type="button" class="secondary" data-elec-dir="no">No</button></div></div>`;
      const none=!seen.changes.length&&!wheel&&enc!==false?'<div class="button-row"><button type="button" class="secondary" data-seen-none>It has no sensor</button></div>':'';
      return `<div class="cal-seen" data-seen>${said}${ask}${rest.length?`<p class="hint cal-seen-also">Also changed</p>${changedList(c,rest,d)}`:''}${none}</div>`;}
    // Torque starts live readings by itself in Calibrate (no button): until they are on, a part says it waits for them.
    const lockText=()=>!live()?'Waiting for live readings from the robot.':'';
    // Which way a motor turns is checked here, one motor at a time: it is moved, and the student says whether that was
    // forward. A drive motor's wheel rolling forward is the robot driving forward; any other motor's forward is the way its
    // mechanism goes up, out or in. The answer is kept by the motor's name (electronics.dir: reversed, and its encoder's
    // sign), and a wheel's goes to Setup and to Mechanisms, which then only checks the wheels together.
    const wheelOf=name=>{const c=chassis(),sl=slotsOf(c.type).find(x=>c.slots?.[x.key]?.motor===name);return sl||null;};
    const dirOf=name=>el().dir?.[name]||null;
    // Once answered, one line in place of the question (until it is moved again).
    function keptHtml(a){const got=dirOf(a.name);if(!got||seen?.cause?.name===a.name)return '';
      const fwd=wheelOf(a.name)?'the wheel rolls forward':'it goes forward';
      return `<p data-elec-dir-kept><i class="cal-elec-tick" aria-label="done">✓</i> ${got.reversed?`Torque runs this motor reversed, so ${fwd}.`:`${fwd[0].toUpperCase()}${fwd.slice(1)}.`}${got.by==='field camera'?' The field camera checked this.':got.by==='General chassis tuning'?' Checked by General chassis tuning.':''}</p>`;}
    // The drivetrains whose wheels are the photo's four (DeckImuLeft.photo marks one of them).
    const PHOTO_WHEELS=['backLeft','backRight','frontLeft','frontRight'];
    const photoFits=()=>{const k=slotsOf(chassis().type).map(s=>s.key).sort();return k.length===4&&k.every((x,i)=>x===PHOTO_WHEELS[i]);};
    // The picked device: its controls, what followed its last move, and its links.
    function deviceHtml(d,pr){const a=d.actuators.find(x=>x.name===picked),sensorsHere=d.sensors.filter(s=>s.name===picked&&!(a?.kind==='motor'&&s.key===`m:${picked}:pos`)),dev=read().find(x=>x.name===picked)||{name:picked,kind:a?.kind||sensorsHere[0]?.kind},act=a&&pr.acts.find(x=>x.name===a.name);
      const lock=lockText(),row=rows(d,pr).find(x=>x.name===picked),done=row?.done,wheel=a?.kind==='motor'?wheelOf(a.name):null;
      const skipped=(el().skipped||[]).includes(picked),where=IMUS.has(dev.kind)&&dev.bus!==undefined?`I2C ${dev.bus}`:dev.port!==undefined||dev.bus!==undefined?place(dev):'';
      const what=wheel?`${wheel.label}${/\d/.test(wheel.label)?'':' wheel'}`:IMUS.has(dev.kind)?imuTitle(dev):KIND_WORD[dev.kind]||dev.kind||'';
      const imu=IMUS.has(dev.kind),head=`<div class="cal-hub-head"><div><h3>${esc(imu?what:picked)}</h3><small class="hint">${esc([imu?picked:what,where].filter(Boolean).join(' · '))}</small></div><div class="cal-elec-skip">${skipped?'<span class="rs-pill">Skipped</span><button type="button" class="text-button" data-elec-skip="off">Check it after all</button>':`${done?'<span class="rs-pill ok">Done</span>':''}<button type="button" class="text-button" data-elec-skip="on">Skip this check</button>`}</div></div>`;
      let controls='';
      if(a&&a.kind!=='servo'){const s=set(a.name,a.kind);
        controls=`${wheel?.steer?'<p class="hint">Point the wheel straight ahead by hand first.</p>':''}
          <div class="cal-elec-controls cal-elec-move">${a.kind==='motor'?'':`<label>Direction<select data-elec-set="dir">${opt(1,'Positive',s.dir>0)}${opt(-1,'Negative',s.dir<0)}</select></label>`}<label>Speed<select data-elec-set="speed">${SPEEDS.map(v=>opt(v,`${v}%`,v===s.speed)).join('')}</select></label><label>Burst<select data-elec-set="secs">${BURSTS.map(v=>opt(v,`${v} s`,v===s.secs)).join('')}</select></label>
          <button type="button" class="primary" data-elec-go${lock||busy||checking?' disabled':''}>${busy==='move'?'Moving…':'Move it'}</button></div>${s.speed>70?'<p class="cal-debug-warn">Above 70%, make sure nothing can hit a hard stop.</p>':''}`;}
      else if(a){const s=set(a.name,'servo'),on=enabled.has(a.name);
        controls=`<div class="cal-elec-controls cal-elec-move"><label class="check cal-elec-enable"><input type="checkbox" data-elec-enable${lock?' disabled':''}${on?' checked':''}> Enabled</label><label>From<select data-elec-set="from">${POSITIONS.map(v=>opt(v,v.toFixed(2),v===s.from)).join('')}</select></label><label>To<select data-elec-set="to">${POSITIONS.map(v=>opt(v,v.toFixed(2),v===s.to)).join('')}</select></label><label>Hold<select data-elec-set="secs">${BURSTS.map(v=>opt(v,`${v} s`,v===s.secs)).join('')}</select></label>
          <button type="button" class="primary" data-elec-go${lock||!on||busy||checking||s.from===s.to?' disabled':''}>${busy==='move'?'Moving…':'Move it'}</button></div>${on?'':'<p class="hint">Tick Enabled first. The servo goes to From and holds there.</p>'}`;}
      else if(byHand(dev.kind))controls=handHtml(dev,lock);
      else controls=`<p class="hint">Press Watch for a game piece, then put one in by hand.</p><div class="cal-elec-controls cal-elec-move"><button type="button" class="primary" data-elec-piece${lock||busy||checking?' disabled':''}>Watch for a game piece</button></div>`;
      const watching=busy==='watch'?`<div class="cal-elec-controls"><p class="hint" role="status" data-elec-ready="${ready?1:0}">${ready?'Torque is watching every sensor. Put the game piece in now. You have 30 s.':'Keep everything still while Torque reads every sensor…'}</p><button type="button" class="secondary" data-elec-stop>Stop watching</button></div>`:'';
      // A motor's own encoder is Links' to show, and checks itself off here: only its other links are listed.
      const mine=links().filter(l=>(l.causes.some(c=>c.name===picked)||sensorsHere.some(s=>s.key===l.effect.key))&&!(a?.kind==='motor'&&l.effect.key===`m:${picked}:pos`&&l.causes.length===1));
      const after=a?.kind==='motor'?motorSeen(a,d)+keptHtml(a):seen&&(seen.cause.name===picked||seen.cause.kind==='piece')?seenHtml(d):'';
      // A wheel's motor: the robot photo beside its controls and what its move did, so all of it is in view on a small screen.
      const photo=a?.kind==='motor'&&wheel&&photoFits()?globalThis.DeckImuLeft?.photo?.({wheel:wheel.key})||'':'',body=photo?`<div class="cal-elec-motor"><div class="cal-elec-photo">${photo}</div><div class="cal-elec-motor-side">${lock?`<p class="hint">${esc(lock)}</p>`:''}${controls}${after}</div></div>`:`${lock?`<p class="hint">${esc(lock)}</p>`:''}${controls}${watching}${after}`;
      // Next: the first other part still to do, named, while no question here waits for an answer.
      const all=rows(d,pr),asking=a?.kind==='motor'&&!!seen&&seen.cause.name===a.name&&!seen.error,next=asking?null:all.find(x=>!x.done&&x.name!==picked);
      return `<section class="cal-elec-device" data-elec-device="${esc(picked)}">${head}${body}${mine.length?`<h4 class="cal-group-title">Its links</h4><ol class="cal-link-list">${mine.map(l=>linkHtml(l,d)).join('')}</ol>`:''}
        ${next?`<div class="button-row"><button type="button" class="secondary" data-elec-next="${esc(next.name)}">Check ${esc(titleOf(next.name))}</button></div>`:''}</section>`;}
    // An IMU, Pinpoint or OTOS: move it by hand while Torque watches, then every reading before and after.
    // What a device is moved by hand as: its kind, but a Pinpoint alone (by the robot's sensing in Setup) as the IMU it is (BY_HAND.pinpointImu).
    const handKind=dev=>dev.kind==='pinpoint'&&globalThis.DeckSimConfig?.pinpointAlone?.(p().robot,p().sensors?.localization,p().controller)?'pinpointImu':dev.kind;
    const HAND_SAY={pinpoint:'Press Watch while I move it, then push the robot forward and then sideways.',
      otos:'Press Watch while I move it, keep the robot still for a moment, then slide the robot a little forward and then sideways.'};
    const num=(v,u)=>Number.isFinite(v)?`${Math.abs(v)>=100?Math.round(v):(+v).toFixed(1)}${u==='°'?'°':` ${u}`}`:'—';
    function handTable(rows){return `<table class="cal-elec-slots cal-hand-table"><thead><tr><th scope="col">Reading</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Change</th><th scope="col"></th></tr></thead><tbody>${rows.map(r=>r.unread?`<tr><th scope="row">${esc(r.label)}</th><td colspan="4" class="hint">No reading</td></tr>`:`<tr data-hand-row="${esc(r.k||r.label)}"><th scope="row">${esc(r.label)}</th><td>${num(r.before,r.unit)}</td><td>${num(r.after,r.unit)}</td><td>${num(r.after-r.before,r.unit)}</td><td>${r.moved?'<span class="rs-pill ok">Moved</span>':'<span class="rs-pill">Still</span>'}</td></tr>`).join('')}</tbody></table>`;}
    // An IMU, or a Pinpoint the robot turns by: one turn to the left by hand, in a pop-up (leftDialog). What it found is kept in
    // electronics.left, where IMU tuning and the rest of Calibrate read which way is left.
    // The step itself is drawn by ui/sim-imu-left.js (DeckImuLeft.pane): this hands it what Electronics knows. The button it
    // draws is [data-elec-left], which opens the pop-up (leftMove).
    // The one the robot turns by, when it is another: by its title, or, when the robot's configuration does not have it, by what
    // Setup says it is (a Pinpoint, else the Control Hub's IMU) and that the configuration lacks it.
    function leftHtml(dev,lock,{alone=false,section=false}={}){const mount=mountNow(),l=leftOf(cal(),dev.name,mount),by=turnsBy(),other=!!by&&by!==dev.name,here=other&&(read().some(x=>x.name===by)||devs().sensors.some(s=>s.name===by));
      const K=globalThis.DeckChassisCal,ch=other&&!here?K?.chassisOf?.(p(),globalThis.DeckSimConfig):null,lacks=other&&!here?`The robot turns by ${ch&&K.pinHeading(ch)?'the Pinpoint':'the Control Hub IMU'}, which the robot’s configuration doesn’t have.`:'';
      const html=globalThis.DeckImuLeft.pane({name:dev.name,kind:dev.kind,where:dev.kind==='imu'?hubWords(dev):'',alone,section,turnsBy:by===dev.name,turnsWith:here?`the ${titleOf(by)}`:'',left:l,words:leftWords(l,mount),old:l?.from==='tuning',disabled:!!(lock||busy||checking)});
      if(!lacks)return html;const line=`<p class="hint" data-elec-left-by>${esc(lacks)}</p>`,at=html.indexOf('<div class="cal-elec-controls">');return at<0?html+line:html.slice(0,at)+line+html.slice(at);}
    function handHtml(dev,lock){const k=handKind(dev);if(k==='imu'||k==='pinpointImu')return leftHtml(dev,lock,{alone:k==='pinpointImu'});
      return podsHtml(dev,lock)+(k==='pinpoint'&&p().sensors?.localization==='fused'?leftHtml(dev,lock,{section:true}):'');}
    function podsHtml(dev,lock){const m=el().moved?.[dev.name],watching=busy==='hand';
      const now=watching?`<div class="cal-elec-controls"><p class="hint" role="status" data-elec-ready="${ready?1:0}">${ready?(handKind(dev)==='pinpoint'?'Now roll the X pod and the Y pod. You have 30 s.':'Now slide the robot. You have 30 s.'):'Keep the robot still while Torque takes a first reading…'}</p><button type="button" class="secondary" data-elec-stop>Stop watching</button></div>`:'';
      const result=m&&!watching?`<h4 class="cal-group-title">Last time you moved it</h4>${handTable(m.rows||[])}<p class="${m.ok?'hint':'cal-sense-note bad'}">${m.ok?`Its readings changed when you moved it${m.at?` (${esc(new Date(m.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}))})`:''}.`:esc(m.text||'Its readings did not change.')}</p>`:'';
      return `<p class="hint">${esc(HAND_SAY[handKind(dev)])}</p>${watching?'':`<div class="cal-elec-controls"><button type="button" class="primary" data-elec-hand${lock||busy||checking?' disabled':''}>${m?'Watch again':'Watch while I move it'}</button></div>`}${now}${result}`;}
    // Simulate's mechanisms as planned links (opts.simLinks): only those whose motor or servo and sensor this configuration
    // has, each cause as the configuration has it; the student can still change or delete each one.
    function simWanted(d){return (opts.simLinks?.()||[]).map(w=>{const a=d.actuators.find(x=>x.name===w.causes[0].name);return a&&d.sensors.some(s=>s.key===w.effect.key)?{...w,causes:[{name:a.name,kind:a.kind,dir:1}]}:null;}).filter(Boolean).filter(w=>!joined(links(),w.causes[0].name,w.effect.key));}
    // Wheels, Setup's first step: the drivetrain (Simulate's own setting), which motor (and for swerve which steering servo and
    // encoder) is each wheel, and whether Configure has its encoder cable plugged in. Each drive motor's own encoder is planned
    // as a link from this (autoChassis), and each wheel's motor is then checked by itself.
    function wheelsHtml(d,pr){const c=chassis(),type=p().robot?.drivetrain||'mecanum',slots=slotsOf(type),motors=d.actuators.filter(a=>a.kind==='motor'),servos=d.actuators.filter(a=>a.kind!=='motor'),analogs=d.sensors.filter(s=>s.kind==='analog');
      const offered=Object.entries(opts.drives||{}).filter(([key])=>!opts.driveOffered||opts.driveOffered(key));
      const saved=opts.driveOffered&&!opts.driveOffered(type)?`<option value="${esc(type)}" selected disabled>${esc(opts.drives?.[type]||type)} (saved drivetrain)</option>`:'';
      const sel=(slot,field,list,label)=>`<select data-elec-slot="${slot.key}" data-elec-field="${field}" aria-label="${esc(slot.label)}: ${esc(label)}">${opt('','Not on this robot',!c.slots[slot.key]?.[field])}${list.map(x=>opt(x.name,x.name,x.name===c.slots[slot.key]?.[field])).join('')}</select>`;
      const all=rows(d,pr),rowOf=n=>all.find(r=>r.name===n&&r.kind==='motor'),next=slots.map(s=>c.slots[s.key]?.motor).find(n=>n&&rowOf(n)&&!rowOf(n).done),done=wheelsDone(d,all),two=needsLinks(c,d);
      const tick='<i class="cal-elec-tick" aria-label="done">✓</i> ';
      return `<section class="cal-elec-device" data-elec-device="${CHASSIS}"><div class="cal-hub-head"><div><h3>Wheels</h3></div>${done?'<span class="rs-pill ok">Done</span>':''}</div>
        ${type==='mecanum'&&p().controller==='ftc'?'<p class="hint">To check all four wheels together, open <button type="button" class="text-button" data-cal-general>Chassis tuning</button>. Use this table to correct an individual wheel.</p>':''}
        <div class="cal-elec-controls"><label>Drivetrain<select data-elec-drive${p().robotPreset?' disabled title="To change the drivetrain, open Setup → Mechanisms → Chassis."':''}>${saved+offered.map(([k,n])=>opt(k,n,k===type)).join('')}</select></label></div>
        ${slots.some(s=>c.slots[s.key]?.motor)?'':'<p class="hint">No motor’s name says which wheel it drives. Pick the motor on each wheel.</p>'}
        <table class="cal-elec-slots"><thead><tr><th scope="col">Wheel</th><th scope="col">Drive motor</th>${slots[0]?.steer?'<th scope="col">Steering servo</th><th scope="col">Steering encoder</th>':''}<th scope="col">Encoder cable</th></tr></thead><tbody>
        ${slots.map(s=>{const m=c.slots[s.key]?.motor;return `<tr><th scope="row">${m&&rowOf(m)?.done?tick:''}${esc(s.label)}</th><td>${sel(s,'motor',motors,'drive motor')}</td>${s.steer?`<td>${sel(s,'servo',servos,'steering servo')}</td><td>${sel(s,'encoder',analogs,'steering encoder')}</td>`:''}<td data-elec-cable>${m?`<label class="check"><input type="checkbox" data-elec-cable-tick="${esc(m)}" aria-label="${esc(s.label)}: encoder cable plugged in"${encoderOf(m)===false?'':' checked'}> Plugged in</label>`:''}</td></tr>`;}).join('')}</tbody></table>
        ${cableSaid?`<p class="hint" role="status" data-elec-cable-said>${esc(cableSaid)}</p>`:''}${next||done&&two?`<div class="button-row">${next?`<button type="button" class="primary" data-elec-next="${esc(next)}">Check ${esc(next)}</button>`:`<button type="button" class="primary" data-elec-next="${LINKS}">Go to Links</button>`}</div>`:''}</section>`;}
    // Links, Setup's second step: the board, with each drive motor's own encoder on it already, and what Setup's mechanisms
    // and Debug's checks add when there is any.
    function linksHtml(d){const sim=simWanted(d).length,found=fromDebug(links(),debug?.found?.()||[],d).added;
      return `<section class="cal-elec-device" data-elec-device="${LINKS}"><div class="cal-hub-head"><div><h3>Links</h3></div>${linksDone()?'<span class="rs-pill ok">Done</span>':''}</div>
        ${boardHtml(d,sim||found?`<div class="button-row">${sim?`<button type="button" class="primary" data-elec-sim-use>Add the mechanisms’ links (${sim})</button>`:''}${found?`<button type="button" class="secondary" data-board-import>Add what Debug found (${found})</button>`:''}</div>`:'')}<p class="hint" data-elec-keys>Ctrl+Z undoes, Ctrl+Shift+Z redoes, and Esc lets go.</p></section>`;}
    // A hub's IMU the robot reported that its configuration does not name: nothing can read it until Configure does.
    function scanImuHtml(hub){return `<section class="cal-elec-device" data-elec-device="${esc(SCAN_IMU+hub)}"><div class="cal-hub-head"><div><h3>${esc(imuTitle({hub}))}</h3></div></div>
      <p>The robot’s configuration doesn’t name this IMU. To turn it left here, add it in Setup → Configure.</p><div class="button-row"><button type="button" class="secondary" data-elec-configure>Change in Configure</button></div></section>`;}
    // The board: every cause on the left, every reading on the right, and a line for each link. Tap a cause, then what it moves.
    // extra: what goes under its first line (Links' add buttons).
    function boardHtml(d,extra=''){const list=links();
      const causes=[...d.actuators.map(a=>({name:a.name,label:a.name,kind:KIND_WORD[a.kind]})),{name:PIECE,label:'A game piece',kind:'by hand'}];
      const count=key=>list.filter(l=>l.effect.key===key).length,from=name=>list.filter(l=>l.causes.some(c=>c.name===name)).length;
      return `<div class="cal-board-card"><p class="hint"${d.sensors.length?'':' hidden'}>${tapped?`Now tap each reading that <b>${esc(tapped===PIECE?'a game piece':tapped)}</b> moves. Tap a reading again to take its link away, or tap ${esc(tapped===PIECE?'a game piece':tapped)} again to let go of it.`:'Tap a motor or servo on the left, then tap each reading on the right that it moves.'}</p>${extra}
        <div class="cal-board" data-board><div class="cal-board-col">${causes.map(c=>`<button type="button" class="cal-board-node cause${tapped===c.name?' on':''}" data-board-cause="${esc(c.name)}" aria-pressed="${tapped===c.name}"><b>${esc(c.label)}</b><small>${esc(c.kind)}${from(c.name)?` · ${from(c.name)}`:''}</small></button>`).join('')}</div><svg class="cal-board-lines" aria-hidden="true"></svg>
          <div class="cal-board-col">${d.sensors.map(s=>`<button type="button" class="cal-board-node effect${tapped?' target':''}${tapped&&joined(list,tapped,s.key)?' joined':''}" data-board-effect="${esc(s.key)}"${tapped?'':' disabled'}><b>${esc(s.label)}</b>${count(s.key)?`<small>${count(s.key)} linked</small>`:''}</button>`).join('')||'<p class="hint">Nothing on this robot gives a reading yet. Each sensor, and each motor with an encoder, in the robot’s configuration shows up here.</p>'}</div></div>
        <p class="cal-board-key hint"><span class="k planned"></span> planned <span class="k pass"></span> checked <span class="k bad"></span> check failed</p></div>`;}
    // The board's lines, drawn once its nodes are laid out.
    // Only what changed is written: a page at rest is not drawn again (tests/idle-ui.cjs).
    function drawBoard(){const g=box?.querySelector('[data-board]'),svg=g?.querySelector('.cal-board-lines');if(!svg)return;const r=g.getBoundingClientRect(),vb=`0 0 ${r.width} ${r.height}`;if(svg.getAttribute('viewBox')!==vb)svg.setAttribute('viewBox',vb);
      const at=(sel,side)=>{const n=g.querySelector(sel);if(!n)return null;const b=n.getBoundingClientRect();return {x:(side?b.left:b.right)-r.left,y:b.top+b.height/2-r.top};};
      const lines=links().map(l=>{const b=at(`[data-board-effect="${CSS.escape(l.effect.key)}"]`,1);if(!b)return '';return l.causes.map(c=>{const a=at(`[data-board-cause="${CSS.escape(c.kind==='piece'?PIECE:c.name)}"]`,0);if(!a)return '';const mx=(a.x+b.x)/2,st=l.planned?'planned':l.result?.state==='pass'?'pass':l.result?'bad':'planned';
        return `<path class="cal-board-line ${st}" d="M${a.x} ${a.y} C${mx} ${a.y} ${mx} ${b.y} ${b.x-6} ${b.y}"/><circle class="cal-board-dot ${st}" cx="${b.x-4}" cy="${b.y}" r="4"/>`;}).join('');}).join('');if(svg._lines!==lines){svg._lines=lines;svg.innerHTML=lines;}}
    // Every motor's encoder counts from where it is when live readings start: Torque zeroes them by itself, once each time live
    // readings start (Torque Debug started again, a reconnect) or Electronics opens on them, never while something moves, and Zero again does it on request
    // after parts were moved back by hand. zeroed: said for these live readings (it is physical).
    function zeroAll(d){const motors=d.actuators.filter(a=>a.kind==='motor');if(!motors.length)return false;for(const a of motors)void send(`R\t${a.name}`);zeroed=true;seen=null;el().zeroedAt=new Date().toISOString();queueMicrotask(()=>opts.save());return true;}
    let liveWas=false,endWas;
    function autoZero(d){const on=live(),end=debug?.state?.()?.ended?.at;if(!on){liveWas=false;zeroed=false;return;}
      // Only while Electronics shows: Debug and Camera share the live readings and send nothing but their own.
      if(liveWas&&end===endWas||busy||checking||!box?.offsetParent)return;if(zeroAll(d)){liveWas=true;endWas=end;}}
    let guideDevice='',guideDone=false,automaticMode=false,manualDevice='',runTarget=null,autoMotors=false,nextMotor='',stopPulse=null;
    const watched=new Set();
    function automatic(on){
      if(automaticMode===on)return;
      if(on)manualDevice=picked;else picked=manualDevice;
      seen=null;stopPulse?.();stopWatch?.();automaticMode=on;runTarget=null;autoMotors=false;nextMotor='';guideDevice='';watched.clear();paint();
    }
    function guideNext(){
      if(!checking&&!busy){
        const d=devs(),all=rows(d,progress(links(),d,el(),encoderOf,mountNow()));
        picked=(all.find(x=>!x.done)||all[0])?.name||CHASSIS;seen=null;
        guideDevice='';guideDone=false;nextMotor=all.find(x=>!x.done)?.name||'';
      }
      paint();
    }
    function guideHtml(all,d){
      if(!automaticMode)return '';
      const r=electronicsReadings(read(),opts.evidence?.());
      const line=(label,names)=>names.length?'<p>'+label+' '+esc(names.join(', '))+'.</p>':'';
      const readings=r?line('Sending readings:',r.read)+line('Actuator ports to confirm:',r.configured)+line('No matching reading:',r.pending):'<p>Waiting for live readings.</p>';
      if(runTarget===null){
        const motors=d.actuators.filter(a=>a.kind==='motor').map(a=>set(a.name,'motor'));
        const limits=motors.length?`<label class="check"><input type="checkbox" data-elec-auto-motors${autoMotors?' checked':''}> Run motor pulses automatically</label><p class="hint">One motor at a time, up to ${Math.max(...motors.map(s=>s.speed))}% power for up to ${Math.max(...motors.map(s=>s.secs))} s. Confirm wheel direction when prompted.</p>`:'';
        // The same title row as Chassis tuning: the page's name, and its one action at the right end.
        return '<section><div class="hardware-mode"><h2>Electronics checks</h2><div class="hardware-actions"><button type="button" class="primary" data-elec-auto-start'+(!live()||busy||checking?' disabled':'')+'>Start electronics checks</button></div></div><p>Torque checks live readings, then takes you through each motor, servo, sensor and link. Keep all mechanisms clear and put the robot on a stand before moving a device.</p>'+limits+(!live()?readings:'')+'</section>';
      }
      const skipped=all.filter(x=>x.skipped).length,checked=all.filter(x=>x.done&&!x.skipped).length;
      const remaining=links().filter(l=>l.planned||l.result?.state!=='pass');
      const unresolved=remaining.length>0&&all.every(x=>x.done)?'<h3>Links to verify</h3><ol class="cal-link-list">'+remaining.map(l=>linkHtml(l,d)).join('')+'</ol>':'';
      return '<section><div class="hardware-mode"><h2>Electronics checks</h2><div class="hardware-actions"><button type="button" class="secondary" data-elec-auto-stop>End electronics checks</button></div></div><p role="status">'+checked+' checked · '+skipped+' skipped · '+(all.length-checked-skipped)+' remaining</p>'+readings+unresolved+'</section>';
    }
    function paint(){if(!box)return;if(pressing){pending=true;return;}const d=devs(),list=links(),e=el();
      let html;
      if(runTarget!==null&&(!live()||runTarget!==opts.targetKey?.())){runTarget=null;autoMotors=false;stopWatch?.();stopPulse?.();}
      if(!automaticMode||runTarget!==null)autoZero(d);
      const pr=progress(list,d,e,encoderOf,mountNow());
      if(d.actuators.length)autoChassis(d);
      // A motor whose encoder cable is out (set here, in Configure or in Mechanisms) has no own encoder to link: a planned link
      // to it that was never seen goes. Not undone with Ctrl+Z, as the cable is Setup's.
      {const out=links().filter(l=>l.planned&&!l.result&&l.causes?.length===1&&l.causes[0].kind==='motor'&&l.effect?.key===`m:${l.causes[0].name}:pos`&&encoderOf(l.causes[0].name)===false);if(out.length){cal().links=links().filter(l=>!out.includes(l));opts.save();}}
      if(!d.actuators.length&&!d.sensors.length)html=`<section class="cal-card"><h2>Electronics calibration</h2><p class="hint">Nothing to check yet. Read your robot’s configuration in Setup → Hubs, and every motor, servo and sensor in it shows up here.</p></section>`;
      else if(automaticMode&&runTarget===null)html='<section class="cal-card">'+guideHtml([],d)+'</section>';
      else{const all=rows(d,pr),two=needsLinks(chassis(),d),ok=picked===CHASSIS||picked===LINKS&&two||picked.startsWith(SCAN_IMU)&&scanImus(d).some(h=>SCAN_IMU+h.hub===picked)||all.some(x=>x.name===picked);
        if(!ok)picked=picked===LINKS?CHASSIS:wheelsDone(d,all)?(all.find(x=>!x.done)||all[0])?.name||CHASSIS:CHASSIS;
        if(automaticMode&&runTarget!==null&&!checking&&!busy){
          const current=all.find(x=>x.name===picked);
          if(current?.done&&guideDevice===picked&&!guideDone){
            const next=all.find(x=>!x.done);
            if(next){picked=next.name;nextMotor=picked;seen=null;}
          }
          guideDevice=picked;guideDone=!!all.find(x=>x.name===picked)?.done;
          const device=all.find(x=>x.name===picked);
          if(autoMotors&&nextMotor===picked&&device?.kind==='motor'&&!device.done&&box.offsetParent){
            const name=picked,target=runTarget;nextMotor='';
            queueMicrotask(()=>{if(autoMotors&&runTarget===target&&target===opts.targetKey?.()&&picked===name&&live()&&!busy&&!checking&&box.offsetParent&&!document.hidden)void move(false);});
          }
          // Sensor checks can start listening immediately. Servos require their own limits and enable step.
          if(automaticMode&&device&&!device.act&&!device.done&&!IMUS.has(device.kind)&&!watched.has(picked)&&box.offsetParent){
            const target=runTarget,name=picked;watched.add(name);
            queueMicrotask(()=>{if(automaticMode&&target===runTarget&&target===opts.targetKey?.()&&name===picked&&live()&&!busy&&!checking&&box.offsetParent){
              if(byHand(device.kind))void handMove();else void move(true);
            }});
          }
        }
        const at=e.zeroedAt&&zeroed?new Date(e.zeroedAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'',doneTiles=all.filter(x=>x.done).length;
        html=`<div class="cal-elec2"><aside class="sim-garage cal-elec-list" aria-label="The robot’s configuration"><div class="cal-elec-listhead"><b>${esc(opts.config?.()||'Configuration')}</b><span class="rs-pill${doneTiles===all.length?' ok':''}">${doneTiles} of ${all.length} done</span></div>${listHtml(d,pr)}</aside>
          <div class="cal-elec-main"><section class="cal-card cal-links">${guideHtml(all,d)}<div class="cal-elec-zero"><p data-elec-zero-said>${!live()?'Put the robot on a stand with its wheels off the ground.':zeroed?`Zeroed at ${esc(at)}.`:'Live readings are on.'}</p>
            ${live()?zeroed?`<button type="button" class="secondary" data-elec-zero${busy||checking?' disabled':''}>Zero again</button>`:'':''}</div>
            ${picked===CHASSIS?wheelsHtml(d,pr):picked===LINKS?linksHtml(d):picked.startsWith(SCAN_IMU)?scanImuHtml(picked.slice(SCAN_IMU.length)):picked?deviceHtml(d,pr):''}</section></div></div>`;}
      if(box.dataset.html===html){drawBoard();return;}const focus=document.activeElement,fset=focus?.dataset?.elecSet,fpick=focus?.dataset?.elecPick;
      // On a wide window the list and the pane scroll on their own, and this redraw replaces both: each keeps its place,
      // except a pane now showing another part, which opens at its top.
      const PANE='.cal-elec-main>.cal-links',listAt=box.querySelector('.cal-elec-list')?.scrollTop||0,paneWas=box.querySelector(PANE),paneAt=paneWas?.querySelector('[data-elec-device]')?.dataset.elecDevice===picked?paneWas.scrollTop:0;
      box.dataset.html=html;box.innerHTML=html;
      {const list=box.querySelector('.cal-elec-list'),pane=box.querySelector(PANE);if(list)list.scrollTop=listAt;if(pane)pane.scrollTop=paneAt;}
      if(fset)box.querySelector(`[data-elec-set="${CSS.escape(fset)}"]`)?.focus();else if(fpick)box.querySelector(`[data-elec-pick="${CSS.escape(fpick)}"]`)?.focus();
      drawBoard();}
    // Keys while Electronics shows: Ctrl+Z undoes, Ctrl+Shift+Z (or Ctrl+Y) redoes, Esc lets go of what is picked on the board
    // (and stops a watch), Enter moves the picked device when nothing else has the key.
    addEventListener('keydown',e=>{if(!box?.offsetParent)return;const t=e.target,typing=t?.closest?.('input,textarea,[contenteditable=true]');
      if((e.ctrlKey||e.metaKey)&&!e.altKey&&!typing){const k=e.key.toLowerCase();if(k==='z'||k==='y'){const back=k==='z'&&!e.shiftKey;if(back?restore(undo,redo):restore(redo,undo))e.preventDefault();return;}}
      if(e.key==='Escape'){if(tapped||stopWatch||seen){tapped='';stopWatch?.();seen=null;paint();e.preventDefault();}return;}
      if(e.key==='Enter'&&!typing&&!t?.closest?.('button,select,a')){const go=box.querySelector('[data-elec-go]:not([disabled]),[data-elec-piece]:not([disabled])');if(go){e.preventDefault();go.click();}}});
    // A redraw between a button's press and release would swallow its click: wait for the release.
    box?.addEventListener('pointerdown',()=>{pressing=true;});
    addEventListener('pointerup',()=>{if(!pressing)return;pressing=false;if(pending){pending=false;setTimeout(paint,0);}},true);
    addEventListener('pointercancel',()=>{pressing=false;if(pending){pending=false;setTimeout(paint,0);}},true);
    if(typeof ResizeObserver==='function'&&box)new ResizeObserver(()=>drawBoard()).observe(box);
    const byId=id=>links().find(l=>l.id===id);
    // ---- moving and watching
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    function recorder(){const got=[],off=debug.listen((_f,v)=>got.push(v));return {take:()=>got.splice(0),get count(){return got.length;},stop:off};}
    // At least 0.4 s and three readings at rest (a slow link sends fewer), or 2 s at most.
    async function rest(rec){const began=performance.now();while((performance.now()-began<400||rec.count<3)&&performance.now()-began<2000)await wait(50);return rec.take();}
    const send=line=>debug.send(line);
    const powerLine=(c,power)=>`${c.kind==='crservo'?'C':'M'}\t${c.name}\t${power.toFixed(3)}`;
    // A burst at each device's own speed and length, the way the cause says (a servo: to the far end, held, then back to
    // From), while every reading is recorded: {before, during}. A continuous servo first gets a short pulse to wake it.
    async function pulse(causes){const moving=causes.filter(c=>c.kind!=='piece'),spun=moving.filter(c=>c.kind!=='servo'),servos=moving.filter(c=>c.kind==='servo');
      const target=opts.targetKey?.(),device=picked,same=()=>target===opts.targetKey?.()&&debug.running();
      let stopped=false,rec=null,timer=null;
      const halt=()=>{if(stopped)return;stopped=true;clearInterval(timer);
        if(same()){for(const c of spun)void send(powerLine(c,0));for(const c of servos){enabled.delete(c.name);void send(`E\t${c.name}\t0`);}}};
      const valid=()=>!stopped&&device===picked&&same()&&live()&&!!box.offsetParent&&!document.hidden;
      const ensure=()=>{if(!valid()){halt();throw Error('The electronics check stopped.');}};
      stopPulse=halt;
      try{ensure();for(const c of servos){const s=set(c.name,'servo');void send(`S\t${c.name}\t${(c.dir>0?Math.min(s.from,s.to):Math.max(s.from,s.to)).toFixed(3)}`);enabled.add(c.name);}
        const wake=spun.filter(c=>c.kind==='crservo');if(wake.length){for(const c of wake)void send(powerLine(c,set(c.name,c.kind).speed/100*c.dir));await wait(120);ensure();for(const c of wake)void send(powerLine(c,0));}
        if(servos.length||wake.length)await wait(servos.length?700:300);
        ensure();rec=recorder();const before=await rest(rec);ensure();
        const lines=spun.map(c=>powerLine(c,set(c.name,c.kind).speed/100*c.dir));
        for(const c of servos){const s=set(c.name,'servo');void send(`S\t${c.name}\t${(c.dir>0?Math.max(s.from,s.to):Math.min(s.from,s.to)).toFixed(3)}`);}
        const hold=()=>{if(!valid()){halt();return;}for(const line of lines)void send(line);};
        hold();timer=setInterval(hold,100);
        await wait(1000*Math.max(...moving.map(c=>set(c.name,c.kind).secs),.2));clearInterval(timer);ensure();
        for(const c of spun)void send(powerLine(c,0));await wait(500);ensure();const during=rec.take();
        for(const c of servos)void send(`S\t${c.name}\t${set(c.name,'servo').from.toFixed(3)}`);
        return {before,during};}
      finally{clearInterval(timer);rec?.stop();stopPulse=null;if(!stopped&&same())for(const c of spun)void send(powerLine(c,0));}}
    // Watches until `done(before, during)` says so, or 30 s pass, or Stop: {before, during, stopped}.
    function watch(done){return new Promise(resolve=>{const rec=recorder();let before=null,during=[],timer=null,ended=false;const end=stopped=>{if(ended)return;ended=true;clearInterval(timer);rec.stop();stopWatch=null;resolve({before:before||[],during,stopped});};stopWatch=()=>end(true);
      ready=false;paint();void rest(rec).then(got=>{if(ended)return;before=got;ready=true;paint();const began=performance.now();timer=setInterval(()=>{during.push(...rec.take());if(done(before,during))end(false);else if(performance.now()-began>30000)end(false);},100);});});}
    // The cause the picked device's settings describe (a servo: the way From to To goes).
    // A motor has no Direction to pick: it always moves on positive power, as Torque knows the motor by then. Once the student
    // has answered which way it went, a motor found reversed gets the opposite power, so Move it is forward from that answer on
    // and nobody flips it by hand. dir is the sign of the power really sent: the answer, the encoder's sign and every link are
    // worked out from it. A continuous servo is moved the way its own Direction says.
    function causeOf(a){if(a.kind==='servo'){const s=set(a.name,'servo');return {name:a.name,kind:'servo',dir:s.to>=s.from?1:-1};}
      if(a.kind==='motor')return {name:a.name,kind:a.kind,dir:dirOf(a.name)?.reversed?-1:1};return {name:a.name,kind:a.kind,dir:set(a.name,a.kind).dir};}
    // A passing link from what was seen: it replaces a planned or failed one between the same two.
    function linkSeen(c,x,d){const s=d.sensors.find(y=>y.key===x.key),dir=x.dir*(c.kind==='piece'?1:c.dir);
      cal().links=[...links().filter(k=>!(k.effect.key===x.key&&k.causes.length===1&&k.causes[0].name===c.name)),{id:newId(),causes:[{...c,dir:c.kind==='piece'?1:1}],effect:{key:x.key,dir:c.kind==='piece'?x.dir:dir},result:{state:'pass',text:`It ${wordsOf(s,x.dir)} (${fix2(x.delta)}) when ${causeName(c)} ${causeWords(c)}.${configured(c,x.key)==='own'?' Matches Configure: its encoder is on its own port.':''}`,at:new Date().toISOString(),delta:x.delta}}];
      el().none=(el().none||[]).filter(n=>n!==c.name);}
    async function move(piece){const d=devs();if(!live()||busy||checking)return;const a=d.actuators.find(x=>x.name===picked),target=opts.targetKey?.(),name=picked;
      const cause=piece?{name:PIECE,kind:'piece',dir:1}:a?causeOf(a):null;if(!cause)return;
      busy=piece?'watch':'move';seen=null;paint();
      try{const r=piece?await watch((b,du)=>changes(d,b,du).length>0):await pulse([cause]);if(r.stopped||name!==picked||target!==opts.targetKey?.()||!live())return;seen={cause,changes:changes(d,r.before,r.during)};
        // A motor's own encoder counting, or a planned link's sensor changing, checks itself off.
        const auto=seen.changes.filter(x=>configured(cause,x.key)==='own'||joined(links(),cause.name,x.key)?.planned);if(auto.length){for(const x of auto)linkSeen(cause,x,d);opts.save();}}
      catch(e){seen={cause,changes:[],error:`The move stopped: ${e.message}`};}
      finally{busy=null;paint();}}
    // Moved by hand: reads it at rest, then watches until what it needs moved has (and a second more, to see where it ends
    // up), or 30 s pass, or Stop. Kept in electronics.moved, before and after for each reading.
    async function handMove(){const d=devs(),dev=read().find(x=>x.name===picked)||{name:picked,kind:d.sensors.find(s=>s.name===picked)?.kind};if(!live()||busy||!byHand(dev.kind))return;
      busy='hand';seen=null;paint();let okAt=0;const kind=handKind(dev),target=opts.targetKey?.();
      try{const r=await watch((b,du)=>{const c=handCheck(kind,dev.name,b,du);if(c.ok&&!okAt)okAt=performance.now();return okAt&&performance.now()-okAt>1000;});
        if(r.stopped||target!==opts.targetKey?.()||dev.name!==picked||!live())return;
        const c=handCheck(kind,dev.name,r.before,r.during),last=[...r.during].reverse().find(v=>v[`i:${dev.name}:status`]!==undefined)?.[`i:${dev.name}:status`],said=kind==='pinpoint'?statusWords(last):kind==='pinpointImu'?aloneWords(last):'';
        const text=c.unread?`Torque Debug gets no reading from ${dev.name}. Check that it is in the active configuration and plugged into an I2C port.`:c.ok?'':kind==='pinpointImu'?`Its heading did not change while Torque watched.${said?' '+said:' If you turned the robot, check its cable.'}`:dev.kind==='pinpoint'&&c.missing.length?`${c.missing.join(' and ')} did not count.${said?' '+said:' Check that the pod is plugged into the Pinpoint and that it rolled.'}`:`Nothing changed while Torque watched.${r.stopped?' Check its cable.':' If you moved it, check its cable.'}`;
        edit(()=>{el().moved={...el().moved,[dev.name]:{ok:c.ok,at:new Date().toISOString(),rows:c.rows.map(x=>x.unread?{k:x.k,label:x.label,unread:true}:{k:x.k,label:x.label,unit:x.unit,before:+x.before.toFixed(3),after:+x.after.toFixed(3),moved:x.moved}),...(text?{text}:{}),...(last!==undefined?{status:String(last)}:{})}};});}
      catch(e){edit(()=>{el().moved={...el().moved,[dev.name]:{ok:false,at:new Date().toISOString(),rows:[],text:`The watch stopped: ${e.message}`}};});}
      finally{busy=null;paint();}}
    // The left turn: the pop-up measures it from the live readings, and it is kept when it is a turn.
    function leftMove(){const d=devs(),dev=read().find(x=>x.name===picked)||{name:picked,kind:d.sensors.find(s=>s.name===picked)?.kind};if(!live()||busy||!['imu','pinpoint'].includes(dev.kind))return;
      const kind=dev.kind==='imu'?'hub':'pinpoint';busy='left';seen=null;paint();
      globalThis.DeckImuLeft.leftDialog({listen:fn=>debug.listen(fn),kind,name:dev.name,where:kind==='hub'?hubWords(dev):'',mount:kind==='hub'?mountNow():null,alone:handKind(dev)==='pinpointImu',
        flips:rec=>leftFlips(cal(),rec,mountNow()),done:(rec,{flipped}={})=>{busy=null;edit(()=>{keepLeft(cal(),rec);if(flipped)leftChanged(cal());});},cancel:()=>{busy=null;paint();}});}
    async function check(l){const d=devs(),target=opts.targetKey?.(),automaticRun=runTarget;if(!live()||checking||busy||missing(l,d).length)return;checking=l.id;paint();let r;
      const causes=l.planned?l.causes.map(c=>{const a=d.actuators.find(x=>x.name===c.name);return a?causeOf(a):c;}):l.causes;
      try{const piece=l.causes.some(c=>c.kind==='piece');const got=piece?await watch((b,du)=>{const s=d.sensors.find(x=>x.key===l.effect.key);return s&&!!change(s,b,du);}):await pulse(causes);if(!got.stopped)r=judge(l,d,got.before,got.during);}
      catch(e){r={state:'none',others:[],error:e.message};}
      finally{checking=null;}
      if(!r||target!==opts.targetKey?.()||automaticRun!==runTarget||!live()){paint();return;}
      const now=byId(l.id);if(now){if(now.planned&&r.state==='pass'){const c=causes[0];now.planned=false;now.causes=[{...now.causes[0],dir:1}];now.effect={...now.effect,dir:c.kind==='piece'?r.dir:r.dir*(c.dir||1)};}
        now.result={state:r.state,text:r.error?`The check stopped: ${r.error}`:resultText(r,now,d),at:new Date().toISOString(),...(Number.isFinite(r.delta)?{delta:r.delta}:{}),...(r.others?.length?{others:r.others.map(o=>o.key)}:{})};}
      opts.save();paint();}
    box?.addEventListener('change',e=>{const t=e.target,d=devs(),a=d.actuators.find(x=>x.name===picked);
      if(t.hasAttribute('data-elec-auto-motors')){autoMotors=t.checked;return;}
      if(t.hasAttribute('data-elec-drive')){if(p().robotPreset||opts.driveOffered&&!opts.driveOffered(t.value))return paint();opts.setChassis?.({type:t.value});const c=guessChassis(t.value,d);edit(()=>{el().chassis=c;});return;}
      // A wheel's encoder cable, the one answer Setup → Configure has too (opts.setCable). Not undone with Ctrl+Z: it is Setup's.
      // The motor's own encoder link follows: planned when the cable goes in, gone when it comes out if it was never seen.
      if(t.dataset.elecCableTick!==undefined){const name=t.dataset.elecCableTick,on=t.checked;cableSaid=opts.setCable?.(name,on)||'';
        if(encoderOf(name)===on){const now=devs();if(on){cal().links=plan(links(),chassisLinks(chassis(),now,encoderOf).filter(w=>w.causes[0].name===name));opts.save();}seen=null;}
        return paint();}
      // A wheel picked here goes to Setup, and its drive motor's own encoder is planned on the board.
      // A motor that no longer drives any wheel loses its own encoder's link if that was only planned, never seen.
      if(t.dataset.elecSlot){const c=chassis(),slot=t.dataset.elecSlot,field=t.dataset.elecField,use={type:c.type,slots:{...c.slots,[slot]:{...c.slots[slot],[field]:t.value}}},was=c.slots[slot]?.[field];
        const gone=field==='motor'&&was&&was!==t.value&&!Object.values(use.slots).some(x=>x?.motor===was)?was:'';opts.setChassis?.({devices:simDevices(use,{clear:true})});
        return edit(()=>{el().chassis=use;cal().links=plan(links().filter(l=>!(gone&&l.planned&&!l.result&&l.effect?.key===`m:${gone}:pos`&&l.causes?.length===1&&l.causes[0].name===gone)),chassisLinks(use,d,encoderOf));});}
      if(t.dataset.elecSet&&a){const k=t.dataset.elecSet,v=+t.value;setSet(a.name,a.kind,{[k]:k==='dir'?(v>0?1:-1):v});seen=null;
        if(a.kind==='servo'&&k==='from'&&enabled.has(a.name))void send(`S\t${a.name}\t${v.toFixed(3)}`);return paint();}
      if(t.hasAttribute('data-elec-enable')&&a){if(t.checked){enabled.add(a.name);void send(`S\t${a.name}\t${set(a.name,'servo').from.toFixed(3)}`);}else{enabled.delete(a.name);void send(`E\t${a.name}\t0`);}return paint();}});
    box?.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const li=b.closest('[data-link]'),l=li&&byId(li.dataset.link),d=devs();
      if(b.hasAttribute('data-elec-auto-stop')){runTarget=null;autoMotors=false;nextMotor='';stopPulse?.();stopWatch?.();return paint();}
      if(b.hasAttribute('data-elec-auto-start')){
        if(!automaticMode||!live()||busy||checking)return;
        watched.clear();runTarget=opts.targetKey?.();guideNext();return;
      }
      if(b.hasAttribute('data-elec-camera'))return opts.toCamera?.();
      if(b.dataset.elecPick!==undefined){if(b.dataset.elecPick!==picked){picked=b.dataset.elecPick;seen=null;}return paint();}
      if(b.dataset.elecNext){picked=b.dataset.elecNext;seen=null;return paint();}
      if(b.hasAttribute('data-elec-next')){const all=rows(d,progress(links(),d,el(),encoderOf,mountNow()));picked=(all.find(x=>!x.done&&x.name!==picked)||all.find(x=>!x.done))?.name||picked;seen=null;return paint();}
      if(b.hasAttribute('data-elec-configure'))return opts.toConfigure?.();
      if(b.hasAttribute('data-elec-zero')){if(!busy&&!checking)zeroAll(d);return paint();}
      if(b.hasAttribute('data-elec-go'))return void move(false);
      if(b.hasAttribute('data-elec-piece'))return void move(true);
      if(b.hasAttribute('data-elec-hand'))return void handMove();
      if(b.hasAttribute('data-elec-left'))return leftMove();
      if(b.dataset.elecSkip){stopPulse?.();stopWatch?.();return edit(()=>{const now=new Set(el().skipped||[]);if(b.dataset.elecSkip==='on')now.add(picked);else now.delete(picked);el().skipped=[...now];seen=null;});}
      if(b.hasAttribute('data-elec-stop'))return void stopWatch?.();
      // What was seen, against the power it was moved on: backwards on positive power (or forward on negative) is a reversed motor.
      if(b.dataset.elecDir&&seen){const name=seen.cause.name,dir=seen.cause.dir<0?-1:1,forward=b.dataset.elecDir==='yes',reversed=forward!==(dir>0),own=seen.changes.find(x=>x.key===`m:${name}:pos`),enc=own&&own.dir?(own.dir*dir<0?-1:1):1,wheel=wheelOf(name);
        edit(()=>{el().dir={...el().dir,[name]:{reversed,enc,at:new Date().toISOString()}};if(seen.cause.kind==='motor'&&encoderOf(name)===false)el().spins=[...new Set([...(el().spins||[]),name])];seen=null;});if(wheel)opts.setWheel?.(wheel.key,{reversed,enc});return;}
      if(b.hasAttribute('data-elec-spins'))return edit(()=>{el().spins=[...new Set([...(el().spins||[]),picked])];seen=null;});
      if(b.hasAttribute('data-elec-sim-use'))return edit(()=>{cal().links=plan(links(),simWanted(d));});
      if(b.hasAttribute('data-board-import'))return edit(()=>{cal().links=fromDebug(links(),debug?.found?.()||[],d).links;});
      if(b.dataset.boardCause!==undefined){tapped=tapped===b.dataset.boardCause?'':b.dataset.boardCause;return paint();}
      if(b.dataset.boardEffect!==undefined&&tapped){const key=b.dataset.boardEffect,have=joined(links(),tapped,key);
        return edit(()=>{if(have)cal().links=links().filter(x=>x!==have);else{const a=d.actuators.find(x=>x.name===tapped);cal().links=[...links(),{id:newId(),causes:[tapped===PIECE?{name:PIECE,kind:'piece',dir:1}:{name:a.name,kind:a.kind,dir:1}],effect:{key,dir:1},planned:true}];}});}
      if(b.dataset.seenLink&&seen){const x=seen.changes.find(y=>y.key===b.dataset.seenLink);if(!x)return;return edit(()=>linkSeen(seen.cause,x,d));}
      if(b.hasAttribute('data-seen-none')&&seen)return edit(()=>{el().none=[...new Set([...(el().none||[]),seen.cause.name])];seen=null;});
      if(!l)return;
      if(b.hasAttribute('data-link-delete'))return edit(()=>{cal().links=links().filter(x=>x!==l);});
      if(b.hasAttribute('data-link-match'))return edit(()=>{l.effect={...l.effect,dir:-l.effect.dir};l.result={...l.result,state:'pass',text:'Changed to match what the check saw.'};});
      if(b.hasAttribute('data-link-check'))void check(l);});
    // Each device's check, for Calibrate → Mechanisms → Control Hub: done, and what it was seen to do.
    const status=()=>{const d=devs();return rows(d,progress(links(),d,el(),encoderOf,mountNow())).map(x=>({name:x.name,kind:x.kind,done:!!x.done,what:x.what||''}));};
    return {refresh:paint,automatic,busy:()=>!!busy||!!checking,status,check:id=>{const l=byId(id);return l?check(l):Promise.resolve();}};}
  // The left turn's pop-up lives with the rest of the left turn (ui/sim-imu-left.js); IMU tuning opens it from here as before.
  root.DeckLinks={...api,create,settingsOf,leftDialog:o=>root.DeckImuLeft.leftDialog(o)};
})(typeof globalThis==='object'?globalThis:this);
