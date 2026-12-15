'use strict';
// Where each IMU and odometry sensor sits on the robot and which way it faces: one place for Setup (Configure marks a
// device as the IMU or as odometry + IMU; Mechanisms → Chassis places it on the CAD or takes typed inches), the exports
// and Calibrate. Positions are inches from the robot's centre, x forward, y left, z up (from the floor). Which way a
// device faces is always the team's own pick, as two directions (a: its top face, b: the arrow or port end across it),
// named as RevHubOrientationOnRobot names a hub's: up, down, forward, backward, left, right. A board found in the CAD
// (DeckCadLocate.board, from its own shape) also says which way it faces when it can tell (sure), and how far it is
// tilted from square: the exact turn is kept with it (q, robot from board, ui/sim-hub-mount.js's frames) beside the
// nearest square facing, and a facing picked by hand afterwards drops it.
// Device frames (each kind's own, as its maker draws it): X to the device's right, Y out of its b end, Z out of its a face.
//   Control/Expansion Hub: Z out of the logo, Y out of the USB end (the FTC SDK's hub frame).
//   navX2-Micro: Z out of the top (component side), Y along its printed Y arrow.
//   goBILDA Pinpoint: Z out of its label, Y along its printed Y arrow (the Y pod's positive way); X is its X arrow.
//   SparkFun OTOS: Z out of its top, away from the floor (the lens looks down); Y along its printed Y arrow.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DeckSensorPlace=api;})(typeof globalThis==='object'?globalThis:this,()=>{
  const FACES=['up','down','forward','backward','left','right'],axis=d=>Math.floor(FACES.indexOf(d)/2);
  // Each way a side can face, named as the model's view cube names its faces, so a pick matches what the cube shows.
  const CUBE={up:'Top',down:'Bottom',forward:'Front',backward:'Back',left:'Left',right:'Right'},cubeName=d=>CUBE[d]||d;
  const VEC={forward:[1,0,0],backward:[-1,0,0],left:[0,1,0],right:[0,-1,0],up:[0,0,1],down:[0,0,-1]};
  const MM=1/25.4,finite=n=>typeof n==='number'&&Number.isFinite(n),round=n=>+(+n).toFixed(3);
  // Each kind: what it is, which configuration tags it is, its box (mm, device frame: across X, along Y, through Z) and,
  // for an IMU inside a box, where the IMU chip sits from the box's middle (mm, device frame). a and b: the words for its two
  // directions and which ones it may take (a board that must lie flat takes up or down only).
  // REV's hubs are both 143 × 103 × 29.5 mm (docs.revrobotics.com, Control Hub and Expansion Hub basics). FTC's IMU page
  // puts the chip "approximately under the word PROUD, near the lower right corner"; no one publishes it in millimetres.
  // REV's own STEP of the Control Hub (REV-31-1595) shows its frame: the USB and HDMI ports on one long side, the XT30
  // and motor ports on one short end, the sensor ports at the other. So the SDK's X (towards the I2C ports) runs along
  // the hub's 143 mm length, away from the motor end, and its Y (towards USB) across its 103 mm width. The label reads
  // along the length from the motor end, the USB side at its top. "PROUDLY SUPPORTING" sits about 71% along the lid and
  // 79% down it (FTC's Logo UP, USB FORWARD photo, orthogonal-1.png); the lid's top is 81.7 × 93.2 mm, set towards the USB
  // side and the motor end (the STEP). So the chip is about 18 mm towards the I2C end and 16 mm away from the USB side of
  // the hub's middle, on the main board about 6 mm under the middle. From a photo: good to about 5 mm. The Expansion Hub
  // is the same board and label. An IMU reads turning, which is the same everywhere on a rigid robot, so this only says
  // where the chip is: positions here are the chip's, a CAD click on the case lands on it.
  // The other boards' chips (each from its maker's board file or drawing where there is one):
  //   SparkFun OTOS: 25.4 × 25.4 × 1.6 mm board; the LSM6DSO IMU on top and the PAA5160 optical sensor under it are both
  //     at the board's centre (SparkFun's Eagle file, U2 and U1 at 12.7, 12.7 mm). The IMU sits about 1.2 mm over the
  //     board's middle. Its X arrow points at the Qwiic connector J1, its Y arrow away from the 6-pin header.
  //   REV 9-Axis IMU (REV-31-3332, BNO055): 41.5 × 15 × 16.8 mm; the chip is centred (20.8 mm from the end, 7.5 mm from
  //     the edge) and 14.4 mm over the mounting face, 6 mm over the middle (REV's drawing, REV-31-3332-DR). X runs along
  //     the long edge to the REV logo end.
  //   goBILDA Pinpoint: housing 42.9 (X arrow, away from the connectors) × 40.1 (Y arrow, along them) × 15.7 mm, its board
  //     centred in it (goBILDA's STEP, 3110-0002-0001). The STEP models the board's ESP32-S3, LED, button and connectors
  //     but not its IMU, and goBILDA publishes neither the part nor where it is: taken at the board's centre.
  //   navX2-Micro (LSM6DSM IMU): Kauai Labs publishes neither the board's size nor where the chip is: taken at the middle
  //     of a board about 33 × 23 mm.
  // Expansion Hubs bought after December 2021 have no IMU; Control Hubs from September 2022 have the BHI260AP.
  // The navX2-Micro is not an SDK IMU (NavxMicroNavigationSensor is a gyroscope; its OmniMount sets which axis is up on the
  // board itself), so the exports, which read heading through the SDK's IMU, cannot use it. The Pinpoint is mounted
  // sticker side up (goBILDA's guide); where it sits does not matter, only its pods' offsets do. The OTOS sits 10 mm over
  // the tiles, lens down; its heading offset is where its X arrow points.
  const KINDS={
    controlHub:{name:'Control Hub · built-in IMU',short:'Control Hub IMU',role:'imu',tags:['ControlHubImuBHI260AP','LynxEmbeddedIMU'],size:[143,103,29.5],chip:[18,-16,-6],
      a:{label:'Logo faces',word:'logo'},b:{label:'USB ports face',word:'USB ports'}},
    expansionHub:{name:'Expansion Hub · built-in IMU',short:'Expansion Hub IMU',role:'imu',tags:['LynxEmbeddedIMU','ControlHubImuBHI260AP'],size:[143,103,29.5],chip:[18,-16,-6],
      a:{label:'Logo faces',word:'logo'},b:{label:'USB ports face',word:'USB ports'}},
    navx:{name:'Kauai Labs navX2-Micro',short:'navX2-Micro',role:'imu',sdkImu:false,maker:'Kauai Labs',tags:['KauaiLabsNavxMicro'],size:[33,23,4],chip:[0,0,0],chipKnown:false,
      a:{label:'Top (chips) faces',word:'top'},b:{label:'Its Y arrow points',word:'Y arrow'}},
    externalImu:{name:'REV 9-Axis IMU (REV-31-3332)',short:'REV 9-Axis IMU',role:'imu',tags:['RevExternalImu'],size:[41.5,15,16.8],chip:[0,0,6],
      a:{label:'Top (chip side) faces',word:'top'},b:{label:'Its Y arrow points',word:'Y arrow'}},
    pinpoint:{name:'goBILDA Pinpoint · odometry + IMU',short:'goBILDA Pinpoint',role:'odometry',maker:'goBILDA',tags:['goBILDAPinpoint'],size:[42.9,40.1,15.7],chip:[0,0,0],chipKnown:false,
      a:{label:'Sticker faces',word:'sticker',only:['up','down']},b:{label:'Its Y arrow points',word:'Y arrow',only:['left'],hidden:true}},
    otos:{name:'SparkFun OTOS · odometry + IMU',short:'SparkFun OTOS',role:'odometry',tags:['SparkFunOTOS'],size:[25.4,25.4,1.6],chip:[0,0,1.2],
      a:{label:'Top faces (the lens looks at the floor)',word:'top',only:['up']},b:{label:'Its Y arrow points',word:'Y arrow',only:['forward','backward','left','right']}}};
  const IMU_KINDS=Object.keys(KINDS).filter(k=>KINDS[k].role==='imu');
  // A configuration device's kind. parent: it is on the Control Hub itself (the portal's parent hub), not an Expansion Hub.
  function kindOfTag(tag,{parent=true}={}){if(tag==='ControlHubImuBHI260AP'||tag==='LynxEmbeddedIMU')return parent?'controlHub':'expansionHub';
    for(const [k,v] of Object.entries(KINDS))if(v.tags.includes(tag))return k;return null;}
  // What a device can be marked as in Configure: an IMU (the robot's heading), or odometry + IMU (a Pinpoint or an OTOS
  // gives both), or neither.
  function rolesOf(tag){const k=kindOfTag(tag);if(!k)return [];return [KINDS[k].role];}
  // A pair that can be: b on another axis than a, each among what the kind takes. Fixed the same way the hub's is.
  function faces(kind,a,b){const K=KINDS[kind]||KINDS.controlHub,okA=K.a.only||FACES,okB=K.b.only||FACES;let A=okA.includes(a)?a:okA[0],B=okB.includes(b)?b:okB.find(x=>axis(x)!==axis(A))||'forward';
    if(axis(B)===axis(A))B=okB.find(x=>axis(x)!==axis(A));return {a:A,b:B};}
  const cross=(p,q)=>[p[1]*q[2]-p[2]*q[1],p[2]*q[0]-p[0]*q[2],p[0]*q[1]-p[1]*q[0]];
  // The robot-from-device turn (rows): device X, Y, Z as robot vectors are its columns. Robot frame x forward, y left, z up.
  function matrix(a,b){const z=VEC[a],y=VEC[b],x=cross(y,z);return [[x[0],y[0],z[0]],[x[1],y[1],z[1]],[x[2],y[2],z[2]]];}
  const apply=(m,v)=>[0,1,2].map(i=>m[i][0]*v[0]+m[i][1]*v[1]+m[i][2]*v[2]);
  // ---- what is kept: robot.sensorPlace {imu:{kind, x, y, z, from, part, q, off}, pinpoint:{x, y, z, from, part, a, b, q, off},
  // otos:{z, from, part}, pods:{x:{z, rolls}, y:{z, rolls}, par:{z, rolls}, …}}. q: the exact robot-from-board turn found in
  // the CAD, off: its degrees from the square facing a and b name. pods: each pod's height over the floor and which way it was
  // found rolling, by the Pinpoint's X pod (its parallel wheel) or Y pod (perpendicular wheel), or the motor-port pod's key; where
  // each pod is forward and left stays in robot.odometry, so the exports and Calibrate read it as before.
  // The IMU's two directions are the robot's hubLogo/hubUsb (as before: RevHubOrientationOnRobot); the OTOS's x, y and
  // which way it faces are its odometry offset (robot.odometry.otos x, y, heading). Neither is kept twice.
  const KEYS=['imu','pinpoint','otos'],POD_KEYS=['x','y','par','perp','par_left','par_right'];
  // ---- the chassis's boards: every hub, power module, IMU board, camera and driver a team places on it ----
  // One row a kind, in the order they are listed under Chassis and offered by + Add to Chassis (group: the dialog's group).
  // Sizes are the makers' (mm, across X, along Y, through Z): REV's drawings and quick-start guides, Limelight's docs,
  // Logitech's C270 page (clip included). The OctoQuad's case and the navX2-Micro are not published, so theirs are only
  // about right (sizeKnown: false).
  // from: where the robot says it has one. 'hub': Setup → Hubs (robot.wiring.hubs, by hub id: expansion, expansion2…,
  // servoHub…); 'spm': wiring.hubs.spm, a count (spm1…spm4); 'own': its own record here (sensorPlace.boards[<kind><n>]).
  // faces: it has an IMU, so which way it faces is picked (logo and USB for a hub); every other board is placed by position.
  // photo: its DevicePhotos tag (ui/ftc/device-art.js PHOTOS). max: how many Torque takes (hubs: DeckHardware's limits).
  const BOARDS=[
    {kind:'expansionHub',from:'hub',hub:'expansion',group:'hub',name:'Expansion Hub',part:'REV-31-1153',photo:'#ExpansionHub',faces:true,size:[143,103,29.5],blurb:'Four more motor ports, six servo ports and sensor ports, on the RS485 cable.'},
    {kind:'servoHub',from:'hub',hub:'servoHub',group:'hub',name:'Servo Hub',part:'REV-11-1855',photo:'#ServoHub',size:[85.7,47.6,18.3],blurb:'Six servo ports at 6 V, on the RS485 cable.'},
    {kind:'spm',from:'spm',group:'power',name:'Servo Power Module',part:'REV-11-1144',photo:'#ServoPowerModule',size:[91.4,38.6,20.6],blurb:'Powers up to six servos at 6 V from a hub’s servo signals.'},
    {kind:'externalImu',from:'own',group:'imu',name:'REV 9-Axis IMU',part:'REV-31-3332',photo:'RevExternalImu',faces:true,size:[41.5,15,16.8],max:4,blurb:'An IMU board on an I2C port.'},
    {kind:'navx',from:'own',group:'imu',name:'navX2-Micro',part:'am-3554a',photo:'#NavX2Micro',faces:true,size:[33,23,4],sizeKnown:false,max:4,blurb:'Kauai Labs’ IMU board on an I2C port.'},
    {kind:'limelight',from:'own',group:'camera',name:'Limelight 3A',part:'LL_3A',photo:'#Limelight3A',size:[72.11,48.11,16.8],max:4,blurb:'A vision camera on a USB port.'},
    {kind:'webcam',from:'own',group:'camera',name:'Webcam',part:'Logitech C270',photo:'Webcam',size:[72.9,31.9,66.6],max:4,blurb:'A USB webcam, such as a Logitech C270.'},
    {kind:'octoquad',from:'own',group:'octoquad',name:'OctoQuad',part:'OctoQuad FTC Edition MK2',photo:'OctoQuadFTC',size:[55,40,14],sizeKnown:false,max:2,blurb:'Reads up to eight encoders on an I2C port.'},
    {kind:'blinkin',from:'own',group:'driver',name:'REV Blinkin LED driver',part:'REV-11-1105',photo:'RevBlinkinLedDriver',size:[64,32,13],max:4,blurb:'Drives an LED strip from a servo port.'},
    {kind:'sparkmini',from:'own',group:'driver',name:'REV SPARKmini',part:'REV-31-1230',photo:'RevSPARKMini',size:[60,22,12],max:4,blurb:'Runs one more brushed motor from a servo port.'}];
  // The dialog's groups, in order. Odometry is + Add to Chassis's own flow (the Pinpoint, the OTOS or pods), listed last on the rail.
  const BOARD_GROUPS=[['hub',''],['power','Servo power'],['odometry','Odometry'],['imu','External IMUs'],['camera','Cameras'],['octoquad','Encoder inputs'],['driver','LED and motor drivers']];
  const BOARD_OF=Object.fromEntries(BOARDS.map(b=>[b.kind,b])),OWN=BOARDS.filter(b=>b.from==='own').map(b=>b.kind);
  // What a board is drawn and measured as. A board's position is its middle (no chip offset): when it holds the robot's
  // IMU its card edits the IMU's record (key 'imu') instead, with the chip as KINDS has it.
  const BOARD_SPEC=Object.fromEntries([['controlHub',{name:'Control Hub',size:[143,103,29.5],faces:true}],...BOARDS.map(b=>[b.kind,b])].map(([k,b])=>{const K=KINDS[k];
    return [k,{short:b.name,size:b.size,chip:[0,0,0],faces:!!b.faces,sizeKnown:b.sizeKnown,a:K?.a||{label:'Top faces',word:'top'},b:K?.b||{label:'Its front points',word:'front',hidden:true}}];}));
  const specOf=p=>p?.board?BOARD_SPEC[p.kind]||BOARD_SPEC.spm:KINDS[p?.kind]||KINDS.controlHub;
  const HW=()=>globalThis.DeckHardware||require('./sim-hardware.js');
  const OWN_ID=new RegExp(`^(${OWN.join('|')})([1-9])$`),BOARD_ID=new RegExp(`^(control|expansion(?:[2-9]|10)?|servoHub(?:[2-9]|10)?|spm[1-4]|(?:${OWN.join('|')})[1-9])$`);
  const isBoard=key=>BOARD_ID.test(String(key));
  // A board id's kind: control → controlHub, expansion2 → expansionHub, spm3 → spm, webcam2 → webcam.
  function boardKind(id){const s=String(id);if(s==='control')return 'controlHub';if(/^expansion/.test(s))return 'expansionHub';if(/^servoHub/.test(s))return 'servoHub';if(/^spm\d$/.test(s))return 'spm';const m=OWN_ID.exec(s);return m?m[1]:null;}
  // Every board a robot has, in the rail's order: the Control Hub, its Expansion Hubs and Servo Hubs (Setup → Hubs), its
  // Servo Power Modules, then each board of its own record, kind by kind as BOARDS lists them.
  function boardIds(robot){const h=robot?.wiring?.hubs||{},D=HW(),own=Object.keys(robot?.sensorPlace?.boards||{}).filter(k=>OWN_ID.test(k));
    const spm=Math.max(0,Math.min(D.MAX_SPM,Math.round(+h.spm)||0));
    return ['control',...D.hubsOfKind(h,'expansion'),...D.hubsOfKind(h,'servoHub'),...Array.from({length:spm},(_,i)=>`spm${i+1}`),
      ...OWN.flatMap(k=>own.filter(x=>OWN_ID.exec(x)[1]===k).sort((a,b)=>+a.slice(k.length)-+b.slice(k.length)))];}
  // A board's name, as Setup → Hubs names a hub (DeckHardware.hubName: by its address once there are two of a kind),
  // "Servo Power Module 1", or its kind's name, numbered once there are two.
  function boardTitle(robot,id){const D=HW(),kind=boardKind(id);if(D.hubKind(id))return D.hubName(id,D.wiringOf(robot||{}));if(kind==='spm')return `Servo Power Module ${id.slice(3)}`;
    const b=BOARD_OF[kind];if(!b)return id;const same=boardIds(robot).filter(x=>boardKind(x)===kind);return same.length>1?`${b.name} ${same.indexOf(id)+1}`:b.name;}
  // Which board holds the robot's IMU (Setup → Configure's pick, sensorPlace.imu.kind): the Control Hub, the first Expansion
  // Hub, or the first board of that IMU's kind. That board's card edits the IMU's record ('imu'), so there is one copy of its
  // place and facings; with no such board on the chassis it stays the Control Hub's, as it always was.
  function imuBoard(robot){const kind=sanitize(robot?.sensorPlace).imu?.kind||'controlHub';if(kind==='controlHub')return 'control';
    return boardIds(robot).find(id=>boardKind(id)===kind)||'control';}
  // The record a board's card edits: 'imu' for the board holding the robot's IMU, else its own id.
  const boardKey=(robot,id)=>id===imuBoard(robot)?'imu':id;
  // A robot with a board of its own added (kind: a BOARDS 'own' row): {robot, id}, or {robot, id: null} at its limit.
  function addBoard(robot,kind){const b=BOARD_OF[kind];if(!b||b.from!=='own')return {robot,id:null};const all=sanitize(robot?.sensorPlace),boards={...(all.boards||{})};
    let n=1;while(boards[kind+n])n++;if(n>(b.max||9))return {robot,id:null};boards[kind+n]={};all.boards=boards;return {robot:{...robot,sensorPlace:sanitize(all)},id:kind+n};}
  // An external heading sensor needs its own chassis tile, including when it came from a configuration file.
  function selectImu(robot,kind){
    if(!IMU_KINDS.includes(kind))return robot;
    if(BOARD_OF[kind]?.from==='own'&&!boardIds(robot).some(id=>boardKind(id)===kind))robot=addBoard(robot,kind).robot;
    if((robot.sensorPlace?.imu?.kind||'controlHub')===kind)return robot;
    return place(robot,'imu',{kind});
  }
  // A robot with its board records renamed (map: {old id: new id, or null to drop it}), as a hub taken out of the middle moves
  // the ones after it down: each keeps its own place.
  function renameBoards(robot,map){const all=sanitize(robot?.sensorPlace);if(!all.boards)return robot;const was=all.boards,out={};
    for(const [k,v] of Object.entries(was)){if(Object.hasOwn(map,k)){if(map[k])out[map[k]]=v;}else if(!Object.values(map).includes(k))out[k]=v;}
    if(Object.keys(out).length)all.boards=out;else delete all.boards;const r={...robot,sensorPlace:sanitize(all)};if(!Object.keys(r.sensorPlace).length)delete r.sensorPlace;return r;}
  // A robot without the places of hubs and Servo Power Modules it no longer has (Setup → Hubs' − takes the last one off).
  function pruneBoards(robot){const have=new Set(boardIds(robot)),gone=Object.keys(robot?.sensorPlace?.boards||{}).filter(k=>!have.has(k)&&!OWN_ID.test(k));
    return gone.length?renameBoards(robot,Object.fromEntries(gone.map(k=>[k,null]))):robot;}
  // A robot with one board of its own taken off, the others of its kind moved down a number so they keep their places.
  function removeBoard(robot,id){const kind=boardKind(id),m=OWN_ID.exec(id);if(!m)return renameBoards(robot,{[id]:null});const n=+m[2],map={[id]:null};
    for(let k=n+1;k<=9;k++)if(robot?.sensorPlace?.boards?.[kind+k])map[kind+k]=kind+(k-1);return renameBoards(robot,map);}
  // A unit quaternion {w, x, y, z} with w not negative, or null.
  function unitQ(q){if(!q||typeof q!=='object')return null;const v=['w','x','y','z'].map(k=>+q[k]);if(!v.every(Number.isFinite))return null;const n=Math.hypot(...v);if(!(n>1e-6))return null;const k=(v[0]<0?-1:1)/n;
    return Object.fromEntries(['w','x','y','z'].map((a,i)=>[a,+(v[i]*k).toFixed(6)]));}
  function sanitize(raw){const out={};if(!raw||typeof raw!=='object')return out;
    for(const key of KEYS){const v=raw[key];if(!v||typeof v!=='object')continue;const e={};
      if(key==='imu'&&IMU_KINDS.includes(v.kind))e.kind=v.kind;
      for(const n of key==='otos'?['z']:['x','y','z'])if(finite(v[n])&&Math.abs(v[n])<=48)e[n]=round(v[n]);
      if(v.from==='cad'||v.from==='typed')e.from=v.from;if(typeof v.part==='string'&&v.part.trim())e.part=v.part.trim().slice(0,80);if(v.clicked===true&&e.from==='cad')e.clicked=true;
      if(key==='pinpoint'&&(FACES.includes(v.a)||FACES.includes(v.b))){const f=faces('pinpoint',v.a,v.b);e.a=f.a;e.b=f.b;}
      if(key!=='otos'){const q=unitQ(v.q);if(q&&finite(v.off)&&v.off>=0&&v.off<=180){e.q=q;e.off=+(+v.off).toFixed(1);}}
      // pod1 (an older save's "pod 1 is the Y pod") only named which pod was shown first: the X and Y pods' places were kept
      // by their roles all along, so it is dropped and nothing moves.
      if(Object.keys(e).length)out[key]=e;}
    const boards=raw.boards;if(boards&&typeof boards==='object'){const e={};for(const [k,v] of Object.entries(boards)){if(!isBoard(k)||!v||typeof v!=='object')continue;const p={},kind=boardKind(k);
        for(const n of ['x','y','z'])if(finite(v[n])&&Math.abs(v[n])<=48)p[n]=round(v[n]);if(v.from==='cad'||v.from==='typed')p.from=v.from;if(typeof v.part==='string'&&v.part.trim())p.part=v.part.trim().slice(0,80);if(v.clicked===true&&p.from==='cad')p.clicked=true;
        if(BOARD_SPEC[kind]?.faces){if(FACES.includes(v.a)||FACES.includes(v.b)){const f=faces(kind,v.a,v.b);p.a=f.a;p.b=f.b;}const q=unitQ(v.q);if(q&&finite(v.off)&&v.off>=0&&v.off<=180){p.q=q;p.off=+(+v.off).toFixed(1);}}
        // A board of its own is kept with nothing set: its record is what says the robot has it.
        if(Object.keys(p).length||OWN_ID.test(k))e[k]=p;}if(Object.keys(e).length)out.boards=e;}
    const pods=raw.pods;if(pods&&typeof pods==='object'){const e={};for(const k of POD_KEYS){const v=pods[k]||{},z=v.z,p={};if(finite(z)&&z>=-12&&z<=48)p.z=round(z);if(v.rolls==='forward'||v.rolls==='sideways')p.rolls=v.rolls;if(Object.keys(p).length)e[k]=p;}if(Object.keys(e).length)out.pods=e;}
    return out;}
  // The OTOS's heading (SparkFun's offset h: where its X arrow points, degrees counterclockwise from the robot's front)
  // from where its Y arrow points, and back. Y forward: X points right, -90°.
  const OTOS_HEADING={forward:-90,left:0,backward:90,right:-180};
  const otosHeading=b=>OTOS_HEADING[b]??-90;
  function otosArrow(h){const n=((((+h||0)+180)%360)+360)%360-180;return Object.entries(OTOS_HEADING).reduce((best,[k,v])=>{const d=Math.abs(((n-v+540)%360)-180);return d<best[1]?[k,d]:best;},['forward',Infinity])[0];}
  // Where each device is and which way it faces, for a robot (C: DeckSimConfig). Returns {imu, pinpoint, otos}, each
  // {kind, x, y, z, from, part, a, b, placed} (placed: x and y were given, here or in its odometry).
  function of(robot,C){C=C||globalThis.DeckSimConfig||require('./sim-config.js');const own=sanitize(robot?.sensorPlace),hub=C.hubMounting(robot||{}),odo=C.odometryOf(robot||{});
    const imu=own.imu||{},kind=imu.kind||'controlHub',fi=faces(kind,hub.hubLogo,hub.hubUsb),pp=own.pinpoint||{},fp=faces('pinpoint',pp.a,pp.b),ot=own.otos||{};
    return {imu:{kind,...pick(imu),a:fi.a,b:fi.b,...tilt(imu),placed:finite(imu.x)&&finite(imu.y)},
      pinpoint:{kind:'pinpoint',...pick(pp),a:fp.a,b:fp.b,...tilt(pp),placed:finite(pp.x)&&finite(pp.y)},
      otos:{kind:'otos',x:odo.otos.x,y:odo.otos.y,...(finite(ot.z)?{z:ot.z}:{}),...(ot.from?{from:ot.from}:{}),...(ot.part?{part:ot.part}:{}),...(ot.clicked?{clicked:true}:{}),a:'up',b:otosArrow(odo.otos.heading),placed:true},
      ...Object.fromEntries(boardIds(robot).map(id=>[id,boardOf(id,own.boards?.[id])]))};}
  // One board as of() gives it: {kind, board: true, x, y, z, from, part, a, b, q, off, placed}; facings only where it has an IMU.
  function boardOf(id,rec={}){const kind=boardKind(id),f=BOARD_SPEC[kind]?.faces?faces(kind,rec.a||'up',rec.b||'forward'):{a:'up',b:'forward'};
    return {kind,board:true,...pick(rec),a:f.a,b:f.b,...tilt(rec),placed:finite(rec.x)&&finite(rec.y)};}
  const pick=v=>Object.fromEntries(['x','y','z','from','part','clicked'].filter(k=>v[k]!==undefined).map(k=>[k,v[k]]));
  const tilt=v=>v.q?{q:v.q,off:v.off}:{};
  // Each pod's height over the floor (inches), by the Pinpoint's x or y pod or the motor-port pod's key; undefined when not given.
  const podZ=robot=>Object.fromEntries(Object.entries(sanitize(robot?.sensorPlace).pods||{}).map(([k,v])=>[k,v.z]));
  // Which way each pod's wheel was found rolling in the CAD ('forward' or 'sideways'), by the same keys; undefined when not found.
  const podRolls=robot=>Object.fromEntries(Object.entries(sanitize(robot?.sensorPlace).pods||{}).filter(([,v])=>v.rolls).map(([k,v])=>[k,v.rolls]));
  // A robot with one pod's height set (null clears it).
  function placePodZ(robot,key,z){return placePod(robot,key,{z:finite(z)?z:null});}
  // A robot with one pod's height and which way it rolls set (patch: {z, rolls}; null clears one; patch null clears the pod).
  function placePod(robot,key,patch){if(!POD_KEYS.includes(key))return robot;const r={...robot},all=sanitize(r.sensorPlace),pods={...(all.pods||{})},cur=patch===null?{}:{...(pods[key]||{})};
    for(const [k,v] of Object.entries(patch||{})){if(v===null||v===undefined)delete cur[k];else cur[k]=k==='z'?round(v):v;}if(Object.keys(cur).length)pods[key]=cur;else delete pods[key];
    if(Object.keys(pods).length)all.pods=pods;else delete all.pods;r.sensorPlace=sanitize(all);if(!Object.keys(r.sensorPlace).length)delete r.sensorPlace;return r;}
  // The hub as the robot's code should take it: the exact turn found in the CAD, for a hub found more than ui/sim-hub-mount.js's
  // SQUARE_DEG (2°) off square, else null (its square logo and USB facing is all there is). {logo, usb, off, quaternion}, as
  // DeckHubMount.javaOf takes it.
  const SQUARE_DEG=2;
  function exactMount(robot,C){const p=of(robot,C).imu;return p.q&&p.off>SQUARE_DEG?{logo:p.a,usb:p.b,off:p.off,quaternion:p.q}:null;}
  // A robot with one device placed or turned. patch: {x, y, z, from, part, a, b, kind, clicked}; null for a field clears it.
  // The IMU's a/b go to hubLogo/hubUsb and the OTOS's x, y, b to its odometry. Returns the new robot (C.robot not applied).
  function place(robot,key,patch,C){C=C||globalThis.DeckSimConfig||require('./sim-config.js');const board=isBoard(key);if(!KEYS.includes(key)&&!board)return robot;
    const r={...robot},all=sanitize(r.sensorPlace),cur={...(board?all.boards?.[key]:all[key])};if(board&&patch)patch={...patch,kind:undefined};
    // clicked: placed by a click on the model, which nothing Torque finds by itself moves; a place from anywhere else drops it.
    if(patch&&'from' in patch&&!('clicked' in patch))delete cur.clicked;
    for(const [k,v] of Object.entries(patch||{})){if(v===null||v===undefined||v===false){if(v!==false||k==='clicked')delete cur[k];continue;}if(['x','y','z'].includes(k)&&finite(v))cur[k]=round(v);else if(k==='from'||k==='part'||k==='kind')cur[k]=v;else if(k==='clicked')cur.clicked=true;else if(k==='off'&&finite(v))cur.off=v;else if(k==='q'){const q=unitQ(v);if(q)cur.q=q;else delete cur.q;}}
    // Another kind of board drops the exact turn found in the CAD; a facing picked by hand keeps its tilt (refaced, below).
    // Only Reset (which puts the board back as it started) clears it.
    if(patch?.kind&&patch.kind!==all[key]?.kind&&patch.q===undefined){delete cur.q;delete cur.off;}if(!cur.q)delete cur.off;
    const before=key==='otos'?null:of(robot,C)[key];
    if(key==='imu'&&(patch?.a||patch?.b)){const was=C.hubMounting(r),f=faces(cur.kind||'controlHub',patch.a||was.hubLogo,patch.b||was.hubUsb);Object.assign(r,C.hubMounting({hubLogo:f.a,hubUsb:f.b}));}
    if(key==='imu'&&patch?.kind){const f=faces(patch.kind,r.hubLogo,r.hubUsb);Object.assign(r,C.hubMounting({hubLogo:f.a,hubUsb:f.b}));}
    if(key==='pinpoint'&&(patch?.a||patch?.b)){const f=faces('pinpoint',patch.a||cur.a,patch.b||cur.b);cur.a=f.a;cur.b=f.b;}
    if(board&&BOARD_SPEC[boardKind(key)]?.faces&&(patch?.a||patch?.b)){const was=of(robot,C)[key]||{},f=faces(boardKind(key),patch.a||was.a,patch.b||was.b);cur.a=f.a;cur.b=f.b;}
    // The facing changed by hand on a board found tilted: the same tilt, with its sides named the new way.
    if(before&&cur.q&&patch.q===undefined&&(patch?.a||patch?.b)){const now=key==='imu'?{a:r.hubLogo,b:r.hubUsb}:{a:cur.a,b:cur.b};if(now.a!==before.a||now.b!==before.b){const q=refaced(cur.q,before.a,before.b,now.a,now.b);if(q)cur.q=q;}}
    if(key==='otos'){const odo=structuredClone(C.odometryOf(r));let touched=false;for(const k of ['x','y'])if(finite(cur[k])){odo.otos[k]=cur[k];delete cur[k];touched=true;}
      if(patch?.b){odo.otos.heading=otosHeading(faces('otos','up',patch.b).b);touched=true;}if(touched)r.odometry=C.odometry(odo);}
    // Turned, or changed for another kind, without being moved: it stays over the same spot and still rests on what it
    // was screwed to (its bottom stays, so a hub stood on its edge rises instead of sinking into the frame), and its chip goes round it.
    if(key!=='otos'&&(patch?.a||patch?.b||patch?.kind)&&!['x','y','z'].some(k=>patch[k]!==undefined)&&finite(cur.x)&&finite(cur.y)){const was=of(robot,C)[key],now=of({...r,sensorPlace:board?{...all,boards:{...all.boards,[key]:cur}}:{...all,[key]:cur}},C)[key],o0=chipOffset(was),o1=chipOffset(now);
      const tall=p=>{const K=specOf(p);return Math.abs(apply(matrix(p.a,p.b),K.size.map(v=>v*MM))[2]);},rise=(tall(now)-tall(was))/2;
      ['x','y','z'].forEach((k,i)=>{if(finite(cur[k]))cur[k]=round(cur[k]-o0[i]+o1[i]+(i===2?rise:0));});}
    if(board)all.boards={...all.boards,[key]:cur};else all[key]=cur;r.sensorPlace=sanitize(all);if(!Object.keys(r.sensorPlace).length)delete r.sensorPlace;return r;}
  // A part clicked on the CAD: its box (robot inches, {lo:[x,y,z], hi:[x,y,z]}) gives where the device is: the box's middle,
  // and for an IMU inside a box the chip's place in it turned the way the team says the box faces.
  function fromBox(box,kind,a,b){if(!box||!Array.isArray(box.lo)||!Array.isArray(box.hi))return null;const mid=[0,1,2].map(i=>(box.lo[i]+box.hi[i])/2);if(!mid.every(finite))return null;
    const K=KINDS[kind],chip=K?apply(matrix(...Object.values(faces(kind,a,b))),K.chip.map(v=>v*MM)):[0,0,0];return {x:round(mid[0]+chip[0]),y:round(mid[1]+chip[1]),z:round(mid[2]+chip[2])};}
  // How big the CAD box is against what the kind measures, so a click on a screw or the whole chassis is caught.
  function boxFits(box,kind){const K=KINDS[kind]||BOARD_SPEC[kind];if(!K||!box||K.sizeKnown===false)return true;const got=[0,1,2].map(i=>Math.abs(box.hi[i]-box.lo[i])).sort((p,q)=>q-p),want=K.size.map(v=>v*MM).sort((p,q)=>q-p);return got[0]<=want[0]*2.2&&got[0]>=want[0]*.35;}
  // The marker on the model: the device's case round its chip (origin: the case's middle; chip: where the IMU is), the way its a face looks (a lit dot, like a status LED, on that face) and
  // the way its b arrow points. Robot inches.
  function marker(p){const K=specOf(p),m=turnOf(p),half=K.size.map(v=>v*MM/2),chip=[p.x,p.y,finite(p.z)?p.z:2],off=apply(m,K.chip.map(v=>v*MM)),o=chip.map((v,i)=>v-off[i]);
    const up=apply(m,[0,0,1]),along=apply(m,[0,1,0]),led=o.map((v,i)=>v+up[i]*(half[2]+.15));
    return {origin:o,chip,face:up,arrow:along,led,size:apply(m,K.size.map(v=>v*MM)).map(Math.abs),arrowLength:Math.max(2,half[1]+1.2)};}
  // Every position is kept from the chassis centre (the robot frame the CAD and the model use); Setup shows it, and the
  // exports write it, from the point the robot turns about (DeckSimConfig.turnCentre). A chip's is two
  // offsets added: its device's middle from the chassis's middle, and the chip from its device's middle (KINDS chip,
  // turned the way the device faces). chipOffset: the second, robot inches. middle: the first, from a kept chip position.
  function chipOffset(p){const K=specOf(p);return apply(turnOf(p),K.chip.map(v=>v*MM));}
  // ---- a board's exact turn (q: robot from board, ui/sim-hub-mount.js's frames: the robot's X right, Y forward, Z up) ----
  const HM=()=>globalThis.DeckHubMount||require('./sim-hub-mount.js');
  // A quaternion as a turn (rows).
  const qMatrix=q=>[[1-2*(q.y*q.y+q.z*q.z),2*(q.x*q.y-q.w*q.z),2*(q.x*q.z+q.w*q.y)],[2*(q.x*q.y+q.w*q.z),1-2*(q.x*q.x+q.z*q.z),2*(q.y*q.z-q.w*q.x)],[2*(q.x*q.z-q.w*q.y),2*(q.y*q.z+q.w*q.x),1-2*(q.x*q.x+q.y*q.y)]];
  const mmul=(a,b)=>a.map(row=>[0,1,2].map(j=>row[0]*b[0][j]+row[1]*b[1][j]+row[2]*b[2][j])),tr=m=>[0,1,2].map(i=>[0,1,2].map(j=>m[j][i]));
  // The robot-from-device turn in this file's robot frame (x forward, y left, z up): the exact one when the CAD gave it, else the square facing.
  function turnOf(p){if(!p?.q)return matrix(p.a,p.b);const m=qMatrix(p.q);return [[m[1][0],m[1][1],m[1][2]],[-m[0][0],-m[0][1],-m[0][2]],[m[2][0],m[2][1],m[2][2]]];}
  // A hub's exact turn q brought to what gravity measured (flat: up through the hub, as ui/sim-hub-mount.js's upOf gives it):
  // turned the least way that puts its up along gravity's, so its heading about the vertical stays q's (gravity cannot see
  // that). Returns {logo, usb, off, quaternion}: the nearest square facing, the degrees from it and the turn.
  function toGravity(q,flat){const R=qMatrix(q),u=[R[2][0],R[2][1],R[2][2]],g=Math.hypot(...flat),v=flat.map(x=>x/g),k=cross(u,v),s=Math.hypot(...k),c=u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
    // The axis to turn about: across both ups; when they lie along one line, any axis across u (straight back on itself is a half turn about it).
    let n;if(s>1e-9)n=k.map(x=>x/s);else{const e=[0,1,2].reduce((a,i)=>Math.abs(u[i])<Math.abs(u[a])?i:a,0),w=cross(u,[0,1,2].map(i=>i===e?1:0)),m=Math.hypot(...w);n=w.map(x=>x/m);}
    // A: the turn taking u onto v in the hub's frame (Rodrigues); the robot from hub is then R·Aᵀ, so gravity's up is the robot's.
    const K=[[0,-n[2],n[1]],[n[2],0,-n[0]],[-n[1],n[0],0]],K2=mmul(K,K),A=[0,1,2].map(i=>[0,1,2].map(j=>(i===j?1:0)+s*K[i][j]+(1-c)*K2[i][j])),m=mmul(R,tr(A));
    const DIRV={right:[1,0,0],left:[-1,0,0],forward:[0,1,0],backward:[0,-1,0],up:[0,0,1],down:[0,0,-1]},ax=d=>Math.floor(['right','left','forward','backward','up','down'].indexOf(d)/2);
    const nearest=(v,not)=>Object.entries(DIRV).filter(([d])=>!not||ax(d)!==ax(not)).reduce((b,[d,w])=>{const x=v[0]*w[0]+v[1]*w[1]+v[2]*w[2];return x>b[1]?[d,x]:b;},['up',-Infinity])[0];
    const logo=nearest([m[0][2],m[1][2],m[2][2]]),usb=nearest([m[0][1],m[1][1],m[2][1]],logo),sq=HM().squareMatrix(logo,usb),t=m.reduce((a,r,i)=>a+r.reduce((b,x,j)=>b+x*sq[i][j],0),0);
    return {logo,usb,off:+(Math.acos(Math.max(-1,Math.min(1,(t-1)/2)))*180/Math.PI).toFixed(1),quaternion:unitQ(HM().quat(m))};}
  // The same tilt with the board's sides named another way: the board turned q, read as facing a/b, is read as facing a2/b2.
  // Its tilt from square stays in the robot (the bracket is where it is); only which side is the logo, which end the USB, changes.
  function refaced(q,a,b,a2,b2){const H=HM(),R=qMatrix(q),S0=H.squareMatrix(a,b),S1=H.squareMatrix(a2,b2),T=mmul(R,tr(S0));return unitQ(H.quat(mmul(T,S1)));}
  function middle(p){const o=chipOffset(p);return {x:finite(p.x)?round(p.x-o[0]):undefined,y:finite(p.y)?round(p.y-o[1]):undefined,z:finite(p.z)?round(p.z-o[2]):undefined};}
  // In words: "Logo up, USB ports forward".
  function words(p){const K=specOf(p),cap=s=>s[0].toUpperCase()+s.slice(1);return `${cap(K.a.word)} ${p.a}${K.b.hidden?'':`, ${K.b.word} ${p.b}`}`;}
  // The same on screen, in the view cube's names: "Logo toward Top, USB ports toward Front".
  function cubeWords(p){const K=specOf(p),cap=s=>s[0].toUpperCase()+s.slice(1);return `${cap(K.a.word)} toward ${cubeName(p.a)}${K.b.hidden?'':`, ${K.b.word} toward ${cubeName(p.b)}`}`;}
  // Where, in words: "3.25 in forward, 1.00 in left, 4.50 in up". centre: the point it is measured from (DeckSimConfig.turnCentre,
  // robot inches), else the chassis centre.
  function where(p,centre){if(!finite(p.x)||!finite(p.y))return 'Not placed yet';if(centre&&(centre.x||centre.y))p={...p,x:p.x-centre.x,y:p.y-centre.y};const f=(v,pos,neg)=>{const t=Math.abs(v).toFixed(2);return `${t} in ${v>=0||+t===0?pos:neg}`;};return `${f(p.x,'forward','back')}, ${f(p.y,'left','right')}${finite(p.z)?`, ${p.z.toFixed(2)} in up`:''}`;}
  // Which way the Pinpoint's heading counts: its IMU turns about its own Z, so a board label down counts a left turn as a right one.
  const pinpointYawSign=a=>a==='down'?-1:1;
  // What to tell the team about a pick: a mounting the maker does not support, an IMU the exports cannot read.
  function warnings(p){const out=[];if(p?.board)return out;if(p.kind==='pinpoint'&&p.a==='down')out.push('goBILDA says to mount the Pinpoint sticker side up. Upside down, its heading counts the wrong way: turn it over, or check the quarter turn in Calibrate.');
    if(KINDS[p.kind]?.sdkImu===false)out.push('The FTC SDK reads a navX2-Micro as a gyroscope, not as an IMU, so Torque’s exports and Calibrate cannot use it for heading. To use the Control Hub’s built-in IMU instead, open it in Setup → Configure and set Robot uses it as to The robot’s IMU (which way it faces). The navX sets which way is up on the board itself (OmniMount).');
    if(p.kind==='expansionHub')out.push('Expansion Hubs bought after December 2021 have no IMU. The robot’s Manage page says whether this one has one.');return out;}
  // Said beside it, not as a warning: where the chip is taken to be when its maker does not say.
  const chipNote=p=>!p?.board&&KINDS[p.kind]?.chipKnown===false?`${KINDS[p.kind].maker} does not publish where the IMU chip is, so Torque uses the board’s centre. That is close enough, because heading does not depend on it.`:'';
  // ---- Road Runner ----
  // The values Road Runner 1.0's quickstart takes, from a TeamCode export's hardware (DeckFtc.hardware): MecanumDrive.PARAMS'
  // logo and USB directions and inPerTick, and the localizer's Params. Road Runner's frame is x forward, y left, and its pod
  // positions are in ticks: parYTicks is the forward pod's inches left of centre times ticks an inch, perpXTicks the strafe
  // pod's inches forward. Its PinpointLocalizer passes parYTicks and perpXTicks (times mm a tick) to goBILDA's setOffsets,
  // so they are the Pinpoint's xOffset and yOffset in its pods' ticks. Its OTOSLocalizer takes SparkFun's offset as it is.
  // A Java class of constants only (no Road Runner import; the SDK's RevHubOrientationOnRobot and Quaternion for a tilted hub), so it compiles in any TeamCode.
  function roadRunner(h,{packageName='org.firstinspires.ftc.teamcode.drive',className='RoadRunnerParams'}={}){
    const n=v=>{const t=String(v&&Math.abs(v)<1?+(+v).toPrecision(7):+(+v).toFixed(6));return /[.eE]/.test(t)?t:t+'.0';},str=v=>JSON.stringify(String(v)),loc=h.localization,lines=[];
    const field=(type,name,value,note)=>lines.push(...(note?[`    /** ${note} */`]:[]),`    public static final ${type} ${name} = ${value};`);
    // Road Runner's MecanumDrive.PARAMS take only a square facing. A hub found tilted off square (exactMount) gets its exact
    // turn as IMU_ORIENTATION, with what to change in MecanumDrive, and the facings are said to be the nearest square ones.
    const exact=h.imuMount?.code,sq=exact?' This is only the nearest square facing: use IMU_ORIENTATION below.':'';
    field('String','LOGO_FACING_DIRECTION',str(h.hub.logo),'MecanumDrive.PARAMS.logoFacingDirection: RevHubOrientationOnRobot.LogoFacingDirection.'+h.hub.logo+'.'+sq);
    field('String','USB_FACING_DIRECTION',str(h.hub.usb),'MecanumDrive.PARAMS.usbFacingDirection: RevHubOrientationOnRobot.UsbFacingDirection.'+h.hub.usb+'.'+sq);
    if(exact)field('RevHubOrientationOnRobot','IMU_ORIENTATION',exact,`The hub as it is really mounted (${String(h.imuMount.note||'off square').replace(/\*\//g,'')}). Road Runner's MecanumDrive takes only square facings, so in its constructor replace new RevHubOrientationOnRobot(PARAMS.logoFacingDirection, PARAMS.usbFacingDirection) with RoadRunnerParams.IMU_ORIENTATION.`);
    field('String','IMU_NAME',str(h.imu),`The IMU's name in the robot configuration (${(h.imuPlace?.said||'Control Hub IMU').replace(/\*\//g,'')}).`);
    if(loc==='encoders')field('double','IN_PER_TICK',n(1/h.drive.ticksPerInch),'MecanumDrive.PARAMS.inPerTick, from the drive wheels: measure it with ForwardPushTest.');
    const pods=h.pods||[],fwd=pods.filter(p=>p.axis==='forward').sort((a,b)=>b.y-a.y),side=pods.find(p=>p.axis==='strafe'),tick=p=>p.ticksPerInch;
    if(pods.length){field('double','IN_PER_TICK',n(1/tick(fwd[0]||side)),'MecanumDrive.PARAMS.inPerTick, from the pod wheels (goBILDA 32 mm, 2000 counts a turn).');
      if(loc==='odometry'&&fwd[0]&&side){field('double','PAR_Y_TICKS',n(fwd[0].y*tick(fwd[0])),`TwoDeadWheelLocalizer.Params.parYTicks: "${fwd[0].name}" sits ${n(fwd[0].y)} in left of centre.`);
        field('double','PERP_X_TICKS',n(side.x*tick(side)),`TwoDeadWheelLocalizer.Params.perpXTicks: "${side.name}" sits ${n(side.x)} in forward of centre.`);}
      if(loc==='odometry3'&&fwd.length>1&&side){field('double','PAR0_Y_TICKS',n(fwd[0].y*tick(fwd[0])),`ThreeDeadWheelLocalizer.Params.par0YTicks: "${fwd[0].name}", ${n(fwd[0].y)} in left of centre.`);
        field('double','PAR1_Y_TICKS',n(fwd[1].y*tick(fwd[1])),`ThreeDeadWheelLocalizer.Params.par1YTicks: "${fwd[1].name}", ${n(fwd[1].y)} in left of centre.`);
        field('double','PERP_X_TICKS',n(side.x*tick(side)),`ThreeDeadWheelLocalizer.Params.perpXTicks: "${side.name}", ${n(side.x)} in forward of centre.`);}
      for(const p of pods)if(p.reversed)lines.push(`    // "${p.name}" counts backwards: reverse it in the localizer (par.setDirection(DcMotorSimple.Direction.REVERSE)).`);}
    if(loc==='fused'&&h.pinpointMount){const pp=h.pinpointMount,perIn=pp.ticksPerMm*25.4;
      field('double','PAR_Y_TICKS',n(pp.xOffset*perIn),`PinpointLocalizer.Params.parYTicks: the X (forward) pod, ${n(pp.xOffset)} in left of centre, in its ${n(pp.ticksPerMm)} ticks a mm.`);
      field('double','PERP_X_TICKS',n(pp.yOffset*perIn),`PinpointLocalizer.Params.perpXTicks: the Y (strafe) pod, ${n(pp.yOffset)} in forward of centre.`);
      field('double','IN_PER_TICK',n(1/perIn),'MecanumDrive.PARAMS.inPerTick for the Pinpoint\'s pods.');
      field('String','PINPOINT_NAME',str(h.pinpoint),null);
      if(pp.xReversed||pp.yReversed)lines.push(`    // The quickstart sets both pods FORWARD: set ${[pp.xReversed?'the X pod':'',pp.yReversed?'the Y pod':''].filter(Boolean).join(' and ')} to REVERSED in PinpointLocalizer.`);}
    if(loc==='optical'&&h.otosMount){const o=h.otosMount;
      field('double','OTOS_X',n(o.x),'OTOSLocalizer.Params.offset = new SparkFunOTOS.Pose2D(OTOS_X, OTOS_Y, Math.toRadians(OTOS_HEADING_DEGREES)): inches forward of centre.');
      field('double','OTOS_Y',n(o.y),'Inches left of centre.');field('double','OTOS_HEADING_DEGREES',n(o.heading),`Where its X arrow points, degrees counterclockwise from the front (its Y arrow points ${otosArrow(o.heading)}).`);
      field('double','LINEAR_SCALAR',n(o.linearScalar),null);field('double','ANGULAR_SCALAR',n(o.angularScalar),null);field('String','OTOS_NAME',str(h.otos),null);}
    const imports=h.imuMount?.code?'import com.qualcomm.hardware.rev.RevHubOrientationOnRobot;\nimport org.firstinspires.ftc.robotcore.external.navigation.Quaternion;\n\n':'';
    return `package ${packageName};\n\n${imports}/**\n * Road Runner 1.0 (road-runner-quickstart) values for this robot, from Torque's Setup: copy each into MecanumDrive.PARAMS\n * or the localizer's Params as its comment says. Road Runner's frame is x forward, y left; positions are in ticks.\n * Still run Road Runner's tuning OpModes on the real robot: these are where Setup says the parts are.\n */\npublic final class ${className} {\n    private ${className}() {}\n\n${lines.join('\n')}\n}\n`;}
  // ---- the two pickers, the Control Hub's own extended to every kind ----
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // key: the robot key (imu, pinpoint, otos). attr: the data attribute the page listens on, data-sense-face="key:a|b".
  // fixed: the board is bolted as the kit's CAD has it (the Starter Mecanum's Pinpoint), so which way it faces is said, not picked.
  function facesHtml(key,p,{fixed=false}={}){if(p?.board&&!specOf(p).faces)return '';if(fixed){const K=specOf(p);return `<p class="hint" data-sense-fixed="${esc(key)}">${esc(K.a.label)} ${esc(cubeName(p.a))}, as it is bolted on this kit.</p>`;}const K=specOf(p),sel=(which,label,list,now,other)=>{const id=`sense-face-${key}-${which}`;
      return `<div><label for="${id}">${esc(label)}</label><select id="${id}" data-sense-face="${key}:${which}"${list.length<2?' disabled':''}>${list.map(d=>`<option value="${d}"${d===now?' selected':''}${which==='b'&&axis(d)===axis(other)?' disabled':''}>${cubeName(d)}</option>`).join('')}</select></div>`;};
    return `<div class="start-xy sim-sense-faces">${sel('a',K.a.label,K.a.only||FACES,p.a)}${K.b.hidden?'':sel('b',K.b.label,K.b.only||FACES,p.b,p.a)}</div>`;}
  // A device is placed by its middle: forward and left from the point the robot turns about, and its height over the floor
  // (the CAD's 0). Typed, or set by a part found or clicked in the CAD (ui/sim-wiring.js puts those buttons above).
  // The boxes are its middle's; data-sense-pos="key:x|y|z" takes the middle and the page keeps the chip (the middle plus
  // chipOffset). The OTOS keeps its own offset, with its height over the tiles.
  // centre: the point the numbers are measured from (DeckSimConfig.turnCentre); the page adds it back to what is typed.
  function posHtml(key,p,{centre}={}){const own=key==='otos'?p:middle(p),c=centre||{x:0,y:0},at={...own,x:finite(own.x)?round(own.x-c.x):own.x,y:finite(own.y)?round(own.y-c.y):own.y},num=(n,label,min,max)=>`<label>${label}<input type="number" step="0.25" min="${min}" max="${max}" data-slider="off" data-sense-pos="${key}:${n}" value="${finite(at[n])?esc(two(at[n])):''}"></label>`;
    return `<div class="sim-chassis-pos">${num('x','Forward · in',-36,36)}${num('y','Left · in',-36,36)}${num('z','Height above the floor · in',0,36)}<small>${esc(p.from==='cad'&&p.part?`From the CAD: “${p.part}”`:p.from==='cad'?'From the CAD':'')}</small></div>`;}
  // What a number box shows: two decimals, as everywhere else in Torque (4.25, not 4.250 or 4.2496).
  const two=v=>+(+v).toFixed(2);
  // Said when a board was found tilted off square: how far, and that its exact turn is kept (exactMount).
  function tiltSaid(p){if(!p?.q||!(p.off>SQUARE_DEG))return '';const K=specOf(p),name=p.kind==='controlHub'?'the Control Hub':p.kind==='expansionHub'?'the Expansion Hub':`the ${K.short}`;
    return `Torque found ${name} tilted ${Math.round(p.off)}° from square in the CAD${K.role==='imu'?', and the robot’s code uses that exact angle':''}. The facings above are the nearest square ones, and picking others keeps the tilt.`;}
  // Said under the boxes when the IMU chip is not at the board's centre (a hub's sits towards its sensor ports): where the
  // chip is, a distance with its direction word (never a negative one). The boxes already say where the board's centre is.
  // Nothing for a board whose chip is taken at its centre, or whose maker does not say where it is.
  function chipSaid(p,centre){if(!finite(p.x)||!finite(p.y))return '';const K=specOf(p);if(K.chipKnown===false||K.chip.every(v=>!v))return '';const c=centre||{x:0,y:0,words:'the chassis centre'},m=middle(p),d=(v,pos,neg)=>{const t=Math.abs(v).toFixed(2);return `${t} in ${v<0&&+t!==0?neg:pos}`;};
    return `The IMU chip inside it is ${d(p.x-c.x,'forward','back')} and ${d(p.y-c.y,'left','right')} of ${c.words||'the chassis centre'}.`;}
  return {selectImu,BOARDS,BOARD_GROUPS,BOARD_OF,BOARD_SPEC,specOf,isBoard,boardKind,boardIds,boardTitle,imuBoard,boardKey,addBoard,renameBoards,removeBoard,pruneBoards,toGravity,podRolls,placePod,refaced,turnOf,SQUARE_DEG,POD_KEYS,podZ,placePodZ,exactMount,tiltSaid,unitQ,FACES,CUBE,cubeName,cubeWords,KINDS,IMU_KINDS,KEYS,kindOfTag,rolesOf,faces,matrix,sanitize,of,place,fromBox,boxFits,marker,words,where,otosHeading,otosArrow,pinpointYawSign,warnings,chipNote,chipOffset,middle,chipSaid,roadRunner,facesHtml,posHtml,esc};
});
