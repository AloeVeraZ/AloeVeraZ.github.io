(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DeckWiring=api;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // The robot's wiring in Setup: what is plugged into each hub port (DeckHardware rows, planned ports and problems), the
  // editors for one device and its sensors, the hubs on the robot and a read-only summary of the whole configuration.
  // project.robot.wiring keeps only what the team set; an empty choice means Deck picks it (shown with what it picked).
  const H=()=>globalThis.DeckHardware||(typeof require==='function'?require('./sim-hardware.js'):null);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const ORDER=['motor','encoder','servo','analog','digital','i2c'];
  // Rows (with planned ports), problems and the stored wiring for one project; the same inputs give the same object.
  let memo={key:'',value:null};
  // ---- two chassis items on one part ----
  // Each wheel or module, pod and board is a part of its own: two items placed on the same spot (a wheel clicked for another
  // wheel's item, typed numbers, an old setup, a CAD imported again) are a clash. Wheels within half an inch of each other,
  // pods or boards within a quarter. Positions in the robot frame. Returns [{kind, noun, a:{item, title}, b:{item, title}}];
  // item is the Mechanisms item's key under chassis: (frontLeft, pinpoint:x, pod:perp, controller, pinpoint, otos).
  const CLASH_IN={wheel:.5,pod:.25,board:.25};
  function placedParts(p,given=null){const C=globalThis.DeckSimConfig||require('./sim-config.js'),P=SP(),r=p?.robot||{},loc=p?.sensors?.localization,out=[];if(p?.controller&&p.controller!=='ftc')return out;
    let rows=given||[];if(!given)try{rows=state(p).rows;}catch{}const module=rows.some(x=>x.role==='steer'),c=C.turnCentre(r);
    for(const row of rows.filter(x=>x.role==='drive'&&!/B$/.test(x.key))){const k=row.key.replace(/^robot\./,''),at=r.wheelPos?.[k];if(!at||!Number.isFinite(at.x)||!Number.isFinite(at.y))continue;
      out.push({kind:'wheel',item:k,title:`${row.label.replace(/ drive motor$/,'').replace(/, motor 1$/,'').replace(/ drive$/,'')} ${module?'module':'wheel'}`,x:at.x,y:at.y});}
    for(const q of podsOf({project:p}))if(Number.isFinite(q.x)&&Number.isFinite(q.y))out.push({kind:'pod',item:q.key,title:q.title,x:q.x+c.x,y:q.y+c.y});
    const b=P.of(r,C),boardAt=(key,item,title)=>{const q=b[key];if(!q.placed)return;const m=P.middle(q);if(Number.isFinite(m.x)&&Number.isFinite(m.y))out.push({kind:'board',item,title,x:m.x,y:m.y,...(Number.isFinite(m.z)?{z:m.z}:{})});};
    // Each board under its own item; the one holding the robot's IMU is placed by the IMU's record (DeckSensorPlace.imuBoard).
    const imuAt=P.imuBoard(r),itemOf=id=>id==='control'?'controller':id,named=id=>id==='control'?'Control Hub':P.boardTitle(r,id);
    boardAt('imu',itemOf(imuAt),imuAt==='control'?{controlHub:'Control Hub',expansionHub:'Expansion Hub'}[b.imu.kind]||P.KINDS[b.imu.kind].short:named(imuAt));if(loc==='fused')boardAt('pinpoint','pinpoint','goBILDA Pinpoint');
    for(const id of P.boardIds(r))if(id!==imuAt)boardAt(id,itemOf(id),named(id));
    if(loc==='optical'&&(r.odometry?.otos||r.sensorPlace?.otos))out.push({kind:'board',item:'otos',title:'SparkFun OTOS',x:b.otos.x,y:b.otos.y});
    return out;}
  function clashes(p,rows=null){const parts=placedParts(p,rows),out=[];
    for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length;j++){const a=parts[i],q=parts[j];if(a.kind!==q.kind||Math.hypot(a.x-q.x,a.y-q.y)>CLASH_IN[a.kind])continue;
      // Boards are often stacked (an Expansion Hub over the Control Hub): with both heights known and an inch apart, they are not on one place.
      if(a.kind==='board'&&Number.isFinite(a.z)&&Number.isFinite(q.z)&&Math.abs(a.z-q.z)>=1)continue;
      out.push({kind:a.kind,noun:a.kind==='wheel'?(/module$/.test(a.title)?'module':'wheel'):a.kind==='pod'?'pod':'board',a:{item:a.item,title:a.title},b:{item:q.item,title:q.title}});}
    return out;}
  // What an item in a clash says, one plain sentence each.
  const clashSaid=c=>c.kind==='board'?`${c.a.title} and ${c.b.title} are both in the same place. Each needs its own, so click this board on the model, or type where it is.`:`${c.a.title} and ${c.b.title} are both on the same ${c.noun}. Each needs its own, so click this ${c.noun} on the model, or type where it is.`;
  // The item already placed on the part at (x, y) (robot inches), of that kind, other than the one being placed, or null.
  function placedAt(p,kind,x,y,but){if(!Number.isFinite(x)||!Number.isFinite(y))return null;const tol=kind==='wheel'?1:.6;return placedParts(p).find(q=>q.kind===kind&&q.item!==but&&Math.hypot(q.x-x,q.y-y)<=tol)||null;}
  function state(project){
    const p=project||{},key=JSON.stringify([p.controller,p.robot,p.sensors,p.mechanisms,p.kinematics?.joints,p.kinematics?.actuators]);if(memo.key===key)return memo.value;
    const D=H();let value;
    try{const wiring=D.wiringOf(p.robot),raw=p.controller==='motionmodule'?[]:D.rows(p),rows=D.placed(raw,wiring),problems=D.conflicts(raw,wiring,p.mechanisms?.enabled?p.mechanisms:{});value={wiring,rows,problems,error:null};
      // Two chassis items on one part are red too, so what waits on Setup's red values waits on them.
      try{for(const c of clashes(p,rows))problems.push({level:'red',keys:[c.a.item,c.b.item].map(k=>'chassis:'+k),text:clashSaid(c),clash:c});}catch{}}
    catch(e){value={wiring:D.wiringOf(p.robot),rows:[],problems:[],error:e.message};}
    value.project=p;memo={key,value};return value;}
  // BIOBUZZ, section 12. Bench setups can exceed competition limits. Show what Setup
  // knows on both Export pages, without treating missing device data as a pass.
  function competitionHtml(project,usb){
    if(project.controller==='motionmodule')return '<p class="cal-sense-note">MotionModule is for practice. FTC requires a Control Hub or an Android phone with an Expansion Hub (R701).</p>';
    const st=state(project),notes=st.problems.filter(p=>p.level==='limit'||p.check||p.rule==='R701').map(p=>p.text);
    if(st.error)notes.push('Check the wiring in Setup. Torque could not count the motors and servos.');
    const m=project.mechanisms,game=m?.enabled?[...(m.intakes||[]),...(m.shooters||[])]:[],joints=project.kinematics?.joints||[];
    const catalog=globalThis.DeckMechCatalog||require('./sim-mech-catalog.js');
    for(const item of catalog.ITEMS)if(item.legal&&(game.some(x=>x.kit===item.id)||joints.some(j=>item.sku&&j.product?.sku===item.sku)))
      notes.push(`${item.name} (${item.sku}). Check how you used the kit with your inspector. R301 restricts ready-made major mechanisms designed for game tasks. R303 limits off-the-shelf mechanisms to one degree of freedom unless exempt.`);
    for(const row of usb?.devices||[])if(!row.hidden&&row.legal?.sure&&row.legal.ok===false)
      notes.push(`${row.name} (${row.legal.rule}). ${row.legal.text}`);
    const actuators=globalThis.DeckActuators||require('./sim-actuators.js');
    for(const model of new Set(st.rows.map(row=>actuators.MODELS[row.model])))if(model?.legal===false&&model.kind==='linear')
      notes.push(`Bring the 6 V specifications for the ${model.short} to inspection. Linear servos must draw at most 1 A at stall (R502).`);
    return [...new Set(notes)].map(note=>`<p class="cal-sense-note">${esc(note)}</p>`).join('')+
      '<p class="hint">BIOBUZZ allows 8 motors and 8 servos across all configurations at an event (R503). Before a match, disconnect this computer and use the FTC Driver Station app on an approved Android device (R704, R901).</p>';
  }
  const problemsOf=(st,key)=>st.problems.filter(x=>x.keys.includes(key));
  const red=(st,test)=>st.problems.filter(x=>x.level==='red'&&x.keys.some(test));
  // The setup step a device belongs to: the drivetrain and its sensors on Robot, everything else on Mechanisms.
  const stepOf=key=>/^robot\./.test(key)?'robot':'mechanisms';
  // ---- choices ------------------------------------------------------------------------------------------------------
  // The types a device may be, by what it does: a roller on a DC motor or a continuous servo, a feeder that spins or a
  // servo that pushes or gates... Setting one sets the mechanism (setKind in Setup); the Model list then shows that type.
  const TYPES={drive:[['dcmotor','DC motor']],flywheel:[['dcmotor','DC motor']],roller:[['dcmotor','DC motor'],['crservo','Continuous'],['servo','Set position (can’t keep a roller spinning)',true]],ramp:[['servo','Set position'],['linear','Linear'],['crservo','Continuous'],['dcmotor','DC motor']],kicker:[['servo','Set position'],['linear','Linear']],
    hood:[['servo','Set position'],['linear','Linear']],feeder:[['dcmotor','DC motor'],['crservo','Continuous'],['pusher','Set position, as a pusher'],['gate','Set position, as a gate']],
    turret:[['dcmotor','DC motor'],['servo','Set position'],['crservo','Continuous']],steer:[['crservo','Continuous'],['servo','Set position'],['dcmotor','DC motor']]};
  function typeOf(row,st){if(row.role==='feeder'){const s=st.project?.mechanisms?.shooters?.[row.setting?.index];return {motor:'dcmotor',crservo:'crservo',pusher:'pusher',gate:'gate'}[s?.indexerKind]||row.kind;}return row.kind;}
  function typeSelect(row,st){const list=TYPES[row.role];if(!list||/^kin\./.test(row.key))return '';const now=typeOf(row,st),servos=list.filter(([k])=>k!=='dcmotor'),motor=list.some(([k])=>k==='dcmotor'),isServo=now!=='dcmotor',id=esc(row.key);
    // Motor or servo first; a servo then says which kind. Choosing Servo takes the row's first kind of servo.
    const first=[...(motor?[['dcmotor','DC motor']]:[]),...(servos.length?[[isServo?now:servos[0][0],'Servo']]:[])];
    return `<div><label for="wire-type-${id}">Runs on</label><select id="wire-type-${id}" data-wire-kind="${id}"${first.length<2?' disabled title="Torque’s robot code runs this on only one kind of device."':''}>${first.map(([k,l])=>`<option value="${k}"${k===now?' selected':''}>${esc(l)}</option>`).join('')}</select></div>${isServo&&servos.length>1?`<div><label for="wire-servo-${id}">Servo type</label><select id="wire-servo-${id}" data-wire-kind="${id}">${servos.map(([k,l,off])=>`<option value="${k}"${k===now?' selected':''}${off?' disabled':''}>${esc(l)}</option>`).join('')}</select></div>`:''}`;}
  // Models a row may run on: its kind (a servo row may take a linear servo when its role allows one), grouped by maker.
  function modelChoices(row){
    const D=H(),role=D.ROLES[row.role];if(!role||!role.kinds.length)return [];
    const kinds=role.kinds.filter(k=>k===row.kind);
    return D.ACTUATORS.filter(m=>kinds.includes(m.kind));}
  const groupOf=m=>m.family||(m.name.split(/\s/)[0]);
  function modelSelect(row){
    const list=modelChoices(row);if(!list.length)return '';const groups=new Map();for(const m of list){const g=groupOf(m);if(!groups.has(g))groups.set(g,[]);groups.get(g).push(m);}
    const opts=[...groups].map(([g,ms])=>`<optgroup label="${esc(g)}">${ms.map(m=>`<option value="${esc(m.id)}"${m.id===row.model?' selected':''}>${esc(m.short||m.name)}${m.legal===false?' (not pre-verified)':''}</option>`).join('')}</optgroup>`).join('');
    return `<div><label for="wire-model-${esc(row.key)}">Model</label><select id="wire-model-${esc(row.key)}" data-wire-model="${esc(row.key)}"><option value="">Not set</option>${opts}</select></div>`;}
  // Ports of a family on the hubs the robot has, with who is on each now.
  function portChoices(family,st,{skip}={}){
    // The Control Hub and at least one Expansion Hub, always: Simulate is for planning the wiring, so every port can be picked
    // (picking an Expansion Hub port gives the robot one).
    const D=H(),w=st.wiring,hubs=D.hubIds(w),out=[];if(!hubs.some(h=>D.hubKind(h)==='expansion'))hubs.splice(1,0,'expansion');
    const n=(hub)=>D.hubSpec(hub)[family==='encoder'?'encoder':family]||0;
    for(const hub of hubs)for(let i=0;i<n(hub);i++){if(family==='i2c'&&hub==='control'&&i===0)continue;const p=family==='i2c'?{hub,bus:i}:{hub,port:i};
      const on=st.rows.filter(r=>r.key!==skip&&r.hub===hub&&(r.family===family||family==='motor'&&r.family==='encoder'||family==='encoder'&&r.family==='motor')&&(family==='i2c'?r.bus===i:r.port===i)).map(r=>r.name);
      out.push({value:`${hub}:${i}`,label:`${D.portLabel(p,family,w)}${on.length?` · ${[...new Set(on)].join(', ')}`:''}`});}
    return out;}
  // One motor or servo can power several mechanisms: this device has its own, or runs on another's. A shared one sets only
  // the speed its mechanism turns at.
  const twin=(row,r)=>row.role==='feeder'&&r.role==='feeder';
  const mateOf=(row,st)=>st.rows.find(r=>r.key!==row.key&&r.family===row.family&&r.name===row.name&&!['sensor','pod','imu'].includes(r.role)&&!twin(row,r))||null;
  function shareSelect(row,st){const mates=row.family==='motor'||row.family==='servo'?shareable(row,st).filter(r=>!['drive','steer'].includes(r.role)&&!twin(row,r)):[],word=row.family==='servo'?'servo':'motor',shared=mateOf(row,st);if(!mates.length||['drive','steer'].includes(row.role))return '';
    return `<div><label for="wire-share-${esc(row.key)}">Powered by</label><select id="wire-share-${esc(row.key)}" data-wire-share="${esc(row.key)}"><option value=""${shared?'':' selected'}>Its own ${word}</option>${mates.map(r=>`<option value="${esc(r.key)}"${shared?.key===r.key?' selected':''}>Same ${word} as ${esc(r.label.toLowerCase())}</option>`).join('')}</select></div>`;}
  // How fast it turns, from its model and the CAD's ratios, and the team's to change. A flywheel's own speed is on its card, unless it shares a motor.
  function rpmInput(row,st){if(!['flywheel','roller','feeder'].includes(row.role)||row.role==='flywheel'&&!mateOf(row,st)||row.kind!=='dcmotor'&&row.kind!=='crservo')return '';const m=st.project?.mechanisms,j=(st.project?.kinematics?.joints||[]).find(x=>row.joints?.includes(x.id));if(row.role!=='flywheel'&&!j)return '';const rpm=row.role==='flywheel'?m?.shooter?.rpm??3000:+(j.rpm??(H().MODELS[row.model]?.rpm??(row.kind==='crservo'?71:300))*(j.ratio||1)).toFixed(1);
    return `<div><label for="wire-rpm-${esc(row.key)}">Turns at · rpm</label><input id="wire-rpm-${esc(row.key)}" type="number" min="1" max="60000" data-wire-rpm="${esc(row.key)}" value="${esc(rpm)}"></div>`;}
  // Devices this one could share an actuator with (the same family, not a sensor, pod or the IMU), and the one it shares
  // with: another device of its family with the same configuration name.
  const shareable=(row,st)=>st.rows.filter(r=>r.key!==row.key&&r.family===row.family&&!['sensor','pod','imu'].includes(r.role));
  const sharedWith=(row,st)=>st.rows.find(r=>r.key!==row.key&&r.family===row.family&&r.name===row.name&&!['sensor','pod','imu'].includes(r.role))||null;
  const problemLines=list=>list.map(x=>`<p class="sim-wire-problem ${x.level}">${esc(x.text)}</p>`).join('');
  // ---- what the Control Hub reported ---------------------------------------------------------------------------------
  // read: the devices of its configuration (DeckHubSetup.readout). Calibrate shows ports only from this, never Deck's plan.
  const readFamily=d=>d.bus!==undefined?'i2c':d.kind==='motor'?'motor':['servo','crservo'].includes(d.kind)?'servo':d.kind==='analog'?'analog':['digital','touch'].includes(d.kind)?'digital':'';
  const readPlace=(d,w)=>d.hub?H().portLabel(d,readFamily(d),w):`${d.hubName||'Another hub'}${d.bus!==undefined?` I2C bus ${d.bus}`:d.port!==undefined?` port ${d.port}`:''}`;
  const readDevice=(row,read)=>read.find(d=>d.name===(row.via||row.name))||(row.role==='imu'?read.find(d=>d.kind==='imu'):null)||null;
  const READ_KINDS={motor:'Motor',servo:'Servo',crservo:'Continuous servo',imu:'IMU',touch:'Touch sensor',digital:'Digital sensor',analog:'Analog sensor',color:'Color sensor',distance:'Distance sensor',pinpoint:'goBILDA Pinpoint',otos:'SparkFun OTOS',octoquad:'OctoQuad'};
  // Every device the hub reported, hub by hub and port by port.
  function readoutHtml(read,st){
    const D=H(),w=st.wiring,titleOf=d=>d.hub?D.hubName(d.hub,w):d.hubName||'Another hub',order=D.hubIds(w),hubRank=d=>{const i=order.indexOf(d.hub);return i<0?order.length:i;},titles=[...new Set([...order.map(h=>D.hubName(h,w)),...[...read].sort((a,b)=>hubRank(a)-hubRank(b)).map(titleOf)])];
    return titles.map(title=>{const on=read.filter(d=>titleOf(d)===title).sort((a,b)=>ORDER.indexOf(readFamily(a))-ORDER.indexOf(readFamily(b))||(a.port??a.bus??0)-(b.port??b.bus??0));
      const lines=on.map(d=>{const place=readPlace(d,w).slice(title.length).trim();return `<tr data-read-row="${esc(d.name)}"><td>${esc(place.charAt(0).toUpperCase()+place.slice(1))}</td><td><code>${esc(d.name)}</code></td><td title="${esc(d.tag)}">${esc(READ_KINDS[d.kind]||d.tag)}</td></tr>`;});
      return `<h4 class="sim-setup-group">${esc(title)}</h4>${lines.length?`<table class="sim-wire-table"><thead><tr><th>Port</th><th>Name</th><th>Type</th></tr></thead><tbody>${lines.join('')}</tbody></table>`:'<p class="hint">Nothing configured on it yet.</p>'}`;}).join('')||'<p class="hint">The robot’s configuration has no devices yet.</p>';}
  // A swerve module's steering, or a differential module's first motor, has an absolute encoder on an analog port: the one it
  // has (encoderOf), set in Setup → Configure.
  const moduleEncoder=(row,st)=>row.role==='steer'||(/^diffSwerve/.test(st.project?.robot?.drivetrain||'')&&!/B$/.test(row.key)&&row.role==='drive');
  const encoderOf=(row,st)=>st.wiring.sensors.find(s=>s.for===row.key&&H().SENSOR_MODELS[s.model]?.family==='analog')||null;
  // Grouped by wheel or module: a drive motor, then what belongs to it (its steering, a differential module's second motor).
  // opts: placing, the key (wheel, pod:<key>, pinpoint:x|y, sense:<board>) the next click on the model places; pick, a
  // model to click on; find, a CAD (or the kit's) to find a part in; said, what the last find or click said, by item key.
  // Each part's item starts with its buttons: Click it on the model first, then Find … in the CAD, then the numbers.
  // A board's (sense:<key>) is data-sense-place, a wheel's or pod's data-wheel-place.
  const placeBtn=(key,label,{placing,pick})=>{if(!pick)return '';const board=key.startsWith('sense:'),on=placing===key;
    return `<button type="button" class="primary" ${board?`data-sense-place="${esc(key.slice(6))}"`:`data-wheel-place="${esc(key)}"`} aria-pressed="${on}" aria-label="${on?'Stop clicking':'Click it on the model'}: ${esc(label)}">${on?'Stop clicking':'Click it on the model'}</button>`;};
  const findBtn=(key,label,{find})=>find?`<button type="button" class="secondary" data-sensors-find="${esc(key)}">${esc(label)}</button>`:'';
  const saidLine=(key,opts)=>`${opts.clash?.[key]?`<p class="notice bad sim-clash" data-clash="${esc(key)}">${esc(opts.clash[key])}</p>`:''}<p class="hint sim-item-said" role="status" data-item-said="${esc(key)}">${esc(opts.said?.[key]||'')}</p>`;
  // A pod clicked or found that rolls the other way is not placed: the item says so, and offers to place it as the pod it is
  // (opts.as: {key: the item it belongs on, by item key}).
  const asButton=(key,opts)=>{const to=opts.as?.[key];return to?`<div class="button-row sim-item-actions"><button type="button" class="secondary" data-pod-as="${esc(key)}">Place it as the ${esc(to.title.toLowerCase())}</button></div>`:'';};
  const actions=(...b)=>{const on=b.filter(Boolean);return on.length?`<div class="button-row sim-item-actions">${on.join('')}</div>`:'';};
  function chassisHtml(rows,st,opts={}){const groups=[];for(const row of rows){if(row.role==='drive'&&!/B$/.test(row.key)||!groups.length)groups.push([]);groups[groups.length-1].push(row);}
    return groups.map(g=>{const title=g[0].label.replace(/ drive motor$/,'').replace(/, motor 1$/,'').replace(/ drive$/,''),module=g.length>1;
      // Where it is: inches forward and left of the robot's centre, found in the CAD or typed.
      const k=g[0].key.replace(/^robot\./,''),p=st.project?.robot?.wheelPos?.[k],num=(axis,label)=>`<label>${label}<input type="number" step="0.25" min="-36" max="36" data-slider="off" data-wheel-pos="${esc(k)}" data-wheel-axis="${axis}" value="${p?esc(+(+p[axis]).toFixed(2)):''}"></label>`;
      const pos=`<div class="sim-chassis-pos">${num('x','Forward · in')}${num('y','Left · in')}<small>${p?`${Math.hypot(p.x,p.y).toFixed(2)} in from the middle of the chassis${p.from==='cad'?' · from the CAD':''}${p.r?` · ${(2*p.r).toFixed(2)} in wheel`:''}`:'Not placed yet'}</small></div>`;
      return `<div class="sim-chassis-module" data-module="${esc(k)}" data-module-title="${esc(title)} ${module?'module':'wheel'}"><div class="sim-chassis-module-head"><b>${esc(title)} ${module?'module':'wheel'}</b></div>${actions(placeBtn(k,title,opts))}${saidLine(k,opts)}${pos}</div>`;}).join('');}
  // What tells the chassis where it is, each an item of its own like a wheel's: an odometry pod on a motor port's encoder
  // input, a goBILDA Pinpoint (the board, then its odometry pod 1 and pod 2 under it) or an OTOS.
  // A Pinpoint pod's coordinate the team has not typed: where the kit's CAD has it, or the centre line on any other robot.
  const kitPod=(key,axis,st)=>{const K=globalThis.DeckMechanisms?.KIT;return st.project?.robot?.appearance==='strafer'&&!st.project?.model&&K?.[key]?K[key][axis]:0;};
  // Reset beside a set of offsets: back to where the kit's CAD has them (the Starter Mecanum), or to where they start on any
  // other robot, as the page's reset does (ui/simulation.js). A board goes back facing the way it started too; the kit only
  // has a place for the kind of board it carries. A title never shows on a touch screen, so the button's name says what it resets.
  const resetBtn=(what,st,name,kind)=>{const p=st.project,kit=!!globalThis.DeckMechanisms?.PRESETS?.[p?.robotPreset]?.adjustable&&p?.robot?.appearance==='strafer'&&!p?.model&&(what!=='imu'||kind==='controlHub');
    const pod=what.startsWith('pod:'),label=pod?'Reset this odometry pod':`Reset the ${name} centre`,
      title=pod?`Put this odometry pod back ${kit?'where goBILDA’s Strafer kit has it':'where it started'}, with no height.`:`Put the ${name} back ${kit?'where goBILDA’s Strafer kit has it, facing the same way':'where it started, facing the way it did'}.`;
    return `<button type="button" class="secondary" data-sense-reset="${what}" aria-label="${esc(label)}" title="${esc(title)}">Reset</button>`;};
  // Odometry pods have fixed roles, named as Road Runner's diagram names them: a parallel wheel (the X pod: it runs the same
  // way as the robot's sides, so it rolls when the robot drives forward) and a perpendicular wheel (the Y pod: across the robot,
  // rolling when it drives sideways). Three pods on motor ports are a left and a right parallel wheel and a perpendicular one
  // (odometry par_left, par_right and perp).
  const POD_TITLES={par:'Parallel wheel',perp:'Perpendicular wheel',par_left:'Left parallel wheel',par_right:'Right parallel wheel'};
  const podTitle=k=>POD_TITLES[k]||k;
  const PIN_TITLES={x:'Parallel wheel',y:'Perpendicular wheel'};
  // Every pod of the robot's odometry with its role and where it is (inches from the point the robot turns about), for the diagram.
  function podsOf(st){const C=globalThis.DeckSimConfig||require('./sim-config.js'),robot=st.project?.robot||{},loc=st.project?.sensors?.localization,centre=C.turnCentre(robot),odo=C.centredOdometry(robot),kitAt=(key,axis)=>C.fromCentre(robot,axis,kitPod(key,axis,st),centre);
    if(loc==='fused'){const p=odo.pinpoint;return [{key:'pinpoint:x',role:'x',title:PIN_TITLES.x,x:Number.isFinite(p.xForward)?p.xForward:kitAt('podX','x'),y:p.xOffset},{key:'pinpoint:y',role:'y',title:PIN_TITLES.y,x:p.yOffset,y:Number.isFinite(p.yLeft)?p.yLeft:kitAt('podY','y')}];}
    const keys=loc==='odometry3'?['par_left','par_right','perp']:loc==='odometry'?['par','perp']:[];return keys.map(k=>({key:'pod:'+k,role:k==='perp'?'y':'x',title:podTitle(k),x:odo.pods[k]?.x,y:odo.pods[k]?.y}));}
  // A pod's numbers as the view from below writes them: two decimals, a real minus sign.
  const num=v=>{const t=(+v||0).toFixed(2);return (+t<0?'−':'')+t.replace('-','');};
  // One short sentence an item always shows; the model beside it, turned to look from below, shows the rest (ui/simulation.js podView).
  const POD_SAID={x:'The parallel wheel runs the same way as the robot’s sides, so it measures X',y:'The perpendicular wheel runs across the robot, so it measures Y'};
  const podSaid=(role,pin)=>`${POD_SAID[role]}${pin?` and plugs into the Pinpoint’s ${role.toUpperCase()} port`:''}.`;
  // Pods and the Pinpoint's offsets are shown measured from the point the robot turns about (DeckSimConfig.turnCentre), as the
  // localizers take them; the page adds it back to what is typed (ui/simulation.js). Heights are over the floor.
  function senseHtml(rows,st,opts={}){const C=globalThis.DeckSimConfig||require('./sim-config.js'),robot=st.project?.robot||{},centre=C.turnCentre(robot),odo=C.centredOdometry(robot),kitAt=(key,axis)=>C.fromCentre(robot,axis,kitPod(key,axis,st),centre);
    const field=(attr,key,axis,label,v)=>`<label>${label}<input type="number" step="0.25" min="-36" max="36" data-slider="off" ${attr}="${esc(key)}" data-wheel-axis="${axis}" value="${Number.isFinite(v)?esc(+v.toFixed(2)):''}"></label>`;
    // Odometry pods measure along the floor, so only forward and left: no height (a stored one stays, unread here).
    return rows.map(row=>{const k=row.key.replace(/^robot./,'');
      if(row.role==='pod'){const p=odo.pods[k]||{},title=podTitle(k),role=k==='perp'?'y':'x';
        return `<div class="sim-chassis-module" data-module="pod:${esc(k)}" data-module-title="${esc(title)}" data-pod-role="${role}" data-wire-row="${esc(row.key)}"><div class="sim-chassis-module-head"><b>${esc(title)}</b></div>
          ${actions(placeBtn('pod:'+k,title,opts),findBtn('pod:'+k,'Find it in the CAD',opts),resetBtn('pod:pod:'+k,st))}${saidLine('pod:'+k,opts)}${asButton('pod:'+k,opts)}
          <p class="hint sim-pod-said">${podSaid(role,false)}</p>
          <div class="sim-chassis-pos">${field('data-pod-pos',k,'x','Forward · in',p.x)}${field('data-pod-pos',k,'y','Left · in',p.y)}</div></div>`;}
      if(row.role==='pinpoint'){const p=odo.pinpoint;
        const pod=role=>{const key=`pinpoint:${role}`,title=PIN_TITLES[role],x=role==='x'?['xForward',Number.isFinite(p.xForward)?p.xForward:kitAt('podX','x')]:['yOffset',p.yOffset],y=role==='x'?['xOffset',p.xOffset]:['yLeft',Number.isFinite(p.yLeft)?p.yLeft:kitAt('podY','y')];
          return `<div class="sim-chassis-module" data-module="${key}" data-module-title="${title}" data-pod-role="${role}"><div class="sim-chassis-module-head"><b>${title}</b></div>
          ${actions(placeBtn(key,title,opts),findBtn(key,'Find it in the CAD',opts),resetBtn('pod:'+key,st))}${saidLine(key,opts)}${asButton(key,opts)}
          <p class="hint sim-pod-said">${podSaid(role,true)}</p>
          <div class="sim-chassis-pos">${field('data-pinpoint-pos',x[0],'x','Forward · in',x[1])}${field('data-pinpoint-pos',y[0],'y','Left · in',y[1])}</div></div>`;};
        return `<div class="sim-chassis-module" data-module="pinpoint" data-module-title="goBILDA Pinpoint" data-wire-row="${esc(row.key)}"><div class="sim-chassis-module-head"><b>goBILDA Pinpoint</b></div>${boardHtml('pinpoint',st,opts)}</div>${pod('x')}${pod('y')}`;}
      if(row.role==='otos')return `<div class="sim-chassis-module" data-module="otos" data-module-title="SparkFun OTOS" data-wire-row="${esc(row.key)}"><div class="sim-chassis-module-head"><b>SparkFun OTOS</b></div>${boardHtml('otos',st,opts)}</div>`;
      return `<div class="sim-chassis-module" data-module="${esc(k)}" data-module-title="${esc(row.label)}" data-wire-row="${esc(row.key)}"><div class="sim-chassis-module-head"><b>${esc(row.label)}</b></div></div>`;}).join('');}
  // Where a sensor board sits and which way it faces (ui/sim-sensor-place.js): a part clicked on the model or found in the CAD
  // by its name (each sets where it is, and which way it faces when the CAD's shape says), or typed inches; the two
  // directions, picked as the Control Hub's logo and USB are.
  const SP=()=>globalThis.DeckSensorPlace||require('./sim-sensor-place.js');
  // A board is named by its kind's short name, a hub without its IMU: "Find the Control Hub in the CAD".
  const boardName=kind=>({controlHub:'Control Hub',expansionHub:'Expansion Hub',pinpoint:'Pinpoint',otos:'OTOS'}[kind]||SP().BOARD_OF[kind]?.name||SP().KINDS[kind]?.short||'board');
  // The point the numbers are measured from, named as the page's frame line names it.
  const centreOf=robot=>{const C=globalThis.DeckSimConfig||require('./sim-config.js'),c=C.turnCentre(robot),four=(C.WHEELS_OF[robot?.drivetrain||'mecanum']||[]).length===4;return {...c,words:!c.wheels?'the middle of the chassis':four?'the centre of the robot':c.words};};
  function boardHtml(key,st,opts={}){const P=SP(),robot=st.project?.robot||{},p=P.of(robot)[key],K=P.specOf(p),name=K.short.replace(/ Hub IMU$/,' Hub'),centre=centreOf(robot);
    const tilt=P.tiltSaid(p);
    return `<div class="sim-sense-board" data-sense-board="${esc(key)}">${actions(placeBtn('sense:'+key,name,opts),findBtn(key,`Find the ${boardName(p.kind)} in the CAD`,opts),key==='otos'?'':resetBtn(key,st,name,p.kind))}${saidLine(key,{...opts,clash:opts.clash&&{[key]:opts.clash[boardItem(robot,key)]}})}${P.posHtml(key,p,{centre})}${P.facesHtml(key,p,{fixed:key==='pinpoint'&&st.project?.robotPreset==='startermecanum'})}${tilt?`<p class="hint" data-sense-tilt>${esc(tilt)}</p>`:''}${key!=='otos'&&P.chipSaid(p,centre)?`<p class="hint" data-sense-chip>${esc(P.chipSaid(p,centre))}</p>`:''}${P.warnings(p).map(t=>`<p class="cal-sense-note bad">${esc(t)}</p>`).join('')}</div>`;}
  // The hub on Chassis → Control Hub: where it sits and which way it faces, nothing else. Which IMU the robot uses and the
  // I2C bus it is on are set in Setup → Configure (a device marked as the robot's IMU, ui/sim-config-editor.js roleSelect),
  // or come from the robot's configuration.
  function imuHtml(st,read,opts={}){const row=st.rows.find(r=>r.role==='imu');if(!row)return '';const P=SP(),robot=st.project?.robot||{};
    return `<div class="sim-imu-port" data-wire-row="${esc(row.key)}">${boardHtml(P.imuBoard(robot)==='control'?'imu':'control',st,opts)}</div>`;}
  // The chassis item a board's record belongs to: 'imu' is the item of the board holding the robot's IMU; the Control Hub's is 'controller'.
  function boardItem(robot,key){const P=SP(),id=key==='imu'?P.imuBoard(robot):key;return id==='control'?'controller':id;}
  // Every board but the Control Hub, each an item of its own under Chassis, as the wheels' and the Pinpoint's are: its
  // buttons, where it is and, with an IMU, which way it faces. A hub with devices on it says where those go when it comes off.
  function boardsHtml(st,opts={}){const P=SP(),D=H(),robot=st.project?.robot||{},w=st.wiring;
    return P.boardIds(robot).filter(id=>id!=='control').map(id=>{const kind=P.boardKind(id),title=P.boardTitle(robot,id),key=P.boardKey(robot,id);
      const on=D.hubKind(id)?Object.values(w.devices).filter(e=>e.hub===id).length+w.sensors.filter(s=>s.hub===id).length:kind==='spm'?Object.values(w.devices).filter(e=>e.spm===+id.slice(3)).length:0;
      const said=[key==='imu'?`The robot’s IMU is the one in this ${kind==='expansionHub'?'hub':'board'}, as Setup → Configure says. Deleting it makes the Control Hub’s IMU the robot’s IMU again.`:'',kind==='expansionHub'&&D.hubsOfKind(w.hubs,'expansion').length>1?(st.problems.find(x=>/R701/.test(x.text))?.text||''):'',
        on?(kind==='spm'?(on===1?'One servo goes through it. Deleting it takes that servo off it, and Setup → Configure is where you pick its power again.':`${on} servos go through it. Deleting it takes them off it, and Setup → Configure is where you pick their power again.`):(on===1?'One device is plugged into it. Deleting it unplugs that device, and Setup → Configure is where it gets a new port.':`${on} devices are plugged into it. Deleting it unplugs them, and Setup → Configure is where they get new ports.`)):''].filter(Boolean);
      return `<div class="sim-chassis-module" data-module="${esc(id)}" data-module-title="${esc(title)}" data-board="${esc(kind)}"><div class="sim-chassis-module-head"><b>${esc(title)}</b></div>${boardHtml(key,st,opts)}${said.map(t=>`<p class="hint" data-board-said>${esc(t)}</p>`).join('')}</div>`;}).join('');}
  // ---- a hub or a Servo Power Module taken off the chassis --------------------------------------------------------------
  // Only that one comes off: its devices and sensors lose their ports (Setup → Configure gives them new ones), and the hubs
  // of its kind after it move down one id with everything plugged into them, so the same hub keeps the same ports and address.
  // The last Expansion Hub leaves expansion false, so a robot never gets one back by itself. Returns {wiring, moved: {old id: new id}}.
  function removeHub(wiring,id){const D=H(),w=D.wiringOf({wiring}),kind=D.hubKind(id);if(!kind||kind==='control'||!w.hubs[id])return {wiring:D.sanitizeWiring(w),moved:{}};
    const ids=D.hubsOfKind(w.hubs,kind),at=ids.indexOf(id),moved={[id]:null},hubs={...w.hubs};for(let i=at+1;i<ids.length;i++)moved[ids[i]]=ids[i-1];
    for(const k of ids.slice(at))delete hubs[k];for(let i=at+1;i<ids.length;i++)hubs[ids[i-1]]=w.hubs[ids[i]];if(kind==='expansion'&&ids.length===1)hubs.expansion=false;
    const move=e=>{if(e.hub===id){const {hub,port,bus,...rest}=e;return rest;}return moved[e.hub]?{...e,hub:moved[e.hub]}:e;};
    return {wiring:D.sanitizeWiring({...w,hubs:{...hubs,layout:'custom'},devices:Object.fromEntries(Object.entries(w.devices).map(([k,e])=>[k,move(e)])),sensors:w.sensors.map(move)}),moved};}
  // Servo Power Module n off: the servos through it go straight to their hub's port, and those through the later ones keep theirs.
  function removeSpm(wiring,n){const D=H(),w=D.wiringOf({wiring}),count=w.hubs.spm||0;if(!(n>=1&&n<=count))return {wiring:D.sanitizeWiring(w),moved:{}};
    const moved={[`spm${n}`]:null};for(let k=n+1;k<=count;k++)moved[`spm${k}`]=`spm${k-1}`;const hubs={...w.hubs};if(count>1)hubs.spm=count-1;else delete hubs.spm;
    const devices=Object.fromEntries(Object.entries(w.devices).map(([k,e])=>{if(e.spm===n){const {spm,...rest}=e;return [k,rest];}return [k,e.spm>n?{...e,spm:e.spm-1}:e];}));
    return {wiring:D.sanitizeWiring({...w,hubs,devices}),moved};}
  // ---- Setup → Configure: what each port is used as ---------------------------------------------------------------------
  // Mechanisms says what the robot has and where it sits; Configure says where each part is plugged in and what the robot's
  // configuration calls it. These decide; ui/simulation.js writes the choice, as reading the robot's configuration does.
  // A configuration's hub (ui/sim-config-editor.js) under Setup's id, numbered as DeckHubSetup.readout numbers them: the
  // Control Hub, then the other Expansion Hubs by address, then the Servo Hubs by address.
  function hubIdOf(h,hubs){const D=H(),all=hubs||[],same=x=>x===h||x.tag===h.tag&&x.address===h.address&&(x.portal||'')===(h.portal||''),by=list=>[...list].sort((a,b)=>a.address-b.address);
    if(h?.tag==='ServoHub')return D.hubId('servoHub',Math.max(0,by(all.filter(x=>x.tag==='ServoHub')).findIndex(same))+1);
    const lynx=all.filter(x=>x.tag==='LynxModule'),control=lynx.find(x=>x.parent)||lynx.find(x=>x.address===173)||lynx[0];if(!control||same(control))return 'control';
    return D.hubId('expansion',Math.max(0,by(lynx.filter(x=>x!==control)).findIndex(same))+1);}
  const moduleLabel=row=>`${row.label.replace(/, motor 1$/,' module').replace(/ steering$/,' module')} absolute encoder`;
  const onPort=(r,hub,port)=>r.hub===hub&&(r.family==='i2c'?r.bus:r.port)===port;
  // What a device on one port can be used as: Setup's devices of its kind of port, an odometry pod on a motor port included.
  // A module's absolute encoder that Setup has no sensor for yet is offered on an analog port too (abs:<its module's key>),
  // and is made when picked. The IMU, Pinpoint and OTOS have their own list (DeckSensorPlace.rolesOf).
  // now: the one the device is, by its name, as the robot code finds it (a pod riding on a motor's name is that motor's encoder,
  // not the motor). problems: what is wrong with where they are plugged in.
  function portRoles(st,{family,name,hub,port}){const n=String(name||'').trim(),list=st.rows.filter(r=>r.family===family&&!['imu','pinpoint','otos'].includes(r.role)).map(r=>({key:r.key,label:r.label,name:r.name}));
    if(family==='analog')for(const r of st.rows)if(['drive','steer'].includes(r.role)&&moduleEncoder(r,st)&&!encoderOf(r,st))list.push({key:'abs:'+r.key,label:moduleLabel(r),name:`${r.name}Position`.slice(0,40)});
    const on=n?st.rows.filter(r=>r.family===family&&r.name===n&&list.some(x=>x.key===r.key)):[],now=on.find(r=>r.role!=='pod')||on[0]||null;
    const here=st.rows.filter(r=>r.family===family&&onPort(r,hub,port)),problems=[...new Set(st.problems.filter(x=>x.port&&x.keys.some(k=>here.some(r=>r.key===k)||now?.key===k)).map(x=>x.text))];
    return {list,now:now?.key||'',problems};}
  // What reads through a motor port's encoder input, when its encoder cable is plugged in: the motor's own encoder (''), an
  // odometry pod or an encoder sensor (a Through Bore). They are on that port in Setup, by where Torque put them or the team did.
  function encoderRoles(st,{name,hub,port}){const n=String(name||'').trim(),main=portRoles(st,{family:'motor',name:n,hub,port}).now,list=st.rows.filter(r=>r.role==='pod'||r.role==='sensor'&&r.family==='encoder').map(r=>({key:r.key,label:r.label}));
    const now=st.rows.find(r=>r.key!==main&&(r.role==='pod'||r.role==='sensor'&&r.family==='encoder')&&onPort(r,hub,port)&&(r.role!=='pod'||!r.wired||r.name===n||r.via===n));
    return {list,now:now?.key||'',main,pod:st.rows.find(r=>r.key===main)?.role==='pod'};}
  // Whether a motor's encoder cable is plugged in, said once for Configure's tick, Calibrate → Electronics and the configuration
  // Torque builds with no robot: the configuration's own note when it has one (notes: RobotConfig.notesOf), otherwise Setup's
  // word. Setup has one only for a drive motor: its own encoder (a motor-encoder sensor, or every drive motor on a robot that
  // follows its route by them with none written down), or a pod or encoder sensor on its encoder input. Else undefined.
  function setupEncoder(st,name){const r=st.rows.find(x=>x.role==='drive'&&x.name===name);if(!r)return undefined;const loc=st.project?.sensors?.localization,none=!st.wiring.sensors.some(s=>s.model==='motor-encoder');
    return loc==='encoders'&&none||st.wiring.sensors.some(s=>s.for===r.key&&s.model==='motor-encoder')||!!r.hub&&st.rows.some(x=>x.key!==r.key&&(x.role==='pod'||x.family==='encoder')&&x.hub===r.hub&&x.port===r.port);}
  // pending: the answer Torque keeps for this configuration until Configure saves it on the robot ({name: on}): it comes first.
  function encoderCable(st,name,notes,pending){const p=pending?.[name];if(typeof p==='boolean')return p;const v=notes?.[name]?.encoder;return typeof v==='boolean'?v:setupEncoder(st,name);}
  // The notes Setup gives the configuration it builds: each drive motor with no encoder, off.
  const encoderNotes=st=>Object.fromEntries(st.rows.filter(r=>r.role==='drive'&&r.name&&setupEncoder(st,r.name)===false).map(r=>[r.name,{encoder:false}]));
  // Port problems on one hub (Setup's id) whose ports have no device in this configuration, so no port's own line can show them.
  function loosePortProblems(st,devices,hub){const on=r=>(devices||[]).some(d=>d.hub===r.hub&&(r.family==='i2c'?d.family==='i2c'&&d.bus===r.bus:(d.family===r.family||r.family==='encoder'&&d.family==='motor')&&d.port===r.port));
    return [...new Set(st.problems.filter(x=>{if(!x.port)return false;const rows=st.rows.filter(r=>x.keys.includes(r.key)&&r.hub);return rows.some(r=>r.hub===hub)&&!rows.some(on);}).map(x=>x.text))];}
  // What Setup still has on no port of this configuration. devices: its devices [{family, name, hub, port|bus}] by Setup's hub
  // ids. Pods and encoder sensors ride on a motor port, so only where Torque put them counts.
  function unassigned(st,devices){const has=r=>(devices||[]).some(d=>d.family===r.family&&String(d.name).trim()===r.name),rider=r=>r.role==='pod'||r.family==='encoder';
    return st.rows.filter(r=>!['imu','pinpoint','otos'].includes(r.role)&&!(r.role==='sensor'&&r.kind==='motorEncoder')&&r.family&&!(has(r)||rider(r)&&(devices||[]).some(d=>d.family==='motor'&&d.hub===r.hub&&d.port===r.port))).map(r=>r.label);}
  // A module's absolute encoder on an analog port. A model Setup already gave it stays.
  function setChassisEncoder(wiring,row,at,name){const D=H(),w=D.wiringOf({wiring}),own=w.sensors.find(s=>s.for===row.key&&D.SENSOR_MODELS[s.model]?.family==='analog');
    if(!at)return own?removeSensor(wiring,own.id):D.sanitizeWiring(w);
    const added=own?D.sanitizeWiring(w):addSensor(w,row,'analog-absolute'),id=own?.id||added.sensors.find(s=>!w.sensors.some(x=>x.id===s.id))?.id;if(!id)return D.sanitizeWiring(w);
    const placed=setSensorPort(added,id,at);return name?setSensor(placed,id,s=>{s.name=name;}):placed;}
  // ---- a swerve's encoder on each module's output shaft ----------------------------------------------------------------
  // Whether a swerve has an absolute encoder on each module's output shaft lives in the wiring, not in a flag of its own:
  // ticked, every module has an analog absolute encoder (use position) on its steering row robot.steer<Module> (coaxial) or
  // on its first drive motor robot.<module> (differential); on a coaxial swerve each steering servo is then a continuous
  // servo, closing its loop on that encoder. Unticked, no module has one, and a coaxial swerve's steering servos go to set
  // positions. swerveFeedback reads it; setSwerveFeedback writes it.
  const OUTPUT_ENCODERS=['axon-feedback','rev-through-bore-abs','andymark-am5200','analog-absolute'];
  const CFG=()=>globalThis.DeckSimConfig||(typeof require==='function'?require('./sim-config.js'):null);
  // The encoder a module starts with: an Axon's own feedback wire on a coaxial swerve, a Through Bore V2's absolute output on a
  // differential one (it has no Axon).
  const outputEncoderDefault=family=>family==='diffSwerve'?'rev-through-bore-abs':'axon-feedback';
  // {family:'swerve'|'diffSwerve', modules:[{key, name, drive:{key,name}, second?:{key,name}, steer?:{key,name,kind},
  // encoder:{id,model,name,hub,port,wired,voltage}|null}], outputEncoder}: each module seen from behind the robot
  // (DeckSimConfig.modulesOf), its rows by their wiring keys (robot.front, robot.steerFront), its encoder on its planned or
  // wired analog port. outputEncoder: every module has one. null for a drivetrain that is not a swerve.
  function swerveFeedback(project){const C=CFG(),D=H(),drive=project?.robot?.drivetrain,fam=C.familyOf(drive||'mecanum').family;if(fam!=='swerve'&&fam!=='diffSwerve')return null;
    const st=state(project),row=k=>st.rows.find(r=>r.key==='robot.'+k),ref=r=>r?{key:r.key,name:r.name}:null;
    const modules=C.modulesOf(drive).map(m=>{const d=row(m.key),b=m.second?row(m.second):null,s=m.steer?row(m.steer):null,on=fam==='swerve'?s:d;
      const e=on&&st.rows.find(r=>r.role==='sensor'&&r.for===on.key&&r.family==='analog'&&OUTPUT_ENCODERS.includes(r.model)&&(r.use||'position')==='position');
      return {key:m.key,name:m.name,drive:ref(d)||{key:'robot.'+m.key,name:''},...(m.second?{second:ref(b)||{key:'robot.'+m.second,name:''}}:{}),...(m.steer?{steer:s?{key:s.key,name:s.name,kind:s.kind}:{key:'robot.'+m.steer,name:'',kind:null}}:{}),
        encoder:e?{id:e.id,model:e.model,name:e.name,hub:e.hub||null,port:e.port??null,wired:!!e.wired,voltage:D.SENSOR_MODELS[e.model]?.voltage??3.3}:null};});
    return {family:fam,modules,outputEncoder:modules.length>0&&modules.every(m=>m.encoder)};}
  // A module encoder's configuration name. Where the team named a module's drive motor X and its steering XS (Lunala's
  // frontPod and frontPodS), its encoder is XE; otherwise the row's name and Position, as Configure offers it (portRoles).
  function encoderName(st,m,on){const d=st.rows.find(r=>r.key===m.drive.key)?.name||'',s=m.steer&&st.rows.find(r=>r.key===m.steer.key)?.name;
    return (s&&d&&s===d+'S'?d+'E':`${on.name}Position`).slice(0,40);}
  // A coaxial swerve's steering servo for each choice: continuous (its model's continuous twin, or no model: a continuous
  // servo, as Setup has steering by default) with an encoder; a set-position servo without (a continuous model's position
  // twin; with none known, an Axon MAX, the servo most FTC swerves steer with).
  function steerModel(model,continuous){const D=H(),md=D.MODELS[model];
    if(continuous)return md?.kind==='crservo'?model:md?.cr&&D.MODELS[md.cr]?md.cr:'';
    if(md?.kind==='servo')return model;return (md&&D.ACTUATORS.find(x=>x.cr===md.id)?.id)||'axon-max';}
  // Ticks (on) or unticks every module's output-shaft encoder, or with on undefined changes only the encoders' model.
  // model: the encoder for every module (default: outputEncoderDefault; an Axon's wire is never offered on a differential
  // swerve). New encoders take the free analog ports, the Control Hub's first, then an Expansion Hub's. Returns the new wiring.
  function setSwerveFeedback(project,{on,model}={}){const D=H(),f=swerveFeedback(project);let w=D.wiringOf(project?.robot);if(!f)return D.sanitizeWiring(w);
    const coax=f.family==='swerve',now=f.modules.find(m=>m.encoder)?.encoder.model,want=OUTPUT_ENCODERS.includes(model)&&!(model==='axon-feedback'&&!coax)?model:now&&!(now==='axon-feedback'&&!coax)?now:outputEncoderDefault(f.family),tick=on===undefined?f.modules.some(m=>m.encoder):!!on;
    const target=m=>coax?m.steer:m.drive,mine=(s,m)=>s.for===target(m).key&&OUTPUT_ENCODERS.includes(s.model);
    if(!tick){w={...w,sensors:w.sensors.filter(s=>!f.modules.some(m=>mine(s,m)))};}
    else{if(on===undefined)w={...w,sensors:w.sensors.map(s=>f.modules.some(m=>mine(s,m))?{...s,model:want}:s)};
      const at=p=>({...project,robot:{...project.robot,wiring:D.sanitizeWiring(w)}});
      for(const m of f.modules){if(m.encoder&&on!==undefined){w=D.wiringOf({wiring:setSensor(w,m.encoder.id,s=>{s.model=want;s.use='position';})});continue;}if(m.encoder||on===undefined)continue;
        const st=state(at()),row=st.rows.find(r=>r.key===target(m).key);if(!row)continue;const before=new Set(w.sensors.map(s=>s.id));
        w=D.wiringOf({wiring:addSensor(w,row,want)});const s=w.sensors.find(x=>!before.has(x.id));if(!s)continue;
        w={...w,sensors:w.sensors.map(x=>x.id===s.id?{...x,use:'position',name:encoderName(st,m,row)}:x)};
        // Its port: where the planner puts it, around every port already taken (the Control Hub's analog ports first).
        const p=state(at()).rows.find(r=>r.key==='sensor.'+s.id);if(p?.hub&&Number.isInteger(p.port))w=D.wiringOf({wiring:setSensorPort(w,s.id,`${p.hub}:${p.port}`)});}}
    if(coax)for(const m of f.modules){const was=w.devices[m.steer.key]?.model||'',to=steerModel(was,tick);if(to!==was)w=D.wiringOf({wiring:setModel(w,m.steer.key,to)});}
    return D.sanitizeWiring(w);}
  // Every sensor on a mechanism's motor or servo, each with what it tells and a remove button, then + Add a sensor with the
  // ones that part can use, grouped by the port they plug into (analog, digital, I2C, an encoder input). Which port each is
  // plugged into is set in Setup → Configure.
  const SENSOR_GROUPS=[['analog','Analog'],['digital','Digital'],['i2c','I2C'],['encoder','Encoder']];
  function mechSensors(row,st){const D=H(),allowed=D.ROLES[row.role]?.sensors||{},own=st.wiring.sensors.filter(s=>s.for===row.key);
    const items=own.map(s=>{const md=D.SENSOR_MODELS[s.model];if(!md)return '';
      const uses=md.measures.filter(u=>Object.values(allowed).includes(u)||u===s.use),use=uses.length>1?`<div><label for="wire-use-${esc(s.id)}">Tells</label><select id="wire-use-${esc(s.id)}" data-wire-sensor-use="${esc(s.id)}">${uses.map(u=>`<option value="${u}"${u===s.use?' selected':''}>${esc(D.USES[u])}</option>`).join('')}</select></div>`:'';
      return `<div class="sim-mech-sensor"><div><span class="sim-mech-label">${esc(md.short)}</span></div>${use}<button type="button" class="icon-button" data-wire-sensor-remove="${esc(s.id)}" aria-label="Remove ${esc(md.short)}" title="Remove">×</button></div>`;}).join('');
    const can=D.SENSORS.filter(m=>Object.hasOwn(allowed,m.kind)&&!(m.kind==='motorEncoder'&&(row.family!=='motor'||own.some(s=>s.model===m.id)))),id=`wire-add-${row.key}`;
    const add=can.length?`<div><label for="${esc(id)}">${own.length?'Another sensor':'Feedback sensor'}</label><select id="${esc(id)}" data-wire-sensor-add="${esc(row.key)}"><option value="">${own.length?'+ Add another…':'No sensor · + Add one…'}</option>${SENSOR_GROUPS.map(([f,t])=>{const list=can.filter(m=>m.family===f);return list.length?`<optgroup label="${t}">${list.map(m=>`<option value="${m.id}">${esc(m.short)}</option>`).join('')}</optgroup>`:'';}).join('')}</select></div>`:'';
    return items||add?`<div class="sim-mech-sensors">${items}<div class="start-xy">${add}</div></div>`:'';}
  // Its picture: the model's when it has one, else one of its kind. A product photo replaces the drawing when it is on this computer.
  function devicePicture(row){const tag=H().pictureTag(row.model)||{dcmotor:'model-none|goBILDA5202SeriesMotor',servo:'model-none|Servo',crservo:'model-none|ContinuousRotationServo',linear:'model-none|Servo'}[row.kind],art=globalThis.DeckDeviceArt;return tag&&art?`<span class="ce-fig small" data-fig="${esc(tag)}">${art.svg(tag,{title:false})}</span>`:'';}
  // A mechanism's motor or servo, the same way every time: what it runs on, its model, whether it shares its motor or servo with
  // another mechanism, how fast it turns, and its sensors. Where each is plugged in, and its name in the robot's configuration,
  // are set in Setup → Configure (portRoles), so a port's problems are shown there, not here.
  // Setup → Mechanisms says only what a mechanism is (slim): one Runs on list where its kind of device changes what it does, a
  // sensor it carries, and Powered by only while it shares another's motor or servo. Its model is worked out from the CAD
  // (Configure from CAD) or from the robot's configuration (Setup → Configure), and kept where it always was.
  const RUNS_ON={dcmotor:'Motor',servo:'Servo',linear:'Linear servo',crservo:'Continuous servo',pusher:'Servo that pushes',gate:'Servo that opens a gate'};
  function kindSelect(row,st){const list=(TYPES[row.role]||[]).filter(([,,off])=>!off),now=typeOf(row,st),id=esc(row.key);if(list.length<2||/^kin\./.test(row.key)||/(Motor2|\.motor2)$/.test(row.key)||/\.more[0-9]$/.test(row.key)&&row.role!=='roller')return '';
    return `<div><label for="wire-type-${id}">Runs on</label><select id="wire-type-${id}" data-wire-kind="${id}">${list.map(([k])=>`<option value="${k}"${k===now?' selected':''}>${esc(RUNS_ON[k]||k)}</option>`).join('')}</select></div>`;}
  // A motor port and a servo port with the same number are not interchangeable.
  // Drop that assignment and incompatible feedback when changing actuator families.
  function changedActuators(wiring,before,after){
    const D=H(),w=D.wiringOf({wiring}),devices={...w.devices},old=new Map(before.map(r=>[r.key,r]));
    const changed=new Map();
    for(const row of after){
      const prev=old.get(row.key);if(!prev||prev.kind===row.kind||row.role==='sensor')continue;
      changed.set(row.key,row);
      const d={...devices[row.key]};
      if(prev.family!==row.family){delete d.port;delete d.hub;delete d.spm;}
      if(d.model&&D.MODELS[d.model]?.kind!==row.kind){delete d.model;delete d.ratio;}
      devices[row.key]=d;
    }
    if(!changed.size)return wiring;
    const sensors=w.sensors.filter(s=>{
      const row=changed.get(s.for);if(!row)return true;
      const kind=D.SENSOR_MODELS[s.model]?.kind;
      return !(kind==='motorEncoder'&&row.family!=='motor')&&!!D.ROLES[row.role]?.sensors?.[kind];
    });
    return D.sanitizeWiring({...w,devices,sensors});
  }
  // Its model (what turns the result: a turret's range, a speed, the power budget) sits on the card only while Torque could not
  // work it out (modelOnCard); otherwise it waits with the card's other worked-out numbers, behind its Change button
  // (worked: that button's key, open: whether it is showing).
  function mechRowHtml(row,st,{model=true,slim=false,worked=null,open=false,modelOnCard=false}={}){const list=problemsOf(st,row.key).filter(x=>!x.port&&x.level==='red'),level=list.length?'red':'',typed=model&&TYPES[row.role]&&!/^kin\./.test(row.key);
    if(slim){const md=model?modelSelect(row):'',fields=`${kindSelect(row,st)}${md&&modelOnCard?md:''}${mateOf(row,st)?shareSelect(row,st):''}`,later=md&&!modelOnCard&&worked?`<div class="start-xy sim-worked-fields" data-worked-fields="${esc(worked)}"${open?'':' hidden'}>${md}</div>`:'';
      return `<div class="sim-wire-row sim-wire-slim${level?' '+level:''}" data-wire-row="${esc(row.key)}"><div class="sim-wire-head">${devicePicture(row)}<b>${esc(row.label)}</b></div>${fields?`<div class="start-xy">${fields}</div>`:''}${later}${mechSensors(row,st)}${problemLines(list)}</div>`;}
    return `<div class="sim-wire-row${level?' '+level:''}" data-wire-row="${esc(row.key)}"><div class="sim-wire-head">${devicePicture(row)}<b>${esc(row.label)}</b></div>
      <div class="start-xy">${typed?typeSelect(row,st):''}${model?modelSelect(row):''}${shareSelect(row,st)}${rpmInput(row,st)}</div>${mechSensors(row,st)}${problemLines(list)}</div>`;}
  // ---- Calibrate → Mechanisms, the link step ---------------------------------------------------------------------------
  // Simulate says what a mechanism runs on and what measures it; here each of those is one device of the robot's configuration.
  // read: the hub's read-out. A motor or servo takes the configured device's name and port; a sensor too; an encoder takes the
  // motor port whose encoder input it is plugged into, and keeps its own name.
  const linkFamily=f=>f==='encoder'?'motor':f,linkList=(read,family)=>(read||[]).filter(d=>d.hub&&readFamily(d)===linkFamily(family));
  const samePort=(row,d)=>d.hub===row.hub&&(row.family==='i2c'?d.bus===row.bus:d.port===row.port);
  function linkedTo(row,read){if(!row||!row.wired)return null;return linkList(read,row.family).find(d=>samePort(row,d)&&(row.family==='encoder'||d.name===row.name))||null;}
  function linkSelect(id,attr,key,row,family,st,read,label){const list=linkList(read,family),on=linkedTo(row&&{...row,family},read),what={motor:'motor',servo:'servo',encoder:'motor port',analog:'analog sensor',digital:'digital sensor',i2c:'I2C sensor'}[family]||'device';
    const also=d=>st.rows.filter(r=>r.key!==row?.key&&r.wired&&r.family===family&&samePort({...r,family},d)&&(family==='encoder'||r.name===d.name)).map(r=>r.label);
    const opts=list.map(d=>{const u=also(d),text=family==='encoder'?`${H().portLabel(d,'encoder',st.wiring)} · beside ${d.name}`:`${d.name} · ${H().portLabel(d,readFamily(d),st.wiring)}`;return `<option value="${esc(d.hub)}:${d.bus??d.port}|${family==='encoder'?'':esc(d.name)}"${d===on?' selected':''}>${esc(text)}${u.length?` · also ${esc(u.join(', '))}`:''}</option>`;}).join('');
    return `<div><label for="${esc(id)}">${esc(label)}</label><select id="${esc(id)}" ${attr}="${esc(key)}" data-link-state="${on?'on':'off'}"><option value="">Not linked</option>${opts}</select></div>${list.length?'':`<p class="cal-note" data-link-none>The robot’s configuration has no ${what} yet. Add one in Setup → Configure, then read the Control Hub again.</p>`}`;}
  const KIND_WORDS={dcmotor:'DC motor',servo:'Servo',crservo:'Continuous servo',linear:'Linear servo'};
  function linkHtml(row,st,read){const D=H(),own=st.wiring.sensors.filter(s=>s.for===row.key),servo=row.family==='servo';
    const head=(title,sub,pic='')=>`<div class="sim-wire-head">${pic}<b>${esc(title)}</b><small>${esc(sub)}</small></div>`;
    const lines=[`<div class="cal-link-row" data-link-row="${esc(row.key)}">${head(row.label,D.MODELS[row.model]?.short||KIND_WORDS[row.kind]||'',devicePicture(row))}${linkSelect('cal-link-'+row.key,'data-wire-assign',row.key,row,row.family,st,read,`Which ${servo?'servo':'motor'} on the robot`)}</div>`];
    for(const s of own){const md=D.SENSOR_MODELS[s.model];if(!md)continue;const r=st.rows.find(x=>x.key==='sensor.'+s.id),sub=`Feedback: tells ${D.USES[s.use]||'what it does'}`;
      lines.push(`<div class="cal-link-row" data-link-row="sensor.${esc(s.id)}">${head(md.short,sub)}${md.kind==='motorEncoder'?'<div><span class="sim-mech-label">On the robot</span><p class="sim-wire-fixed">This motor port’s own encoder input</p></div>':linkSelect('cal-link-sensor-'+s.id,'data-wire-sensor-assign',s.id,r||null,md.family,st,read,md.family==='encoder'?'Which motor port’s encoder input':'Which sensor on the robot')}</div>`);}
    if(!own.length)lines.push(`<p class="hint" data-link-nosensor>Setup lists no sensor on it, so nothing measures where it is: it moves to set positions, or runs at a set power for a set time. To tune it with feedback, add its sensor in Setup → Mechanisms.</p>`);
    return lines.join('');}
  // Whether the mechanism's device and every sensor Simulate lists on it is one of the configuration's.
  function linked(row,st,read){const D=H();if(!linkedTo(row,read))return false;return st.wiring.sensors.filter(s=>s.for===row.key).every(s=>{const md=D.SENSOR_MODELS[s.model];if(!md||md.kind==='motorEncoder')return true;const r=st.rows.find(x=>x.key==='sensor.'+s.id);return !!r&&!!linkedTo({...r,family:md.family},read);});}
  // A sensor takes a configured device's port and, unless it is an encoder input, its name.
  function assignSensor(wiring,id,value){const [at,name]=String(value||'').split('|'),placed=setSensorPort(wiring,id,at||'');return name?setSensor(placed,id,s=>{s.name=name;}):placed;}
  // Picks the device's one sensor, or none: a model chosen in Setup's list replaces the one it had.
  function setMechSensor(wiring,row,model){const D=H(),w=D.wiringOf({wiring}),rest=D.sanitizeWiring({...w,sensors:(()=>{const own=w.sensors.filter(s=>s.for===row.key);return w.sensors.filter(s=>s!==own[0]);})()});return model?addSensor(rest,row,model):rest;}
  // ---- hubs -----------------------------------------------------------------------------------------------------------
  // Setup: what Scan found, as Configure Robot's Scan shows it: how many of each, then one list, the hubs first. Scanning adds a hub on the RS485 cable, with nothing to press.
  // scan: {expansion, servoHub, others: [{serial, type}]}, null before the first Scan. seen(id): the robot's answer for that hub. A hub Scan did not find has an × that removes it.
  // conn: {how, serial}, how this computer reaches the hub. checking: a scan is on its way. onUsb(id): the hub is on a USB cable of its own, not the RS485 one.
  // rows: what is on the hub's USB ports by Torque's own reading (DeckUsbKinds.classifyAll), which only the USB-C cable gives. Without it, over Wi-Fi say, the list is Scan's.
  // configured: the active configuration's devices on no hub, {name, tag, serial}. auto: {text, off}, something new to offer Auto-configure for. told: what Auto-configure is doing.
  // wheels: {off}, to offer Find the wheels (Calibrate's wheel finder) on a mecanum robot whose configuration has its four drive motors.
  function scanHtml(st,scan,{seen=()=>null,locked=false,busy=false,rows=null,conn=null,checking=false,onUsb=()=>false,configured=[],auto=null,told='',wheels=null}={}){const D=H(),w=st.wiring,K=globalThis.DeckUsbKinds||require('./ftc/usb-kinds.js'),U=globalThis.DeckUsbDevices||require('./sim-usb-devices.js'),R=globalThis.DeckRobotConfig||require('./ftc/robot-config.js'),shown=rows&&rows.filter(r=>!r.hidden),n=v=>scan?v:'–';
    const card=(name,note,value)=>`<div class="sim-wire-hub sim-wire-card"><b>${name}</b><p class="hint">${note}</p><div class="sim-wire-stepper"><output>${value}</output></div></div>`;
    const spm=w.hubs.spm||0,step=dir=>{
      const off=busy?'Wait for the scan to finish.':dir<0&&!spm?'There are none to remove.':dir>0&&spm>=D.MAX_SPM?'No room for another module.':'';
      return `<button type="button" class="secondary" data-wire-hub-step="spm" data-step="${dir}" aria-label="${dir>0?'Add':'Remove'} a Servo Power Module"${off?` disabled title="${off}"`:''}><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#glyph-${dir>0?'plus':'minus'}"/></svg></button>`;
    };
    const power=`<div class="sim-wire-hub sim-wire-card"><b>Servo Power Modules</b><p class="hint">Add manually or from CAD. Scan can’t detect these.</p><div class="sim-wire-stepper">${locked?'':step(-1)}<output>${spm}</output>${locked?'':step(1)}</div></div>`;
    const pill=(level,text)=>text?`<span class="rs-pill ${level}">${esc(text)}</span>`:'',row=(attrs,name,state,sub,end='',note='',action='')=>`<div class="rs-hub rs-hub-row"${attrs}><div class="rs-hub-head"><b>${esc(name)}</b>${state}</div><div class="rs-hub-end">${sub?`<span class="hint">${esc(sub)}</span>`:''}${end}</div>${note}${action}</div>`;
    const hub=id=>{const said=seen(id),name=D.hubName(id,w);return row(` data-hub-row="${id}"`,name,said?pill(said.level,said.text):'',`Address ${w.hubs[id].address}${onUsb(id)?' · on USB, not the RS485 cable':''}`,said?.missing?`<button type="button" class="icon-button rs-hub-x" data-hub-remove="${id}" aria-label="Remove ${esc(name)}" title="Remove this hub from the configuration"${busy?' disabled':''}>×</button>`:'');};
    const cable=D.hubIds(w).filter(id=>id!=='control'),hubs=`<section class="rs-hub-list" data-scan-col="hubs">${conn?row(' data-hub-row="control"',D.hubName('control',w),pill('ok','Connected'),`Over ${conn.how}${conn.serial?` · Serial ${conn.serial}`:''}`):'<p class="hint">Plug in the Control Hub and what is connected to it appears here. Over Wi-Fi, press Scan.</p>'}${scan?cable.map(hub).join(''):conn&&checking?'<p class="hint" data-scan-empty>Looking for hubs on the RS485 cable…</p>':''}</section>`;
    // In the configuration, or not yet: only what can go in one says either.
    const inFile=(tag,key)=>configured.find(c=>c.tag===tag&&K.sameCamera(c.serial,key)),state=(tag,key)=>{const c=inFile(tag,key);return c?pill('ok',`Configured as “${c.name}”`):pill('warn','Not in the configuration');};
    const verdict=r=>r.pending||r.legal?.ok===null?pill('','Checking'):r.config==='webcam'?state('Webcam',r.scanKey):r.config==='limelight'?state('EthernetDevice',r.scanKey):r.route?'':pill(r.legal?.ok?'ok':r.legal?.sure===false||r.legal?.chip?'warn':'bad',`${U.chipWords(r.legal)}: ${r.legal?.rule}`);
    const routeHtml=r=>r.route?`<p class="rs-hub-note">${esc(r.route.text)}</p>`:'',routeBtn=r=>r.route?.tag?`<button type="button" class="secondary" data-usb-i2c="${esc(r.route.tag)}" aria-label="Set up a ${esc(r.route.label)} on an I2C port">Set up on I2C</button>`:r.route?.tab==='axon'?'<button type="button" class="secondary" data-usb-axon>Open Axon Programmer</button>':'';
    const usbRow=r=>row(` data-usb-row="${esc(r.id)}"`,r.name,verdict(r),[r.portName,r.device?.serial].filter(Boolean).join(' · '),'',routeHtml(r),routeBtn(r));
    const other=d=>row(' data-usb-row="scan"',R.usbLabel(d.type),d.type==='WEBCAM'?state('Webcam',d.serial):d.type==='ETHERNET_DEVICE'?state('EthernetDevice',d.serial):'',K.cameraLabel(d.serial));
    const list=shown?shown.map(usbRow).join(''):scan?`${(scan.others||[]).map(other).join('')}<p class="hint">Over Wi-Fi, this list is only what the robot’s own Scan can see. Plug in the USB-C cable and Torque reads the ports itself.</p>`:conn?'<p class="hint" data-scan-empty>Reading the Control Hub’s USB ports…</p>':'';
    return `<div class="rs-scan"><div class="sim-wire-hubs">${card('Control Hub','The hub this computer is connected to.',conn?1:'–')}${card('Expansion Hubs','Found on the RS485 cable.',n(scan?.expansion))}${card('Servo Hubs','Found on the RS485 cable.',n(scan?.servoHub))}${power}${card('USB devices','Webcams and other devices on the hub’s USB ports.',shown?shown.length:n(scan?.others?.length))}</div>${auto?`<div class="rs-auto" data-auto-offer><span>${esc(auto.text)}</span><button type="button" class="primary" data-auto-configure${auto.off?' disabled':''}>Auto-configure</button></div>`:''}${wheels?`<div class="rs-auto" data-wheel-offer><span>Not sure which motor is on each wheel? Put the robot on the floor in the middle of a 2 × 2 block of tiles. Torque drives it a little, asks you which way it went, and can name each motor for its wheel.</span><button type="button" class="secondary" data-find-wheels${wheels.off?' disabled':''}>Find the wheels</button></div>`:''}${told?`<p class="rs-told" role="status">${esc(told)}</p>`:''}${hubs}<section class="rs-hub-list" data-scan-col="usb">${list}</section></div>`;}
  // ---- what to light up on the model ------------------------------------------------------------------------------------
  // The CAD parts (refs for DeckKinematics.partIndex().expand) of what is being edited: a device or sensor row (the joints it
  // moves, with the parts riding on them), a game part (intake:N, shooter:N: its joints and its named assemblies) or a
  // moving part (kin:<joint id>).
  function focusRefs(project,target){
    const p=project||{},joints=p.kinematics?.joints||[],named=p.model?.parts||[],m=p.mechanisms||{},out=new Set();if(typeof target!=='string'||!target)return [];
    // A device whose transmission was traced in the CAD: its motor or servo, the train, and what that turns.
    {const t=/^shooters\.([0-9])\.turretMotor2?$/.exec(target);if(t){const n=+t[1],of=`shooter:${n&&m.shooters?.[n]?.sharesTurret?0:n}`,mine=joints.filter(j=>j.drive?.signal==='turret'&&j.drive.of===of),gears=joints.filter(j=>mine.some(x=>String(j.id).startsWith(x.id+'gear')));
      const plate=new Set(mine.flatMap(j=>j.parts||[])),train=[...gears.flatMap(j=>j.parts||[]),...(m.power?.[target]?.refs||[]).filter(r=>!plate.has(r))];if(gears.length&&train.length)return [...new Set(train)];}}
    if(m.power?.[target]?.refs?.length)return m.power[target].refs;
    const joint=id=>{const ids=[id];for(let i=0;i<ids.length;i++)for(const j of joints)if(j.parent===ids[i]&&!ids.includes(j.id))ids.push(j.id);for(const x of ids)for(const r of joints.find(j=>j.id===x)?.parts||[])out.add(r);};
    const names=list=>{for(const n of list||[]){const part=named.find(q=>q.name===n);if(part?.key)out.add(part.key);}};
    const game=(kind,n)=>{const of=`${kind}:${n}`,list=m[kind+'s']?.[n]?.parts||[],own=kind==='shooter'?list.filter(x=>!/turret/i.test(x)):list;for(const j of joints)if(j.drive?.of===of&&!(kind==='shooter'&&j.drive.signal==='turret'))joint(j.id);names(own.length?own:list);};
    let k;if((k=/^kin:(.+)$/.exec(target)))joint(k[1]);else if((k=/^(intake|shooter):([0-9])$/.exec(target)))game(k[1],+k[2]);
    else{const row=state(p).rows.find(r=>r.key===target);if(row?.joints?.length)for(const id of row.joints)joint(id);else{const g=/^(intakes|shooters)[.]([0-9])[.]/.exec(row?.for||target);if(g)game(g[1].slice(0,-1),+g[2]);}}
    return [...out];}
  // ---- changes --------------------------------------------------------------------------------------------------------
  // Each returns the new wiring for project.robot.wiring (null when nothing is set).
  const parsePort=(v,family)=>{if(!v)return null;const [hub,n]=v.split(':');return family==='i2c'?{hub,bus:+n}:{hub,port:+n};};
  function setDevice(wiring,key,change){const D=H(),w=D.wiringOf({wiring}),e={...(w.devices[key]||{})};change(e);for(const k of Object.keys(e))if(e[k]===undefined||e[k]===null||e[k]==='')delete e[k];
    const devices={...w.devices};if(Object.keys(e).length)devices[key]=e;else delete devices[key];return D.sanitizeWiring({...w,devices});}
  const setModel=(wiring,key,model)=>setDevice(wiring,key,e=>{e.model=model||undefined;});
  const setFrom=(wiring,key,text)=>setDevice(wiring,key,e=>{e.from=text||undefined;});
  // A sensor of model `model` on the device row, named after it ("turretAxonFeedback"), used for what its role reads with it.
  function addSensor(wiring,row,model){const D=H(),w=D.wiringOf({wiring}),allowed=D.ROLES[row?.role]?.sensors||{},md=D.SENSOR_MODELS[model];if(!md||!row?.key)return D.sanitizeWiring(w);
    let id=`${row.name||'sensor'}${md.kind[0].toUpperCase()}${md.kind.slice(1)}`.replace(/[^\w-]/g,'').slice(0,28),n=1;if(!/^[A-Za-z]/.test(id))id='s'+id;while(w.sensors.some(s=>s.id===id))id=`${id.slice(0,26)}${++n}`;
    return D.sanitizeWiring({...w,sensors:[...w.sensors,{id,model,for:row.key,...(allowed[md.kind]&&md.measures.includes(allowed[md.kind])?{use:allowed[md.kind]}:{})}]});}
  const setRatio=(wiring,key,ratio)=>setDevice(wiring,key,e=>{e.ratio=ratio>0&&ratio!==1?ratio:undefined;});
  // A port on an Expansion Hub the robot did not have yet gives it one first (a device, a sensor or a module's encoder).
  const withHub=(wiring,p)=>{const D=H();return p&&D.hubKind(p.hub)==='expansion'&&!D.hubsOfKind(D.wiringOf({wiring}).hubs,'expansion').includes(p.hub)?setHub(wiring,p.hub,true):wiring;};
  const setPort=(wiring,key,value,family)=>{const p=parsePort(value,family);return setDevice(withHub(wiring,p),key,e=>{delete e.hub;delete e.port;delete e.bus;Object.assign(e,p||{});});};
  function setHub(wiring,hub,on,address){const D=H(),w=D.wiringOf({wiring});return D.sanitizeWiring({...w,hubs:{...w.hubs,[hub]:on?{address:address??w.hubs[hub]?.address??D.hubSpec(hub).address}:hub==='expansion'?false:null}});}
  // How many hubs of a kind the robot has: new ones take the next free address from 1 up (a Servo Hub's default 3 first),
  // and the last ones go first, their devices back to Deck's choice. Choosing a number makes the robot a custom one.
  // A kind's hubs are numbered by address, as a configuration read from the robot numbers them, so the hub Setup means is the
  // same one on the robot. When an address change breaks that order, the hubs swap ids and their devices and sensors follow.
  function inAddressOrder(w,kind){const D=H(),ids=D.hubsOfKind(w.hubs,kind),byAddress=[...ids].sort((a,b)=>w.hubs[a].address-w.hubs[b].address);if(ids.every((id,i)=>id===byAddress[i]))return w;
    const to=Object.fromEntries(byAddress.map((id,i)=>[id,ids[i]])),hubs={...w.hubs};for(const id of ids)hubs[to[id]]=w.hubs[id];const move=e=>to[e.hub]?{...e,hub:to[e.hub]}:e;
    return {...w,hubs,devices:Object.fromEntries(Object.entries(w.devices).map(([k,e])=>[k,move(e)])),sensors:w.sensors.map(move)};}
  function setHubCount(wiring,kind,n){const D=H(),w=D.wiringOf({wiring}),now=D.hubsOfKind(w.hubs,kind),want=Math.max(0,Math.min(D.MAX_CHAINED,Math.round(+n)||0)),hubs={...w.hubs,layout:'custom'},used=new Set(Object.values(w.hubs).map(h=>h?.address));
    for(const id of now.slice(want))delete hubs[id];if(!want&&kind==='expansion')hubs.expansion=false;
    for(let i=now.length;i<want;i++){const id=D.hubId(kind,i+1),all=[1,2,3,4,5,6,7,8,9,10],last=Math.max(D.HUBS[kind].address-1,...now.slice(0,i).map(k=>hubs[k]?.address||0),...Array.from({length:i},(_,k)=>hubs[D.hubId(kind,k+1)]?.address||0));let a=all.find(x=>x>last&&!used.has(x))??all.find(x=>!used.has(x));if(a===undefined)break;used.add(a);hubs[id]={address:a};}
    return D.sanitizeWiring(inAddressOrder({...w,hubs},kind));}
  const setHubAddress=(wiring,id,address)=>{const D=H(),w=D.wiringOf({wiring}),others=Object.entries(w.hubs).filter(([k,h])=>k!==id&&h?.address).map(([,h])=>h.address),a=Math.round(+address);if(!(a>=1&&a<=10)||others.includes(a))return D.sanitizeWiring(w);return D.sanitizeWiring(inAddressOrder({...w,hubs:{...w.hubs,[id]:{...w.hubs[id],address:a}}},D.hubKind(id)));};
  // The number the team calls a hub by: a hub already called that swaps with it, so each number means one hub.
  function setHubLabel(wiring,id,n){const D=H(),w=D.wiringOf({wiring}),hubs={...w.hubs},label=+n||0,kind=D.hubKind(id),was=hubs[id]?.label;
    for(const other of D.hubsOfKind(hubs,kind))if(other!==id&&label&&hubs[other].label===label){const {label:_,...rest}=hubs[other];hubs[other]=was?{...rest,label:was}:rest;}
    const {label:_,...me}=hubs[id]||{};hubs[id]=label?{...me,label}:me;return D.sanitizeWiring({...w,hubs});}
  const setSpmCount=(wiring,n)=>{const D=H(),w=D.wiringOf({wiring}),want=Math.max(0,Math.min(D.MAX_SPM,Math.round(+n)||0)),hubs={...w.hubs};if(want)hubs.spm=want;else delete hubs.spm;return D.sanitizeWiring({...w,hubs});};
  const setSpm=(wiring,key,n)=>setDevice(wiring,key,e=>{e.spm=+n||undefined;});
  // Configure from CAD: each board the CAD shows that the chassis does not have yet, added; none is ever taken off. kinds: the
  // kind of each board found in the CAD, one for each copy (DeckDiscovery.sensorsInCad). Its Expansion Hubs are the boards
  // named so and every hub-shaped one past its one Control Hub (the two look alike, and some CADs name both "Control Hub");
  // then its Servo Hubs, Servo Power Modules, and each camera, IMU board, OctoQuad and driver, within Torque's limits.
  // Returns {robot (DeckSimConfig.robot not applied), found: [{kind, name, n: how many the CAD has, added}]}.
  function boardsFromCad(robot,kinds){const D=H(),P=SP(),count=k=>(kinds||[]).filter(x=>x===k).length;let r={...robot};const found=[];
    const hubs=[['expansion','Expansion Hub',count('expansionHub')+Math.max(0,count('controlHub')-1)],['servoHub','Servo Hub',count('servoHub')]];
    for(const [hub,name,n] of hubs){if(!n)continue;const have=D.hubsOfKind(D.wiringOf(r).hubs,hub).length;if(n>have)r={...r,wiring:setHubCount(r.wiring,hub,n)};
      found.push({kind:hub,name,n,added:Math.max(0,D.hubsOfKind(D.wiringOf(r).hubs,hub).length-have)});}
    {const n=count('spm'),have=D.wiringOf(r).hubs.spm||0;if(n){if(n>have)r={...r,wiring:setSpmCount(r.wiring,n)};found.push({kind:'spm',name:'Servo Power Module',n,added:Math.max(0,(D.wiringOf(r).hubs.spm||0)-have)});}}
    for(const b of P.BOARDS.filter(b=>b.from==='own')){const n=count(b.kind);if(!n)continue;let added=0;
      for(let have=P.boardIds(r).filter(id=>P.boardKind(id)===b.kind).length;have<n;have++){const got=P.addBoard(r,b.kind);if(!got.id)break;r=got.robot;added++;}
      found.push({kind:b.kind,name:b.name,n,added});}
    return {robot:r,found};}
  function setSensor(wiring,id,change){const D=H(),w=D.wiringOf({wiring});return D.sanitizeWiring({...w,sensors:w.sensors.map(s=>{if(s.id!==id)return s;const e={...s};change(e,D.SENSOR_MODELS[s.model]);return e;}).filter(Boolean)});}
  const removeSensor=(wiring,id)=>{const D=H(),w=D.wiringOf({wiring});return D.sanitizeWiring({...w,sensors:w.sensors.filter(s=>s.id!==id)});};
  const setSensorPort=(wiring,id,value)=>{const D=H(),s=D.wiringOf({wiring}).sensors.find(x=>x.id===id),md=s&&D.SENSOR_MODELS[s.model];return setSensor(md?withHub(wiring,parsePort(value,md.family)):wiring,id,(e,m)=>{delete e.hub;delete e.port;delete e.bus;Object.assign(e,parsePort(value,m.family)||{});});};
  // Binds a host's controls: every change calls apply(newWiring).
  function bind(host,{project,apply,focus,setKind,share,setRpm,assign}){
    host.addEventListener('change',e=>{const el=e.target,d=el.dataset,w=project().robot.wiring,st=state(project());let next;
      if(d.wireAssign){if(assign)assign(d.wireAssign,el.value);return;}
      if(d.wireRatio){const v=+el.value;if(v>0)apply(setRatio(w,d.wireRatio,v));return;}
      if(d.wireShare){if(share)share(d.wireShare,el.value||null);return;}
      if(d.wireRpm){const v=+el.value;if(setRpm&&v>0)setRpm(d.wireRpm,v);return;}
      if(d.wireModel)next=setModel(w,d.wireModel,el.value);
      else if(d.wirePort){const row=st.rows.find(r=>r.key===d.wirePort);
        // A port of its own again gives it a name of its own.
        if(row&&sharedWith(row,st)&&share)share(d.wirePort,null);next=setPort(project().robot.wiring,d.wirePort,el.value,row?.family);}
      else if(d.wireSpm)next=setSpm(w,d.wireSpm,el.value);
      else if(d.wireKind){if(setKind)setKind(d.wireKind,el.value);return;}
      else if(d.wireSensorAdd){if(!el.value)return;next=addSensor(w,st.rows.find(r=>r.key===d.wireSensorAdd)||{key:d.wireSensorAdd},el.value);}
      else if(d.wireSensorUse)next=setSensor(w,d.wireSensorUse,s=>{s.use=el.value;});
      else if(d.wireSensorPort)next=setSensorPort(w,d.wireSensorPort,el.value);
      else if(d.wireSensorAssign)next=assignSensor(w,d.wireSensorAssign,el.value);
      else if(d.wireSensorPick)next=setMechSensor(w,st.rows.find(r=>r.key===d.wireSensorPick)||{key:d.wireSensorPick},el.value);
      else if(d.wireChassisEncoder){const [at,name]=el.value.split('|');next=setChassisEncoder(w,st.rows.find(r=>r.key===d.wireChassisEncoder)||{key:d.wireChassisEncoder},at,name);}
      else return;apply(next);});
    host.addEventListener('click',e=>{const w=project().robot.wiring,s=e.target.closest('[data-wire-hub-step]');
      if(s){const D=H(),hubs=D.wiringOf({wiring:w}).hubs,kind=s.dataset.wireHubStep,dir=+s.dataset.step;apply(kind==='spm'?setSpmCount(w,(hubs.spm||0)+dir):setHubCount(w,kind,D.hubsOfKind(hubs,kind).length+dir));return;}
      const b=e.target.closest('[data-wire-sensor-remove]');if(b)apply(removeSensor(w,b.dataset.wireSensorRemove));});
    if(focus)host.addEventListener('focusin',e=>{const r=e.target.closest('[data-wire-row]');if(r)focus(r.dataset.wireRow);});}
  return {competitionHtml,changedActuators,clashes,clashSaid,placedAt,placedParts,podsOf,podTitle,podNum:num,centreOf,state,stepOf,focusRefs,sharedWith,shareable,TYPES,typeOf,red,problemsOf,modelChoices,portChoices,chassisHtml,senseHtml,imuHtml,boardsHtml,boardItem,removeHub,removeSpm,setChassisEncoder,hubIdOf,portRoles,encoderRoles,unassigned,loosePortProblems,setupEncoder,encoderCable,encoderNotes,moduleEncoder,encoderOf,moduleLabel,mechRowHtml,linkHtml,linked,assignSensor,setMechSensor,scanHtml,readoutHtml,setModel,setRatio,setFrom,addSensor,setPort,setHub,setHubCount,setHubAddress,setHubLabel,setSpmCount,setSpm,boardsFromCad,setSensor,setSensorPort,removeSensor,bind,esc,OUTPUT_ENCODERS,outputEncoderDefault,swerveFeedback,setSwerveFeedback,steerModel};
});
