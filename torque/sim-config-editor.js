(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DeckConfigEditor=api;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Configure: one of the robot's configurations, as Configure Robot's Edit shows it on a Driver Hub, on one screen. The hubs and the USB devices stay
  // on the right; the hub picked there shows on the left, its families and then their ports. It works on the configuration's own
  // XML and takes nothing from the simulator. load() and xmlOf() only decide; create() draws it.
  const C=()=>globalThis.DeckRobotConfig||require('./ftc/robot-config.js'),A=()=>globalThis.DeckDeviceArt||require('./ftc/device-art.js');
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const FAMILIES=[['motor','Motors'],['servo','Servos'],['digital','Digital Devices'],['analog','Analog Input Devices']];
  const SINGULAR={motor:'motor',servo:'servo',digital:'digital device',analog:'analog input',i2c:'I2C device'};
  const sameHub=(d,h)=>d.module&&d.module.portal===h.portal&&d.module.address===h.address&&!!d.module.servoHub===(h.tag==='ServoHub');
  const familyOf=tag=>{const T=C().DEVICE_TYPES;for(const f of Object.keys(T))if(T[f].some(([t])=>t===tag))return f;return C().familyOfTag(tag);};
  const hubKind=h=>h.tag==='ServoHub'?'Servo Hub':h.parent?'Control Hub':'Expansion Hub';
  const hubOrder=list=>[...list].sort((a,b)=>Number(b.parent)-Number(a.parent)||(a.tag==='ServoHub')-(b.tag==='ServoHub')||a.address-b.address);
  const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
  // A configuration ready to edit. portals: the last Scan, whose hubs are added when it lacks them, and which says what is connected.
  function load(name,xml,portals){const R=C(),{devices,hubs}=R.parse(xml),own=devices.filter(d=>d.module),notes=R.notesOf(xml),match=R.matchHubs(hubs.filter(h=>Number.isFinite(h.address)&&(h.tag==='LynxModule'||h.tag==='ServoHub')),portals,own);
    return {name,xml,portals,hubs:hubOrder(match.hubs),connected:portals?match.connected:null,webcams:R.webcamsOf(xml),limelights:R.limelightsOf(xml),outside:devices.filter(d=>!d.module&&d.kind!=='webcam'&&d.kind!=='limelight'),devices:own.map(d=>({...d,...(notes[d.name]||{}),family:familyOf(d.tag)})),dirty:match.added.length+match.fixed.length>0,hub:0,family:null,bus:0};}
  function setType(e,hub,family,port,tag){const d=e.devices.find(x=>sameHub(x,hub)&&x.family===family&&x.port===port);
    if(!tag){if(d)e.devices.splice(e.devices.indexOf(d),1);}else if(d)d.tag=tag;else e.devices.push({name:'',tag,port,family,module:{portal:hub.portal,address:hub.address,...(hub.tag==='ServoHub'?{servoHub:true}:{})}});e.dirty=true;}
  function addI2c(e,hub,bus,tag='RevColorSensorV3',name=''){const list=e.devices.filter(d=>sameHub(d,hub)&&d.family==='i2c'&&d.bus===bus),d={name,tag,port:list.length?Math.max(...list.map(x=>x.port))+1:0,bus,family:'i2c',module:{portal:hub.portal,address:hub.address}};e.devices.push(d);e.dirty=true;return d;}
  // Webcams live under <Robot> and share one list of names with every other device. These change only what is on screen: nothing reaches the robot until Save.
  const nameTaken=(e,name,skip)=>[...e.devices,...e.webcams,...(e.limelights||[]),...(e.outside||[])].some(d=>d!==skip&&String(d.name).toLowerCase()===name.toLowerCase());
  function webcamName(e){let name='Webcam',n=2;while(nameTaken(e,name))name=`Webcam ${n++}`;return name;}
  function addWebcam(e,serial){if(e.webcams.some(c=>c.serial===serial)||!C().canSend(serial))return null;const c={name:webcamName(e),serial};e.webcams.push(c);e.dirty=true;return c;}
  // Null when it took the name, else what is wrong with it.
  function renameWebcam(e,i,name){const c=e.webcams[i],v=String(name).trim();if(!c)return null;if(!C().validName(v))return 'A webcam’s name can use only letters, digits, spaces, - and _.';if(nameTaken(e,v,c))return `Another device is already named “${v}”.`;if(c.name!==v){c.name=v;e.dirty=true;}return null;}
  function removeWebcam(e,i){if(e.webcams[i]){e.webcams.splice(i,1);e.dirty=true;}}
  // A Limelight the same way. serial: its Scan key. address: its own address. It goes by "limelight", as FTC's sample code calls it. A hub can only have one.
  function addLimelight(e,{serial,address}){if(!serial||!address||e.limelights.length)return null;let name='limelight',n=2;while(nameTaken(e,name))name=`limelight ${n++}`;const c={name,serial,port:-1,ipAddress:address};e.limelights.push(c);e.dirty=true;return c;}
  // Its Scan key changes when its address does, and the entry then has to follow.
  function fixLimelight(e,i,{serial,address}){const c=e.limelights[i];if(!c||!serial||!address)return null;c.serial=serial;c.ipAddress=address;e.dirty=true;return c;}
  function removeLimelight(e,i){if(e.limelights[i]){e.limelights.splice(i,1);e.dirty=true;}}
  const withUsb=e=>C().withLimelights(C().withWebcams(e.xml,e.webcams),e.limelights);
  const notesFrom=devices=>Object.fromEntries(devices.filter(d=>d.family==='motor'&&d.name&&(d.gear||d.encoder===false)).map(d=>[d.name,{...(A().gearOf(d.tag,d.gear)?{gear:d.gear}:{}),...(d.encoder===false?{encoder:false}:{})}]));
  // The XML to save, or throws saying what is left to do. An I2C device's port is its place on its bus.
  // What the pinout draws: the configuration on screen, unsaved changes included.
  const pinoutConfig=e=>{const R=C();return {hubs:e.hubs,devices:e.devices.map(d=>({...d,name:d.name||'(no name)'})),other:R.parse(withUsb(e)).devices.filter(d=>!d.module),notes:notesFrom(e.devices)};};
  function xmlOf(e){const R=C(),blank=e.devices.find(d=>!String(d.name).trim());
    if(blank){const h=e.hubs.find(x=>sameHub(blank,x));throw Error(`Name every device: ${h?.name||'a hub'} ${blank.family==='i2c'?`I2C bus ${blank.bus}`:`${SINGULAR[blank.family]} port ${blank.port}`} has no name.`);}
    for(const c of [...(e.webcams||[]),...(e.limelights||[])])if(nameTaken(e,c.name,c))throw Error(`Two devices are named “${c.name}”.`);
    const out=[];for(const h of e.hubs)for(let bus=0;bus<4;bus++)e.devices.filter(d=>sameHub(d,h)&&d.family==='i2c'&&d.bus===bus).sort((a,b)=>a.port-b.port).forEach((d,i)=>out.push({...d,port:i}));
    return R.withNotes(R.rebuild(withUsb(e),[...e.devices.filter(d=>d.family!=='i2c'),...out].map(({name,tag,port,bus,module})=>({name:String(name).trim(),tag,port,...(bus!==undefined?{bus}:{}),module})),e.hubs,{keep:true}),notesFrom(e.devices));}
  // What a port offers: the legal list, grouped by maker, and what it already has.
  const menuTypes=(family,tag)=>{const list=[...C().DEVICE_TYPES[family]];if(tag&&!list.some(([t])=>t===tag))list.push([tag,tag]);return list;};
  const nameOf=(family,tag)=>(C().DEVICE_TYPES[family]?.find(([t])=>t===tag)||[tag,A().info(tag).name])[1];
  const figure=(tag,cls='')=>tag?`<span class="ce-fig ${cls}" data-fig="${esc(tag)}">${A().svg(tag,{title:false})}</span>`:`<span class="ce-fig empty ${cls}"></span>`;
  const entry=(attr,title,detail,on)=>`<button type="button" class="ce-entry" ${attr}${on?' aria-current="true"':''}><span class="ce-entry-text"><b>${esc(title)}</b><small>${esc(detail)}</small></span><i aria-hidden="true">›</i></button>`;
  // The right side: every hub in the portal.
  // sim: the hubs are this robot's simulated ones (no Control Hub plugged in), so none is said to be connected.
  function hubsHtml(e,sim){const key=h=>C().hubKey(h.portal,h.address);
    return `<section class="ce-group"><h3 class="ce-heading">Hubs</h3>${e.hubs.map((h,i)=>{const n=e.devices.filter(d=>sameHub(d,h)).length;return entry(`data-ce-hub="${i}"`,h.name,`${h.name.startsWith(hubKind(h))?'':`${hubKind(h)} · `}Address ${h.address} · ${n?plural(n,'device'):'nothing set up yet'}${e.connected?(e.connected.has(key(h))?(sim?' · simulated':' · connected'):' · not found'):''}`,e.hub===i);}).join('')||'<p class="hint">This configuration has no hubs. Delete it and make a new one, and Torque scans the robot for its hubs.</p>'}</section>`;}
  // These shortcuts open the same port lists as the hub. They never write a configuration.
  function chassisHtml(e,api,busy){
    const chassis=api.chassis?.();if(!chassis)return '';
    const h=e.hubs[e.hub],base=e.hubs.findIndex(h=>h.tag==='LynxModule'&&h.parent);
    const hub=h?.tag==='LynxModule'?e.hub:base;if(hub<0)return '';
    const roles=['imu','odometry'].map(role=>e.devices.find(d=>d.family==='i2c'&&api.roleOf?.(d,e.hubs.find(x=>sameHub(d,x)))===role));
    const sensor=(title,d)=>d?entry(`data-ce-jump="${e.hubs.findIndex(x=>sameHub(d,x))}" data-ce-target="i2c" data-ce-bus="${d.bus}"`,title,`${d.name} · ${d.module.name||e.hubs.find(x=>sameHub(d,x))?.name} I2C ${d.bus}`):'';
    const modes={encoders:'Drive encoders',odometry:'Two odometry pods',odometry3:'Three odometry pods',fused:'goBILDA Pinpoint',optical:'SparkFun OTOS',gyro:'IMU only'};
    const why=chassis.locked||(busy?'Wait for the configuration to save.':api.virtual?.()&&edited(e)?'Save or cancel your port changes first.':'');
    return `<section class="ce-group"><h3 class="ce-heading">Chassis</h3>
      <label for="ce-tracking">Position tracking</label><select id="ce-tracking" data-ce-tracking${why?` disabled title="${esc(why)}"`:''}>${Object.entries(modes).map(([k,label])=>`<option value="${k}"${k===chassis.mode?' selected':''}>${label}</option>`).join('')}</select>
      ${entry(`data-ce-jump="${hub}" data-ce-target="motor"`,'Motors and encoders',e.hubs[hub].name)}
      ${sensor('Heading IMU',roles[0])}${sensor('Odometry',roles[1])}
      ${entry(`data-ce-sensor="${chassis.mode==='optical'?'SparkFunOTOS':chassis.mode==='fused'?'goBILDAPinpoint':'RevExternalImu'}"`,'Add I2C sensor','External IMU, Pinpoint or OTOS')}</section>`;
  }
  // What is on the Control Hub's USB and in this configuration, one row each. others: the last Scan's other USB devices, null when no hub has said. others.devices, once
  // Torque has read the hub's ports itself (DeckUsbKinds.classifyAll), says what each one really is: Scan offers any USB video device as a webcam and any USB network device as a Limelight.
  const NOT_A_LIMELIGHT='Scan offers this as if it were a Limelight, but it did not answer as one. Do not add it to the robot configuration.',CHECKING='plugged in, Torque is checking whether it is a Limelight',NO_ADD='Torque cannot add this camera: its serial number has a symbol, such as & or an apostrophe, that the robot will not take in a configuration.';
  function usbRows(e,others){const R=C(),K=globalThis.DeckUsbKinds||require('./ftc/usb-kinds.js'),list=others||[],seen=others?.devices,mine=e.webcams||[],limes=e.limelights||[],kept=e.outside||[],lime=seen?.find(d=>d.config==='limelight'),checking=!!seen?.some(d=>d.pending&&d.id==='G1');
    // Two alike with no serial differ only by the port in their keys. Once Torque has read the ports, they say what is plugged in now.
    const same=K.sameCamera,keyOf=r=>r.config==='limelight'?r.scanKey:K.scanKey(r.device);
    const absent=s=>!others?false:seen?!seen.some(r=>same(keyOf(r),s)):!list.some(d=>same(d.serial,s)),state=s=>!others?'':absent(s)?'in this configuration, not plugged in':'plugged in',limeHere=s=>lime?lime.scanKey===s:!absent(s);
    // serial: what to call it. key: the robot's name for it, under Technical facts when it is not the same.
    const label=s=>K.cameraLabel(s,seen),offer=s=>R.canSend(s)?{add:s,word:'Webcam',serial:label(s),key:s,state:'plugged in, not in this configuration'}:{word:'Webcam',serial:label(s),key:s,state:'plugged in',warn:NO_ADD};
    // Each camera in this configuration accounts for one thing plugged in: with two alike and one set up with no port, the other can still be added.
    const taken=new Set();for(const c of mine){const d=list.find(x=>x.type==='WEBCAM'&&!taken.has(x)&&same(c.serial,x.serial));if(d)taken.add(d);}
    // A network device still in the last Scan's list, and no longer on the ports, is no reason to warn about anything.
    const netGone=d=>{const iface=String(d.serial).split(':')[1];return !seen.some(r=>['G1','G2','G3'].includes(r.id)||[...(r.device?.net||[]),...(r.device?.interfaces||[]).flatMap(i=>i.net||[])].includes(iface));};
    const scanned=d=>{if(d.type==='WEBCAM'){const row=seen?.find(r=>same(K.scanKey(r.device),d.serial));return row?.legal?.ok===false?{word:row.name,serial:label(d.serial),key:d.serial,state:'plugged in',warn:row.warnings?.find(w=>w.code==='SCAN')?.text||'Scan offers this as a webcam, but it is not allowed on the robot. Do not add it to the robot configuration.'}:offer(d.serial);}
      if(d.type!=='ETHERNET_DEVICE')return {word:R.usbLabel(d.type),serial:d.serial,state:'plugged in, add it in the Driver Hub’s Configure Robot'};
      if(lime?.scanKey===d.serial)return {addLime:lime,word:'Limelight',serial:d.serial,state:'plugged in, not in this configuration'};
      if(!seen||checking)return {word:'USB network device',serial:d.serial,state:CHECKING};
      const not=seen.find(r=>r.id==='G2');return {word:not?not.name:'USB network device',serial:d.serial,state:'plugged in',warn:not?not.legal.text:NOT_A_LIMELIGHT};};
    const inScan=r=>list.some(d=>d.type==='ETHERNET_DEVICE'&&[...(r.device?.net||[]),...(r.device?.interfaces||[]).flatMap(i=>i.net||[])].includes(String(d.serial).split(':')[1]));
    // What Torque's own read found and the robot's Scan has not said yet, or has no word for. Two alike wait for Scan to give each its port.
    const unsaid=(seen||[]).filter(r=>r.config==='webcam'&&!mine.some(c=>same(c.serial,r.scanKey))&&!list.some(d=>same(d.serial,r.scanKey))),twins=r=>unsaid.filter(x=>x.scanKey===r.scanKey).length>1;
    return [...mine.map((c,i)=>({at:i,word:'Webcam',name:c.name,serial:label(c.serial),key:c.serial,state:state(c.serial),absent:absent(c.serial)})),
      ...limes.map((c,i)=>{const old=!!lime&&lime.scanKey!==c.serial,here=limeHere(c.serial);return {lime:i,word:'Limelight',name:c.name,serial:c.serial,fix:old,state:!others?'':old?'in this configuration with an old address':here?'plugged in':'in this configuration, not plugged in',absent:!!others&&!here&&!old};}),
      ...kept.map(d=>({word:R.usbLabel(d.tag),name:d.name,serial:d.serial,state:state(d.serial),absent:absent(d.serial)})),
      ...list.filter(d=>!taken.has(d)&&!limes.some(c=>c.serial===d.serial)&&!kept.some(k=>k.serial===d.serial)&&!(limes.length&&lime?.scanKey===d.serial)&&(d.type!=='WEBCAM'||!seen||seen.some(r=>same(K.scanKey(r.device),d.serial)))&&(d.type!=='ETHERNET_DEVICE'||!seen||!netGone(d))).map(scanned),
      ...unsaid.filter((r,i)=>unsaid.findIndex(x=>x.scanKey===r.scanKey)===i).map(r=>twins(r)?{word:'Webcam',serial:label(r.scanKey),key:r.scanKey,state:'two of these are plugged in, and Torque is waiting for Scan to tell them apart'}:offer(r.scanKey)),
      ...(lime&&!limes.length&&!list.some(d=>d.serial===lime.scanKey)?[{addLime:lime,word:'Limelight',serial:lime.scanKey,state:'plugged in, not in this configuration'}]:[]),
      ...(seen||[]).filter(r=>r.id==='G3'&&!inScan(r)).map(r=>({word:'USB network device',serial:r.device?.product||'',state:'plugged in',warn:NOT_A_LIMELIGHT})),
      ...(seen||[]).filter(r=>r.pending&&r.id==='G1'&&!inScan(r)).map(r=>({word:'USB network device',serial:r.device?.product||'',state:CHECKING})),
      // Everything else Torque read on the ports. None of it goes in a configuration from USB, so each says why, and where it does work.
      ...(seen||[]).filter(r=>!r.hidden&&r.config!=='webcam'&&r.config!=='limelight'&&!['G1','G3'].includes(r.id)&&!inScan(r)&&!list.some(d=>d.type==='WEBCAM'&&same(K.scanKey(r.device),d.serial))).map(otherRow)];}
  // A device with no way into a configuration from USB: what it is, with the rule. route: where it does work.
  function otherRow(r){const U=globalThis.DeckUsbDevices||require('./sim-usb-devices.js'),at={word:r.name,serial:r.portName};
    if(r.pending)return {...at,state:'plugged in, Torque is checking what this is'};if(r.config==='hub')return {...at,state:'plugged in, it shows with the hubs'};if(r.legal?.ok)return {...at,state:'plugged in, nothing to configure'};
    return {...at,state:'plugged in',warn:r.route?.text||`${U.chipWords(r.legal)}: ${r.legal?.rule}`,route:r.route||null};}
  // ---- Auto-configure: what one press would do, from what is plugged in and what the file has. Hubs a scan found are already in the draft (load, withPortals).
  // It goes by the file on the robot, not the draft: a camera only Added in the draft is still to write, and one only removed from it is still there. webcams, limelight, fixLime (its place in the file): what to add or correct. hubs: in the draft, not in the file.
  // left: what stays out, each saying why. ready: the cameras the file has that are plugged in, which only something that has said what is plugged in can tell. writes: whether there is anything to write.
  // The hub's own IMU, as Configure Robot's Scan adds it: on bus 0 of the parent hub, or of each hub that has one when the parent has none. Only a scan says which chip a hub has. It goes by the file, like the rest.
  // One the file names as the other chip is put right (name: the device whose tag changes), or the robot cannot start it.
  function imusToAdd(e){const R=C(),file=R.parse(e.xml).devices,own=Object.values(R.IMU_TAGS),out=[];for(const p of e.portals||[]){const parent=(p.modules||[]).find(m=>m.parent),list=parent&&R.IMU_TAGS[parent.imu]?[parent]:(p.modules||[]).filter(m=>R.IMU_TAGS[m.imu]);
      for(const m of list)if(e.hubs.some(h=>h.portal===p.serial&&h.address===m.address)&&!file.some(d=>d.bus===0&&own.includes(d.tag)&&d.module?.portal===p.serial&&d.module?.address===m.address))out.push({portal:p.serial,address:m.address,tag:R.IMU_TAGS[m.imu]});}
    return [...out,...R.hubImuFixes(e.xml,e.portals).filter(f=>e.hubs.some(h=>h.portal===f.portal&&h.address===f.address))];}
  function autoPlan(e,others){const R=C(),rows=usbRows({...e,webcams:R.webcamsOf(e.xml),limelights:R.limelightsOf(e.xml)},others),file=R.parse(e.xml).hubs,hubs=e.hubs.filter(h=>!file.some(f=>f.portal===h.portal&&f.address===h.address&&f.tag===h.tag)&&(!e.connected||e.connected.has(R.hubKey(h.portal,h.address)))),webcams=rows.filter(r=>r.add),limelight=rows.find(r=>r.addLime)?.addLime||null,fixLime=rows.find(r=>r.fix)?.lime??null;
    const here=others?rows.filter(r=>r.at!==undefined&&!r.absent):[],imus=imusToAdd(e);return {webcams,limelight,fixLime,hubs,imus,left:rows.filter(r=>r.warn),ready:here.map(r=>r.name),readyKey:here[0]?.key||null,usb:webcams.length+(limelight?1:0)+(fixLime!==null?1:0),writes:webcams.length+hubs.length+imus.length+(limelight?1:0)+(fixLime!==null?1:0)>0};}
  // Into the draft. What the student already put there stays as they have it. Answers the names that go to the robot.
  function autoApply(e,others){const plan=autoPlan(e,others),names=[];for(const r of plan.webcams){const c=e.webcams.find(x=>x.serial===r.add)||addWebcam(e,r.add);if(c)names.push(c.name);}
    const lime=plan.limelight||(plan.fixLime!==null?others?.devices?.find(x=>x.config==='limelight'):null),to=lime&&{serial:lime.scanKey,address:lime.limelight?.address};
    if(plan.limelight&&to){const c=e.limelights.find(x=>x.serial===to.serial)||addLimelight(e,to);if(c)names.push(c.name);}
    else if(to){const old=C().limelightsOf(e.xml)[plan.fixLime]?.serial,i=e.limelights.findIndex(x=>x.serial===old),c=i>=0?fixLimelight(e,i,to):e.limelights.find(x=>x.serial===to.serial);if(c)names.push(c.name);}
    const imus=[];for(const m of plan.imus){const hub={portal:m.portal,address:m.address};let d=e.devices.find(x=>sameHub(x,hub)&&x.bus===0&&Object.values(C().IMU_TAGS).includes(x.tag));if(d&&d.tag!==m.tag){d.tag=m.tag;e.dirty=true;}if(!d){const taken=new Set(e.devices.map(x=>String(x.name).trim()));let name='imu';for(let i=2;taken.has(name);i++)name=`imu${i}`;d=addI2c(e,hub,0,m.tag,name);}imus.push(d.name);}
    if(plan.hubs.length)e.dirty=true;return {cameras:names,hubs:plan.hubs.map(h=>h.name),imus};}
  // What is new for the file, when that is only USB devices, by text: all else in it stays exactly as it is on the robot. e: the file's own draft with autoApply done.
  function autoText(xml,e,plan){const R=C(),cams=R.webcamsOf(xml),limes=R.limelightsOf(xml),fix=plan.fixLime!==null;
    if(plan.imus.length)xml=R.withHubImus(xml,e.portals);
    return R.withUsbAdded(fix?R.withLimelights(xml,e.limelights):xml,{webcams:e.webcams.filter(c=>!cams.some(x=>x.serial===c.serial)),limelights:fix?[]:e.limelights.filter(c=>!limes.some(x=>x.serial===c.serial))});}
  // Whether the student changed anything, as against a hub a scan added or took away: what is on the hubs and USB in the draft, against what it would be with no edits. Hubs are the scan's. It does not go by what Save would write, which could fail on a name that was already there.
  const draftOf=e=>{const sorted=list=>list.map(x=>JSON.stringify(x)).sort();return JSON.stringify([sorted(e.devices.map(d=>[d.module?.portal,d.module?.address,!!d.module?.servoHub,d.family,d.bus??null,d.port,d.tag,String(d.name).trim(),d.gear||'',d.encoder===false])),sorted(e.webcams.map(c=>[c.name,c.serial])),sorted((e.limelights||[]).map(c=>[c.name,c.serial,c.ipAddress]))]);};
  function edited(e){return !!e.dirty&&draftOf(e)!==draftOf(load(e.name,e.xml,e.portals));}
  // A newer scan into the draft, edits kept: its hubs show, and it says which are connected. Whether there is anything new to save, Auto-configure decides.
  function withPortals(e,portals){if(!portals)return e;const was=e.hubs[e.hub],m=C().matchHubs(e.hubs,portals,e.devices);e.portals=portals;e.connected=m.connected;if(m.added.length+m.fixed.length)e.dirty=true;e.hubs=hubOrder(m.hubs);e.hub=Math.max(0,e.hubs.findIndex(h=>h.portal===was?.portal&&h.address===was?.address));return e;}
  // What R503 and R701 limit, as this draft stands: more motors or servos than a robot may have, or more Expansion Hubs. A warning, not a stop: a team can have a configuration for a bench. docs/COMPETITION-RULES.md
  function ruleNotes(e){const notes=[],on=d=>d.family==='servo'&&['Servo','ServoFullRange','ContinuousRotationServo'].includes(d.tag),motors=e.devices.filter(d=>d.family==='motor').length,servos=e.devices.filter(on).length,expansion=e.hubs.filter(h=>h.tag==='LynxModule'&&h.address!==173&&!h.parent).length;
    if(motors>8)notes.push(`${motors} motors: FTC rule R503 allows 8.`);if(servos>8)notes.push(`${servos} servos: FTC rule R503 allows 8.`);if(expansion>1)notes.push(`${expansion} Expansion Hubs: FTC rule R701 allows one with a Control Hub.`);return notes;}
  const offerText=p=>{const n=(c,w)=>c?plural(c,w):'',list=[n(p.usb,'new USB device'),n(p.hubs.length,'new hub'),p.imus?.length?(p.imus.some(m=>!m.name)?'the hub’s own IMU':`the hub’s IMU as a ${p.imus[0].tag==='LynxEmbeddedIMU'?'BNO055':'BHI260AP'}`):''].filter(Boolean);return list.length>1?`${list.slice(0,-1).join(', ')} and ${list.at(-1)}`:list.join('');};
  const usbLine=r=>[r.word,r.serial,r.state].filter(Boolean).map(esc).join(' · ');
  // The robot's long name for a camera with no serial, for anyone comparing it with the Driver Hub. Closed, and drawn afresh with the row.
  const usbFacts=r=>r.key&&r.key!==r.serial?`<details class="usb-facts"><summary>Technical facts</summary>${esc(r.key)}</details>`:'';
  const usbEmpty=others=>others?.devices?'Nothing else is on the Control Hub’s USB ports. Plug in a webcam or a Limelight and it appears here.':others?'Nothing else is on the Control Hub’s USB ports that Scan can see. Over Wi-Fi, press Scan in Setup → Hubs to look again.':'Connect to the robot to see what is on its USB ports.';
  // On the right under the hubs, on every screen: they are on the robot, not on a hub. offer: Auto-configure, when there is something new for it. route: where something with no use on USB does work.
  const usbRoute=r=>r.route?.tag?`<button type="button" class="secondary" data-usb-i2c="${esc(r.route.tag)}" aria-label="Set up a ${esc(r.route.label)} on an I2C port">Set up on I2C</button>`:r.route?.tab==='axon'?'<button type="button" class="secondary" data-usb-axon>Open Axon Programmer</button>':'';
  function usbHtml(e,others,{offer=''}={}){const rows=usbRows(e,others);
    return `<section class="ce-usb-list ce-group" aria-label="USB devices"><h3 class="ce-heading">USB devices</h3>${offer}${rows.map(r=>r.at!==undefined?`<div class="ce-usb"${r.absent?' data-absent':''}><label class="sr-only" for="ce-usb-${r.at}">Webcam name</label><input id="ce-usb-${r.at}" class="ce-name" data-ce-usb-name="${r.at}" value="${esc(r.name)}" maxlength="40" spellcheck="false"><button type="button" class="icon-button" data-ce-usb-remove="${r.at}" aria-label="Remove ${esc(r.name)}" title="Remove from the configuration">×</button><small>${usbLine(r)}</small>${usbFacts(r)}</div>`:
      r.add?`<div class="ce-usb"><b>${esc(r.word)} · ${esc(r.serial)}</b><button type="button" class="secondary" id="ce-usb-add-${esc(r.add)}" data-ce-usb-add="${esc(r.add)}" aria-label="Add ${esc(r.word)} ${esc(r.serial)} to this configuration">Add</button><small>${esc(r.state)}</small>${usbFacts(r)}</div>`:
      r.addLime?`<div class="ce-usb"><b>${esc(r.word)} · ${esc(r.serial)}</b><button type="button" class="secondary" id="ce-usb-add-${esc(r.serial)}" data-ce-usb-add-lime="${esc(r.serial)}" aria-label="Add this Limelight to this configuration">Add</button><small>${esc(r.state)}</small></div>`:
      r.lime!==undefined?`<div class="ce-usb"${r.absent?' data-absent':''}><b>${esc(r.name)}</b><span class="ce-usb-end">${r.fix?`<button type="button" class="secondary" data-ce-usb-lime-fix="${r.lime}" aria-label="Update ${esc(r.name)} to the address it has now">Update</button>`:''}<button type="button" class="icon-button" data-ce-usb-lime-remove="${r.lime}" aria-label="Remove ${esc(r.name)}" title="Remove from the configuration">×</button></span><small>${usbLine(r)}</small></div>`:
      r.warn?`<div class="ce-usb" data-warn><b>${esc(r.word)}</b><small>${[r.serial,r.state].filter(Boolean).map(esc).join(' · ')}</small><p class="cal-debug-warn">${esc(r.warn)}</p>${usbRoute(r)}${usbFacts(r)}</div>`:
      `<div class="ce-usb"${r.absent?' data-absent':''}><b>${esc(r.name||r.word)}</b><small>${usbLine(r)}</small>${usbFacts(r)}</div>`).join('')||`<p class="hint">${esc(usbEmpty(others))}</p>`}</section>`;}
  // The left side, before a family is open: what the hub picked has.
  function familiesHtml(e){const R=C(),h=e.hubs[e.hub];if(!h)return '';const count=(f,bus)=>e.devices.filter(d=>sameHub(d,h)&&d.family===f&&(bus===undefined||d.bus===bus));
    return `${(h.tag==='ServoHub'?FAMILIES.filter(([f])=>f==='servo'):FAMILIES).map(([f,t])=>entry(`data-ce-family="${f}"`,t,`Ports 0–${R.PORT_COUNT[f]-1} · ${count(f).length} configured`)).join('')}${h.tag==='ServoHub'?'':[0,1,2,3].map(b=>{const list=count('i2c',b);return entry(`data-ce-family="i2c" data-ce-bus="${b}"`,`I2C Bus ${b}`,list.length?list.map(d=>d.name||'(no name)').join(', '):'No devices');}).join('')}`;}
  const pick=(attr,family,tag,label)=>`<button type="button" class="ce-pick" ${attr} data-tip-tag="${esc(tag||'')}" aria-haspopup="dialog" aria-label="${esc(label)}: ${esc(tag?nameOf(family,tag):'Nothing')}">${figure(tag,'small')}<span class="ce-pick-name">${esc(tag?nameOf(family,tag):'Nothing')}</span><i aria-hidden="true">▾</i></button>`;
  const nameBox=(d,id,label)=>`<label class="sr-only" for="${id}">${esc(label)} name</label><input id="${id}" class="ce-name" data-ce-name="${d.family}|${d.port}|${d.bus??''}" value="${esc(d.name)}" placeholder="Device name" maxlength="40" spellcheck="false">`;
  // A motor port's encoder input: whether a cable is plugged into it, and, when Setup has a pod or an encoder sensor, whose it is.
  // The tick says what encoder.plugged says (DeckWiring.encoderCable: the configuration's note, else Setup's), as Calibrate does.
  function details(d,port,use,check){const gears=A().GEARING[d.tag],enc=use?.encoder,on=typeof enc?.plugged==='boolean'?enc.plugged:d.encoder!==false,id=`ce-enc-use-${port}`;
    const reads=on&&enc&&!enc.pod&&enc.list.length?`<label for="${id}">It reads<select id="${id}" data-ce-enc-use="${port}"><option value=""${enc.now?'':' selected'}>The motor’s own encoder</option>${enc.list.map(r=>`<option value="${esc(r.key)}"${r.key===enc.now?' selected':''}>${esc(r.label)}</option>`).join('')}</select></label>`:'';
    return `<div class="ce-details">${gears?`<label>Gearbox<select data-ce-gear="${port}"><option value="">Gear ratio: not set</option>${gears.map(g=>`<option value="${esc(g.id)}"${g.id===d.gear?' selected':''}>${esc(g.label)}</option>`).join('')}</select></label>`:''}<label class="ce-switch">Encoder cable plugged in<input type="checkbox" data-ce-encoder="${port}"${on?' checked':''}></label>${reads}${checkHtml(d,port,check)}</div>`;}
  // Does the motor on this port turn, with its encoder on its own port? (ui/motor-check.js, at the power on the slider beside
  // Check, 20 to 100 %.) check: {off: why it cannot run now, or '', busy, now(device), result(device), power(device): %, and for
  // servos and live readings said(device), live(device), key(device)}, from create. state: ok, fix or unknown.
  const fillOf=p=>`${(p-20)/.8}%`;
  function checkHtml(d,port,check){if(!check)return '';const r=check.result(d),now=check.now(d),off=check.off||check.busy,p=check.power(d);
    return `<span class="ce-check"><button type="button" class="secondary" data-ce-motor-check="${port}" aria-label="Check ${esc(d.name)}"${off?' disabled':''}${check.off?` title="${esc(check.off)}"`:''}>Check</button><label class="ce-power">Check power<input type="range" min="20" max="100" step="5" value="${p}" data-ce-power="${port}" aria-label="Check power for ${esc(d.name)}"${check.busy?' disabled':''}><output>${p} %</output></label><span class="ce-check-result" role="status"${now?' data-state="checking"':r?` data-state="${r.state||'unknown'}"`:''}>${now?'Checking…':r?esc(r.text):''}</span></span>`;}
  const checkBar=check=>check?`<div class="ce-check-bar">${check.busy?'<button type="button" class="secondary" data-ce-motors-stop>Stop checking</button>':`<button type="button" class="secondary" data-ce-motors-check${check.off?' disabled':''}>Check motors</button>`}<p class="hint">${esc(check.off||'Check runs one motor for about a second at the power beside it, and Check motors runs each in turn. Put the robot on a stand with its wheels off the ground first.')}</p></div>`:'';
  // Robot uses it as, on a motor, servo, analog or digital port and on an I2C device the robot does not use for heading or
  // position: which of Setup's devices it is (portRole: DeckWiring.portRoles, from ui/simulation.js). Picking one gives that
  // device this port and this name. Not one of Setup's devices takes Setup's part off this port and leaves the device alone.
  const useKey=d=>`${d.family}|${d.port}|${d.bus??''}`;
  // A servo's check: either end of the PWM range the robot sends it (the FTC SDK's 600 and 2400 µs, 500 and 2500 µs for a full
  // range servo). A servo holds there; a continuous servo spins at full speed for a second. check.said(device): what it last did.
  const PWM_ENDS={Servo:[600,2400],ServoFullRange:[500,2500],ContinuousRotationServo:[600,2400]};
  function servoHtml(d,check){const ends=PWM_ENDS[d.tag];if(!check||!ends||!String(d.name).trim())return '';const off=check.off||check.busy;
    return `<div class="ce-details" data-ce-key="${esc(check.key(d))}"><span class="ce-check">${ends.map((us,i)=>`<button type="button" class="secondary" data-ce-servo="${d.port}|${i}"${off?' disabled':''}${check.off?` title="${esc(check.off)}"`:''}>${i?'Maximum':'Minimum'} PWM, ${us} µs</button>`).join('')}<span class="ce-check-result" role="status">${esc(check.said(d))}</span></span></div>`;}
  // Setup → Debug's box for the device, under its port (check.box(device): its readings and how to drive it, '' until Torque
  // Debug sends readings). A digital, analog or I2C device shows it while its Check is ticked (check.live(device)); motors,
  // servos and lights always do. Only once the port is as the robot has it (check.saved), since the robot finds it by name.
  const readable=d=>d.family==='analog'||d.family==='i2c'||d.family==='digital'&&d.tag!=='Led';
  function liveHtml(d,check){if(!check||!String(d.name).trim())return '';const key=esc(check.key(d)),box=check.saved?check.box(d):'';
    if(!readable(d))return box?`<div class="ce-debug" data-ce-key="${key}">${box}</div>`:'';
    const on=check.live(d),id=`ce-live-${d.family}-${d.port}${d.bus!==undefined?'-'+d.bus:''}`;
    return `<div class="ce-details" data-ce-key="${key}"><label class="ce-switch" for="${id}">Check<input type="checkbox" id="${id}" data-ce-live="${useKey(d)}"${on?' checked':''}${check.off&&!on?' disabled':''}${check.off?` title="${esc(check.off)}"`:''}></label></div>${on?`<div class="ce-debug" data-ce-key="${key}">${box||`<p class="hint">${esc(check.waiting(d))}</p>`}</div>`:''}`;}
  function useSelect(d,use){if(!use||!use.list.length&&!use.now)return '';const id=`ce-use-${d.family}-${d.port}${d.bus!==undefined?'-'+d.bus:''}`;
    return `<div class="ce-role"><label for="${id}">Robot uses it as</label><select id="${id}" data-ce-use="${useKey(d)}"><option value=""${use.now?'':' selected'}>Not one of Setup’s devices</option>${use.list.map(r=>`<option value="${esc(r.key)}"${r.key===use.now?' selected':''}>${esc(r.label)}</option>`).join('')}</select></div>${(use.problems||[]).map(t=>`<p class="cal-debug-warn ce-port-note">${esc(t)}</p>`).join('')}`;}
  // The left side, with a family open: its ports.
  // What the robot uses an IMU, a Pinpoint or an OTOS on this bus for (DeckSensorPlace.rolesOf): the robot's IMU, or odometry + IMU.
  // roleOf(device, hub): '' | 'imu' | 'odometry', as Setup has it now. A device needs its name first: the robot finds it by it.
  const ROLE_WORDS={imu:'The robot’s IMU (which way it faces)',odometry:'Odometry and IMU (where it is and which way it faces)'};
  function roleSelect(d,h,roleOf){const SP=globalThis.DeckSensorPlace||(typeof require==='function'?require('./sim-sensor-place.js'):null),roles=SP?SP.rolesOf(d.tag):[];if(!roles.length||!roleOf)return '';
    const now=roleOf(d,h)||'',id=`ce-role-${d.port}`,named=!!String(d.name).trim();
    return `<div class="ce-role"><label for="${id}">Robot uses it as</label><select id="${id}" data-ce-role="${d.port}"${named?'':' disabled title="Give it a name first"'}><option value="">Not for heading or position</option>${roles.map(r=>`<option value="${r}"${r===now?' selected':''}>${esc(ROLE_WORDS[r])}</option>`).join('')}</select></div>`;}
  function portsHtml(e,{roleOf,portRole,unplaced,check}={}){const R=C(),h=e.hubs[e.hub];if(!h)return '';const f=e.family;if(!f)return familiesHtml(e)+unplacedHtml(unplaced?.(e));
    if(f==='i2c'){const list=e.devices.filter(d=>sameHub(d,h)&&d.family==='i2c'&&d.bus===e.bus).sort((a,b)=>a.port-b.port);
      return `<div class="ce-ports">${list.map((d,i)=>`<div class="ce-port used"><span class="ce-no">Port ${i}</span>${pick(`data-ce-i2c="${d.port}"`,'i2c',d.tag,`${h.name} I2C bus ${e.bus} device ${i}`)}${nameBox(d,`ce-name-i2c-${d.port}`,`I2C bus ${e.bus} device ${i}`)}<button type="button" class="secondary ce-del" data-ce-remove="${d.port}">Delete</button>${roleSelect(d,h,roleOf)||useSelect(d,portRole?.(d,h,e.hubs))}${liveHtml(d,check)}</div>`).join('')||'<p class="hint">No devices on this bus. Press Add for each sensor plugged into it.</p>'}</div><button type="button" class="secondary ce-add" data-ce-add>Add</button>`;}
    return `${f==='digital'?'<p class="hint">A REV Touch Sensor reads on the odd channel of each digital connector (1, 3, 5, 7).</p>':''}${f==='motor'?checkBar(check):''}<div class="ce-ports">${Array.from({length:R.PORT_COUNT[f]},(_,port)=>{const d=e.devices.find(x=>sameHub(x,h)&&x.family===f&&x.port===port);
      const use=d?portRole?.(d,h,e.hubs):null;
      return `<div class="ce-port${d?' used':''}"><span class="ce-no">Port ${port}</span>${pick(`data-ce-type="${port}"`,f,d?.tag,`${h.name} ${SINGULAR[f]} port ${port}`)}${d?nameBox(d,`ce-name-${port}`,`${SINGULAR[f]} port ${port}`):'<span class="ce-empty">No device attached</span>'}${d?useSelect(d,use):''}${d&&f==='motor'?details(d,port,use,check):''}${d&&f==='servo'?servoHtml(d,check):''}${d?liveHtml(d,check):''}</div>`;}).join('')}</div>`;}
  // What Setup has that no port of this configuration is used as yet, under the hub's list of ports. Nothing stops Save.
  // u: {list, problems}, the problems being about ports of this hub that have nothing on them here.
  const unplacedHtml=u=>`${u?.list?.length?`<p class="hint ce-unplaced" data-ce-unplaced>Not on a port in this configuration yet: ${esc(u.list.join(', '))}. ${u.motorFull?'All motor ports are in use. Check the motors or add an Expansion Hub in Setup → Hubs.':'Choose a port and set Robot uses it as.'}</p>`:''}${(u?.problems||[]).map(t=>`<p class="cal-debug-warn ce-unplaced" data-ce-loose>${esc(t)}</p>`).join('')}`;
  function trail(e){const h=e.hubs[e.hub],f=e.family;return [e.name,'Control Hub Portal',h?.name,f?(f==='i2c'?`I2C Bus ${e.bus}`:FAMILIES.find(([k])=>k===f)[1]):null].filter(Boolean);}
  // api: save(name, xml), photo(tag) (a product photo's URL, or null), extra(): more under the hubs, names(): the robot's
  // configurations, pick(name): open another one. roleOf(device, hub) / setRole(device, hub, role, hubs): what Setup uses an IMU,
  // Pinpoint or OTOS for (setRole returns what to say, or ''). portRole(device, hub, hubs): which of Setup's devices a port's
  // device can be and is ({list: [{key, label, name}], now, problems, encoder}), setPortRole(device, hub, hubs, key, names) picks one
  // (names: every name in the draft, which a part renamed off it must not take),
  // setEncoderRole(device, hub, hubs, key) says what reads through a motor port's encoder input and setEncoderCable(device, hub,
  // hubs, on) follows its Encoder cable plugged in tick (each answers what to say, or ''). unplaced(draft): {list, problems},
  // what Setup has on no port of it, and the hub's port problems on ports with nothing on them, which no port's line shows.
  // motorCheck: Configure's checks through Torque Debug: {off() (why nothing can be checked now, or ''), ready() (starts Torque
  // Debug, or throws why not), run(names, {power, encoder, portOf, onStart, onEach}) (ui/motor-check.js motorsOn), stop(), robot()
  // (which robot), send(line), values(), manifest(), listen(fn), onEnd(fn), shown() (Configure is on the screen), end() (the
  // checks are done with Torque Debug)}. A result stays beside its motor while the configuration, hub, port, name and type are
  // the same.
  function create({box,api}){let edit=null,note='',busy=false,menu=null;const photos=new Map(),photo=tag=>{if(!api.photo||!tag||!A().photoOf(tag))return Promise.resolve(null);if(!photos.has(tag))photos.set(tag,Promise.resolve(api.photo(tag)).catch(()=>null).then(u=>{if(!u)photos.delete(tag);return u;}));return photos.get(tag);};
    const dress=root=>{for(const f of root.querySelectorAll('[data-fig]')){void photo(f.dataset.fig).then(url=>{if(!url||!f.isConnected)return;const img=document.createElement('img');img.alt='';img.src=url;f.replaceChildren(img);f.classList.add('photo');});}};
    const checks=new Map();let checking=null,checkRun=false;
    const checkKey=d=>[api.motorCheck?.robot?.()||'',edit?.name,d.module?.portal,d.module?.address,d.port,String(d.name).trim(),d.tag].join('|');
    // Each motor's power for Check, in %, kept by its port; servos' last words and the live readings, kept by device.
    const powers=new Map(),servos=new Map(),lives=new Set();let spinning=false,warned=false,session=null;
    const powerKey=checkKey,liveKey=d=>[checkKey(d),d.family,d.bus??''].join('|');
    function checkView(){if(!api.motorCheck||!edit?.family)return null;const changed=moved(edit,edit.family),off=api.motorCheck.off?.()||(busy?'Wait for the save to finish.':changed?'Save first, so the robot has the names and ports shown here. Then check them.':'');
      return {off,busy:checkRun||spinning,saved:!off,now:d=>checkRun&&checking===checkKey(d),result:d=>checks.get(checkKey(d))||null,power:d=>powers.get(powerKey(d))??20,said:d=>servos.get(liveKey(d))||'',live:d=>lives.has(liveKey(d)),key:liveKey,
        box:d=>api.motorCheck.box?.(String(d.name).trim(),d.tag)||'',waiting:d=>api.motorCheck.manifest?.()?`Torque Debug has nothing named “${String(d.name).trim()}”. Press Save, then tick Check again.`:'Waiting for Torque Debug to send readings…'};}
    // The robot checks the devices its saved configuration has: one named, typed or placed differently here is not on it yet.
    const rowsOf=(list,f)=>list.filter(d=>d.family===f).map(d=>[d.module?.portal,d.module?.address,!!d.module?.servoHub,d.port,d.bus??'',String(d.name).trim(),d.tag].join('|')).sort().join('\n');
    const moved=(e,f)=>rowsOf(e.devices,f)!==rowsOf(load(e.name,e.xml,e.portals).devices,f);
    // Before anything moves, once: the robot goes on a stand.
    const warn=()=>warned||(warned=confirm('Motors and servos move while Torque checks them. Put the robot on a stand with its wheels off the ground first. Check now?'));
    // What a motor's encoder input should read, for the words: its own encoder (true), none (false), or something else ('other').
    const hubOf=d=>edit.hubs.find(x=>sameHub(d,x)),motorNamed=n=>edit.devices.find(v=>v.family==='motor'&&String(v.name).trim()===n);
    const encoderOf=d=>{const u=d&&api.portRole?.(d,hubOf(d),edit.hubs)?.encoder;return !u?undefined:u.plugged===false?false:u.now?'other':u.plugged;};
    const portWords=n=>{const d=motorNamed(n),h=d&&hubOf(d);return !d?null:h&&h!==edit.hubs[edit.hub]?`${h.name} port ${d.port}`:`port ${d.port}`;};
    // One motor or a hub's motors, one at a time, each at the power beside its Check for about a second: its current and every
    // motor port's encoder say whether it turned and where its encoder cable is.
    async function runCheck(list){const named=list.filter(d=>String(d.name).trim());if(checkRun||spinning||!api.motorCheck||!named.length||checkView()?.off||!warn())return;
      const keys=new Map(named.map(d=>[String(d.name).trim(),checkKey(d)]));for(const k of keys.values())checks.delete(k);
      const run={stopped:false,visible:()=>edit?.family==='motor'&&named.every(d=>edit.hubs[edit.hub]&&sameHub(d,edit.hubs[edit.hub])&&checkKey(d)===keys.get(String(d.name).trim()))};
      checkRun=run;note='';render();
      try{const out=await api.motorCheck.run([...keys.keys()],{still:()=>!run.stopped,power:n=>(powers.get(powerKey(motorNamed(n)||{}))??20)/100,encoder:n=>encoderOf(motorNamed(n)),portOf:portWords,
          onStart:n=>{checking=keys.get(n);render();},onEach:x=>{checks.set(keys.get(x.name),x);checking=null;render();}});
        const stopped=out.find(x=>x.stopped);if(stopped)note=stopped.why;}
      catch(e){note=e.message;}finally{checkRun=false;checking=null;if(!session)api.motorCheck.end();render();}}
    // A servo's ends take one stretch of Torque Debug: from the first press until no servo pressed is left on the screen,
    // Configure is left or hidden, or Torque Debug ends. Then every servo lets go (X).
    async function sessionStart(){if(session)return true;try{await api.motorCheck.ready();}catch(e){note=e.message;render();return false;}if(session)return true;
      session={moved:false,off:[api.motorCheck.listen(frameIn),api.motorCheck.onEnd(()=>sessionEnd('Torque Debug ended on the robot, so the checks stopped.'))]};return true;}
    function sessionEnd(why=''){if(!session)return;const s=session;session=null;for(const off of s.off)off();if(s.moved)void api.motorCheck.send('X');servos.clear();if(why)note=why;if(!checkRun)api.motorCheck.end();render();}
    function frameIn(){if(!api.motorCheck.shown())sessionEnd();}
    // A ticked Check starts Torque Debug if it is not running yet; its box shows once readings come.
    async function liveSet(d,on){const k=liveKey(d);if(!on){lives.delete(k);render();return;}lives.add(k);render();
      try{await api.motorCheck.ready();}catch(e){note=e.message;lives.delete(k);}render();}
    // end: 0 the minimum PWM, 1 the maximum.
    async function servoGo(d,end){if(checkRun||spinning||checkView()?.off||!warn())return;const k=liveKey(d),name=String(d.name).trim(),cr=d.tag==='ContinuousRotationServo',us=PWM_ENDS[d.tag][end];spinning=true;servos.set(k,'');render();
      try{
        if(!await sessionStart()){servos.delete(k);return;}
        const current=session,here=()=>session===current&&servos.has(k)&&api.motorCheck.shown()&&!checkView()?.off;
        if(!here()){servos.delete(k);return;}
        if(!api.motorCheck.manifest()?.[cr?'crservos':'servos']?.includes(name)){servos.set(k,`Torque Debug has no ${cr?'continuous servo':'servo'} named “${name}”. Press Save, then check again.`);return;}
        current.moved=true;
        if(!cr){const sent=await api.motorCheck.send(`S\t${name}\t${end}`);
          if(here())servos.set(k,sent?`At ${us} µs. It holds there until you leave this list.`:'The command did not reach the servo.');return;}
        const line=`C\t${name}\t${end?1:-1}`;servos.set(k,`Spinning at ${us} µs…`);render();
        // The watchdog needs a fresh command within 300 ms. Stop refreshing when the port leaves the screen.
        const until=Date.now()+1000;let sent=false;
        try{while(here()&&Date.now()<until){sent=await api.motorCheck.send(line);if(!sent)break;await new Promise(r=>setTimeout(r,100));}}
        finally{if(session===current)await api.motorCheck.send(`C\t${name}\t0`);}
        if(here())servos.set(k,sent?`Spun for a second at ${us} µs, full speed ${end?'forward':'in reverse'}.`:'The command did not reach the servo.');
      }finally{spinning=false;render();}}
    // Drawn again whenever anything changes, a new scan included, so a name still being typed comes through: it goes back in its box, and is taken when the box is left.
    function render(){if(checkRun&&!checkRun.visible())checkRun.stopped=true;const main=box.querySelector('.ce-main'),top=main?.scrollTop||0,sideTop=box.querySelector('.ce-hubs')?.scrollTop||0,active=document.activeElement,focus=active?.id,typing=active?.matches?.('input.ce-name')&&box.contains(active)&&active.value!==active.defaultValue?{id:active.id,value:active.value,from:active.selectionStart,to:active.selectionEnd}:null;
      if(typing)active.value=active.defaultValue;
      if(!edit){box.innerHTML='<p class="hint ce-none">Connect to the robot, then press Edit next to one of its configurations in Setup → Hubs.</p>';sessionEnd();return;}
      const crumbs=trail(edit),usb=api.usb?.(),plan=api.auto?autoPlan(edit,usb):null,off=busy||!!api.autoOff?.(),told=api.told?.()||note;box.innerHTML=`<div class="ce-bar">${edit.family?'<button type="button" class="ce-back" data-ce-back aria-label="Back to this hub">‹</button>':''}<h3>${esc(crumbs.at(-1))}</h3><label class="ce-config"><span>Active configuration</span><select data-ce-config${busy?' disabled':''}>${[...new Set([edit.name,...(api.names?.()||[])])].sort((a,b)=>a.localeCompare(b)).map(n=>`<option value="${esc(n)}"${n===edit.name?' selected':''}>${esc(n)}</option>`).join('')}</select></label>${api.pinout?`<button type="button" class="secondary" data-ce-pinout${busy?' disabled':''}>Get pinout</button>`:''}<div class="ce-bar-end">${api.auto?`<button type="button" class="primary" data-ce-auto${off?' disabled':''}>Auto-configure</button>`:''}<button type="button" class="secondary" data-ce-cancel${edit.dirty&&!busy?'':' disabled'}>Cancel</button><button type="button" class="primary" data-ce-save data-draft="${edit.dirty?1:0}"${(edit.dirty||plan?.writes)&&!busy?'':' disabled'}>Save</button></div></div><div class="ce-sub"><p class="ce-trail">${crumbs.map(esc).join('  ›  ')}</p><p class="ce-note" role="status">${esc(told)}</p></div>${ruleNotes(edit).map(t=>`<p class="cal-debug-warn ce-rules" role="note">${esc(t)}</p>`).join('')}<div class="ce-grid"><section class="ce-main">${portsHtml(edit,{roleOf:api.roleOf,portRole:api.portRole,unplaced:api.unplaced,check:checkView()})}</section><nav class="ce-hubs" aria-label="Hubs and USB devices">${hubsHtml(edit,!!api.virtual?.())}${usbHtml(edit,usb,{offer:plan?.writes?`<div class="rs-auto" data-auto-offer><span>${esc(offerText(plan))}</span><button type="button" class="primary" data-ce-auto${off?' disabled':''}>Auto-configure</button></div>`:''})}${chassisHtml(edit,api,busy)}${api.extra?.()||''}</nav></div>`;
      const waiting='Wait for the current operation to finish.';
      for(const button of box.querySelectorAll('button:disabled'))if(!button.title)button.title=busy?waiting:
        button.hasAttribute('data-ce-auto')?(api.virtual?.()?'Connect a Control Hub to scan its devices.':waiting):
        button.hasAttribute('data-ce-cancel')?'There are no changes to cancel.':
        button.hasAttribute('data-ce-save')?'There are no changes to save.':waiting;
      dress(box);const next=box.querySelector('.ce-main');if(next)next.scrollTop=top;const side=box.querySelector('.ce-hubs');if(side)side.scrollTop=sideTop;if(focus)document.getElementById(focus)?.focus();
      const back=typing&&document.getElementById(typing.id);if(back){back.value=typing.value;back.setSelectionRange(typing.from,typing.to);back.dataset.ceTyped='1';}
      for(const r of box.querySelectorAll('[data-ce-power]'))r.style.setProperty('--fill',fillOf(+r.value));// the page's rules allow no style attribute
      // A Check or servo no longer on the screen is no longer ticked or held; with no servo left, the stretch with Torque Debug ends.
      const shown=new Set([...box.querySelectorAll('[data-ce-key]')].map(el=>el.dataset.ceKey));for(const m of [lives,servos])for(const k of [...m.keys()])if(!shown.has(k))m.delete(k);
      if(session&&!servos.size&&!spinning)sessionEnd();}
    // The list a port's type is picked from. The picture of what is under the pointer shows beside it.
    function closeMenu(){if(!menu)return;const m=menu;menu=null;m.backdrop.remove();m.remove();hideTip();m.anchor?.isConnected&&m.anchor.focus();}
    function openMenu(anchor,family,tag,nothing,onPick,fresh=false){closeMenu();const m=document.createElement('div'),backdrop=document.createElement('div');m.className='ce-menu driver-menu';backdrop.className='ce-backdrop';m.setAttribute('role','listbox');
      const groups=new Map();for(const [t,l] of menuTypes(family,tag)){const g=A().info(t).maker||'Other';if(!groups.has(g))groups.set(g,[]);groups.get(g).push([t,l]);}
      const option=(t,l,sub)=>`<button type="button" role="option" class="ce-option${t===(tag||'')?' chosen':''}" data-pick="${esc(t)}" data-tip-tag="${esc(t)}" aria-selected="${t===(tag||'')}">${figure(t,'small')}<span><b>${esc(l)}</b><small>${esc(sub)}</small></span></button>`;
      m.innerHTML=`${nothing?option('','Nothing','Port left empty'):''}${[...groups].map(([g,items])=>`<h4>${esc(g)}</h4>${items.map(([t,l])=>option(t,l,A().info(t).maker||'')).join('')}`).join('')}`;
      m.onclick=ev=>{const o=ev.target.closest('[data-pick]');if(!o)return;const t=o.dataset.pick;closeMenu();if(fresh||t!==(tag||''))onPick(t);};
      m.onkeydown=ev=>{const all=[...m.querySelectorAll('[data-pick]')],i=all.indexOf(document.activeElement);if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();closeMenu();}else if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){ev.preventDefault();all[Math.max(0,Math.min(all.length-1,(i<0?0:i)+(ev.key==='ArrowDown'?1:-1)))].focus();}};
      backdrop.onpointerdown=()=>closeMenu();document.body.append(backdrop,m);menu=m;m.anchor=anchor;m.backdrop=backdrop;dress(m);
      const r=anchor.getBoundingClientRect(),w=Math.max(r.width,320),below=innerHeight-r.bottom-12,above=r.top-12;m.style.width=w+'px';m.style.left=Math.max(12,Math.min(r.left,innerWidth-w-12))+'px';m.style.maxHeight=Math.max(below,above)+'px';if(below>=above)m.style.top=r.bottom+6+'px';else m.style.bottom=innerHeight-r.top+6+'px';
      (m.querySelector('.chosen')||m.querySelector('[data-pick]'))?.focus();}
    let tip=null;function hideTip(){tip?.remove();tip=null;}
    function showTip(tag,x,y){if(!tag)return hideTip();if(tip?.dataset.tag!==tag){hideTip();tip=document.createElement('div');tip.className='ce-tip';tip.dataset.tag=tag;tip.innerHTML=figure(tag,'big');document.body.append(tip);dress(tip);}
      const w=tip.offsetWidth,h=tip.offsetHeight;tip.style.left=(x+18+w>innerWidth-8?x-18-w:x+18)+'px';tip.style.top=Math.max(8,Math.min(y-h/2,innerHeight-h-8))+'px';}
    document.addEventListener('pointermove',ev=>{const t=ev.target?.closest?.('[data-tip-tag]');if(t&&(box.contains(t)||menu?.contains(t)))showTip(t.dataset.tipTag,ev.clientX,ev.clientY);else if(tip)hideTip();});
    box.addEventListener('click',async ev=>{if(!edit)return;const t=ev.target.closest('button');if(!t)return;const d=t.dataset,h=edit.hubs[edit.hub];
      if(d.ceUsbAdd!==undefined){const c=addWebcam(edit,d.ceUsbAdd);note=c?`“${c.name}” is added here. Press Save to put it on the robot.`:'';render();if(c)document.getElementById(`ce-usb-${edit.webcams.indexOf(c)}`)?.focus();return;}
      if(d.ceUsbRemove!==undefined){removeWebcam(edit,+d.ceUsbRemove);note='';render();return;}
      if(d.ceUsbAddLime!==undefined||d.ceUsbLimeFix!==undefined){const l=api.usb?.()?.devices?.find(x=>x.config==='limelight'),to=l&&{serial:l.scanKey,address:l.limelight?.address},c=!to?null:d.ceUsbLimeFix!==undefined?fixLimelight(edit,+d.ceUsbLimeFix,to):addLimelight(edit,to);note=c?`“${c.name}” is ${d.ceUsbLimeFix!==undefined?'updated':'added'} here. Press Save to put it on the robot.`:'';render();return;}
      if(d.ceUsbLimeRemove!==undefined){removeLimelight(edit,+d.ceUsbLimeRemove);note='';render();return;}
      if(d.ceAuto!==undefined){void api.auto?.();return;}
      if(d.ceMotorCheck!==undefined){const x=edit.devices.find(v=>sameHub(v,h)&&v.family==='motor'&&v.port===+d.ceMotorCheck);if(x)void runCheck([x]);return;}
      if(d.ceMotorsCheck!==undefined){void runCheck(edit.devices.filter(v=>sameHub(v,h)&&v.family==='motor').sort((a,b)=>a.port-b.port));return;}
      if(d.ceMotorsStop!==undefined){if(checkRun)checkRun.stopped=true;api.motorCheck?.stop();return;}
      if(d.ceServo!==undefined){const [p,end]=d.ceServo.split('|'),x=edit.devices.find(v=>sameHub(v,h)&&v.family==='servo'&&v.port===+p);if(x)void servoGo(x,+end);return;}if(d.usbI2c!==undefined){showI2c(d.usbI2c);return;}if(d.usbAxon!==undefined){api.axon?.();return;}
      if(d.ceSensor!==undefined){showI2c(d.ceSensor,edit.hub);return;}
      if(d.ceJump!==undefined){edit.hub=+d.ceJump;edit.family=d.ceTarget;edit.bus=+(d.ceBus||0);note='';render();box.querySelector('.ce-main').scrollTop=0;return;}
      if(d.ceHub!==undefined){edit.hub=+d.ceHub;edit.family=null;note='';render();return;}
      if(d.ceFamily){edit.family=d.ceFamily;edit.bus=+(d.ceBus||0);note='';render();box.querySelector('.ce-main').scrollTop=0;return;}
      if(d.ceBack!==undefined){edit.family=null;note='';render();return;}
      if(d.ceType!==undefined){const port=+d.ceType,f=edit.family,cur=edit.devices.find(x=>sameHub(x,h)&&x.family===f&&x.port===port);openMenu(t,f,cur?.tag,true,tag=>{setType(edit,h,f,port,tag);render();if(tag)document.getElementById(`ce-name-${port}`)?.focus();});return;}
      if(d.ceI2c!==undefined){const x=edit.devices.find(v=>sameHub(v,h)&&v.family==='i2c'&&v.bus===edit.bus&&v.port===+d.ceI2c);if(x)openMenu(t,'i2c',x.tag,false,tag=>{x.tag=tag;edit.dirty=true;render();});return;}
      if(d.ceAdd!==undefined){addI2c(edit,h,edit.bus);render();[...box.querySelectorAll('.ce-name')].at(-1)?.focus();return;}
      if(d.ceRemove!==undefined){const x=edit.devices.find(v=>sameHub(v,h)&&v.family==='i2c'&&v.bus===edit.bus&&v.port===+d.ceRemove);if(x)edit.devices.splice(edit.devices.indexOf(x),1);edit.dirty=true;render();return;}
      if(d.cePinout!==undefined){note='Drawing the pinout…';render();try{await api.pinout({name:edit.name,config:pinoutConfig(edit),unsaved:edit.dirty,back:()=>box.querySelector('[data-ce-pinout]')?.focus()});note='';}catch(e){note=e.message;}render();return;}
      if(d.ceCancel!==undefined){api.cablesDropped?.(edit.name);const {hub,family,bus}=edit;edit={...load(edit.name,edit.xml,edit.portals),dirty:false,hub,family,bus};note='';render();return;}
      if(d.ceSave!==undefined){let xml;try{if(api.auto)autoApply(edit,api.usb?.());xml=xmlOf(edit);}catch(e){note=e.message;render();return;}busy=true;note=`Saving “${edit.name}”. The robot restarts to use it…`;sessionEnd();api.motorCheck?.end();render();
        try{await api.save(edit.name,xml);const {hub,family,bus,portals}=edit;edit={...load(edit.name,xml,portals),hub,family,bus};note=api.savedText?.()||'Saved to the robot.';}catch(e){note=e.message;}finally{busy=false;render();}}});
    // A motor's power slider: kept as it moves, with no redraw, so the drag goes on.
    box.addEventListener('input',ev=>{const el=ev.target;if(!edit||el.dataset?.cePower===undefined)return;const h=edit.hubs[edit.hub],x=edit.devices.find(v=>sameHub(v,h)&&v.family==='motor'&&v.port===+el.dataset.cePower);if(!x)return;
      const p=+el.value;powers.set(powerKey(x),p);el.style.setProperty('--fill',fillOf(p));el.nextElementSibling.textContent=`${p} %`;});
    // A name put back after a redraw counts as not typed to the browser, so leaving its box is what takes it.
    box.addEventListener('focusout',ev=>{const el=ev.target;if(!el.dataset?.ceTyped)return;delete el.dataset.ceTyped;if(el.value!==el.defaultValue)el.dispatchEvent(new Event('change',{bubbles:true}));});
    // To what is on USB, always on the right. serial: the camera to land on.
    function showUsb(serial){if(!edit)return false;note='';render();(serial&&document.getElementById(`ce-usb-add-${serial}`)||box.querySelector('.ce-usb-list button,.ce-usb-list input'))?.focus();return true;}
    // A device that works on I2C and not USB: the Control Hub's first free bus, with that device ready to pick. Nothing changes until it is picked.
    function showI2c(tag,index){if(!edit)return false;edit.hub=edit.hubs[index]?.tag==='LynxModule'?index:Math.max(0,edit.hubs.findIndex(h=>h.tag==='LynxModule'&&h.parent));const h=edit.hubs[edit.hub];if(!h)return false;const free=[1,2,3].find(b=>!edit.devices.some(d=>sameHub(d,h)&&d.family==='i2c'&&d.bus===b))??1;edit.family='i2c';edit.bus=free;note=`Pick it from the list, then plug it into I2C Bus ${free}.`;render();
      const add=box.querySelector('[data-ce-add]');if(add)openMenu(add,'i2c',tag,false,t=>{const d=addI2c(edit,h,free,t,t==='HuskyLens'&&!nameTaken(edit,'huskylens')?'huskylens':'');render();document.getElementById(`ce-name-i2c-${d.port}`)?.focus();},true);return true;}
    // One press of Auto-configure, once the student has said about any unsaved edits. withEdits: they go too. Without it the robot gets only what is new, and the edits stay here, still to save.
    // Only hubs and edits take the file written afresh, as Save writes it. Anything less goes in by text.
    async function autoWrite(withEdits){if(!edit)return {ok:false,error:'Connect to the robot first.'};const usb=api.usb?.(),plan=autoPlan(edit,usb),base=withEdits?edit:load(edit.name,edit.xml,edit.portals),added=autoApply(base,usb);let xml;try{xml=withEdits||plan.hubs.length||plan.imus.some(m=>!m.name)?xmlOf(base):autoText(edit.xml,base,plan);}catch(e){note=e.message;render();return {ok:false,error:e.message};}
      busy=true;note='';sessionEnd();api.motorCheck?.end();render();try{await api.save(edit.name,xml);}catch(e){busy=false;note=e.message;render();return {ok:false,error:e.message};}
      if(withEdits){const {hub,family,bus,portals}=edit;edit={...load(edit.name,xml,portals),hub,family,bus};}else{autoApply(edit,usb);edit.xml=xml;edit.dirty=edited(edit);}
      busy=false;note='Saved to the robot.';render();return {ok:true,xml,...added};}
    box.addEventListener('change',ev=>{if(!edit)return;const el=ev.target,d=el.dataset,h=edit.hubs[edit.hub],motor=p=>edit.devices.find(v=>sameHub(v,h)&&v.family==='motor'&&v.port===+p);if(el.matches('input.ce-name'))el.defaultValue=el.value;
      if(d.ceTracking!==undefined){api.setTracking?.(el.value);note='';render();return;}
      if(d.ceConfig!==undefined){const name=el.value;el.value=edit.name;api.pick?.(name);return;}
      if(d.ceUsbName!==undefined){note=renameWebcam(edit,+d.ceUsbName,el.value)||'';render();return;}
      if(d.ceGear!==undefined){const x=motor(d.ceGear);if(x){x.gear=el.value||undefined;edit.dirty=true;render();}return;}
      if(d.ceEncoder!==undefined){const x=motor(d.ceEncoder);if(x){x.encoder=el.checked;edit.dirty=true;note=api.setEncoderCable?.(x,h,edit.hubs,el.checked,edit.name)||'';render();}return;}
      if(d.ceEncUse!==undefined){const x=motor(d.ceEncUse);if(x&&api.setEncoderRole){note=api.setEncoderRole(x,h,edit.hubs,el.value)||'';render();}return;}
      if(d.ceLive!==undefined){const [f,p,b]=d.ceLive.split('|'),x=edit.devices.find(v=>sameHub(v,h)&&v.family===f&&v.port===+p&&(b===''||v.bus===+b));if(x)void liveSet(x,el.checked);return;}
      if(d.ceRole!==undefined){const x=edit.devices.find(v=>sameHub(v,h)&&v.family==='i2c'&&v.bus===edit.bus&&v.port===+d.ceRole);if(x&&api.setRole){note=api.setRole(x,h,el.value,edit.hubs)||'';render();}return;}
      if(d.ceUse!==undefined){const [f,p,b]=d.ceUse.split('|'),x=edit.devices.find(v=>sameHub(v,h)&&v.family===f&&v.port===+p&&(b===''||v.bus===+b));if(!x||!api.setPortRole)return;
        // A device with no name yet takes the name Setup has for what it is. With no robot the configuration is Torque's own,
        // so the port Torque had put that device on comes out of it; on a robot, a name another device has is the team's to change.
        const item=api.portRole?.(x,h,edit.hubs)?.list.find(r=>r.key===el.value),blank=!String(x.name).trim(),name=String(blank?item?.name||'':x.name).trim(),virt=!!api.virtual?.();
        const twins=name&&el.value?edit.devices.filter(o=>o!==x&&o.family===x.family&&String(o.name).trim().toLowerCase()===name.toLowerCase()):[];
        if(twins.length&&!virt){note=`Another device here is already named “${name}”. Give this one its own name first.`;render();return;}
        const before=draftOf(edit);if(el.value){if(blank&&name){x.name=name;edit.dirty=true;}for(const o of twins){edit.devices.splice(edit.devices.indexOf(o),1);edit.dirty=true;}}
        // Setup takes it at once; the configuration needs Save only when this changed it too.
        const said=api.setPortRole(x,h,edit.hubs,el.value,[...edit.devices,...edit.webcams,...(edit.limelights||[]),...(edit.outside||[])].map(o=>o.name))||'',changed=draftOf(edit)!==before;
        note=said?`${said} ${changed?virt?'Press Save to keep it in this configuration.':'Press Save to put the name on the robot.':edit.dirty?'Setup has it now.':'Setup has it now. Nothing to save.'}`:'';render();return;}
      if(d.ceName!==undefined){const [f,p,b]=d.ceName.split('|'),x=edit.devices.find(v=>sameHub(v,h)&&v.family===f&&v.port===+p&&(b===''||v.bus===+b));if(x){x.name=el.value.trim();edit.dirty=true;note='';render();}}});
    // Escape: out of the section being edited (a hub's motors, servos, …) back to the hub, every change kept, as ‹ does; Save
    // still puts them on the robot. A name being typed is taken first. An open device menu closes first (its own Escape), and a
    // dialog keeps its own.
    document.addEventListener('keydown',ev=>{if(ev.key!=='Escape'||!edit?.family||menu||!box.offsetParent||document.querySelector('dialog[open]'))return;
      const el=document.activeElement;if(el&&box.contains(el)&&el.matches('input,select,textarea'))el.dispatchEvent(new Event('change',{bubbles:true}));
      ev.preventDefault();edit.family=null;note='';render();});
    // Each motor's encoder cable as Torque has it for this configuration (api.cables(name): {motor: on}, set in Calibrate or here
    // and not yet saved on the robot) goes into the draft, so Save shows it as a change to save.
    function encoders(map){if(!edit||!map)return false;let changed=false;for(const d of edit.devices){const v=map[String(d.name).trim()];if(d.family!=='motor'||typeof v!=='boolean')continue;
      if(v?d.encoder===false:d.encoder!==false){d.encoder=v;edit.dirty=true;changed=true;}}return changed;}
    return {render,open(name,xml,portals){edit=load(name,xml,portals);encoders(api.cables?.(name));note='';render();},
      // The same configuration read again: its new contents, on the screen the team was on.
      refresh(name,xml,portals){const was=edit?.name===name?edit:null;edit=load(name,xml,portals??was?.portals);encoders(api.cables?.(name));if(was){edit.hub=Math.min(was.hub,Math.max(0,edit.hubs.length-1));edit.family=was.family;edit.bus=was.bus;}render();},
      encoders(map){if(encoders(map))render();},close(){edit=null;note='';render();},say(text){note=text;render();},showUsb,showI2c,autoWrite,current:()=>edit?.name||null,dirty:()=>!!edit?.dirty,edited:()=>!!edit&&edited(edit),usePortals(p){if(edit)withPortals(edit,p);},plan:()=>edit?autoPlan(edit,api.usb?.()):null};}
  return {create,load,setType,addI2c,addWebcam,renameWebcam,removeWebcam,addLimelight,fixLimelight,removeLimelight,usbRows,usbHtml,autoPlan,autoApply,ruleNotes,edited,withPortals,offerText,xmlOf,pinoutConfig,hubsHtml,familiesHtml,portsHtml,menuTypes,trail};
});
