(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.DeckFieldCamera=value;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Calibrate → Field camera: a camera high over the field finds the field from four tags near its corners and tracks the
  // robot from a fifth tag on top of it. Its steps share one pane:
  //   Setup: Camera, Tag setup (are the tags printed, the print files, the tags' size and how they sit), Field setup (Find
  //     the field, then the team checks which tag Torque put on each corner: Yes, that's right, or No, fix it, which asks
  //     for red's left), Robot setup (where the robot's tag is: X left of the robot's centre, Y forward of it, as seen from
  //     behind the robot);
  //   Calibrate: Automatic calibration (locked until Field setup and Robot setup are done), Watch.
  // Every entry shows the two pictures: the field from above with the tags, the robot and the camera, and the camera's own
  // picture. On wider screens the pane stays to the left of both pictures; compact screens scroll in one column.
  //
  // No tag id is fixed to a role: Find the field takes the four outermost tags as the corners and the one inside them as the
  // robot's (DeckFieldSolve.calibrate, findRoles), and tells red from blue by the colours along the field's sides
  // (allianceSide) in the camera's colour picture. Only when that is unsure, or the team says it is wrong, does it ask the
  // team to press the tag at red's left. The simulated camera's picture is grey, so the page tints its red and blue sides
  // lightly (tintSim) before showing it, and the colour is read from what is shown.
  //
  // The geometry is ui/field-camera-solve.js (DeckFieldSolve), the tags ui/field-camera-tags.js (DeckFieldTags), the runs
  // ui/field-camera-track.js (DeckFieldTrack). Pictures are read in ui/field-camera-worker.js, one frame at a time, so the
  // page never waits on them; frames that arrive while one is being read are dropped.
  //
  // Automatic calibration's pane is drawn by window.DeckFieldAuto (ui/field-camera-auto.js) when it is loaded, looked up
  // each time the entry opens: DeckFieldAuto.create({box, field, mode: 'camera'}) is called once, box an element of its own that stays in
  // the pane while the entry shows. It may return {shown(on), refresh()}: shown(true) as the entry opens, shown(false) as
  // another entry opens or Calibrate is left. field is this page's tracking, read only:
  //   pose() -> the latest tracked robot pose {x, y, heading, t (seconds, performance.now()/1000), seen (read in the last
  //     0.6 s)} | null
  //   onPose(fn) -> unsubscribe(): fn(pose) for every frame the robot's tag is read in (only while Calibrate shows)
  //   fieldReady() -> Field setup done (the field found with this camera and its corners checked by the team)
  //   robotReady() -> Robot setup done (the robot's tag found and its place measured)
  //   layout() -> the DeckFieldSolve layout in use (corners, robot tag and its offset)
  //   fieldSize: 144 (inches)
  // Without DeckFieldAuto the pane says Automatic calibration is coming.
  //
  // Field frame: Simulate's (ui/sim-export.js): inches, origin at the field's bottom-left, +X right, +Y up, heading in
  // degrees counter-clockwise from +X. Nothing here talks to the robot.
  //
  //   o: {box, native (window.deck.fieldCamera, or null in a browser), store: {get() -> saved object|null, set(saved)},
  //       robot() -> {length, width, heightIn}, plan() -> {id, name, ticked, active, start: {x, y, heading}|null,
  //       samples: [{t, x, y, heading}]|null}, fieldArt() -> {url, pad}|null, toRun() (Simulate → Run & review),
  //       toAuto() (Export → Autonomous)}
  //   → {shown(on), refresh(), field (the object above), state()}
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const finite=Number.isFinite,S=()=>globalThis.DeckFieldSolve,TG=()=>globalThis.DeckFieldTags,TR=()=>globalThis.DeckFieldTrack;
  const FIELD=144,W=1280,H=720,ID_MAX=586,MM=1/25.4,CORNERS=['Bottom-left','Bottom-right','Top-right','Top-left'];
  // Where each corner is to the drivers: red's alliance is along the bottom, blue's along the top.
  const SEATS=['red’s left','red’s right','blue’s left','blue’s right'];
  // The simulated camera: high over the field, nearly straight down, or high off to one side, tilted, with a wider lens. f is
  // for a 1280 wide picture; a sharper one keeps the same view (f grows with the width).
  const SIM={middle:{position:[72,56,160],target:[72,66,0],f:640,k1:0},side:{position:[72,-16,180],target:[72,66,0],f:930,k1:-.1}};
  const QUALITY={good:{width:3840,height:2160,name:'Good (3840 × 2160)'},ordinary:{width:1920,height:1080,name:'Ordinary (1920 × 1080)'},poor:{width:1280,height:720,name:'Poor (1280 × 720)'}};
  // The simulated field's corner pieces: the made corner tags in this order from red's left, each turned in its piece, so
  // Find the field has to work out both.
  const SIM_ORDER=[2,0,3,1],SIM_TURNS=[1,3,0,2];
  const PI_RES={'3840x2160':{width:3840,height:2160,fps:10},'1920x1080':{width:1920,height:1080,fps:15},'1280x720':{width:1280,height:720,fps:30}};
  const MOVING_IN_S=2,TURNING_DEG_S=5,STILL_S=2,FIND_MS=2000,MAX_FPS=15;
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),num=(v,d)=>finite(Number(v))&&v!==''&&v!==null?Number(v):d;
  const wrap=a=>((a%360)+540)%360-180;
  const r1=v=>(Math.round(v*10)/10).toFixed(1),r0=v=>String(Math.round(v));
  const mmIn=mm=>`${String(Math.round(mm*10)/10)} mm (${(mm*MM).toFixed(2)} in)`;
  const listWords=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a.at(-1);
  const tagId=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isInteger(n)&&n>=0&&n<=ID_MAX?n:null;};

  // ---------------------------------------------------------------- what is saved (project.calibration.fieldCamera)
  // {source: {kind: 'sim'|'local'|'pi', deviceId, label, pi, placement: 'middle'|'side', quality: 'good'|'ordinary'|'poor',
  //   mirrored},
  //  setup: {printed: true|false|null (Tag setup's question), kind: 'two'|'one', fieldOk (Field setup: the team said each
  //   tag is on the corner shown), robotSet (Robot setup: the team measured where the robot's tag is)},
  //  tags: {sizeMm (the white border's outside), fit: 'walls'|'floor', corners: {ids: [bottom-left, bottom-right, top-right,
  //   top-left] | null, turns: [quarter turns ×4] | null, how: 'colour'|'press'|null (how red's left was told)},
  //   robot: {id (found; null until Find the field), dx (forward of the robot's centre, in), dy (left of it, in), yaw}},
  //  robotSize: {length, width, height} (older saves' typed size, used only where Setup has none),
  //  make: {robot: id, corners: [ids]} (the pieces the print files make),
  //  camera: {cam: {width, height, f, cx, cy, k1, k2, R, t, mirrored}, source, at, fieldErrIn, rmsPx, within} | null,
  //  cameraHeight, recording: {at, route, seconds, samples: [[[t, x, y, heading]…≤64]…]} | null}
  // Older saves (corner tags 30–33 laid 6 in from the walls, sizes in inches) start the tags again, and their camera with them.
  // Saves from before Tag setup count as printed once they have found the field; saves from before Field setup and Robot
  // setup that found the field count as checked, and as measured once the robot's tag was found.
  function settings(raw){
    const r=raw&&typeof raw==='object'?raw:{},src=r.source||{},old=Array.isArray(r.tags?.corners),tg=old?{}:r.tags||{},rb=tg.robot||{},cn=tg.corners||{};
    const four=(a,f)=>Array.isArray(a)&&a.length===4&&a.every(x=>f(x)!==null)?a.map(f):null;
    let ids=four(cn.ids,tagId);if(ids&&new Set(ids).size<4)ids=null;
    const turns=ids?four(cn.turns,x=>Number.isInteger(x)&&x>=0&&x<4?x:null):null,robotId=tagId(rb.id);
    if(ids?.includes(robotId))ids=null;
    const size=v=>{const n=Number(v);return finite(n)&&n>0?clamp(n,1,48):null;},rs=r.robotSize||{};
    const makeRobot=tagId(r.make?.robot)??0,makeIds=Array.isArray(r.make?.corners)?[...new Set(r.make.corners.map(tagId).filter(x=>x!==null&&x!==makeRobot))].slice(0,12):[];
    const su=r.setup||{},hadCamera=!old&&!!r.camera?.cam;
    const out={source:{kind:['sim','local','pi'].includes(src.kind)?src.kind:'sim',deviceId:typeof src.deviceId==='string'?src.deviceId.slice(0,200):'',label:typeof src.label==='string'?src.label.slice(0,120):'',pi:typeof src.pi==='string'?src.pi.slice(0,120):'',
        placement:src.placement==='side'?'side':'middle',quality:QUALITY[src.quality]?src.quality:'good',mirrored:src.mirrored===true},
      setup:{printed:typeof su.printed==='boolean'?su.printed:hadCamera?true:null,kind:su.kind==='one'?'one':'two',
        fieldOk:typeof su.fieldOk==='boolean'?su.fieldOk&&!!ids:hadCamera&&!!ids,robotSet:typeof su.robotSet==='boolean'?su.robotSet:hadCamera&&!!ids&&robotId!==null},
      tags:{sizeMm:clamp(num(tg.sizeMm,64),20,300),fit:tg.fit==='floor'?'floor':'walls',corners:{ids,turns:ids?turns:null,how:ids&&['colour','press'].includes(cn.how)?cn.how:null},robot:{id:robotId,dx:clamp(num(rb.dx,0),-30,30),dy:clamp(num(rb.dy,0),-30,30),yaw:wrap(num(rb.yaw,0))}},
      robotSize:{length:size(rs.length),width:size(rs.width),height:size(rs.height)},make:{robot:makeRobot,corners:makeIds.length>=4?makeIds:[1,2,3,4].map(i=>i===makeRobot?5:i)},
      camera:null,cameraHeight:finite(r.cameraHeight)&&r.cameraHeight>0?clamp(r.cameraHeight,1,600):null,recording:null};
    for(const [key,min,max] of [['height',.1,48],['sizeMm',20,300]])if(finite(rb[key])&&rb[key]>=min&&rb[key]<=max)out.tags.robot[key]=rb[key];
    if(Array.isArray(cn.survey)&&cn.survey.length===4&&cn.survey.every(p=>p&&['x','y','z','yaw'].every(k=>finite(p[k]))))out.tags.corners.survey=cn.survey.map(({x,y,z,yaw})=>({x,y,z,yaw}));
    if(rs.footprint&&['length','width'].every(k=>finite(rs.footprint[k])&&rs.footprint[k]>0&&rs.footprint[k]<=48))out.robotSize.footprint={length:rs.footprint.length,width:rs.footprint.width};
    const c=r.camera;if(!old&&c&&c.cam&&Array.isArray(c.cam.R)&&c.cam.R.length===3&&Array.isArray(c.cam.t)&&finite(c.cam.f))out.camera={cam:{...c.cam,mirrored:c.cam.mirrored===true},source:String(c.source||''),at:String(c.at||''),fieldErrIn:num(c.fieldErrIn,null),rmsPx:num(c.rmsPx,null),within:num(c.within,null)};
    if(r.cameraChoiceMade===true||out.source.kind!=='sim'||out.camera)out.cameraChoiceMade=true;
    if(typeof r.demoReference==='string')out.demoReference=r.demoReference.slice(0,200);
    else if(out.source.kind==='sim'&&out.camera&&out.setup.fieldOk&&out.setup.robotSet&&!r.cameraChoiceMade)out.demoReference='saved-demo';
    const rp=r.knownPose;const pose=p=>p&&[p.x,p.y,p.heading].every(finite)?{x:p.x,y:p.y,heading:p.heading}:null;
    if(rp&&pose(rp.known)&&pose(rp.observed))out.knownPose={source:String(rp.source||''),dependency:String(rp.dependency||''),at:String(rp.at||''),known:pose(rp.known),observed:pose(rp.observed)};
    const rec=r.recording;
    if(rec&&Array.isArray(rec.samples)){
      out.recording={at:String(rec.at||''),route:String(rec.route||''),seconds:num(rec.seconds,0),samples:rec.samples};
      if(typeof rec.id==='string')out.recording.id=rec.id.slice(0,100);
      const ref=rec.reference;
      if(ref&&typeof ref.dependency==='string')out.recording.reference={source:String(ref.source||''),dependency:ref.dependency,knownAt:String(ref.knownAt||''),routeVersion:String(ref.routeVersion||'')};
      const v=rec.video;
      if(v?.runId===out.recording.id&&typeof v?.name==='string'&&finite(v.bytes)&&finite(v.seconds)&&['local','pi'].includes(v.source))
        out.recording.video={runId:v.runId,name:v.name.slice(0,200),bytes:v.bytes,seconds:v.seconds,source:v.source,startedAt:String(v.startedAt||''),truncated:v.truncated===true};}
    return out;}
  // The robot's size: Setup's (project.robot), or an older save's typed size where Setup has none. missing: what Setup lacks.
  function robotSize(st,setup){
    const ok=v=>finite(v)&&v>0,s=setup||{},a=st.robotSize||{};
    const pick=(k,sk,d)=>ok(s[sk])?s[sk]:ok(a[k])?a[k]:d;
    return {length:pick('length','length',18),width:pick('width','width',18),height:pick('height','heightIn',12),missing:[['length','length'],['width','width'],['height','heightIn']].filter(([,sk])=>!ok(s[sk])).map(([k])=>k)};}
  const sourceKey=st=>st.source.kind==='sim'?`sim:${st.source.placement}:${st.source.quality}`:st.source.kind==='local'?'local:'+st.source.deviceId:'pi:'+st.source.pi;
  // The layout Find the field and Watch use: the corner pieces as Tag calibration sets them, the ids once Find the field has
  // found them, and the robot's tag at the robot's height (Setup's). fresh: every role unknown, to be found again.
  function layoutOf(st,robotHeight,fresh=false){
    const t=st.tags,h=finite(robotHeight)&&robotHeight>0?robotHeight:st.robotSize?.height||12;
    const ids=fresh?null:t.corners.ids,measured=t.corners.survey;
    return S().layout({fit:t.fit,tagMm:t.sizeMm,corners:measured?measured.map((p,i)=>({...p,id:ids?.[i]??null})):ids,turns:fresh?null:t.corners.turns,robot:{id:fresh?null:t.robot.id,size:(t.robot.sizeMm||t.sizeMm)*S().BLACK*MM,height:t.robot.height||h,dx:t.robot.dx,dy:t.robot.dy,yaw:t.robot.yaw}});}
  // The simulated field's truth: the made pieces (the robot's tag on the robot, the corner tags placed and turned their own
  // way), whatever Find the field has found.
  function simLayout(st,robotHeight){
    const L=layoutOf(st,robotHeight),base=st.make.corners.slice(0,4);
    return S().layout({fit:st.tags.fit,tagMm:st.tags.sizeMm,corners:SIM_ORDER.map(i=>base[i]),turns:SIM_TURNS,robot:{...L.robot,id:st.make.robot}});}
  // A tag's size in the picture: the side of a square with its area, in pixels.
  function tagPx(q){let a=0;for(let i=0;i<4;i++){const p=q[i],n=q[(i+1)&3];a+=p[0]*n[1]-n[0]*p[1];}return Math.sqrt(Math.abs(a)/2);}
  // Tags read but too small to read every time (need: the pixels across a tag needs in this picture, DeckFieldSolve.minPx),
  // smallest first: [{id, px}].
  function smallTags(dets,need){return (dets||[]).map(d=>({id:d.id,px:tagPx(d.corners)})).filter(t=>t.px<need).sort((a,b)=>a.px-b.px);}
  // The sentence for tags too small in the picture. list: [{id, px, robot?}] smallest first; tagMm: the size printed now.
  function sizeWords(list,tagMm,need){
    if(!list.length)return '';const n=S().sizeFor(list[0].px,tagMm,need),name=t=>t.robot?`The robot’s tag${t.id===null||t.id===undefined?'':` (tag ${t.id})`}`:`Tag ${t.id}`;
    const what=list.length===1?`${name(list[0])} is only ${r0(list[0].px)} pixels across in the picture`
      :`Tags ${listWords(list.map(t=>String(t.id??'on the robot')))} are only ${r0(list[0].px)===r0(list.at(-1).px)?`about ${r0(list[0].px)}`:`${r0(list[0].px)} to ${r0(list.at(-1).px)}`} pixels across in the picture`;
    return `${what}. Torque needs about ${need} to read ${list.length===1?'it':'them'} reliably. Hang the camera lower, use a higher resolution, or print bigger tags: at this camera’s resolution, tags of at least ${n} mm will read.`;}
  // With no tag read at all: a guess from the picture's size.
  function noTagWords(width,height){return `Torque cannot read any tags in this picture. If they are in view, they are too small: at ${width} × ${height}, with the whole field in the picture, tags need to be at least ${S().sizeForPicture(width,height)} mm. Hang the camera lower, use a higher resolution, or print bigger tags.`;}
  // After Find the field: the tags that will show too small anywhere, the robot's at its farthest from the camera.
  function sizesAfterFind(cam,lay){const need=S().minPx(cam.width,cam.height),s=S().tagSizes(cam,lay),out=s.corners.filter(c=>c.px<need).map(c=>({id:c.id,px:c.px}));
    if(s.robot<need)out.push({id:lay.robot.id,px:s.robot,robot:true});return out.sort((a,b)=>a.px-b.px);}
  // Which tag sits on which corner, as the drivers see it, and which is on the robot.
  const numberWords=ids=>`Tag ${ids[0]} is at red’s left, ${ids[1]} at red’s right, ${ids[2]} at blue’s left and ${ids[3]} at blue’s right.`;
  const robotWords=id=>id===null||id===undefined?'Torque has not found the robot’s tag yet.':`Tag ${id} is on the robot.`;
  // What the picture shows of the tags before Find the field: the four outermost round the field, the one inside on the robot.
  function rolesWords(dets){const n=(dets||[]).length;if(!n)return '';const r=S().findRoles(dets);
    if(!r.corners)return `Torque sees ${n===1?'one tag':`${n} tags`} (${listWords(dets.map(d=>d.id).sort((a,b)=>a-b).map(String))}). It needs four round the field and one on the robot.`;
    const round=`tags ${listWords(r.corners.slice().sort((a,b)=>a-b).map(String))} round the field`;
    if(r.robot!==null)return `Torque sees tag ${r.robot} on the robot and ${round}.`;
    if(!r.inside.length)return `Torque sees ${round} and no tag on the robot.`;
    return `Torque sees ${round} and tags ${listWords(r.inside.map(String))} inside it, so it cannot tell yet which is on the robot.`;}
  // How closely the robot is placed: the floor tags' fit, and half a pixel's worth of floor at the worst place on the field.
  function quality(cam,lay,fieldErrIn){
    let worst=0;for(const x of [12,72,132])for(const y of [12,72,132]){const p=S().precision(cam,lay,[x,y]);if(finite(p))worst=Math.max(worst,p);}
    const within=Math.max(.1,Math.hypot(finite(fieldErrIn)?fieldErrIn:0,.5*worst));
    return {within,text:`Torque places the robot to within about ${within<1?within.toFixed(1):r1(within)} in.`};}
  // Where the camera is, in a sentence.
  function cameraWords(cam){
    const d=S().describe(cam),[x,y,z]=d.position,inside=x>=0&&x<=FIELD&&y>=0&&y<=FIELD,out=Math.max(-x,x-FIELD,-y,y-FIELD,0);
    const where=inside?`over the field at (${r0(x)}, ${r0(y)}) in`:`${r0(out)} in outside the field`;
    const tilt=d.tiltDeg<4?'looking straight down':`tilted ${r0(d.tiltDeg)}° from straight down`;
    return `The camera is ${r0(z)} in above the floor, ${where}, ${tilt}, and sees ${r0(d.hfovDeg)}° across.`;}
  // A finished recording, kept small: about 5 samples a second, 600 at most, in rows of 64 (the saved project's limit).
  function decimate(samples,hz=5,max=600){const out=[];let next=-Infinity;for(const s of samples){if(s.t>=next){out.push(s);next=s.t+1/hz;}}
    if(out.length>max){const k=out.length/max;return Array.from({length:max},(_,i)=>out[Math.floor(i*k)]);}return out;}
  const round=(v,d)=>Math.round(v*10**d)/10**d;
  function pack(samples){const rows=samples.map(s=>[round(s.t,2),round(s.x,2),round(s.y,2),round(s.heading,1)]),out=[];for(let i=0;i<rows.length;i+=64)out.push(rows.slice(i,i+64));return out;}
  function unpack(chunks){return (Array.isArray(chunks)?chunks:[]).flat().filter(r=>Array.isArray(r)&&r.length===4&&r.every(finite)).map(([t,x,y,heading])=>({t,x,y,heading}));}
  // Where the simulated robot is at time u: still at the start for 2 s, the route's run, then still at the end for 3 s.
  function simPose(trace,start,u){
    const home=start&&[start.x,start.y,start.heading].every(finite)?start:{x:72,y:72,heading:90};
    if(!Array.isArray(trace)||trace.length<2)return {...home};
    const t0=trace[0].t,D=trace.at(-1).t-t0,cycle=2+D+3,w=((u%cycle)+cycle)%cycle;
    if(w<2)return pick(trace[0]);if(w>=2+D)return pick(trace.at(-1));
    const t=t0+w-2;let lo=0,hi=trace.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(trace[m].t<=t)lo=m;else hi=m;}
    const a=trace[lo],b=trace[hi],k=b.t>a.t?(t-a.t)/(b.t-a.t):0;
    return {x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k,heading:a.heading+wrap(b.heading-a.heading)*k};}
  const pick=s=>({x:s.x,y:s.y,heading:s.heading});
  // Recording: starts when the robot moves (keeping the half second before), stops once it has been still for 2 s or
  // gone from view for 2 s. Start and Stop take over until Stop is pressed.
  function recorder(){
    const r={on:false,manual:false,samples:[],recent:[],lastMove:-Infinity,lastSeen:-Infinity,speed:0};
    r.rates=()=>{const n=r.recent,last=n.at(-1);if(!last)return {speed:0,turn:0};const first=n.find(s=>s.t>=last.t-.4)||n[0],dt=last.t-first.t;
      return dt>.1?{speed:Math.hypot(last.x-first.x,last.y-first.y)/dt,turn:Math.abs(wrap(last.heading-first.heading))/dt}:{speed:0,turn:0};};
    // A sample: {t, x, y, heading}. Returns 'started', 'stopped' or ''.
    r.push=s=>{r.recent.push(s);while(r.recent.length&&r.recent[0].t<s.t-1)r.recent.shift();r.lastSeen=s.t;const {speed,turn}=r.rates();r.speed=speed;
      const moving=speed>MOVING_IN_S||turn>TURNING_DEG_S;if(moving)r.lastMove=s.t;
      if(!r.on){if(!moving)return '';r.on=true;r.manual=false;r.samples=r.recent.filter(q=>q.t>=s.t-.5);return 'started';}
      r.samples.push(s);if(r.samples.length>20000)r.samples.shift();
      if(!r.manual&&s.t-r.lastMove>=STILL_S){r.on=false;return 'stopped';}return '';};
    // No robot in this frame.
    r.miss=t=>{if(r.on&&!r.manual&&t-r.lastSeen>=STILL_S){r.on=false;return 'stopped';}return '';};
    r.start=t=>{r.on=true;r.manual=true;r.samples=r.recent.slice(-1);r.lastMove=t;};
    r.stop=()=>{const was=r.on;r.on=false;r.manual=false;return was;};
    // The finished run, from a little before it moved to a little after it stopped.
    r.take=()=>{const end=r.manual?Infinity:r.lastMove+.3;return r.samples.filter(s=>s.t<=end);};
    return r;}

  // Fit both pictures in the viewport to the right of the controls, or let the whole stage scroll in one column.
  function fit(W,H,{gap=16,rowGap=12,aspect=16/9}={}){
    if(W<680||H<260)return {mode:'single'};
    const controls=clamp(Math.round(W*.32),300,480),room=W-controls-gap;
    const rowSide=Math.floor(Math.min(H,(room-gap)/(1+aspect)));
    const stackSide=Math.floor(Math.min(room,(H-rowGap)/(1+1/aspect)));
    const rowWidth=Math.floor(rowSide*aspect),stackHeight=Math.floor(stackSide/aspect);
    const row={mode:'row',field:rowSide,camW:rowWidth,camH:rowSide,paneW:W-rowSide-rowWidth-2*gap};
    const stack={mode:'stack',field:stackSide,camW:stackSide,camH:stackHeight,paneW:W-stackSide-gap};
    const score=f=>Math.min(f.field,f.camW,f.camH)<144?0:f.field*Math.sqrt(f.camW*f.camH);
    const best=score(row)>score(stack)?row:stack;
    return score(best)?best:{mode:'single'};
  }

  // The simulated camera's walls and corner arms, as flat shapes for DeckFieldTags.synth: each wall's top and its face to the
  // field, and each piece's two arms (its tag the reader draws itself).
  function simShapes(lay){
    const F=FIELD,T=S().WALL_T,h=S().WALL_H,top=72,face=96,arm=214,out=[];
    const quad=(pts,shade)=>out.push({points:pts,shade});
    quad([[-T,-T,h],[F+T,-T,h],[F+T,0,h],[-T,0,h]],top);quad([[-T,F,h],[F+T,F,h],[F+T,F+T,h],[-T,F+T,h]],top);
    quad([[-T,0,h],[0,0,h],[0,F,h],[-T,F,h]],top);quad([[F,0,h],[F+T,0,h],[F+T,F,h],[F,F,h]],top);
    quad([[0,0,0],[F,0,0],[F,0,h],[0,0,h]],face);quad([[0,F,0],[F,F,0],[F,F,h],[0,F,h]],face);
    quad([[0,0,0],[0,F,0],[0,F,h],[0,0,h]],face);quad([[F,0,0],[F,F,0],[F,F,h],[F,0,h]],face);
    for(let i=0;i<4;i++){const p=S().cornerPiece(lay.field,lay.fit,lay.tagMm,i);for(const a of [p.armA,p.armB])quad(a.map(([x,y])=>[x,y,p.z]),arm);}
    return out;}

  // The simulated picture's alliance colours: the strip along the red side (the bottom) a light red and the blue side's (the
  // top) a light blue, over the grey the reader drew, so Find the field can tell them apart as it would on a real field with
  // its tape and game parts. Colours of the simulated world, not of the page, so fixed.
  function tintSim(ctx,cam){
    const strip=(y0,y1)=>{const pts=[];for(let i=0;i<=24;i++)pts.push([FIELD*i/24,y0]);for(let i=24;i>=0;i--)pts.push([FIELD*i/24,y1]);return pts.map(([x,y])=>S().project(cam,[x,y,0]));};
    ctx.save();ctx.globalCompositeOperation='multiply';
    for(const [y0,y1,fill] of [[0,14,'rgb(255,186,180)'],[FIELD-14,FIELD,'rgb(182,204,255)']]){const q=strip(y0,y1);if(q.some(p=>!p))continue;
      ctx.beginPath();q.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();ctx.fillStyle=fill;ctx.fill();}
    ctx.restore();}

  // ---------------------------------------------------------------- the page
  function tuningNav(id,label,automatic,manual,hidden=false){
    const group=(kind,title,buttons)=>`<div role="group" data-cal-kind="${kind}" aria-labelledby="${id}-${kind}"><p class="flow-label" id="${id}-${kind}">${title}</p><div class="segmented">${buttons}</div></div>`;
    return `<nav id="${id}" class="cal-tuning-nav" aria-label="${label}"${hidden?' hidden':''}>${group('automatic','Automatic tuning',automatic)}${manual?group('manual','Manual tuning',manual):''}</nav>`;
  }
  function create(o){
    const box=o.box;let target=o.store.key?.(),st=settings(o.store.get()),view='camera',shown=false;
    let worker=null,busy=false,seq=0,ignoreThrough=0,sent=0,timer=0,lastDets=[],lastAt=0,size={w:0,h:0},fpsTimes=[],note='',firstAt=0,readAt=0;
    let stream=null,video=null,videoAt=-1,devices=[],camErr='',camStarting=false,piState={on:false,busy:false,said:'',error:'',width:0,height:0},piOff=null;
    let finding=null,found=null,asking=null,simClock=0,simLast=0,track={pose:null,seenAt:0,trail:[]},rec=recorder(),compare=null,recSaid='',makeSaid='',piSaid='';
    let referenceRun=null,referenceSaid='',referenceFrames={key:'',samples:[]};
    const reference=()=>globalThis.DeckFieldCalibrationReference;
    const referenceKey=()=>o.referenceKey?.(st);
    // Tag calibration's constants open for changing (they open by themselves when a save already changed them), and the
    // example picture's facts (ui/assets/calibrate/robot-tag-top.json), once read.
    let unlocked=false,tagPic=null,tagPicOk=null;
    // The frames the last Find the field used, so red's left can be chosen by hand afterwards without measuring again.
    let lastFind=null;
    // Automatic calibration (DeckFieldAuto): who listens for poses, its own element in the pane, and what it returned.
    let lineMode=false,linePose=null,guideDone=null;
    let mediaEpoch=0,mediaCapture=null,watchTake=null,watchOffer=null,watchOptIn=false,videoSaid='',videoSaving=false;
    const poseFns=new Set();let autoBox=null,autoInst=null,autoShown=false;
    // A mirrored camera: frames with no tags try the picture turned back, and whichever reads tags is kept.
    let flipTry=false,blank=0;const flips=new Map();
    const dims=()=>robotSize(st,o.robot?.());
    const lay=()=>layoutOf(st,dims().height);
    const known=()=>!!st.tags.corners.ids;
    const rid=()=>st.tags.robot.id;
    const cameraNow=()=>st.camera&&st.camera.source===sourceKey(st)?Object.assign({...st.camera.cam},S().describe(st.camera.cam)):null;
    const save=()=>{if(target===o.store.key?.())o.store.set(JSON.parse(JSON.stringify(st)));};
    // Field setup and Robot setup done, which Automatic calibration waits for.
    const fieldReady=()=>!!cameraNow()&&known()&&st.setup.fieldOk===true;
    const robotReady=()=>rid()!==null&&st.setup.robotSet===true;
    const cameraConnected=()=>st.cameraChoiceMade===true&&(st.source.kind==='sim'||(st.source.kind==='pi'?piState.on:!!stream&&!camErr));
    const posed=()=>track.pose?{...track.pose,t:track.seenAt,seen:time()-track.seenAt<.6}:null;
    const time=()=>performance.now()/1000;

    // Both pictures stay mounted as the student moves through setup.
    const standalonePages={camera:'Camera setup',field:'Field and tag',robot:'Robot',watch:'Watch',auto:'Camera-assisted tuning'};
    const sectionButtons=keys=>keys.map(id=>`<button type="button" data-fc-fallback="${id}">${standalonePages[id]}</button>`).join('');
    box.innerHTML=`${tuningNav('cal-field-camera-nav','Field sections',sectionButtons(['auto']),sectionButtons(['camera','field','robot','watch']))}
      <div class="fc" data-fc-stage><section class="cal-card fc-pane" data-fc-pane></section>
      <figure class="fc-view fc-field" data-fc-field><svg class="fc-top" viewBox="0 0 144 144" role="img" aria-label="The field from above"></svg></figure>
      <figure class="fc-view fc-cam" data-fc-cam><canvas class="fc-pic" width="${W}" height="${H}" hidden></canvas><video class="fc-pic" muted playsinline hidden></video><svg class="fc-over" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"></svg>
        <p class="fc-nopic hint" data-fc-nopic>The camera’s picture shows here once it starts.</p><figcaption class="fc-fps" data-fc-fps></figcaption></figure></div>`;
    const $=s=>box.querySelector(s),rail=$('#cal-field-camera-nav'),pane=$('[data-fc-pane]'),stage=$('[data-fc-stage]'),top=$('.fc-top'),canvas=$('canvas.fc-pic'),over=$('.fc-over');video=$('video.fc-pic');
    const ctx=canvas.getContext('2d',{willReadFrequently:false});

    // Refit from the visible scroll viewport, independently of the pane's content or current scroll position.
    const viewport=stage.closest('#cal-field-content')||box;
    let laid='';
    function relayout(){
      const width=stage.clientWidth;
      if(!width)return;
      const start=stage.getBoundingClientRect().top-viewport.getBoundingClientRect().top+viewport.scrollTop;
      const style=getComputedStyle(stage),aspect=size.w&&size.h?size.w/size.h:16/9;
      const held=getComputedStyle(viewport).overflowY==='auto';
      // An unbounded viewport follows the page. Its height includes the pictures themselves.
      const height=held?Math.floor(viewport.clientHeight-start):0;
      const f=fit(width,height,{gap:parseFloat(style.columnGap)||16,rowGap:parseFloat(style.rowGap)||12,aspect});
      const key=JSON.stringify(f)+aspect+(f.mode==='single'?'':height);
      if(key===laid)return;
      laid=key;stage.dataset.fcLayout=f.mode;
      const el=stage.style;
      el.setProperty('--fc-aspect',String(aspect));
      for(const [name,value] of [['--fc-s',f.field],['--fc-cw',f.camW],['--fc-ch',f.camH],['--fc-height',f.mode==='single'?undefined:height]]){
        if(value===undefined)el.removeProperty(name);else el.setProperty(name,`${value}px`);
      }
    }
    if(typeof ResizeObserver==='function'){
      const observer=new ResizeObserver(()=>relayout());
      for(const el of new Set([viewport,stage,rail]))if(el)observer.observe(el);
    }

    // ---- the field from above
    function drawField(){
      const cam=asking?null:cameraNow(),L=lay(),rb=dims(),art=o.fieldArt?.(),ids=asking?asking.corners.ids:L.corners.map(c=>c.id);
      // The field with its walls and the corner pieces' numbers, nothing more, so it fills its place; a camera off the field
      // is drawn at the edge, where it is.
      const E=9;top.setAttribute('viewBox',`${-E} ${-E} ${FIELD+2*E} ${FIELD+2*E}`);
      const Y=y=>FIELD-y,P=p=>`${p[0].toFixed(2)},${Y(p[1]).toFixed(2)}`,T=S().WALL_T;
      const tiles=art?`<image href="${esc(art.url)}" x="${-art.pad}" y="${-art.pad}" width="${FIELD+2*art.pad}" height="${FIELD+2*art.pad}" preserveAspectRatio="none"/>`
        :Array.from({length:36},(_,i)=>`<rect class="fc-tile" x="${(i%6)*24}" y="${Math.floor(i/6)*24}" width="24" height="24"/>`).join('');
      const walls=`<rect class="fc-wall" x="0" y="0" width="${FIELD}" height="${FIELD}"/><rect class="fc-wall" x="${-T}" y="${-T}" width="${FIELD+2*T}" height="${FIELD+2*T}"/>`;
      // Each corner piece over its corner, the tag's black square in it, and the tag's number out past the corner.
      const corner=i=>{const p=S().cornerPiece(L.field,L.fit,L.tagMm,i),id=ids[i],out=L.fit==='floor'?-1:1,d=[[-1,-1],[1,-1],[1,1],[-1,1]][i],C=[[0,0],[FIELD,0],[FIELD,FIELD],[0,FIELD]][i];
        const lx=C[0]+d[0]*(out>0?6.5:-8),ly=C[1]+d[1]*(out>0?6.5:-8);
        return `<g class="fc-piece${asking?' pick':''}"${id!==null?` data-fc-tag="${id}"${asking?` role="button" tabindex="0" aria-label="Tag ${id}"`:''}`:''}><polygon class="fc-arms" points="${p.outline.map(P).join(' ')}"/><polygon class="fc-mark" points="${p.black.map(P).join(' ')}"/><text x="${lx.toFixed(2)}" y="${(Y(ly)+1.8).toFixed(2)}">${id===null?'?':id}</text></g>`;};
      // On Field setup, once the corners are numbered: each corner's place as the drivers see it, inside the field by it, in
      // its alliance's colour, so the team can check it against the real field.
      const seats=view==='field'&&!asking&&known()?[0,1,2,3].map(i=>{const right=i===1||i===2,blue=i>=2;
        return `<text class="fc-seat ${blue?'blue':'red'}" x="${right?FIELD-8:8}" y="${blue?11:FIELD-7}" text-anchor="${right?'end':'start'}">${esc(SEATS[i][0].toUpperCase()+SEATS[i].slice(1))}</text>`;}).join(''):'';
      let camera='';
      if(cam){const fp=cam.footprint.every(Boolean)?`<polygon class="fc-foot" points="${cam.footprint.map(p=>P([clamp(p[0],-400,544),clamp(p[1],-400,544)])).join(' ')}"/>`:'';
        const cx=clamp(cam.position[0],-E+3.5,FIELD+E-3.5),cy=clamp(cam.position[1],-E+3.5,FIELD+E-3.5),aim=cam.aim,low=cy<12;
        camera=`${fp}<g class="fc-camera">${aim?`<line x1="${cx}" y1="${Y(cy)}" x2="${aim[0]}" y2="${Y(aim[1])}"/>`:''}<circle cx="${cx}" cy="${Y(cy)}" r="3.2"/><text x="${clamp(cx,12,FIELD-12)}" y="${Y(cy)+(low?-5:8)}">Camera</text></g>`;}
      const len=rb.length,wid=rb.width,t=L.robot;
      const robot=`<g class="fc-robot" data-fc-robot hidden><rect x="${-len/2}" y="${-wid/2}" width="${len}" height="${wid}" rx="1.5"/><path class="fc-front" d="M${len/2-4} -3 L${len/2-.8} 0 L${len/2-4} 3"/>
        <g transform="translate(${t.dx} ${-t.dy}) rotate(${-t.yaw})" class="fc-tag"${t.id===null?'':` data-fc-tag="${t.id}"`}><rect x="${-t.size/2}" y="${-t.size/2}" width="${t.size}" height="${t.size}"/><path class="fc-tagup" d="M0 ${t.size/2} V${-t.size/2-1.2}"/></g></g>`;
      top.innerHTML=`<g class="fc-ground">${tiles}${walls}</g>${camera}${[0,1,2,3].map(corner).join('')}${seats}
        <polyline class="fc-plan" data-fc-plan points=""/><polyline class="fc-trail" data-fc-trail points=""/>${robot}`;
      paintSeen();paintTrack();paintCompare();}
    function paintSeen(){const now=time(),seen=new Set(now-lastAt<.6?lastDets.map(d=>d.id):[]);for(const g of top.querySelectorAll('[data-fc-tag]'))g.classList.toggle('seen',seen.has(Number(g.dataset.fcTag)));}
    // The robot where the camera sees it; on Robot setup, with nothing tracked, standing in the middle so its tag's place shows.
    function paintTrack(){const g=top.querySelector('[data-fc-robot]'),preview=!track.pose&&view==='robot',p=track.pose||(preview?{x:72,y:72,heading:90}:null);if(!g)return;g.toggleAttribute('hidden',!p);
      if(p){g.setAttribute('transform',`translate(${p.x.toFixed(2)} ${(FIELD-p.y).toFixed(2)}) rotate(${(-p.heading).toFixed(1)})`);g.classList.toggle('lost',!preview&&time()-track.seenAt>.6);g.classList.toggle('preview',preview);}
      const tr=top.querySelector('[data-fc-trail]');if(tr)tr.setAttribute('points',(compare?compare.actual:track.trail).map(s=>`${s.x.toFixed(1)},${(FIELD-s.y).toFixed(1)}`).join(' '));}
    function paintCompare(){const pl=top.querySelector('[data-fc-plan]');if(pl)pl.setAttribute('points',compare?compare.planned.map(s=>`${s.x.toFixed(1)},${(FIELD-s.y).toFixed(1)}`).join(' '):'');}

    // ---- the camera's picture
    function paintPicture(res){
      const w=res.width,h=res.height;if(size.w!==w||size.h!==h){const was=size.w&&size.h?size.w/size.h:16/9;size={w,h};over.setAttribute('viewBox',`0 0 ${w} ${h}`);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}if(Math.abs(was-w/h)>.01)relayout();}
      const k=w/1280;
      over.classList.toggle('picking',!!asking);
      over.innerHTML=res.dets.map(d=>{const pick=asking&&asking.corners.ids.includes(d.id);
        return `<g class="fc-out${pick?' pick':''}"${pick?` data-fc-pick="${d.id}"`:''}><polygon points="${d.corners.map(p=>p.map(v=>v.toFixed(1)).join(',')).join(' ')}"/><text x="${d.center[0].toFixed(1)}" y="${(d.center[1]+Math.max(14*k,tagPx(d.corners)*.75+10*k)).toFixed(1)}" font-size="${(22*k).toFixed(1)}" stroke-width="${(4*k).toFixed(1)}">${d.id}</text></g>`;}).join('');}
    function paintFps(){const now=performance.now();fpsTimes=fpsTimes.filter(t=>t>now-1000);const f=$('[data-fc-fps]');const live=size.w>0&&size.h>0&&now-lastAt*1000<1500;
      const text=live?`${size.w} × ${size.h}, ${fpsTimes.length} frames a second`:'';if(f&&f.textContent!==text)f.textContent=text;
      const say=$('[data-fc-camsay]');if(say){const t=cameraSays();if(say.textContent!==t)say.textContent=t;}
      const big=pane.querySelector('[data-fc-sizesay]');if(big){const t=sizeSays();if(big.textContent!==t)big.textContent=t;big.hidden=!t;}
      const ro=pane.querySelector('[data-fc-roles]');if(ro){const t=!known()&&now-lastAt*1000<1500?rolesWords(lastDets):'';if(ro.textContent!==t)ro.textContent=t;ro.hidden=!t;}
      const mir=pane.querySelector('[data-fc-mirrorsay]');if(mir){const t=st.source.kind!=='sim'&&st.source.mirrored?'The camera’s picture is mirrored, as a mirror shows it, so Torque turns it back before reading the tags.':'';if(mir.textContent!==t)mir.textContent=t;mir.hidden=!t;}}
    // What the camera sees of the tags: with the roles found, which are missing; before that, which look to be where.
    function cameraSays(){const now=time();if(now-lastAt>1.5)return '';const L=lay(),r=rid(),seen=new Set(lastDets.map(d=>d.id));
      if(known()){const want=[...L.corners.map(c=>c.id),...(r===null?[]:[r])],missing=want.filter(id=>!seen.has(id));
        const all=missing.length?`Torque sees ${want.length-missing.length} of the ${want.length} tags. Not in view: ${listWords(missing.map(String))}.`:`Torque sees all ${want.length} tags.`;
        return r===null?`${all} It has not found the robot’s tag yet.`:all;}
      const roles=S().findRoles(lastDets);
      if(lastDets.length===5&&roles.robot!==null)return `Torque sees all 5 tags. ${rolesWords(lastDets)}`;
      const gone=missingWords(seen);return rolesWords(lastDets)+(gone?' '+gone:'')||'Torque does not see any tags.';}
    // The made tags not in view, in a sentence ('' when none is missing).
    function missingWords(seen){const made=[st.make.robot,...st.make.corners.slice(0,4)],gone=made.filter(id=>!seen.has(id));
      if(!gone.length||seen.size>=5)return '';
      return `Torque cannot see tag${gone.length>1?'s':''} ${listWords(gone.map(String))}. Check that ${gone.length>1?'they are':'it is'} in the picture. A tag that stays unread may be misprinted: print it again from Tag setup.`;}
    // Tags too small, as soon as the picture shows them; with none read for 3 s of a live picture, a guess from its size.
    function sizeSays(){const now=time();if(now-lastAt>1.5)return '';const need=S().minPx(size.w,size.h),small=smallTags(lastDets,need).map(t=>({...t,robot:t.id===rid()}));
      if(small.length)return sizeWords(small,st.tags.sizeMm,need);
      if(!lastDets.length&&firstAt&&now-firstAt>3&&now-readAt>3)return noTagWords(size.w,size.h);return '';}

    // ---- frames
    function ensureWorker(){if(worker)return worker;try{worker=new Worker('field-camera-worker.js');worker.onmessage=e=>result(e.data);worker.onerror=()=>{busy=false;};}catch{worker=null;}return worker;}
    // Which ids the reader returns: all of them until every role is found, since any tag might be a corner's or the robot's.
    const ids=()=>{if(!known()||rid()===null)return null;const L=lay();return [...L.corners.map(c=>c.id),L.robot.id];};
    // One frame at a time: the next is asked for when the last one's tags are back, at most MAX_FPS a second. A Pi pushes its
    // own frames, so for it this only keeps the frame rate and the robot's mark up to date.
    function loop(){timer=0;if(!active()||!st.cameraChoiceMade)return;paintFps();if(track.pose)paintTrack();const now=performance.now(),k=st.source.kind;
      if(k==='pi'||busy){timer=setTimeout(loop,250);return;}const wait=1000/MAX_FPS-(now-sent);if(wait>1){timer=setTimeout(loop,wait);return;}
      if(k==='sim')simFrame(now);else if(k==='local')localFrame(now);timer=setTimeout(loop,busy?250:30);}
    function simCamera(){const p=SIM[st.source.placement],q=QUALITY[st.source.quality];return S().lookAt({position:p.position,target:p.target,f:p.f*q.width/1280,width:q.width,height:q.height,k1:p.k1});}
    function simFrame(now){if(!ensureWorker())return;const dt=simLast?Math.min(.2,(now-simLast)/1000):0;simLast=now;if(!finding)simClock+=dt;
      const plan=o.plan?.()||{},pose=simPose(plan.samples,plan.start,simClock),L=simLayout(st,dims().height),cam=simCamera();
      const tags=[...L.corners.map(c=>({id:c.id,corners:S().tagCorners(c)})),{id:L.robot.id,corners:S().tagCorners(S().tagFromRobot(pose,L.robot))}];
      busy=true;sent=now;flips.set(seq+1,false);worker.postMessage({seq:++seq,kind:'sim',camera:{...cam},tags,shapes:simShapes(L),seed:1+seq%97,ids:ids(),truth:pose,at:time()});}
    // The picture turned back, for a mirrored camera.
    function unmirror(bmp){if(typeof OffscreenCanvas!=='function')return bmp;const c=new OffscreenCanvas(bmp.width,bmp.height),x=c.getContext('2d');x.setTransform(-1,0,0,1,bmp.width,0);x.drawImage(bmp,0,0);bmp.close?.();return c.transferToImageBitmap();}
    const flipNow=()=>st.source.mirrored!==flipTry;
    function post(bmp,at){const flip=flipNow();if(flip)bmp=unmirror(bmp);flips.set(seq+1,flip);worker.postMessage({seq:++seq,kind:'bitmap',bitmap:bmp,ids:ids(),at},[bmp]);}
    async function localFrame(now){
      if(!video||!stream||video.readyState<2||video.currentTime===videoAt||!ensureWorker())return;
      videoAt=video.currentTime;busy=true;sent=now;const at=time(),from=stream;
      try{const bmp=await createImageBitmap(video);if(!active()||stream!==from){bmp.close();busy=false;return;}post(bmp,at);}catch{busy=false;}}
    // Whether this frame was read turned back, and what that says about the camera.
    function mirrorCheck(r){const flip=flips.get(r.seq);flips.delete(r.seq);if(flips.size>50)flips.clear();if(st.source.kind==='sim'||flip===undefined)return;
      if(r.dets.length){blank=0;flipTry=false;if(flip!==st.source.mirrored){st.source.mirrored=flip;save();render();}}
      else if(++blank>=8){blank=0;flipTry=!flipTry;}}
    function result(r){busy=false;if(active()&&st.source.kind!=='pi'){clearTimeout(timer);timer=setTimeout(loop,Math.max(0,1000/MAX_FPS-(performance.now()-sent)));}if(r.error||!shown||r.seq<=ignoreThrough){r.bitmap?.close?.();return;}const at=finite(r.at)?r.at:time();
      if(r.bitmap){if(canvas.width!==r.bitmap.width||canvas.height!==r.bitmap.height){canvas.width=r.bitmap.width;canvas.height=r.bitmap.height;}ctx.drawImage(r.bitmap,0,0);r.bitmap.close?.();
        if(st.source.kind==='sim'){const c=simCamera();if(c.width===canvas.width)tintSim(ctx,c);}canvas.hidden=false;$('[data-fc-nopic]').hidden=true;}
      mirrorCheck(r);
      if(!firstAt)firstAt=at;if(r.dets.length)readAt=at;
      lastDets=r.dets;lastAt=at;fpsTimes.push(performance.now());paintPicture(r);paintSeen();
      if(finding){finding.frames.push(r.dets);finding.size={width:r.width,height:r.height};if(performance.now()>=finding.until&&finding.frames.length>=5)finishFind();}
      linePose=null;
      const cam=cameraNow();if(!cam||asking)return;
      if(cam.width!==r.width||cam.height!==r.height){if(note!=='size'){note='size';renderSoon();}return;}if(note){note='';renderSoon();}
      if(rid()===null&&adopt(r.dets,cam))renderSoon();
      const L=lay(),d=rid()===null?null:r.dets.find(x=>x.id===L.robot.id);
      if(!d){if(rec.miss(at)==='stopped')recorded();return;}
      const p=S().robotPose(d,cam,L);if(!p)return;const pose={x:p.x,y:p.y,heading:wrap(p.heading)};
      track.pose=pose;track.seenAt=at;track.trail.push({t:at,...pose});while(track.trail.length>600)track.trail.shift();
      const key=(view==='watch'||view==='reference'||lineMode)&&st.source.kind!=='sim'?referenceKey():null;
      const trusted=key&&p.errPx<=3&&reference()?.aligned(S(),cam,L,r.dets);
      if(key!==referenceFrames.key)referenceFrames={key,samples:[]};
      if(trusted){
        if(lineMode&&reference()?.registered(st,key))linePose={...pose,t:at,seen:true};
        referenceFrames.samples=referenceFrames.samples.filter(p=>at-p.t<1);
        referenceFrames.samples.push({t:at,...pose});}
      stage.dataset.pose=JSON.stringify({x:+pose.x.toFixed(3),y:+pose.y.toFixed(3),heading:+pose.heading.toFixed(2),truth:r.truth||null});
      if(poseFns.size){const out=posed();for(const fn of [...poseFns])try{fn({...out});}catch{}}
      const ev=rec.push({t:at,...pose,...(trusted?{referenceKey:key}:{})});if(ev==='started'){compare=null;recSaid='';paintCompare();renderSoon();}if(ev==='stopped')recorded();
      if(view==='watch')readings();}
    // With the corners found but no robot's tag yet: the first other tag that lands on the field at the robot's height is the
    // robot's, kept from then on.
    function adopt(dets,cam){if(!known())return false;const L=lay(),corners=new Set(L.corners.map(c=>c.id));
      for(const d of dets){if(corners.has(d.id))continue;const p=S().robotPose(d,cam,{...L,robot:{...L.robot,id:d.id}});
        if(p&&p.errPx<3&&p.x>-6&&p.x<FIELD+6&&p.y>-6&&p.y<FIELD+6){st.tags.robot.id=d.id;save();drawField();return true;}}
      return false;}
    function readings(){const p=track.pose,lost=!p||time()-track.seenAt>.6,set=(k,v)=>{const el=pane.querySelector(`[data-fc-read="${k}"]`);if(el&&el.textContent!==v)el.textContent=v;};
      set('x',lost?'–':r1(p.x));set('y',lost?'–':r1(p.y));set('heading',lost?'–':r0(p.heading));set('speed',lost?'–':r1(rec.speed));
      set('elapsed',rec.on&&rec.samples.length?r1(rec.samples.at(-1).t-rec.samples[0].t):'–');
      const s=pane.querySelector('[data-fc-rec]');if(s){const t=rec.on?(rec.manual?'Recording. Press Stop when the run is over.':'Recording. It stops once the robot has been still for 2 seconds.'):recSaid;if(s.textContent!==t)s.textContent=t;}
      const opt=pane.querySelector('[data-fc-video-optin]');if(opt)opt.disabled=rec.on||!videoAvailable('watch');
      const b=pane.querySelector('[data-fc=record]');if(b){const t=rec.on?'Stop':'Start recording';if(b.textContent!==t)b.textContent=t;}}

    // ---- the camera on this computer, at the most it offers (4K where it can)
    async function startLocal(){if(stream||camStarting)return;const from=st;camStarting=true;camErr='';
      try{if(!navigator.mediaDevices?.getUserMedia)throw Object.assign(Error(''),{name:'NotSupportedError'});
        const ok=await o.native?.cameraAccess?.().catch(()=>'granted');if(ok&&ok!=='granted')throw Object.assign(Error(''),{name:'NotAllowedError'});
        const id=st.source.deviceId,s=await navigator.mediaDevices.getUserMedia({audio:false,video:{...(id?{deviceId:{exact:id}}:{}),width:{ideal:3840},height:{ideal:2160}}});
        if(st!==from||!active()||st.source.kind!=='local'){s.getTracks().forEach(t=>t.stop());return;}
        stream=s;video.srcObject=s;video.hidden=false;canvas.hidden=true;$('[data-fc-nopic]').hidden=true;await video.play().catch(()=>{});
        if(st!==from)return;
        const track_=s.getVideoTracks()[0],set=track_?.getSettings?.()||{};if(set.deviceId&&set.deviceId!==st.source.deviceId){st.source.deviceId=set.deviceId;st.source.label=track_.label||'';save();}
        await listDevices();kick();}
      catch(e){if(st!==from)return;camErr=e?.name==='NotAllowedError'||e?.name==='SecurityError'?'Torque is not allowed to use the camera. On a Mac, turn on Torque in System Settings → Privacy & Security → Camera, then press Try again.'
        :e?.name==='NotFoundError'||e?.name==='OverconstrainedError'?(st.source.deviceId?'That camera is not plugged in. Plug it in or pick another, then press Try again.':'Torque cannot find a camera on this computer. Plug one in, then press Try again.')
        :e?.name==='NotReadableError'?'Another app is using this camera. Close it, then press Try again.':e?.name==='NotSupportedError'?'This window cannot use cameras.':`The camera did not start: ${e?.message||e}`;
        await listDevices();}
      finally{camStarting=false;if(from!==st&&active()&&st.source.kind==='local')void startLocal();render();}}
    function stopLocal(){if(stream){cancelCameraVideo();stream.getTracks().forEach(t=>t.stop());stream=null;}if(video){video.pause?.();video.srcObject=null;video.hidden=true;}}
    async function listDevices(){try{devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput').map((d,i)=>({id:d.deviceId,label:d.label||`Camera ${i+1}`}));}catch{devices=[];}}

    // ---- a Raspberry Pi
    async function piConnect(){const n=o.native;if(!n){piState={on:false,busy:false,said:'',error:'The Raspberry Pi camera works in the Torque app only.'};return render();}
      piState={on:false,busy:true,said:'',error:''};render();
      const from=st,idle={on:false,busy:false,said:'',error:''};
      try{const s=await n.piStatus(st.source.pi);if(st!==from)return;if(!active()||st.source.kind!=='pi'){piState=idle;return;}st.source.pi=s.address;save();
        if(!piOff)piOff=n.onPiFrame(piFrame);await n.piStart(s.address);if(st!==from)return;if(!active()||st.source.kind!=='pi'){piState=idle;void n.piStop().catch(()=>{});return;}
        piState={on:true,busy:false,width:s.width||0,height:s.height||0,said:s.ok?`Connected to ${s.camera||'the Pi’s camera'}, sending ${s.width} × ${s.height}.`:`Connected, but the Pi’s camera has a problem: ${s.error||'it is not sending pictures'}.`,error:''};}
      catch(e){if(st!==from)return;piState={on:false,busy:false,said:'',error:String(e?.message||e)};}
      render();}
    function piStop(){if(piState.on||piState.busy||st.source.kind==='pi'){cancelCameraVideo();void o.native?.piStop?.().catch(()=>{});}piState={...piState,on:false,busy:false};}
    async function piResolution(key){const r=PI_RES[key],n=o.native;if(!r||!n?.piSettings||!st.source.pi)return;piSaid='';piState={...piState,busy:true};render();
      const from=st;try{await n.piSettings(st.source.pi,r);if(st!==from)return;piStop();resetPicture();await piConnect();}catch(e){if(st!==from)return;piState={...piState,busy:false};piSaid=`The Pi did not change: ${e?.message||e}`;render();}}
    async function piFrame(f){if(!f)return;const age=finite(f.receivedAt)?Date.now()-f.receivedAt:0,at=time()-Math.max(0,age)/1000;
      if(!f.ended&&(age<0||age>400)){linePose=null;void o.native?.piAck?.();return;}if(f.ended){if(rec.manual)stopWatch(false);cancelCameraVideo();piState={on:false,busy:false,said:'',error:f.error||'The Pi stopped sending pictures.'};return render();}
      if(!active()||st.source.kind!=='pi'){void o.native?.piAck?.();return;}
      const from=st;try{let bmp=await createImageBitmap(new Blob([f.bytes],{type:'image/jpeg'}));if(from!==st||!active()||st.source.kind!=='pi'){bmp.close();return;}if(flipNow())bmp=unmirror(bmp);
        if(canvas.width!==bmp.width||canvas.height!==bmp.height){canvas.width=bmp.width;canvas.height=bmp.height;}ctx.drawImage(bmp,0,0);canvas.hidden=false;$('[data-fc-nopic]').hidden=true;
        if(!busy&&ensureWorker()&&performance.now()-sent>=1000/MAX_FPS){busy=true;sent=performance.now();flips.set(seq+1,flipNow());worker.postMessage({seq:++seq,kind:'bitmap',bitmap:bmp,ids:ids(),at},[bmp]);}else bmp.close();}
      catch{}finally{void o.native?.piAck?.().catch(()=>{});}
      paintFps();if(track.pose)paintTrack();}

    // ---- Find the field
    // ask: the team said a corner is wrong (No, fix it) and there are no frames from this session to ask with, so this find
    // goes straight to asking for red's left.
    function startFind(ask=false){if(finding)return;delete st.demoReference;finding={until:performance.now()+FIND_MS,frames:[],size:null,ask};found=null;asking=null;render();drawField();kick();}
    // Which tag is on which corner, kept; Field setup is to be checked again whenever that changes.
    function setCorners(c){const was=st.tags.corners;if(JSON.stringify([was.ids,was.turns])!==JSON.stringify([c.ids,c.turns]))st.setup.fieldOk=false;st.tags.corners={...(was.survey?{survey:was.survey}:{}),...c};}
    // Every role is found again whenever five or more tags are in view, or none is known yet; with fewer in view, the roles
    // found before are used, so a corner tag out of view does not stop it.
    function finishFind(){const f=finding;finding=null;const img=f.size||{width:W,height:H},seen=new Set(f.frames.flat().map(d=>d.id));
      const fresh=!known()||rid()===null||seen.size>=5,L=fresh?layoutOf(st,dims().height,true):lay(),c=solve(f.frames,L,img);
      if(fresh&&c.roles){const keep=rid(),was=st.tags.corners.ids;st.tags.robot.id=c.roles.robot??(keep!==null&&!c.roles.corners.includes(keep)?keep:null);
        if(keep!==null&&st.tags.robot.id!==null&&st.tags.robot.id!==keep)st.setup.robotSet=false;
        if(was&&[...was].sort().join()!==[...c.roles.corners].sort().join())setCorners({ids:null,turns:null,how:null});save();}
      lastFind={frames:f.frames,img};
      if(f.ask&&c.ok&&c.camera&&c.corners){asking={frames:f.frames,img,corners:{ids:[...c.corners.ids],turns:[...c.corners.turns],known:false},why:'fix'};found={...c,asking:true};drawField();return render();}
      if(c.ok&&c.camera&&c.corners&&!c.corners.known){
        // The same pieces in the same places as last time: red's left is where it was, however it was told.
        const saved=st.tags.corners.ids,same=saved&&S().relabel(c.corners,saved[0]);
        if(same&&same.ids.join()===saved.join()){setCorners({ids:same.ids,turns:same.turns,how:st.tags.corners.how});save();return settle(solve(f.frames,lay(),img),f.frames,lay());}
        // Red from blue by the colours along the field's sides; the press only when that is unsure.
        const a=S().allianceSide(c.camera,grabPicture());
        if(a.sure){const lab=S().relabel(c.corners,c.corners.ids[a.side]);setCorners({ids:lab.ids,turns:lab.turns,how:'colour'});save();return settle(solve(f.frames,lay(),img),f.frames,lay());}
        asking={frames:f.frames,img,corners:c.corners,why:'unsure'};found={...c,asking:true};drawField();return render();}
      settle(c,f.frames,L);}
    // The camera's picture now, in the pixels its tags were read in (a mirrored camera's turned back): {data, width, height}.
    function grabPicture(){try{
      if(st.source.kind==='local'){if(!video||video.readyState<2||!video.videoWidth)return null;const w=video.videoWidth,h=video.videoHeight,c=document.createElement('canvas');c.width=w;c.height=h;
        const x=c.getContext('2d',{willReadFrequently:true});if(flipNow())x.setTransform(-1,0,0,1,w,0);x.drawImage(video,0,0);return x.getImageData(0,0,w,h);}
      if(canvas.hidden)return null;return ctx.getImageData(0,0,canvas.width,canvas.height);}catch{return null;}}
    function solve(frames,L,img){try{return S().calibrate(frames,L,img,{cameraHeight:st.cameraHeight||undefined});}catch(e){return {ok:false,problems:[`Torque could not work it out: ${e.message}`],notes:[]};}}
    // A finished find: the camera saved, the corners' ids and turns remembered, and what to say about the tags' sizes.
    function settle(c,frames,L){
      found={...c,small:[]};
      if(c.ok&&c.camera){const cam=c.camera,q=quality(cam,L,c.fieldErrIn);
        if(c.corners)setCorners({ids:c.corners.ids,turns:c.corners.turns,how:st.tags.corners.how||null});
        st.camera={cam:{width:cam.width,height:cam.height,f:cam.f,cx:cam.cx,cy:cam.cy,k1:cam.k1,k2:cam.k2,R:cam.R,t:cam.t,mirrored:!!cam.mirrored},source:sourceKey(st),at:new Date().toISOString(),fieldErrIn:c.fieldErrIn,rmsPx:c.rmsPx,within:q.within};
        found.quality=q.text;found.small=sizesAfterFind(cam,lay());found.need=S().minPx(cam.width,cam.height);save();track={pose:null,seenAt:0,trail:[]};}
      else if(c.tooSmall){found.small=c.tooSmall.tags.map(t=>({...t,robot:t.id===rid()}));found.need=c.tooSmall.needPx;}
      else if(!frames.some(d=>d.length))found.none=true;
      if(!c.ok&&!known())found.missing=missingWords(new Set(frames.flat().map(d=>d.id)));
      drawField();render();}
    // The team pressed the tag at red's left: number the corners from it and find the field again with that.
    function redLeft(id){if(!asking)return;const lab=S().relabel(asking.corners,id);if(!lab)return;const a=asking;asking=null;
      setCorners({ids:lab.ids,turns:lab.turns,how:'press'});save();settle(solve(a.frames,lay(),a.img),a.frames,lay());}

    // ---- a finished recording, and the plan it is compared with
    function recorded(samples=rec.take(),stamp=null,runId){if(samples.length<5){recSaid='';return render();}
      const t0=samples[0].t,run=samples.map(s=>({...s,t:s.t-t0})),plan=o.plan?.()||{};
      const trusted=stamp?run.filter(p=>p.referenceKey===stamp.dependency):[];
      if(trusted.length<5)stamp=null;
      const kept=decimate(stamp?trusted:run);
      if(stamp&&trusted.at(-1).t-kept.at(-1).t>=.02)kept.push(trusted.at(-1));
      if(stamp||!reference()?.available(st,referenceKey())){
        const samples=pack(kept);
        st.recording={at:new Date().toISOString(),route:plan.id||'',seconds:samples.at(-1).at(-1)[0],samples,...(stamp?{reference:stamp}:{}),...(runId?{id:runId}:{})};save();}
      recSaid=`Recorded ${r1(run.at(-1).t)} s of driving.`;compareNow(run);render();}
    function stopWatch(keepVideo){
      const samples=rec.take(),plan=o.plan?.()||{},current=reference()?.beginRecording(st,referenceKey(),plan.version);
      const stamp=referenceRun&&current?.dependency===referenceRun.dependency&&current.knownAt===referenceRun.knownAt&&current.routeVersion===referenceRun.routeVersion&&plan.id===referenceRun.id?current:null;
      const take=watchTake;watchTake=null;watchOptIn=false;
      const result=take&&keepVideo?take.session.finish():null;
      if(take&&!keepVideo)take.session.cancel();
      rec.stop();referenceRun=null;recorded(samples,stamp,result?take.runId:undefined);
      if(result)void result.then(video=>{
        if(take.target!==target||take.epoch!==mediaEpoch)return;
        watchOffer=video?{...take,video}:null;
        videoSaid=video?'Video ready to save.':'Video was unavailable. Check the pose recording above.';
        render();});
    }
    function startWatch(){
      const plan=o.plan?.()||{},key=referenceKey(),stamp=time()-referenceFrames.samples.at(-1)?.t<.25&&referenceFrames.key===key&&reference()?.beginRecording(st,key,plan.version);
      referenceRun=stamp?{...stamp,id:plan.id}:null;
      const optIn=watchOptIn;watchOptIn=false;
      if(optIn){
        videoSaid='';watchOffer=null;
        try{watchTake={target,epoch:mediaEpoch,runId:crypto.randomUUID(),session:beginCameraVideo('watch')};}
        catch(e){videoSaid=e.message;}}
      rec.start(time());compare=null;recSaid='';paintCompare();render();
    }
    async function saveWatchVideo(){
      const offer=watchOffer;
      if(!offer||videoSaving||offer.target!==target||offer.epoch!==mediaEpoch)return;
      videoSaving=true;render();
      try{
        const {blob,ext,bytes,seconds,source,startedAt,truncated}=offer.video;
        const saved=await o.saveCameraVideo({blob,ext,runId:offer.runId,startedAt});
        if(!saved||watchOffer!==offer||offer.target!==target||offer.epoch!==mediaEpoch)return;
        if(st.recording?.id===offer.runId){st.recording.video={runId:offer.runId,name:saved.name,bytes,seconds,source,startedAt,truncated};save();}
        watchOffer=null;videoSaid=saved.message||'Video saved.';
      }catch(e){if(watchOffer===offer)videoSaid=e.message||'The video could not be saved.';}
      finally{videoSaving=false;render();}
    }
    function compareNow(run){compare=null;const plan=o.plan?.()||{};if(!run?.length||!plan.samples||plan.samples.length<3)return;
      try{const t0=plan.samples[0].t,planned=plan.samples.map(s=>({...s,t:s.t-t0})),res=TR().routeCompare(planned,run);compare={planned,actual:run,findings:res.findings||[],problems:res.problems||[]};}catch(e){compare={planned:[],actual:run,findings:[],problems:[String(e?.message||e)]};}
      paintCompare();paintTrack();}

    // ---- the active setup page
    const seg=(attr,list,cur,label,dis='')=>`<div class="segmented" role="group" aria-label="${esc(label)}">${Object.entries(list).map(([k,v])=>`<button type="button" data-${attr}="${k}" aria-pressed="${k===cur}"${dis}>${esc(v)}</button>`).join('')}</div>`;
    const field=(id,label,input)=>`<div class="cal-field"><label for="${id}">${label}</label>${input}</div>`;
    const numIn=(id,attr,v,{min,max,step=.25,ph=''}={})=>`<input id="${id}" type="number" ${attr} value="${v??''}"${min!==undefined?` min="${min}"`:''}${max!==undefined?` max="${max}"`:''} step="${step}"${ph?` placeholder="${esc(ph)}"`:''}>`;
    const live=()=>`<p class="hint" role="status" data-fc-camsay>${esc(cameraSays())}</p><p class="notice warn" data-fc-sizesay hidden></p><p class="hint" data-fc-mirrorsay hidden></p>`;
    const next=(view,label)=>`<div class="button-row"><button type="button" class="primary" data-fc-go="${view}">${label}</button></div>`;
    const pageHeading=title=>`<h2${guideDone?' tabindex="-1"':''}>${esc(title)}</h2>${guideProgress()}`;
    const extra=(key,label,html)=>`<details class="fc-how" data-fc-extra="${key}"><summary>${label}</summary>${html}</details>`;
    const editPages={camera:'Camera source',field:'Field and tag',robot:'Roof tag',reference:'Independent field mark'};
    function editSetup(){
      const choices=Object.entries(editPages).map(([id,label])=>`<button type="button" class="secondary" data-fc-edit="${id}"${view===id?' aria-current="step"':''}>${label}</button>`);
      return extra('setup-edit','Edit setup',`<div class="button-row">${choices.join('')}</div>`);
    }
    function setupCompletePane(){
      return `${pageHeading('Setup complete')}<p>${st.source.kind==='sim'?'The demo camera is ready.':'The field corners, roof tag and independent field mark are checked.'}</p>
        <div class="button-row"><button type="button" class="primary" data-fc="open-check">Open Check</button></div>`;
    }
    function cameraPane(){const k=st.source.kind;let body='';
      const choices=seg('fc-src',{local:'This computer',pi:'Raspberry Pi',sim:'Simulated camera'},st.cameraChoiceMade?k:null,'Camera source');
      // Before the first pick these are buttons to press: a segmented strip with nothing picked reads as plain text.
      if(!st.cameraChoiceMade)return `${pageHeading('Camera setup')}<p>Choose the camera that can see your practice field, or open the simulated camera to try the setup.</p><div class="button-row fc-source-choices" role="group" aria-label="Camera source">${Object.entries({local:'This computer',pi:'Raspberry Pi',sim:'Simulated camera'}).map(([k,v])=>`<button type="button" class="secondary" data-fc-src="${k}" aria-pressed="false">${v}</button>`).join('')}</div>`;
      if(k==='sim')body=extra('sim','Simulated camera settings',`${field('fc-place','Where it hangs',seg('fc-place',{middle:'Above the middle',side:'Off to one side'},st.source.placement,'Where the camera hangs'))}
        ${field('fc-quality','Picture quality',seg('fc-quality',Object.fromEntries(Object.entries(QUALITY).map(([q,v])=>[q,v.name.split(' ')[0]])),st.source.quality,'How good the simulated camera is'))}`);
      else if(k==='local'){const opts=devices.length?devices.map(d=>`<option value="${esc(d.id)}"${d.id===st.source.deviceId?' selected':''}>${esc(d.label)}</option>`).join(''):`<option value="">${esc(st.source.label||'Looking for cameras…')}</option>`;
        body=`${field('fc-device','Camera',`<select id="fc-device" data-fc-device${devices.length?'':' disabled'}>${opts}</select>`)}${camErr?`<p class="notice bad">${esc(camErr)}</p><div class="button-row"><button type="button" class="primary" data-fc="retry">Try again</button></div>`:''}`;}
      else{const cur=piState.width?`${piState.width}x${piState.height}`:'',can=!!o.native?.piSettings&&piState.on;
        body=`<form class="fc-pi" data-fc-piform>${field('fc-pi','Pi address',`<input id="fc-pi" type="text" data-fc-pi value="${esc(st.source.pi)}" placeholder="raspberrypi.local" maxlength="120" autocomplete="off" spellcheck="false">`)}<div class="button-row"><button type="submit" class="${piState.on?'secondary':'primary'}"${piState.busy?' disabled':''}>${piState.busy?'Connecting…':piState.on?'Connect again':'Connect'}</button>${piState.on?'<button type="button" class="text-button" data-fc="pi-stop">Disconnect</button>':''}</div></form>
        ${piState.error?`<p class="notice bad">${esc(piState.error)}</p>`:piState.said?`<p class="hint">${esc(piState.said)}</p>`:''}
        ${can?extra('pi','Picture settings',field('fc-pires','Resolution',seg('fc-pires',Object.fromEntries(Object.entries(PI_RES).map(([key,v])=>[key,`${v.width} × ${v.height}`])),cur,'Picture the Pi sends',piState.busy?' disabled':''))):''}${piSaid?`<p class="hint" role="status">${esc(piSaid)}</p>`:''}
        ${extra('pi-help','How to set up a Raspberry Pi',`<p class="hint">Save the Pi files, copy the folder to a Raspberry Pi 4 or 5 with a USB webcam, and run <code>sudo ./install.sh</code> in it. The installer prints the Pi’s address.</p><div class="button-row"><button type="button" class="secondary" data-fc="pi-files"${o.native?'':' disabled'}>Save the Pi files…</button></div>`)}`;}
      return `${pageHeading('Camera setup')}${choices}${k==='sim'?'<p>This camera shows a simulated field and robot.</p>':body}${live()}${cameraConnected()?next('field',guideDone&&!fieldReady()?'Find field corners':'Open Field and tag'):''}${k==='sim'?body:''}`;}
    // ---- Tag setup: are the tags printed; if not, the print files, and for one colour how to tape the tags on
    // A piece as it will look printed in one colour with its paper tag taped on: the block (theme ink) and the tag (black and
    // white, as printed). Corner pieces are drawn as the README lays them: one arm right, one towards you, the tag at the
    // back left with its triangle along the back edge. mm, y up.
    function pieceArt(id,role){
      const s=st.tags.sizeMm,c=s/10,g=TG()?.cells?.(id);if(!g)return '';
      const Y=y=>-y,cells=[];for(let r=0;r<10;r++)for(let k=0;k<10;k++)if(!g[r*10+k])cells.push(`<rect x="${(-s+k*c).toFixed(2)}" y="${Y(s-r*c).toFixed(2)}" width="${c.toFixed(2)}" height="${c.toFixed(2)}"/>`);
      const tri=`<path class="fc-art-tri" d="M${(-s/2).toFixed(2)} ${Y(s-c*.25).toFixed(2)} L${(-s/2-c*.35).toFixed(2)} ${Y(s-c*.75).toFixed(2)} L${(-s/2+c*.35).toFixed(2)} ${Y(s-c*.75).toFixed(2)}Z"/>`;
      const tag=`<rect class="fc-art-paper" x="${-s}" y="${Y(s)}" width="${s}" height="${s}"/><g class="fc-art-ink" shape-rendering="crispEdges">${cells.join('')}</g>${tri}`;
      if(role==='robot'){const m=4;return `<svg class="fc-art" viewBox="${-s-m} ${-s-m} ${s+2*m} ${s+2*m}" role="img" aria-label="Tag ${id} on the robot’s block"><rect class="fc-art-block" x="${-s-m/2}" y="${-s-m/2}" width="${s+m}" height="${s+m}" rx="2"/>${tag}</svg>`;}
      const a=88,w=25,P=[[-s,s],[-s,0],[-w,0],[-w,-a],[0,-a],[0,0],[a,0],[a,w],[0,w],[0,s]].map(([x,y])=>`${x},${Y(y)}`).join(' ');
      const holes=[27,76].flatMap(d=>[[d,w/2],[-w/2,-d]]).map(([x,y])=>`<circle class="fc-art-hole" cx="${x}" cy="${Y(y)}" r="2.25"/>`).join('');
      return `<svg class="fc-art" viewBox="${-s-3} ${-s-3} ${s+a+6} ${s+a+6}" role="img" aria-label="Tag ${id} on a corner piece"><polygon class="fc-art-block" points="${P}"/>${holes}${tag}</svg>`;}
    function setupPane(){const p=st.setup.printed,one=st.setup.kind==='one',can=!!o.native?.makeFiles,black=r1(st.tags.sizeMm*S().BLACK).replace(/\.0$/,'');
      const ans=p===true?'yes':p===false?'no':'';
      let body='';
      if(p===true)body=`<p class="hint">Next, put them on the field and the robot, then open Field and tag.</p><div class="button-row"><button type="button" class="primary" data-fc-go="field">Open Field and tag</button></div>`;
      else if(p===false){
        body=`${field('fc-kind','Print them in',seg('fc-kind',{two:'Two colours (recommended)',one:'One colour'},st.setup.kind,'Print them in'))}
          <p class="hint">${one?'One colour is not recommended: paper curls and shines under the field lights, so Torque reads it less reliably.':'Each piece prints in white and black, with the tag in the plastic. Torque saves STEP files for any CAD program and a Bambu Studio project with both colours set.'}</p>
          <p class="hint">Torque makes five pieces: tag ${st.make.robot} on a square for the robot, and tags ${listWords(st.make.corners.slice(0,4).map(String))} on corner pieces.</p>
          <div class="button-row"><button type="button" class="primary" data-fc="make"${can?'':' disabled'}>Save the print files…</button></div>${makeSaid?`<p class="hint" role="status" data-fc-madesay>${esc(makeSaid)}</p>`:''}`;
        if(one){const tags=[[st.make.robot,'robot'],...st.make.corners.slice(0,4).map(id=>[id,'corner'])];
          body+=`<h3 class="cal-group-title">Taping the tags on</h3><div class="fc-arts">${tags.map(([id,role])=>`<figure>${pieceArt(id,role)}<figcaption>Tag ${id}${role==='robot'?', robot':''}</figcaption></figure>`).join('')}</div>
            <ol class="fc-guide"><li>3D print the pieces in one colour.</li><li>Print each picture (Torque tag ${st.make.robot}.png and the others) at 100 %, with “fit to page” turned off.</li>
            <li>Check with a ruler that each black square is ${esc(black)} mm across. If it is not, print it again at actual size.</li><li>Cut each tag out on the thin grey line around it.</li>
            <li>Tape each tag flat on its piece with the small grey triangle at the tag’s top. On a corner piece, lay it with one arm pointing right and the other towards you, and put the triangle along the square’s back edge, as drawn above. On the robot’s piece, put the triangle towards the front of the robot.</li>
            <li>Tape all the way to the edges so nothing lifts.</li></ol>`;}}
      return `${pageHeading('Tag setup')}${field('fc-printed','Do you have your tags printed?',seg('fc-printed',{yes:'Yes',no:'No'},ans,'Do you have your tags printed?'))}${body}${constants()}`;}
    // The tags' size and how they sit: Torque's own, shown locked until Change (open by themselves when a save changed them).
    function constants(){const t=st.tags.robot,fit=st.tags.fit,black=st.tags.sizeMm*S().BLACK,open=unlocked||st.tags.sizeMm!==64||fit!=='walls'||Math.abs(t.yaw)>.01;
      const fixed=open?`${field('fc-size','Tag size (mm)',`<div class="fc-sizefield">${numIn('fc-size','data-fc-size data-slider="off"',st.tags.sizeMm,{min:20,max:300,step:1})}<span class="fc-unit">${esc(`black square ${mmIn(black)}`)}</span></div>`)}
          ${field('fc-fit','Corner pieces',seg('fc-fit',{walls:'On top of the walls',floor:'Flat on the floor'},fit,'Where the corner pieces sit'))}
          ${field('fc-r-yaw','Robot’s tag turned (degrees)',numIn('fc-r-yaw','data-fc-r="yaw"',t.yaw||0,{min:-180,max:180,step:1}))}
          <p class="hint">For tags of your own. The turn is counter-clockwise from the tag’s top pointing at the robot’s front.</p>
          <div class="button-row"><button type="button" class="text-button" data-fc="lock">Use Torque’s tags</button></div>`
        :`<dl class="fc-consts"><div><dt>Tag size</dt><dd>${esc(mmIn(st.tags.sizeMm))}</dd></div><div><dt>Corner pieces</dt><dd>On top of the walls</dd></div><div><dt>Robot’s tag</dt><dd>Flat on top, its top towards the front</dd></div></dl>
          <div class="button-row"><button type="button" class="text-button" data-fc="unlock">Change</button></div>`;
      return `<details class="fc-fixed"${open?' open':''}><summary>Tag size and how the tags sit</summary>${fixed}</details>`;}

    // ---- Robot setup: where the robot's tag is on the robot
    // The example picture: a robot from above, forward up, its centre (0, 0) marked, X (left) and Y (forward) drawn from it,
    // and the tag where X and Y put it. Without the picture, a plain robot drawn to Setup's size.
    function tagPicHtml(){const rb=dims(),m=tagPic||{},ok=tagPicOk===true&&m.size;
      const [w,h]=ok?m.size:[400,400],[cx,cy]=ok&&m.center?m.center:[w/2,h/2];
      const ppi=ok&&m.robotPx?Math.min(m.robotPx[0]/rb.width,m.robotPx[1]/rb.length):Math.min(300/rb.width,300/rb.length);
      const t=st.tags.robot,tag=ok&&m.tagPx?m.tagPx:st.tags.sizeMm*S().BLACK*MM*ppi,tx=cx-t.dy*ppi,ty=cy-t.dx*ppi,k=w/400,arm=Math.min(w,h)*.3;
      const robot=ok?'':`<rect class="fc-rt-robot" x="${cx-rb.width*ppi/2}" y="${cy-rb.length*ppi/2}" width="${rb.width*ppi}" height="${rb.length*ppi}" rx="${8*k}"/>`;
      return `<figure class="fc-rtag" data-fc-rtag><div class="fc-rtag-pic">${ok?`<img src="assets/calibrate/robot-tag-top.avif" alt="">`:''}<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="A robot from above, its front up, with the tag ${r1(Math.abs(t.dy))} in ${t.dy<0?'right':'left'} and ${r1(Math.abs(t.dx))} in ${t.dx<0?'back':'forward'} of its centre">${robot}
        <g class="fc-rt-axes" stroke-width="${2.5*k}"><path d="M${cx} ${cy} H${cx-arm}" marker-end="url(#fc-rt-head)"/><path d="M${cx} ${cy} V${cy-arm}" marker-end="url(#fc-rt-head)"/></g>
        <defs><marker id="fc-rt-head" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path class="fc-rt-headfill" d="M0 0 L10 5 L0 10z"/></marker></defs>
        <g class="fc-rt-words" font-size="${16*k}" stroke-width="${4*k}"><text x="${cx-arm-6*k}" y="${cy+5*k}" text-anchor="end">X</text><text x="${cx}" y="${cy-arm-10*k}" text-anchor="middle">Y</text><text x="${cx+8*k}" y="${cy+20*k}">0, 0</text></g>
        <circle class="fc-rt-zero" cx="${cx}" cy="${cy}" r="${4*k}"/>
        <rect class="fc-rt-tag" data-fc-rtmark x="${tx-tag/2}" y="${ty-tag/2}" width="${tag}" height="${tag}" stroke-width="${3*k}"/></svg></div>${ok?'<figcaption>This is an example robot. Measure your own.</figcaption>':''}</figure>`;}
    function robotPane(){const t=st.tags.robot,rb=dims(),r=rid();
      const found=r===null?`<p class="notice warn">Find the field to identify the tag on your robot.</p>`:`<p class="hint">Check that tag ${r} is on your robot.</p>`;
      const size=rb.missing.length?`<p class="notice warn">Setup has no ${listWords(rb.missing)} for the robot yet, so Torque guesses ${listWords(rb.missing.map(k=>`${r0(rb[k])} in`))}. Set ${rb.missing.length>1?'them':'it'} in Setup → Robot.</p>`:'';
      const ready=robotReady(),progress=guideDone&&setupProgress();
      const done=ready?progress&&!progress.complete
        ?next(progress.next,progress.next==='reference'?'Check the independent field mark':'Resume setup')
        :next('watch',st.source.kind==='sim'||reference()?.registered(st,referenceKey())?'Open Watch':'Check the independent field mark'):
        r===null?next('field','Open Field and tag'):`<div class="button-row"><button type="button" class="primary" data-fc="robot-done">Confirm roof tag</button></div>`;
      return `${pageHeading('Robot')}${found}
        <p class="hint fc-measure">From midway between the wheels, measure how far left (X) and forward (Y) the tag sits. Use negative values for right or back.</p>
        <div class="fc-rtagrow">${tagPicHtml()}<div class="cal-fields fc-robot-fields">${field('fc-r-dy','X (left of the centre, in)',numIn('fc-r-dy','data-fc-r="dy"',t.dy||0,{min:-30,max:30}))}${field('fc-r-dx','Y (forward of the centre, in)',numIn('fc-r-dx','data-fc-r="dx"',t.dx||0,{min:-30,max:30}))}</div></div>
        <p class="hint">Roof tag ${t.sizeMm||st.tags.sizeMm} mm wide, ${t.height||rb.height} in above the floor, ${t.yaw||0}° from forward.</p>${size}${done}
        ${extra('robot','Change the roof tag or footprint',`<div class="proc-fields">${field('fc-r-yaw','Tag rotation from chassis forward (°)',numIn('fc-r-yaw','data-fc-r="yaw"',t.yaw,{min:-180,max:180,step:1}))}${field('fc-r-height','Tag height above the floor (in)',numIn('fc-r-height','data-fc-r="height"',t.height||rb.height,{min:.1,max:48}))}${field('fc-r-mm','Roof tag outside white border (mm)',numIn('fc-r-mm','data-fc-r="sizeMm"',t.sizeMm||st.tags.sizeMm,{min:20,max:300,step:1}))}
        ${['length','width'].map(k=>field('fc-foot-'+k,'Footprint '+k+' (in)',numIn('fc-foot-'+k,'data-fc-foot="'+k+'"',st.robotSize.footprint?.[k]||rb[k],{min:1,max:48}))).join('')}</div>`)}`;}
    // ---- Field setup: Find the field, then the team checks which tag Torque put on each corner
    function fieldPane(){const cam=cameraNow(),old=st.camera&&!cam,f=found,straight=(f?.problems||[]).some(p=>/straight down/.test(p))||!!st.cameraHeight,how=st.tags.corners.how;
      const ask=asking?`<h3 class="cal-group-title">Which tag is at red’s left?</h3><p class="hint">${asking.why==='unsure'?'Torque could not tell red from blue by the colours along the field’s sides. ':''}Red’s left is the corner on red’s side, on the left as red’s drivers see it. Press that tag on the camera’s picture or on the field, or press its number here.</p>
        <div class="button-row fc-red">${[...asking.corners.ids].sort((a,b)=>a-b).map(id=>`<button type="button" class="secondary" data-fc-red="${id}">Tag ${id}</button>`).join('')}</div>`:'';
      const res=finding||asking?'':f?(f.ok?`<p class="fc-quality">${esc(f.quality||'')}</p>`:'')+(f.problems||[]).map(p=>`<p class="notice ${f.ok?'warn':'bad'}">${esc(p)}</p>`).join('')
        :cam?`<p class="fc-quality">${esc(quality(cam,lay(),st.camera.fieldErrIn).text)}</p>`:'';
      const sizes=finding||asking?'':f?.small?.length?`<p class="notice warn">${esc(sizeWords(f.small,st.tags.sizeMm,f.need))}</p>`:f?.none&&size.w?`<p class="notice warn">${esc(noTagWords(size.w,size.h))}</p>`:'';
      const said=!finding&&!asking&&f?.missing?`<p class="hint">${esc(f.missing)}</p>`:'';
      const mirrored=!finding&&(f?.mirrored||st.camera?.cam?.mirrored)?'<p class="hint">The camera’s picture is mirrored, as a mirror shows it, so Torque turned it back.</p>':'';
      const notes=!finding&&f?.ok?(f.notes||[]).map(n=>`<p class="hint">${esc(n)}</p>`).join(''):'';
      const ids=st.tags.corners.ids,check=!finding&&!asking&&cam&&ids?`<h3 class="cal-group-title">Check the corners</h3><p class="hint" data-fc-where>${esc(numberWords(ids))} ${esc(robotWords(rid()))}${how==='colour'?' Torque told red from blue by the colours along the field’s sides.':how==='press'?' You pressed the tag at red’s left.':''}</p>
        ${st.setup.fieldOk?`<p class="hint" role="status" data-fc-checked>Field corners checked.</p><div class="button-row"><button type="button" class="primary" data-fc-go="robot">Check the roof tag</button><button type="button" class="text-button" data-fc="field-no">Fix the corners</button></div>`
          :`<p class="fc-ask">Is each tag on the corner shown? Compare the field picture with your real field.</p><div class="button-row"><button type="button" class="primary" data-fc="field-yes">Yes, that’s right</button><button type="button" class="secondary" data-fc="field-no">No, fix it</button></div>`}`:'';
      const findButton=`<div class="button-row"><button type="button" class="${asking||(cam&&ids)?'text-button':'primary'}" data-fc="find"${finding?' disabled':''}>${finding?'Looking…':cam?'Find the field again':'Find the field'}</button></div>`;
      return `${pageHeading('Field and tag')}${cam&&ids?'':'<p class="hint">Keep all four corner tags and the robot’s roof tag in view. Hold the robot still while Torque finds them.</p>'+findButton}
        ${straight?field('fc-height','Camera height above the floor (in)',numIn('fc-height','data-fc-height data-slider="off"',st.cameraHeight,{min:1,max:600,step:1})):''}
        ${old&&!f?'<p class="notice warn">Torque found the field with another camera. Press Find the field for this one.</p>':''}${ask}<p class="hint" role="status" data-fc-roles hidden></p>
        <div class="fc-result" data-fc-result>${res}</div>${check}<div class="fc-result">${said}${sizes}${mirrored}${notes}${cam&&!finding&&!asking?`<p class="hint">${esc(cameraWords(cam))}</p>`:''}</div>${cam&&ids?findButton:''}${live()}${surveyForm()}`;}
    function surveyForm(){
      return `<details><summary>Surveyed corner tag positions</summary><p>Measure each black square’s center from the field origin in inches and its rotation in degrees.</p>
        ${lay().corners.map((c,i)=>`<fieldset class="proc-fields"><legend>${['Red left','Red right','Blue right','Blue left'][i]}</legend>${['x','y','z','yaw'].map(k=>`<label>${k==='yaw'?'Rotation (°)':k.toUpperCase()+' (in)'}<input type="number" step="any" data-survey="${i}-${k}" value="${+c[k].toFixed(3)}"></label>`).join('')}</fieldset>`).join('')}
        <button type="button" class="secondary" data-fc="survey">Save surveyed corners</button></details>`;}
    // ---- Automatic calibration: drawn by DeckFieldAuto, once Field setup and Robot setup are done
    // Always open: before Field setup and Robot setup are done it says what is left. The camera checks the moves; the IMU
    // alone (no camera) is Calibrate → General chassis tuning, its own page, which this pane points to in one line.
    function autoPane(){
      if(!globalThis.DeckFieldAuto?.create)return `<h2>Automatic calibration</h2><p class="hint" data-fc-autosoon>Automatic calibration is coming.</p>`;
      return null;}
    // The element DeckFieldAuto draws in, made and handed over once, and put back in the pane each time the entry opens.
    function showAuto(){if(!autoBox){autoBox=document.createElement('div');autoBox.className='fc-auto';autoBox.dataset.fcAuto='';
        try{autoInst=globalThis.DeckFieldAuto.create({box:autoBox,field:api,mode:'camera'})||null;}catch(e){autoBox.innerHTML=`<p class="notice bad">Automatic calibration did not start: ${esc(e?.message||e)}</p>`;}}
      if(autoBox.parentNode!==pane||pane.childNodes.length!==1){pane.replaceChildren(autoBox);}
      if(!autoShown){autoShown=true;try{autoInst?.shown?.(true);}catch{}}else try{autoInst?.refresh?.();}catch{}}
    function hideAuto(){if(autoShown){autoShown=false;try{autoInst?.shown?.(false);}catch{}}}
    function referencePane(inSetup=false){
      const R=reference(),key=referenceKey();
      if(!R||!key||st.source.kind==='sim')return '';
      const registered=R.registered(st,key),available=R.available(st,key);
      const number=(name,label)=>`<label>${label}<input type="number" step="any" inputmode="decimal" data-fc-reference="${name}"></label>`;
      return `${inSetup?'':'<h3 class="cal-group-title">Field reference</h3>'}
        ${registered?`<p>Independent field mark checked.${inSetup?'':' Use Start recording and Stop to keep the camera readings.'}</p>`:''}
        <details><summary>Check an independent field mark</summary>
          <p>Place the robot with its center and heading on marks you measured independently. Enter the pose from the marks while the robot holds still.</p>
          ${number('x','X (in)')}${number('y','Y (in)')}${number('heading','Heading (°)')}
          <div class="button-row"><button type="button" class="${guideDone&&!registered?'primary':'secondary'}" data-fc="reference-check">${guideDone&&!registered?'Check field mark':'Check pose'}</button></div>
        </details>
        ${available&&!inSetup?`<details><summary>Measure a recorded move</summary>
          <p>Choose the elapsed seconds at the still start and end of the same move in the ${r1(available.seconds)} s recording. Forward, left and counterclockwise are positive.</p>
          ${number('from','Start time (s)')}${number('to','End time (s)')}
          <div class="button-row"><button type="button" class="secondary" data-fc="reference-measure">Measure travel and turn</button></div>
        </details>`:''}
        <p class="hint" data-fc-reference-result role="status"></p>`;
    }
    function fieldReferenceAction(action){
      const R=reference(),key=referenceKey(),value=name=>pane.querySelector(`[data-fc-reference="${name}"]`)?.valueAsNumber;
      try{
        if(action==='reference-check'){
          st.knownPose=R.register(st,key,{x:value('x'),y:value('y'),heading:value('heading')},referenceFrames.key===key?referenceFrames.samples:[],time());
          save();referenceSaid='The measured field mark agrees with the camera pose.';advanceGuide(true);render();
        }else{
          const measured=R.travel(st,key,value('from'),value('to'));
          referenceSaid=`Forward ${r1(measured.forwardIn)} in · Left ${r1(measured.leftIn)} in · Turn ${r1(measured.turnDegrees)}°.`;
        }
      }catch(e){referenceSaid=e.message;}
      const message=pane.querySelector('[data-fc-reference-result]');if(message)message.textContent=referenceSaid;
    }
    function setupReferencePane(){
      if(!fieldReady()||!robotReady())return `${pageHeading('Field reference')}<p>Confirm the field corners and the roof tag before checking an independent mark.</p>`;
      const confirm=st.source.kind==='sim'
        ?'<p>The demo has a known field position. Use it to simulate the field check.</p><div class="button-row"><button type="button" class="primary" data-fc="demo-reference">Use demo reference</button></div>'
        :referencePane(true);
      return `${pageHeading('Field reference')}${confirm}`;
    }
    function watchPane(){const cam=cameraNow(),plan=o.plan?.()||{};
      if(!cam)return `${pageHeading('Watch')}<p class="hint">Check the field corners first, so Torque knows where the field is.</p><div class="button-row"><button type="button" class="primary" data-fc-go="field">Open Field and tag</button></div>`;
      const r=(k,label,unit)=>`<div class="fc-reading"><dt>${label}</dt><dd><span class="reading" data-fc-read="${k}">–</span> <small>${unit}</small></dd></div>`;
      const what=plan.samples?`The run is compared with “${esc(plan.name||'the route')}” from Simulate.`:plan.ticked&&!plan.active?`“${esc(plan.name)}” is the Field camera run. Open it in Simulate → Run &amp; review and run it there, so Torque has its plan to compare with.`
        :`Run “${esc(plan.name||'the route')}” in Simulate → Run &amp; review first, so Torque has its plan to compare with.`;
      const list=compare?(compare.findings.length?`<ul class="fc-findings">${compare.findings.map(x=>`<li>${esc(x.text)}</li>`).join('')}</ul>`:compare.problems.length?compare.problems.map(p=>`<p class="notice warn">${esc(p)}</p>`).join(''):'<p class="hint">The robot drove the route as Simulate planned it.</p>'):'';
      return `${pageHeading('Watch')}<dl class="fc-readings">${r('x','X','in')}${r('y','Y','in')}${r('heading','Heading','°')}${r('speed','Speed','in/s')}${reference()?.registered(st,referenceKey())?r('elapsed','Recording time','s'):''}</dl>
        ${note==='size'?'<p class="notice warn">The picture is a different size from when Torque found the field. Press Find the field again.</p>':''}
        ${o.saveCameraVideo&&st.source.kind!=='sim'?'<label class="check-row"><input type="checkbox" data-fc-video-optin'+(watchOptIn?' checked':'')+'>Include video from this camera</label>':''}
        <div class="button-row"><button type="button" class="secondary" data-fc="record">${rec.on?'Stop':'Start recording'}</button></div><p class="hint" role="status" data-fc-rec>${esc(recSaid)}</p>
        ${watchOffer?'<div class="button-row"><button type="button" class="secondary" data-fc="video-save"'+(videoSaving?' disabled':'')+'>Save camera video</button></div>':''}
        ${videoSaid?`<p class="hint" role="status">${esc(videoSaid)}</p>`:''}
        ${st.recording?.video?`<p class="hint">Video saved as ${esc(st.recording.video.name)}.</p>`:''}
        <p class="hint">Recording starts when the robot moves and stops once it has been still for 2 seconds.</p>
        ${referencePane()}
        <h3 class="cal-group-title">Compared with the plan</h3><p class="hint">${what}</p>${plan.samples?'':'<div class="button-row"><button type="button" class="secondary" data-fc-go="run">Open Run &amp; review</button></div>'}
        ${list}${compare?'<p class="hint fc-legend"><i class="fc-key-plan"></i> Planned <i class="fc-key-run"></i> Driven</p>':''}`;}
    let renderQueued=false,paneHtml='';const renderSoon=()=>{if(renderQueued)return;renderQueued=true;queueMicrotask(()=>{renderQueued=false;render();});};
    function render(){if(!shown)return;
      const changed=rail.dataset.page!==view;
      const focusHeading=changed&&guideDone&&pane.contains(document.activeElement);
      if(changed){
        pane.scrollTop=0;
        if(!box.hidden)box.closest('#cal-field-content')?.scrollTo(0,0);
        rail.dataset.page=view;
        for(const b of rail.querySelectorAll('[data-fc-fallback]'))b.setAttribute('aria-pressed',String(b.dataset.fcFallback===(view==='setup'?'field':view)));
      }
      const content=view==='camera'?cameraPane():view==='setup'?setupPane():view==='field'?fieldPane():view==='robot'?robotPane():
        view==='reference'?setupReferencePane():view==='complete'?setupCompletePane():view==='auto'?autoPane():watchPane();
      const tagTools=view==='field'?'<div class="button-row"><button type="button" class="text-button" data-fc-view="setup">Tag printing and sizes</button></div>':'';
      const html=content===null?null:content+tagTools+(guideDone?editSetup():'');
      if(html===null){paneHtml='';showAuto();}
      else{hideAuto();
        // Typing is not interrupted: while a box in the pane has focus it is left as it is, and drawn again once focus leaves it.
        const typing=!changed&&pane.contains(document.activeElement)&&document.activeElement.matches?.('input');
        if((paneHtml!==html||autoBox?.parentNode===pane)&&!typing){
          const open=new Set([...pane.querySelectorAll('details[data-fc-extra][open]')].map(d=>d.dataset.fcExtra));
          const checking=pane.querySelector('[data-fc-reference]')?.closest('details');
          paneHtml=html;pane.innerHTML=html;
          for(const d of pane.querySelectorAll('details[data-fc-extra]'))d.open=open.has(d.dataset.fcExtra);
          const referenceDetails=pane.querySelector('[data-fc-reference]')?.closest('details');
          if(referenceDetails)referenceDetails.open=(!changed?checking?.open:undefined)??(view==='reference'||!reference()?.registered(st,referenceKey()));
          const referenceResult=pane.querySelector('[data-fc-reference-result]');if(referenceResult)referenceResult.textContent=referenceSaid;
          if(focusHeading)pane.querySelector('h2')?.focus({preventScroll:true});
        }}
      // A mirrored camera's own picture is shown turned back, as its tags are read.
      video.classList.toggle('fc-flip',st.source.kind==='local'&&st.source.mirrored);
      if(view==='watch')readings();paintFps();paintTrack();relayout();}

    // ---- what the person does
    function makeFiles(kind){makeSaid='';
      const tags=[{id:st.make.robot,role:'robot'},...st.make.corners.slice(0,4).map(id=>({id,role:'corner'}))];
      void Promise.resolve(o.native?.makeFiles?.({kind,sizeMm:st.tags.sizeMm,tags})).then(r=>{makeSaid=r?.folder?`Saved ${r.files?.length||'the'} files to ${r.folder}.`:'';render();},x=>{makeSaid=`They were not saved: ${x?.message||x}`;render();});}
    box.addEventListener('click',e=>{const t=e.target.closest?.('[data-fc-fallback],[data-fc-view],[data-fc-src],[data-fc-place],[data-fc-quality],[data-fc-fit],[data-fc-pires],[data-fc-printed],[data-fc-kind],[data-fc-red],[data-fc-pick],.fc-piece.pick[data-fc-tag],[data-fc],[data-fc-go],[data-fc-edit]');if(!t)return;
      if(t.dataset.fcEdit&&Object.hasOwn(editPages,t.dataset.fcEdit)){
        setView(t.dataset.fcEdit);drawField();return render();
      }
      if(t.dataset.fcFallback||t.dataset.fcView||t.dataset.fcGo){const v=t.dataset.fcFallback||t.dataset.fcView||t.dataset.fcGo;if(v==='run')return void o.toRun?.();const was=view;setView(v);if(was==='field'||v==='field'||was==='robot'||v==='robot')drawField();return render();}
      if(t.dataset.fcSrc){if(st.cameraChoiceMade&&t.dataset.fcSrc===st.source.kind)return;switchSource(t.dataset.fcSrc);return;}
      if(t.dataset.fcPlace){if(t.dataset.fcPlace===st.source.placement)return;st.source.placement=t.dataset.fcPlace;save();resetPicture();drawField();return render();}
      if(t.dataset.fcQuality){if(t.dataset.fcQuality===st.source.quality)return;st.source.quality=t.dataset.fcQuality;save();resetPicture();drawField();return render();}
      if(t.dataset.fcFit){if(t.dataset.fcFit===st.tags.fit)return;st.tags.fit=t.dataset.fcFit;return tagsChanged();}
      if(t.dataset.fcPires)return void piResolution(t.dataset.fcPires);
      if(t.dataset.fcPrinted){const yes=t.dataset.fcPrinted==='yes';st.setup.printed=yes;makeSaid='';save();if(yes){view='field';drawField();}return render();}
      if(t.dataset.fcKind){st.setup.kind=t.dataset.fcKind==='one'?'one':'two';makeSaid='';save();return render();}
      const red=t.dataset.fcRed??t.dataset.fcPick??(t.matches('.fc-piece.pick')?t.dataset.fcTag:undefined);if(red!==undefined)return redLeft(Number(red));
      const a=t.dataset.fc;
      if(a==='resume-guide'){advanceGuide();drawField();return render();}
      if(a==='open-check'){advanceGuide(true);return render();}
      if(a==='demo-reference'&&st.source.kind==='sim'&&fieldReady()&&robotReady()){
        st.demoReference=demoKey();save();advanceGuide(true);return render();}
      if(a==='find'){if(!st.cameraChoiceMade){setView('camera');return render();}return startFind();}
      if(a==='survey'){
        const points=[0,1,2,3].map(i=>Object.fromEntries(['x','y','z','yaw'].map(k=>[k,pane.querySelector(`[data-survey="${i}-${k}"]`).valueAsNumber])));
        if(points.some(p=>!Object.values(p).every(finite)||p.z<0||p.z>48||[p.x,p.y].some(v=>v<-12||v>FIELD+12))){const field=pane.querySelector('[data-survey]');field.setCustomValidity('Enter finite coordinates around this field and a height between 0 and 48 inches.');field.reportValidity();field.setCustomValidity('');return;}
        st.tags.corners.survey=points;st.camera=null;st.setup.fieldOk=false;save();resetPicture();drawField();return render();}
      if(a==='field-yes'){if(!cameraNow()||!known())return;st.setup.fieldOk=true;save();advanceGuide();drawField();return render();}
      // No, fix it: the team presses red's left, on the frames of the last find, or on a new find's after a restart.
      if(a==='field-no'){if(!known())return;st.setup.fieldOk=false;save();
        if(!lastFind)return startFind(true);
        asking={frames:lastFind.frames,img:lastFind.img,corners:{ids:[...st.tags.corners.ids],turns:[...st.tags.corners.turns],known:false},why:'fix'};found={...found,asking:true};drawField();return render();}
      if(a==='robot-done'){if(rid()===null)return;st.setup.robotSet=true;save();advanceGuide();return render();}
      if(a==='unlock'){unlocked=true;return render();}
      if(a==='lock'){unlocked=false;st.tags.sizeMm=64;st.tags.fit='walls';st.tags.robot.yaw=0;return tagsChanged();}
      if(a==='make')return makeFiles(st.setup.kind==='one'?'one-colour':'two-colour');
      if(a==='retry'){camErr='';stopLocal();void startLocal();return render();}
      if(a==='pi-stop'){piStop();piState={on:false,busy:false,said:'',error:''};resetPicture();return render();}
      if(a==='reference-check'||a==='reference-measure')return fieldReferenceAction(a);
      if(a==='record'){if(rec.on)stopWatch(true);else startWatch();return;}
      if(a==='video-save')return void saveWatchVideo();
      if(a==='pi-files'){piSaid='';void Promise.resolve(o.native?.savePiFiles()).then(p=>{piSaid=p?`Saved to ${p}. Copy that folder to the Pi.`:'';render();},x=>{piSaid=`They were not saved: ${x?.message||x}`;render();});return;}
});
    // A tag in the camera's picture is pressed on pointer down: the picture is drawn again with every frame.
    over.addEventListener('pointerdown',e=>{const t=e.target.closest?.('[data-fc-pick]');if(t){e.preventDefault();redLeft(Number(t.dataset.fcPick));}});
    box.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches?.('.fc-piece.pick[data-fc-tag]')){e.preventDefault();redLeft(Number(e.target.dataset.fcTag));}});
    box.addEventListener('change',e=>{const t=e.target;
      if(t.matches('[data-fc-video-optin]')){watchOptIn=t.checked;return;}
      if(t.matches('[data-fc-device]')){const d=devices.find(x=>x.id===t.value);stopSources();st.source.deviceId=t.value;st.source.label=d?.label||'';save();resetPicture();void startLocal();return render();}
      if(t.matches('[data-fc-size]')){const v=t.valueAsNumber;if(finite(v)&&v>=20&&v<=300)st.tags.sizeMm=v;return tagsChanged();}
      if(t.matches('[data-fc-r]')){const k=t.dataset.fcR,v=t.valueAsNumber;
        if(k==='sizeMm'||k==='height'){const [lo,hi]=k==='sizeMm'?[20,300]:[.1,48];if(finite(v)&&v>=lo&&v<=hi)st.tags.robot[k]=v;return tagsChanged();}
        if(k==='yaw')st.tags.robot.yaw=finite(v)?wrap(v):0;else st.tags.robot[k]=finite(v)?clamp(v,-30,30):0;return tagsChanged();}
      if(t.matches('[data-fc-foot]')){if(finite(t.valueAsNumber)&&t.valueAsNumber>=1&&t.valueAsNumber<=48){const rb=dims();st.robotSize.footprint={length:rb.length,width:rb.width,...st.robotSize.footprint,[t.dataset.fcFoot]:t.valueAsNumber};save();}return;}
      if(t.matches('[data-fc-height]')){const v=t.valueAsNumber;st.cameraHeight=finite(v)&&v>0?clamp(v,1,600):null;save();return;}});
    // The tag's mark in the example picture follows Left and Forward as they are typed.
    box.addEventListener('input',e=>{const t=e.target;if(!t.matches?.('[data-fc-r="dx"],[data-fc-r="dy"]'))return;const v=t.valueAsNumber;if(!finite(v))return;
      const keep=st.tags.robot[t.dataset.fcR];st.tags.robot[t.dataset.fcR]=clamp(v,-30,30);const fig=pane.querySelector('[data-fc-rtag]');if(fig)fig.outerHTML=tagPicHtml();st.tags.robot[t.dataset.fcR]=keep;});
    pane.addEventListener('focusout',()=>setTimeout(()=>{if(shown&&!pane.contains(document.activeElement))render();},0));
    box.addEventListener('submit',e=>{if(!e.target.matches('[data-fc-piform]'))return;e.preventDefault();const v=box.querySelector('[data-fc-pi]')?.value||'';st.source.pi=v.trim();save();piStop();resetPicture();void piConnect();});
    function tagsChanged(){delete st.demoReference;save();asking=null;drawField();render();}
    // What Automatic calibration reads (see the header).
    const api=Object.freeze({fieldSize:FIELD,pose:posed,onPose(fn){if(typeof fn!=='function')return ()=>{};poseFns.add(fn);return ()=>{poseFns.delete(fn);};},fieldReady,robotReady,layout:()=>lay()});
    // The example picture's facts. Read once; until they and the picture arrive (or if they never do) a plain robot stands in.
    function loadTagPic(){if(tagPicOk!==null||typeof XMLHttpRequest!=='function')return;tagPicOk=false;
      try{const x=new XMLHttpRequest();x.open('GET','assets/calibrate/robot-tag-top.json');x.onload=()=>{try{const m=JSON.parse(x.responseText);
          if(!(Array.isArray(m.size)&&m.size.every(v=>v>0)))return;const img=new Image();img.onload=()=>{tagPic=m;tagPicOk=true;paneHtml='';render();};img.src='assets/calibrate/robot-tag-top.avif';}catch{}};
        x.onerror=()=>{};x.send();}catch{}}
    function resetPicture(){cancelCameraVideo();linePose=null;ignoreThrough=seq;videoAt=-1;referenceRun=null;referenceSaid='';referenceFrames={key:'',samples:[]};lastDets=[];lastAt=0;firstAt=0;readAt=0;blank=0;flipTry=false;over.innerHTML='';canvas.hidden=true;video.hidden=true;$('[data-fc-nopic]').hidden=false;track={pose:null,seenAt:0,trail:[]};finding=lastFind=found=asking=null;note='';delete stage.dataset.pose;paintSeen();paintTrack();}
    function switchSource(k){stopSources();delete st.demoReference;st.source.kind=k;st.cameraChoiceMade=true;save();resetPicture();camErr='';piState={on:false,busy:false,said:'',error:''};
      if(k==='sim')advanceGuide();drawField();sync();render();}

    // ---- on and off: nothing runs while the page is hidden or Calibrate is left
    const active=()=>shown&&!(typeof document!=='undefined'&&document.hidden);
    function stopSources(){if(rec.manual)stopWatch(false);cancelCameraVideo();stopLocal();piStop();}
    function kick(){if(active()&&st.cameraChoiceMade&&!timer)timer=setTimeout(loop,0);}
    function sync(){if(!active()){if(timer){clearTimeout(timer);timer=0;}ignoreThrough=seq;videoAt=-1;stopSources();referenceRun=null;simLast=0;if(finding){finding=null;}if(rec.on&&rec.stop())recorded();busy=false;return;}
      if(st.source.kind==='local')void startLocal();if(!o.native?.manualPi&&st.source.kind==='pi'&&st.source.pi&&!piState.on&&!piState.busy&&!piState.error)void piConnect();kick();}
    if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(!shown)return;sync();render();});
    function lineFrame(){const cam=cameraNow();
      if(!cam||!active()||cam.width!==size.w||cam.height!==size.h||time()-lastAt>.4||!reference()?.registered(st,referenceKey())||!reference().aligned(S(),cam,lay(),lastDets))return null;
      const image=document.createElement('canvas');image.width=cam.width;image.height=cam.height;const c=image.getContext('2d');
      if(st.source.kind==='local'){if(video.readyState<2||video.videoWidth!==cam.width||video.videoHeight!==cam.height)return null;if(st.source.mirrored){c.translate(cam.width,0);c.scale(-1,1);}c.drawImage(video,0,0);}
      else c.drawImage(canvas,0,0);
      return {image,camera:cam,dependency:referenceKey(),at:new Date().toISOString()};}
    function videoScope(scope){return active()&&target===o.store.key?.()&&(scope==='line'?lineMode:!lineMode&&view==='watch');}
    function cameraTrack(){return stream?.getVideoTracks?.()[0];}
    function videoAvailable(scope){
      if(!videoScope(scope)||!globalThis.DeckFieldCameraVideo?.format()||typeof MediaStream!=='function'||time()-lastAt>.6||
        !reference()?.registered(st,referenceKey()))return false;
      return st.source.kind==='local'?cameraTrack()?.readyState==='live'
        :st.source.kind==='pi'&&piState.on&&!canvas.hidden&&typeof canvas.captureStream==='function';
    }
    function cancelCameraVideo(){
      mediaEpoch++;
      const capture=mediaCapture;mediaCapture=null;capture?.cancel();
      watchOptIn=false;watchOffer=null;videoSaid='';
    }
    function beginCameraVideo(scope){
      if(mediaCapture||!videoAvailable(scope))throw Error('Video is unavailable for this camera right now.');
      const epoch=mediaEpoch,source=st.source.kind,dependency=referenceKey(),registration=st.knownPose.at,kind=sourceKey(st);
      const owned=source==='pi',input=owned?canvas.captureStream(12):stream,track=input?.getVideoTracks?.()[0];
      const still=()=>epoch===mediaEpoch&&videoScope(scope)&&kind===sourceKey(st)&&dependency===referenceKey()&&registration===st.knownPose?.at&&
        (owned?piState.on&&time()-lastAt<2:input===stream);
      const record=globalThis.DeckFieldCameraVideo.record({track,owned,source,dependency,still});
      mediaCapture=record;
      void record.done.then(()=>{if(mediaCapture===record)mediaCapture=null;});
      return record;
    }
    function setView(v){if(view==='watch'&&v!=='watch'&&rec.manual)stopWatch(false);view=v;}
    const demoKey=()=>`${sourceKey(st)}:${st.camera?.at||''}`;
    function setupProgress(){
      const demo=st.source.kind==='sim'&&st.cameraChoiceMade===true;
      const referenceChecked=demo?st.demoReference===demoKey()||st.demoReference==='saved-demo':reference()?.registered(st,referenceKey());
      const todo=!st.cameraChoiceMade||!cameraNow()&&!cameraConnected()?['camera',1,'Choose a camera']
        :!fieldReady()?['field',2,'Check the field corners']
        :!robotReady()?['robot',3,'Check the roof tag']
        :!referenceChecked?['reference',4,demo?'Use the demo reference':'Check a measured field mark']:null;
      return {next:todo?.[0],step:todo?.[1],label:todo?.[2],total:4,complete:!todo,demo};
    }
    function advanceGuide(finish=false){
      if(!guideDone)return;
      const p=setupProgress();
      const next=p.next||'complete';
      if(view!==next)setView(next);
      if(finish&&p.complete)guideDone(p);
    }
    function guideSetup(done,page){
      guideDone=done;
      const editor=pane.querySelector('[data-fc-extra="setup-edit"]');
      if(editor)editor.open=false;
      if(page)setView(page);else advanceGuide();
      drawField();render();
    }
    function guideProgress(){
      if(!guideDone)return '';
      const p=setupProgress();
      if(p.complete)return view==='complete'?'':'<button type="button" class="text-button" data-fc="resume-guide">Back to setup summary</button>';
      const wayForward=view==='camera'&&p.next==='field'&&cameraConnected();
      return `<p class="hint" data-fc-guide role="status">Step ${p.step} of ${p.total} · ${p.label}</p>${view!==p.next&&!wayForward?'<button type="button" class="text-button" data-fc="resume-guide">Resume setup</button>':''}`;
    }
    function setLineMode(on){
      if(lineMode===on)return;
      if(on&&rec.manual)stopWatch(false);cancelCameraVideo();
      lineMode=on;linePose=null;if(on&&view==='auto'){view='camera';hideAuto();render();}}
    function shownFn(on){on=!!on;if(on===shown)return;shown=on;if(!on)hideAuto();if(on){loadTagPic();laid='';st=settings(o.store.get());if(st.recording&&!compare){const run=unpack(st.recording.samples);if(run.length)compareNow(run);}piState={on:false,busy:false,said:'',error:''};drawField();render();}sync();}
    function syncTarget(){const next=o.store.key?.();if(next===target)return;
      hideAuto();stopSources();target=next;st=settings(o.store.get());rec=recorder();finding=lastFind=compare=null;
      recSaid=makeSaid=piSaid=camErr='';simClock=simLast=0;laid='';resetPicture();
      if(shown){drawField();render();sync();}}
    return {shown:shownFn,syncTarget,setLineMode,lineFrame,linePose:()=>active()&&lineMode&&linePose&&time()-linePose.t<.35?linePose:null,
      setupProgress,guideSetup,endGuide(){guideDone=null;},
      lineVideo:{available:()=>videoAvailable('line'),begin:()=>beginCameraVideo('line')},
      setupView(v){setView(v);drawField();render();},dimensions:dims,refresh(){if(!shown)return;drawField();render();},field:api,state:()=>({st,view,found,asking,track,compare,recording:rec.on})};}

  return {create,tuningNav,settings,robotSize,layoutOf,simLayout,simShapes,tagPx,smallTags,sizeWords,noTagWords,sizesAfterFind,numberWords,robotWords,rolesWords,fit,quality,cameraWords,decimate,pack,unpack,simPose,recorder,sourceKey,SIM,QUALITY,SIM_ORDER,SIM_TURNS};
});
