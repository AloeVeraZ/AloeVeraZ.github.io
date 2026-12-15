(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.DeckSimConfig=value;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Shared by the editor and the local physics adapter. Labels describe drivetrain families,
  // not hardware integrations. H/Kiwi use the generic omni-wheel physics model.
  const drives={
    mecanum:{name:'Mecanum · 4 DC motors',engine:'mecanum',holonomic:true},
    tank2:{name:'Tank · 2 DC motors',engine:'tank',holonomic:false},
    tank:{name:'Tank · 4 DC motors',engine:'tank',holonomic:false},
    xdrive:{name:'X-drive · 4 DC motors',engine:'xdrive',holonomic:true},
    kiwi:{name:'Kiwi · 3 DC motors',engine:'xdrive',holonomic:true,approximation:'Generic omni-wheel physics'},
    // Swerve: 2, 3 or 4 modules, each a drive motor and its steering (a motor, or a servo). Differential swerve: 2, 3 or 4
    // modules, each two DC motors (FAMILIES, familyOf and keyOf below). Two-module layouts sit left and right, with casters.
    swerve:{name:'Swerve · 4 modules, drive motor and steering motor each',engine:'swerve',holonomic:true},
    coaxSwerve:{name:'Swerve · 4 modules, 1 motor and 1 servo each',engine:'swerve',holonomic:true,approximation:'Generic swerve physics'},
    swerve3:{name:'Swerve · 3 modules, drive motor and steering motor each',engine:'swerve',holonomic:true,approximation:'Generic swerve physics'},
    kiwiSwerve:{name:'Swerve · 3 modules, 1 motor and 1 servo each',engine:'swerve',holonomic:true,approximation:'Generic swerve physics'},
    swerve2:{name:'Swerve · 2 modules + casters, drive motor and steering motor each',engine:'swerve',holonomic:true,approximation:'Generic swerve physics'},
    coaxSwerve2:{name:'Swerve · 2 modules + casters, 1 motor and 1 servo each',engine:'swerve',holonomic:true,approximation:'Generic swerve physics'},
    diffSwerve2:{name:'Differential swerve · 2 modules + casters, 4 DC motors',engine:'swerve',holonomic:true,approximation:'Generic swerve physics'},
    diffSwerve3:{name:'Differential swerve · 3 modules, 6 DC motors',engine:'swerve',holonomic:true,approximation:'Generic swerve physics'},
    diffSwerve:{name:'Differential swerve · 4 modules, 8 DC motors',engine:'swerve',holonomic:true,approximation:'Generic swerve physics'}
  };
  // Saved setups may name drivetrains that are no longer offered.
  const RETIRED={tank6:'tank',tank8:'tank',tracks:'tank',hdrive:'xdrive',butterfly:'mecanum'};
  const sensors={
    none:{name:'Legacy sensor-free test fixture',translation:false,imu:false,error:[0,0,0],hidden:true},
    odometry:{name:'2 odometry pods + IMU',translation:true,imu:true,error:[.003,.02,.5]},
    odometry3:{name:'3 odometry pods + IMU',translation:true,imu:true,error:[.003,.02,.5]},
    encoders:{name:'Drive encoders + IMU',translation:true,imu:true,error:[.015,.05,.5]},
    encodersOnly:{name:'Legacy encoder test fixture',translation:true,imu:false,error:[.015,.05,2],hidden:true},
    optical:{name:'SparkFun OTOS · optical + IMU',translation:true,imu:true,error:[.005,.025,.5]},
    fused:{name:'goBILDA Pinpoint · 2 pods + IMU',translation:true,imu:true,error:[.002,.01,.2]},
    vision:{name:'Legacy vision test fixture',translation:true,imu:true,error:[.01,.06,.5],hidden:true},
    gyro:{name:'IMU only · drives by time (no position sensing)',translation:false,imu:true,error:[0,0,.5]},
    ideal:{name:'Internal deterministic test fixture',translation:true,imu:true,error:[0,0,0],hidden:true}
  };
  const finite=n=>typeof n==='number'&&Number.isFinite(n),positive=(n,f)=>finite(n)&&n>0?n:f;
  const intake=r=>finite(r?.intakeIn)?Math.max(0,r.intakeIn):({sloped:3,vector:3.5,triangle:3}[r?.intake]??0);
  // REV Control Hub: 10 A continuous per motor port (20 A absolute peak), 8–15 V input,
  // nominal 12 V. MotionModule's reference build uses external 3–18 V dual drivers,
  // a 12 V battery, regulated Pi 5 V and a separate servo rail. Its driver listing's
  // 10 A is an estimate, not a verified continuous rating. Neither model simulates fuses.
  // driveAmps is retained solely for old setup files; it is not an editable torque multiplier.
  const electrical={ftc:{defaultAmps:10,maxAmps:10,voltage:12,minVoltage:8,maxVoltage:15},motionmodule:{defaultAmps:10,voltage:12,minVoltage:3,maxVoltage:18}};
  function current(value,controller){const profile=electrical[controller];return Math.min(profile?.maxAmps??Infinity,positive(value,profile?.defaultAmps??20));}
  // How the Control Hub is mounted, for its IMU (RevHubOrientationOnRobot). The logo and the USB ports must face
  // along different axes; an impossible pair keeps the logo and picks a USB direction across it.
  const HUB=['up','down','forward','backward','left','right'],hubAxis=d=>Math.floor(HUB.indexOf(d)/2);
  function hubMounting(raw={}){const hubLogo=HUB.includes(raw.hubLogo)?raw.hubLogo:'up';let hubUsb=HUB.includes(raw.hubUsb)?raw.hubUsb:'forward';if(hubAxis(hubUsb)===hubAxis(hubLogo))hubUsb=hubAxis(hubLogo)===1?'up':'forward';return {hubLogo,hubUsb};}
  // The robot's own names for the drive motors and sensors in its Control Hub configuration (Deck's names otherwise),
  // and drive motors set to turn the other way. Only what differs from Deck's defaults is kept.
  // The drive motors and steering of drivetrains Deck exports no code for (Kiwi, swerve...) keep their configuration names too.
  const DEVICE_KEYS=['frontLeft','frontRight','backLeft','backRight','left','right','imu','pinpoint','otos','par','perp','par_left','par_right','front','leftB','rightB','frontLeftB','frontRightB','backLeftB','backRightB','steerFront','steerFrontLeft','steerFrontRight','steerBackLeft','steerBackRight','frontB','steerLeft','steerRight'],DRIVE_KEYS=[...DEVICE_KEYS.slice(0,6),'front','leftB','rightB','frontLeftB','frontRightB','backLeftB','backRightB','frontB'];
  const deviceName=v=>typeof v==='string'&&/^[A-Za-z][\w .-]{0,39}$/.test(v.trim())?v.trim():null;
  function devices(raw){const out={};if(!raw||typeof raw!=='object')return out;
    for(const key of DEVICE_KEYS){const v=raw[key];if(!v||typeof v!=='object')continue;const name=deviceName(v.name),entry={...(name?{name}:{}),...(DRIVE_KEYS.includes(key)&&typeof v.reversed==='boolean'?{reversed:v.reversed}:{})};if(Object.keys(entry).length)out[key]=entry;}
    return out;}
  // Odometry on the robot: where each pod or sensor sits, in inches from the robot's centre (x forward, y left), and
  // which way it counts. The Pinpoint's X pod is its forward pod (xOffset: inches left of centre) and its Y pod the
  // strafe pod (yOffset: inches forward of centre), as goBILDA's setOffsets takes them. Each pod's other coordinate
  // (xForward: the X pod's inches forward, yLeft: the Y pod's inches left) does not change what the Pinpoint reads, so
  // setOffsets leaves it out; it says where the pod is drawn. null: where the robot's CAD has it. The OTOS is where its chip sits,
  // and heading is where its X axis points, degrees counterclockwise from the robot's front (SparkFun's offset; -90: its
  // Y arrow points forward). Scalars correct the OTOS's distance and turn readings. Only what differs is kept.
  const ODOMETRY={pods:{par:{x:0,y:4},perp:{x:-3,y:0},par_left:{x:0,y:6},par_right:{x:0,y:-6}},
    pinpoint:{pods:'4bar',xOffset:4,yOffset:-3,xForward:null,yLeft:null,xReversed:false,yReversed:false},otos:{x:0,y:0,heading:-90,linearScalar:1,angularScalar:1}};
  // goBILDA's pods, in encoder ticks per millimetre (FTC SDK 12.0's setEncoderResolution).
  const POD_TYPES={'4bar':{name:'goBILDA 4-bar pod',ticksPerMm:19.894367218017578},swingarm:{name:'goBILDA swingarm pod',ticksPerMm:13.262911796569824}};
  // The OTOS takes scalars from 0.872 to 1.127 (SparkFunOTOS.MIN_SCALAR and MAX_SCALAR).
  const OTOS_SCALARS=[.872,1.127];
  function odometry(raw){
    const out={};if(!raw||typeof raw!=='object')return out;const inch=v=>finite(v)&&Math.abs(v)<=36?+v.toFixed(3):undefined;
    const pods={};for(const [key,d] of Object.entries(ODOMETRY.pods)){const v=raw.pods?.[key];if(!v||typeof v!=='object')continue;const e={};
      for(const axis of ['x','y']){const n=inch(v[axis]);if(n!==undefined&&n!==d[axis])e[axis]=n;}if(v.reversed===true)e.reversed=true;if(finite(v.scale)&&v.scale>=.8&&v.scale<=1.25&&Math.abs(v.scale-1)>1e-6)e.scale=+v.scale.toFixed(5);if(Object.keys(e).length)pods[key]=e;}
    if(Object.keys(pods).length)out.pods=pods;
    // The Control Hub IMU's heading scale, from whole turns in Calibrate. Further than 5% off is a fault, not something to scale away.
    // reversed: a quarter turn to the left read as a turn to the right (Calibrate → Mechanisms, the chassis' quarter turn), so its heading is taken the other way round.
    const im=raw.imu;if(im&&typeof im==='object'){const e={};if(finite(im.scale)&&im.scale>=.95&&im.scale<=1.05&&Math.abs(im.scale-1)>1e-6)e.scale=+im.scale.toFixed(6);if(im.reversed===true)e.reversed=true;if(Object.keys(e).length)out.imu=e;}
    const p=raw.pinpoint,pd=ODOMETRY.pinpoint;if(p&&typeof p==='object'){const e={};if(Object.hasOwn(POD_TYPES,p.pods)&&p.pods!==pd.pods)e.pods=p.pods;
      if(finite(p.ticksPerMm)&&p.ticksPerMm>0)e.ticksPerMm=p.ticksPerMm;
      for(const k of ['xOffset','yOffset','xForward','yLeft']){const n=inch(p[k]);if(n!==undefined&&n!==pd[k])e[k]=n;}for(const k of ['xReversed','yReversed'])if(p[k]===true)e[k]=true;if(Object.keys(e).length)out.pinpoint=e;}
    const o=raw.otos,od=ODOMETRY.otos;if(o&&typeof o==='object'){const e={};for(const k of ['x','y']){const n=inch(o[k]);if(n!==undefined&&n!==od[k])e[k]=n;}
      if(finite(o.heading)){const h=+((((o.heading+180)%360)+360)%360-180).toFixed(2);if(h!==od.heading)e.heading=h;}
      for(const k of ['linearScalar','angularScalar'])if(finite(o[k])&&o[k]>=OTOS_SCALARS[0]&&o[k]<=OTOS_SCALARS[1]&&Math.abs(o[k]-1)>1e-6)e[k]=+o[k].toFixed(4);
      if(Object.keys(e).length)out.otos=e;}
    return out;
  }
  // Every odometry value for a robot, with the defaults filled in.
  function odometryOf(r){const o=odometry(r?.odometry);return {pods:Object.fromEntries(Object.entries(ODOMETRY.pods).map(([k,d])=>[k,{...d,reversed:false,...o.pods?.[k]}])),pinpoint:{...ODOMETRY.pinpoint,...o.pinpoint},otos:{...ODOMETRY.otos,...o.otos},imu:{scale:1,...o.imu}};}
  // Which hub and port each device and sensor is plugged into, as the team set it (DeckHardware.sanitizeWiring; null when
  // nothing is set). Without the catalogue loaded the wiring is kept as it came, so a save never loses it.
  function wiring(raw){const H=globalThis.DeckHardware||(typeof require==='function'?require('./sim-hardware.js'):null);
    if(H)return H.sanitizeWiring(raw);try{return raw&&typeof raw==='object'?JSON.parse(JSON.stringify(raw)):null;}catch{return null;}}
  // Where each wheel or swerve module is, by its drive motor's key: inches forward (x) and left (y) of the robot's centre.
  // from: 'cad' when found in the robot's CAD, else typed. Clicked on the model, also where it meets the floor (bottom,
  // inches up in the robot frame) and its radius (r): a wheel clicked next is checked against them.
  function wheelPos(raw){const out={};if(!raw||typeof raw!=='object')return out;for(const k of DEVICE_KEYS){if(/^steer|^(imu|pinpoint|otos|par|perp|par_left|par_right)$/.test(k))continue;const v=raw[k];
    if(v&&typeof v==='object'&&finite(v.x)&&finite(v.y)&&Math.abs(v.x)<=36&&Math.abs(v.y)<=36)out[k]={x:+v.x.toFixed(3),y:+v.y.toFixed(3),...(v.from==='cad'?{from:'cad'}:{}),...(finite(v.bottom)&&Math.abs(v.bottom)<=36?{bottom:+v.bottom.toFixed(3)}:{}),...(finite(v.r)&&v.r>0&&v.r<=12?{r:+v.r.toFixed(3)}:{})};}return out;}
  // The point the robot turns about, inches forward (x) and left (y) of the chassis centre. Every localizer measures its
  // pods and sensors from it: Road Runner's parYTicks/perpXTicks, Pedro's pod offsets ("relative to your robot's center
  // of rotation"), goBILDA's setOffsets (the point the Pinpoint tracks: spun in place, its X and Y stay put) and SparkFun's
  // OTOS offset. On a drivetrain it is where its wheels' or modules' centres balance: a mecanum or X-drive
  // turns about the crossing of its wheel rectangle's diagonals, a swerve about its modules' centroid, a kiwi or kiwi
  // swerve about its three wheels' or modules' (an even triangle's centroid is also its circumcentre, where the wheels'
  // axles meet), a tank about the middle between its left and right wheels (a six-wheel tank's sides are each their
  // wheels' middle, wheelSlots), a two-module differential swerve about the middle between its modules. Until every wheel is
  // placed (Setup → Mechanisms, robot.wheelPos), the chassis centre. Kept as it is: sensors and pods are kept in the robot
  // frame (from the chassis centre, where the CAD and the model put them), so moving a wheel never moves a part; what
  // Setup shows and the exports write is that minus this point (fromCentre).
  const FOUR=['frontLeft','frontRight','backLeft','backRight'],THREE=['front','backLeft','backRight'],TWO=['left','right'];
  // ---- swerve families ----
  // Setup offers a drivetrain as a family and its options; each combination is one of the drives above (the key a
  // setup keeps). Swerve: modules 2, 3 or 4 and steering 'servo' (a continuous servo, as on most FTC swerves) or
  // 'motor'; differential swerve: modules 2, 3 or 4. Seen from behind the robot, four modules are
  // front left, front right, back left, back right; three are front, back left, back right (one ahead, two behind);
  // two are left and right, across the middle, with a caster at the front and the back.
  const SWERVE={4:{motor:'swerve',servo:'coaxSwerve'},3:{motor:'swerve3',servo:'kiwiSwerve'},2:{motor:'swerve2',servo:'coaxSwerve2'}},DIFF={2:'diffSwerve2',3:'diffSwerve3',4:'diffSwerve'};
  // Setup offers mecanum and servo-steered coaxial or differential swerve (Setup → Mechanisms → Chassis groups both swerves
  // under Swerve, with Type). Motor-steered swerves (swerve, swerve3, swerve2) still load and run, but are not offered.
  const FAMILIES=[{id:'mecanum',name:'Mecanum',options:{}},
    {id:'swerve',name:'Swerve',options:{modules:[2,3,4],steering:['servo']}},{id:'diffSwerve',name:'Differential swerve',options:{modules:[2,3,4]}}];
  // {family, modules, steering} for a drivetrain key: modules is the swerve's module count (null for the others), steering
  // 'servo' or 'motor' on a swerve (null otherwise), motors a tank's 2 or 4. Unknown keys read as mecanum, as robot() does.
  function familyOf(key){const k=Object.hasOwn(drives,key)?key:'mecanum';
    for(const [n,by] of Object.entries(SWERVE))for(const [steering,v] of Object.entries(by))if(v===k)return {family:'swerve',modules:+n,steering};
    for(const [n,v] of Object.entries(DIFF))if(v===k)return {family:'diffSwerve',modules:+n,steering:null};
    if(k==='tank'||k==='tank2')return {family:'tank',modules:null,steering:null,motors:k==='tank2'?2:4};
    return {family:k,modules:null,steering:null};}
  // Older robots keep their drive geometry, wiring and export behavior when their drivetrain is not offered.
  const OFFERED=new Set(['mecanum','coaxSwerve','kiwiSwerve','coaxSwerve2','diffSwerve','diffSwerve3','diffSwerve2']);
  const driveOffered=key=>OFFERED.has(key)&&Object.hasOwn(drives,key);
  // The drivetrain key for a family and its options; what is missing or not offered takes the family's default
  // (4 modules, servo steering, 4 tank motors). An unknown family is mecanum.
  function keyOf(family,o={}){const n=[2,3,4].includes(+o.modules)?+o.modules:4;
    if(family==='swerve')return SWERVE[n][o.steering==='motor'?'motor':'servo'];if(family==='diffSwerve')return DIFF[n];
    if(family==='tank')return +o.motors===2?'tank2':'tank';return family==='kiwi'||family==='xdrive'?family:'mecanum';}
  // The key of a drivetrain's photo in DeckMechPhotos (mech:drive:*): one per family, with the module count of a swerve or
  // differential swerve and the motor count of a tank. Unknown keys read as mecanum, as familyOf does.
  function drivePhotoKey(key){const f=familyOf(key);
    if(f.family==='swerve'||f.family==='diffSwerve')return `mech:drive:${f.family}-${f.modules}`;
    if(f.family==='tank')return `mech:drive:tank-${f.motors}`;return `mech:drive:${f.family}`;}
  const moduleCount=key=>familyOf(key).modules;
  const WHEELS_OF={mecanum:FOUR,xdrive:FOUR,tank:FOUR,swerve:FOUR,coaxSwerve:FOUR,diffSwerve:FOUR,tank2:TWO,swerve2:TWO,coaxSwerve2:TWO,diffSwerve2:TWO,kiwi:THREE,swerve3:THREE,kiwiSwerve:THREE,diffSwerve3:THREE};
  // A module's parts by its drive motor's key: its steering (swerve) or its second motor (differential swerve).
  const steerKeyOf=k=>'steer'+k[0].toUpperCase()+k.slice(1),secondKeyOf=k=>k+'B';
  // Each module or wheel of a drivetrain, seen from behind the robot: {key (its drive motor, and its place in wheelPos),
  // name, steer? (a swerve's steering device key), second? (a differential module's other motor)}.
  const MODULE_NAMES={frontLeft:'Front left',frontRight:'Front right',backLeft:'Back left',backRight:'Back right',front:'Front',left:'Left',right:'Right'};
  function modulesOf(key){const k=Object.hasOwn(WHEELS_OF,key)?key:'mecanum',f=familyOf(k);
    return WHEELS_OF[k].map(w=>({key:w,name:MODULE_NAMES[w],...(f.family==='swerve'?{steer:steerKeyOf(w)}:{}),...(f.family==='diffSwerve'?{second:secondKeyOf(w)}:{})}));}
  // Where each module is by default, until the team places it (robot.wheelPos): inches forward (x) and left (y), 2 in in
  // from the frame's edges. Four at the corners, three as a triangle (one ahead, two behind), two across the middle.
  function moduleLayout(r){const k=Object.hasOwn(WHEELS_OF,r?.drivetrain)?r.drivetrain:'mecanum',L=Math.max(1,positive(r?.length,17.56)/2-2),W=Math.max(1,positive(r?.width,17.79)/2-2),pos=r?.wheelPos||{};
    const at={frontLeft:[L,W],frontRight:[L,-W],backLeft:[-L,W],backRight:[-L,-W],front:[L,0],left:[0,W],right:[0,-W]};
    return WHEELS_OF[k].map(w=>{const p=pos[w];return p&&finite(p.x)&&finite(p.y)?{key:w,x:p.x,y:p.y}:{key:w,x:at[w][0],y:at[w][1]};});}
  // What the point is, in words that finish "measured from …".
  const CENTRE_WORDS={mecanum:'the centre of the wheels',xdrive:'the centre of the wheels',swerve:'the centre of the modules',coaxSwerve:'the centre of the modules',
    diffSwerve:'the centre of the modules',swerve3:'the centre of the three modules',diffSwerve3:'the centre of the three modules',swerve2:'the middle between the two modules',coaxSwerve2:'the middle between the two modules',
    diffSwerve2:'the middle between the two modules',kiwi:'the centre of the three wheels',kiwiSwerve:'the centre of the three modules',tank:'the middle of the robot, between its wheels',tank2:'the middle between the two wheels'};
  function turnCentre(r){const d=Object.hasOwn(WHEELS_OF,r?.drivetrain)?r.drivetrain:'mecanum',keys=WHEELS_OF[d],pos=r?.wheelPos||{},at=keys.map(k=>pos[k]).filter(p=>p&&finite(p.x)&&finite(p.y));
    if(at.length<keys.length)return {x:0,y:0,wheels:false,words:'the chassis centre'};
    const mean=n=>+(at.reduce((a,p)=>a+p[n],0)/at.length).toFixed(3)||0;return {x:mean('x'),y:mean('y'),wheels:true,words:CENTRE_WORDS[d]};}
  // Robot-frame inches as measured from the turning point, and back. axis: 'x' forward or 'y' left.
  const fromCentre=(r,axis,v,c=turnCentre(r))=>finite(v)?+(v-c[axis]).toFixed(3):v,toFrame=(r,axis,v,c=turnCentre(r))=>finite(v)?+(v+c[axis]).toFixed(3):v;
  // Which way each odometry setting runs, by its path in odometryOf: the Pinpoint's xOffset is its X pod's inches left.
  const odometryAxis=path=>{const p=String(path).replace(/^-/,'');if(/^pinpoint\.(xOffset|yLeft)$/.test(p)||/^(otos|pods\.\w+)\.y$/.test(p))return 'y';if(/^pinpoint\.(yOffset|xForward)$/.test(p)||/^(otos|pods\.\w+)\.x$/.test(p))return 'x';return null;};
  // The odometry (odometryOf's) as the localizers take it: every place measured from the turning point.
  // back: the other way, odometry measured from the turning point (a check on the robot measures it so) into the robot frame.
  function centredOdometry(r,{back=false,odo=null}={}){const o=structuredClone(odo||odometryOf(r||{})),c=turnCentre(r);if(!c.x&&!c.y)return o;const f=back?toFrame:fromCentre;
    for(const p of Object.values(o.pods||{})){p.x=f(r,'x',p.x,c);p.y=f(r,'y',p.y,c);}
    if(o.pinpoint)for(const k of ['xOffset','yOffset','xForward','yLeft'])o.pinpoint[k]=f(r,odometryAxis('pinpoint.'+k),o.pinpoint[k],c);
    if(o.otos){o.otos.x=f(r,'x',o.otos.x,c);o.otos.y=f(r,'y',o.otos.y,c);}return o;}
  // Where each IMU and odometry sensor sits and which way it faces (DeckSensorPlace.sanitize; kept as it came without it).
  function sensorPlace(raw){const P=globalThis.DeckSensorPlace||(typeof require==='function'?require('./sim-sensor-place.js'):null);if(P){const v=P.sanitize(raw);return Object.keys(v).length?v:null;}
    try{return raw&&typeof raw==='object'?JSON.parse(JSON.stringify(raw)):null;}catch{return null;}}
  // Drivetrains with no Strafer kit drawing of their own start plain (the others keep the Strafer they always had). A swerve
  // is never drawn as goBILDA's Strafer, a mecanum kit: with no CAD of its own it is the simple footprint.
  const PLAIN=new Set(['swerve','swerve3','swerve2','coaxSwerve2','diffSwerve3']);
  const swerveKey=key=>Object.hasOwn(drives,key)&&['swerve','diffSwerve'].includes(familyOf(key).family);
  const appearanceOf=(look,drive)=>swerveKey(drive)?(look==='custom'?'custom':'plain'):['strafer','plain','custom'].includes(look)?look:PLAIN.has(drive)?'plain':'strafer';
  function robot(raw={},controller){if(RETIRED[raw.drivetrain])raw={...raw,drivetrain:RETIRED[raw.drivetrain]};const own=devices(raw.devices),odo=odometry(raw.odometry),wire=wiring(raw.wiring),place=sensorPlace(raw.sensorPlace);return {drivetrain:Object.hasOwn(drives,raw.drivetrain)?raw.drivetrain:'mecanum',wheelPos:wheelPos(raw.wheelPos),intakeIn:intake(raw),...(finite(raw.driveTicksPerIn)&&raw.driveTicksPerIn>0&&raw.driveTicksPerIn<100000?{driveTicksPerIn:raw.driveTicksPerIn}:{}),
    length:positive(raw.length,17.56),width:positive(raw.width,17.79),heightIn:positive(raw.heightIn,12),massLb:positive(raw.massLb,9.41),driveRpm:positive(raw.driveRpm,312),wheelDiameterMm:positive(raw.wheelDiameterMm,104),driveAmps:current(raw.driveAmps,controller),driveStyle:raw.driveStyle==='field'?'field':'robot',...hubMounting(raw),
    appearance:appearanceOf(raw.appearance,raw.drivetrain),...(Object.keys(own).length?{devices:own}:{}),...(Object.keys(odo).length?{odometry:odo}:{}),...(wire?{wiring:wire}:{}),...(place?{sensorPlace:place}:{})};}
  // A robot imported from CAD (appearance custom) collides as its chassis only: length × width.
  const chassisHitbox=r=>r?.appearance==='custom';
  function footprint(raw){const r=robot(raw);return {front:r.length/2+(chassisHitbox(r)?0:r.intakeIn),rear:r.length/2,half:r.width/2};}
  function bounds(layout){if(layout?.field!=='empty')return {x0:0,y0:0,x1:144,y1:144};
    return {x0:0,y0:0,x1:positive(layout.width,144),y1:positive(layout.height,144)};}
  const sensorChoices=controller=>controller==='motionmodule'?['gyro','odometry','odometry3','optical']:['encoders','odometry','odometry3','fused','optical','gyro'];
  const localization=(controller,mode)=>sensorChoices(controller).includes(mode)?mode:controller==='motionmodule'?'gyro':'encoders';
  // Setup no longer offers a goBILDA Pinpoint without its pods: a Control Hub's own IMU does that job. robot() drops the
  // pinpointImu flag an older save has, so that robot turns by the Control Hub's IMU and keeps its drive encoders (or time).
  // Kept, always false, for the callers that still ask.
  const pinpointAlone=()=>false;
  return {HUB,hubMounting,sensorPlace,DEVICE_KEYS,devices,deviceName,wiring,ODOMETRY,POD_TYPES,OTOS_SCALARS,odometry,odometryOf,drives,sensors,sensorChoices,localization,pinpointAlone,electrical,current,robot,intake,chassisHitbox,footprint,bounds,finite,WHEELS_OF,FAMILIES,familyOf,keyOf,driveOffered,drivePhotoKey,moduleCount,modulesOf,moduleLayout,steerKeyOf,turnCentre,fromCentre,toFrame,odometryAxis,centredOdometry};
});
