(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DeckSwervePairing=api;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Which absolute encoder belongs to which swerve module, measured: Torque turns one module a little at a time (plan), reads
  // every analog input and every analog port of each hub while it does (Torque Debug publishes a:<name> for the configured
  // inputs and each hub's raw port volts, here ap:<hub address>:<port>), and sees which encoder moved with it (analyze). What
  // disagrees with the robot's configuration comes back as problems in words, the smallest change to the configuration
  // that makes it agree (fixes, fixedConfig) and a name for the corrected configuration (configName). simPods is a small
  // simulated robot for offline runs and tests, with the same 300 ms watchdog as Torque Debug.
  // A module (DeckWiring.swerveFeedback): {key, name, drive:{key,name}, second?:{key,name}, steer?:{key,name,kind:
  // 'crservo'|'servo'|'dcmotor', range?}, encoder:{model,name,hub,port,voltage}|null}.
  const finite=Number.isFinite,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const RC=()=>globalThis.DeckRobotConfig||(typeof require==='function'?require('./ftc/robot-config.js'):null);
  const HW=()=>{try{return globalThis.DeckHardware||(typeof require==='function'?require('./sim-hardware.js'):null);}catch{return null;}};
  // Torque Debug's watchdog (src/onbot/TorqueDebug.java WATCHDOG_MS): a motor or continuous servo power lasts this long
  // unless it is sent again, and with nothing heard for this long everything stops. Servo positions stay.
  const WATCHDOG=.3,RESEND_MS=100,MAX_SECONDS=.6;
  // An encoder moved with a pulse when its reading changed by at least 0.15 V of a 3.3 V turn (ui/sim-debug.js watchAnalogs),
  // in degrees so an AndyMark am-5200 (about 1.056 V a turn) is judged by the same turn, or by NOISE_TIMES its noise.
  const MOVE_DEG=.15/3.3*360,NOISE_TIMES=4,SURE_TIMES=1.5;
  // A port with nothing driving it reads 0 to 0.001 V on a real Control Hub (ui/sim-debug.js ANALOG_EMPTY).
  const EMPTY=.02,CONTROL=173;
  const rawKey=(address,port)=>`ap:${address}:${port}`,rawOf=k=>{const m=/^ap:(\d+):(\d+)$/.exec(k);return m?{address:+m[1],port:+m[2]}:null;};
  const short=(d,span)=>{let t=d/span;t-=Math.round(t);return t*span;};
  // A module's name as Torque says it: "Front", "Back left"; mid-sentence "the back left module".
  const label=m=>m?.name||String(m?.key||'').replace(/([A-Z])/g,' $1').toLowerCase().replace(/^./,c=>c.toUpperCase());
  const the=m=>`the ${label(m).toLowerCase()} module`;
  const spanOfModel=model=>{const v=HW()?.SENSOR_MODELS?.[model]?.voltage;return finite(v)&&v>0?v:3.3;};
  const encSpan=e=>finite(e?.voltage)&&e.voltage>0?e.voltage:spanOfModel(e?.model);
  const kindOf=s=>s?.kind==='motor'||s?.kind==='dcmotor'?'dcmotor':s?.kind==='servo'?'servo':'crservo';
  const steerRange=s=>{const r=s?.range??HW()?.MODELS?.[s?.model]?.range;return finite(r)&&r>0?r:300;};

  // ---- plan ---------------------------------------------------------------------------------------------------------
  // The pulses, one module at a time, each out and back so the module ends about where it started. A pulse's power is held
  // for its seconds by sending it again every resendMs (Torque Debug drops a power after 300 ms); resendMs 0: a servo
  // position, sent once. Then nothing is commanded for settle seconds while the readings come to rest. rawPorts: the
  // robot's raw port volts are read too (Torque Debug reads them about once a second), so settle waits for them.
  function plan(modules,opts={}){
    const power=clamp(opts.power??.25,.1,.35),motor=clamp(opts.motorPower??.2,.08,.3),seconds=clamp(opts.seconds??.5,.1,MAX_SECONDS),settle=Math.max(opts.settle??(opts.rawPorts?1.2:.4),0),out=[];
    for(const m of modules||[]){
      const push=(actuators,phase,secs=seconds,resend=RESEND_MS)=>out.push({module:m.key,actuators,seconds:secs,settle,resendMs:resend,phase});
      if(m.second&&m.drive){for(const [v,phase] of [[motor,'out'],[-motor,'back']])push([{name:m.drive.name,kind:'dcmotor',value:v},{name:m.second.name,kind:'dcmotor',value:v}],phase,Math.min(seconds,.4));continue;}
      const s=m.steer;if(!s?.name)continue;const kind=kindOf(s);
      if(kind==='crservo')for(const [v,phase] of [[power,'out'],[-power,'back']])push([{name:s.name,kind,value:v}],phase);
      else if(kind==='dcmotor')for(const [v,phase] of [[motor,'out'],[-motor,'back']])push([{name:s.name,kind,value:v}],phase,Math.min(seconds,.4));
      else{const p0=clamp(opts.positions?.[s.name]??.5,0,1),step=opts.step??clamp(30/steerRange(s),.06,.1),dir=p0+step<=1?1:-1;
        push([{name:s.name,kind,value:+(p0+dir*step).toFixed(4)}],'out',seconds,0);push([{name:s.name,kind,value:+p0.toFixed(4)}],'back',seconds,0);}
    }
    return out;}

  // ---- what the readings are ----------------------------------------------------------------------------------------
  // The hub address Setup means by control, expansion, expansion2.. (a configuration's own hubs when given).
  function hubAddress(hub,hubs){if(Number.isInteger(hub))return hub;const lynx=(hubs||[]).filter(h=>h.tag!=='ServoHub'&&finite(h.address));
    if(hub==='control'||hub==null)return lynx.find(h=>h.parent)?.address??CONTROL;const n=/^expansion(\d+)?$/.exec(String(hub));if(!n)return null;const k=Number(n[1]||1);
    const others=lynx.filter(h=>!h.parent).map(h=>h.address).sort((a,b)=>a-b);return others[k-1]??(k+1);}
  const parsed=config=>{if(!config)return null;if(typeof config==='string'){try{return RC().parse(config);}catch{return null;}}return config.devices?config:null;};
  const hubName=(address,cfg)=>cfg?.hubs?.find(h=>h.address===address&&h.tag!=='ServoHub')?.name||(address===CONTROL?'Control Hub':`Expansion Hub ${address}`);
  // The channels: each configured analog input by name, each raw port by its key; a raw port the configuration (or Setup's
  // wiring, without one) names is that input.
  function context(modules,opts={}){
    const cfg=parsed(opts.config),byPort=new Map(),spans=new Map(),known=new Map();
    for(const d of cfg?.devices||[])if(d.kind==='analog'&&d.module&&finite(d.port)&&!d.module.servoHub){byPort.set(rawKey(d.module.address,d.port),d.name);known.set(d.name,{address:d.module.address,port:d.port});}
    for(const m of modules||[]){const e=m.encoder;if(!e?.name)continue;spans.set(e.name,encSpan(e));if(!cfg&&finite(e.port)){const a=hubAddress(e.hub,null);if(a!=null){byPort.set(rawKey(a,e.port),e.name);known.set(e.name,{address:a,port:e.port});}}}
    for(const [k,v] of Object.entries(opts.ports||{}))byPort.set(k,v);
    const list=[...spans.values()],common=list.length?list.sort((a,b)=>list.filter(x=>x===b).length-list.filter(x=>x===a).length)[0]:3.3;
    const spanOf=ch=>opts.spans?.[ch]??spans.get(ch)??common;
    return {cfg,byPort,known,spanOf,channel:k=>{const n=String(k).replace(/^a:/,'');return rawOf(n)?byPort.get(n)??n:n;}};}
  // One pulse's readings as {channel: {before, after, max, min, reach}}. A trace (a list of readings) is unwrapped reading by
  // reading; a raw port and the input on it are one channel.
  function readingsOf(sample,ctx){const out={},put=(ch,f,v)=>{if(!finite(v))return;const r=out[ch]??={};if(f==='reach'){if(!finite(r.reach)||Math.abs(v)>Math.abs(r.reach))r.reach=v;return;}
      if(f==='before'||f==='after'){r[f+'s']=[...(r[f+'s']||[]),v];return;}r[f]=f==='max'?Math.max(r[f]??-Infinity,v):Math.min(r[f]??Infinity,v);};
    if(Array.isArray(sample)){const frames=sample.map(f=>f?.values||f).filter(Boolean);if(!frames.length)return out;
      const keys=new Set(frames.flatMap(f=>Object.keys(f)));for(const k of keys){if(!/^(a|ap):|^[^:]+$/.test(k))continue;const ch=ctx.channel(k),span=ctx.spanOf(ch),xs=frames.map(f=>f[k]).filter(finite);if(!xs.length)continue;
        let at=0,far=0;for(let i=1;i<xs.length;i++){at+=short(xs[i]-xs[i-1],span);if(Math.abs(at)>Math.abs(far))far=at;}
        put(ch,'before',xs[0]);put(ch,'after',xs.at(-1));put(ch,'max',Math.max(...xs));put(ch,'min',Math.min(...xs));put(ch,'reach',far);}}
    else for(const f of ['before','after','max','min','reach'])for(const [k,v] of Object.entries(sample?.[f]||{}))if(/^(a|ap):|^[^:]+$/.test(k))put(ctx.channel(k),f,v);
    return out;}
  // How far a channel turned in a pulse, in degrees: the most of the change to after, to the highest and lowest reading and
  // the unwrapped reach, each the short way round its span, so a reading sitting at 0 / span V is not a big move.
  function turned(r,span){const b=r.befores||[];if(!b.length)return null;let most=0;
    for(const x of b){for(const y of [...(r.afters||[]),r.max,r.min])if(finite(y))most=Math.max(most,Math.abs(short(y-x,span)));}
    if(finite(r.reach))most=Math.max(most,Math.abs(r.reach));return most/span*360;}

  // ---- analyze ------------------------------------------------------------------------------------------------------
  // modules, the pulses plan gave and the readings of each (samples[i] for pulses[i]: {before, after, max, min, reach?} with
  // a:<name> or <name> keys and ap:<address>:<port> raw ports, or a trace of readings). opts: config (its XML or parse),
  // noise ({channel: volts}), spans ({channel: volts a turn}), ports ({rawKey: name}).
  // -> {pairs: {<module key>: {encoder, moved (degrees), sure}}, problems: [{kind, module, expected, found, text, sure}],
  //     moves: {<module key>: {<channel>: degrees}}, thresholds: {<channel>: degrees}}.
  function analyze(modules,pulses,samples,opts={}){
    modules=modules||[];const ctx=context(modules,opts),moves={},live=new Map(),seen=new Set();
    for(const m of modules)moves[m.key]={};
    (pulses||[]).forEach((p,i)=>{const r=readingsOf(samples?.[i],ctx);if(!moves[p.module])return;
      for(const [ch,x] of Object.entries(r)){seen.add(ch);const vals=[...(x.befores||[]),...(x.afters||[]),x.max].filter(finite);if(vals.some(v=>v>EMPTY))live.set(ch,true);else if(!live.has(ch))live.set(ch,false);
        const d=turned(x,ctx.spanOf(ch));if(d!==null)moves[p.module][ch]=Math.max(moves[p.module][ch]??0,d);}});
    // An empty port is no channel; its noise is how far it moved with the module that moved it least.
    const channels=[...seen].filter(ch=>live.get(ch)),thresholds={};
    for(const ch of channels){const each=modules.map(m=>moves[m.key][ch]).filter(finite),floor=each.length>1?Math.min(...each):0,noise=opts.noise?.[ch]!==undefined?opts.noise[ch]/ctx.spanOf(ch)*360:floor;
      thresholds[ch]=+Math.max(MOVE_DEG,NOISE_TIMES*noise).toFixed(2);}
    const found={},pairs={};
    for(const m of modules){const rank=channels.filter(ch=>(moves[m.key][ch]??0)>=thresholds[ch]).sort((a,b)=>moves[m.key][b]/thresholds[b]-moves[m.key][a]/thresholds[a]),f=rank[0]??null,e=m.encoder?.name??null;
      const ratio=ch=>moves[m.key][ch]/thresholds[ch],sure=!!f&&ratio(f)>=SURE_TIMES&&!(rank[1]&&ratio(rank[1])>=ratio(f)*.5);found[m.key]=f;
      pairs[m.key]={encoder:f,moved:+(f?moves[m.key][f]:moves[m.key][e]??0).toFixed(1),sure};}
    const problems=[],byKey=Object.fromEntries(modules.map(m=>[m.key,m])),expect=m=>m.encoder?.name??null,owner=ch=>modules.find(m=>expect(m)===ch);
    const where=ch=>{const k=ctx.known.get(ch);return k?`analog port ${k.port} on the ${hubName(k.address,ctx.cfg)}`:null;},rawWhere=ch=>{const r=rawOf(ch);return r?`analog port ${r.port} on the ${hubName(r.address,ctx.cfg)}`:ch;};
    // One encoder that moved with two modules.
    const shared=new Set(),done=new Set();
    for(const ch of channels){const with_=modules.filter(m=>found[m.key]===ch);if(with_.length<2)continue;shared.add(ch);const own=owner(ch),first=with_.find(m=>m!==own)||with_[1],what=rawOf(ch)?`The encoder on ${rawWhere(ch)}`:`The encoder named ${ch}`;
      problems.push({kind:'shared',module:first.key,modules:with_.map(m=>m.key),expected:expect(first),found:ch,sure:false,
        text:`${what} moved with the ${with_.map(m=>label(m).toLowerCase()).join(' and the ')} modules. One encoder cannot follow two modules: check that each module turns by itself and that nothing links them, then run this again.`});
      for(const m of with_)pairs[m.key].sure=false;}
    for(const m of modules){if(done.has(m.key))continue;const e=expect(m),f=found[m.key],p=pairs[m.key];if(f&&shared.has(f))continue;if(f&&f===e)continue;
      const s=m.steer,act=m.second?'its two motors':kindOf(s)==='dcmotor'?`its steering motor (${s.name})`:`its steering servo (${s?.name})`;
      if(!f){
        if(!e){continue;}
        if(!live.get(e)){problems.push({kind:'missing',module:m.key,expected:e,found:null,sure:true,text:`The encoder of ${the(m)} (${e}) reads nothing.${where(e)?` Check that its cable is plugged into ${where(e)}, where the configuration has it.`:' Check its cable, and that the configuration has it on the port it is plugged into.'}`});continue;}
        if(modules.some(o=>o!==m&&found[o.key]===e))continue;// told with the module it moved with
        const how=m.second?'Check both motors’ cables and ports.':kindOf(s)==='crservo'?'Check its cable and its servo port, and that it is in continuous mode (Setup → Debug tools has the Axon Programmer).':kindOf(s)==='servo'?'Check its cable, its servo port and that it has power.':'Check its cable and its motor port.';
        problems.push({kind:'still',module:m.key,expected:e,found:null,sure:true,text:`Nothing moved when Torque turned ${the(m)} with ${act}. ${how}`});continue;}
      if(rawOf(f)){problems.push({kind:'extra',module:m.key,expected:e,found:f,sure:p.sure,
        text:e?`The encoder of ${the(m)} is plugged into ${rawWhere(f)}, which the configuration does not name. ${where(e)?`The configuration has ${e} on ${where(e)}. `:''}Torque can put ${e} on the port it is plugged into.`:`An encoder on ${rawWhere(f)}, which the configuration does not name, moved with ${the(m)}. Setup has no encoder for this module: add one in Setup → Mechanisms.`});continue;}
      if(!e){problems.push({kind:'extra',module:m.key,expected:null,found:f,sure:p.sure,text:`${f} moved with ${the(m)}, but Setup has no encoder for this module. Add it in Setup → Mechanisms.`});continue;}
      // A configured input that is another module's (or no module's) encoder: swapped. Two modules each with the other's: one problem.
      const o=owner(f),back=o&&found[o.key]===e&&!shared.has(e);
      const cross=' Either their cables are crossed or their steering servos are. Torque can rename the encoders in the configuration so each follows its module; if you know the encoder cables are right, swap the servo cables instead and run this again.';
      if(back){done.add(o.key);problems.push({kind:'swapped',module:m.key,modules:[m.key,o.key],expected:e,found:f,sure:p.sure&&pairs[o.key].sure,
        text:`The encoders of the ${label(m).toLowerCase()} and ${label(o).toLowerCase()} modules are swapped: ${f} moved with ${the(m)} and ${e} with ${the(o)}.${cross}`});continue;}
      problems.push({kind:'swapped',module:m.key,expected:e,found:f,sure:p.sure,text:`${f} moved with ${the(m)}, whose encoder is ${e}${o?` (${f} is the encoder of ${the(o)})`:''}.${cross}`});}
    return {pairs,problems,moves:Object.fromEntries(Object.entries(moves).map(([k,v])=>[k,Object.fromEntries(Object.entries(v).filter(([ch])=>live.get(ch)).map(([ch,d])=>[ch,+d.toFixed(1)]))])),thresholds};}

  // ---- fixes --------------------------------------------------------------------------------------------------------
  // The smallest change to the configuration (its XML or parse) so each module's expected encoder name is on the port that
  // moved with it, from analyze's sure pairs only: renames (two inputs swapping names is two renames), a configured input
  // moved to the unconfigured port its encoder is really on, or a new Analog Input there. Nothing else changes.
  // -> [{kind:'rename', from, to, hub, address, port, text} | {kind:'move', name, hub, address, from, to, text} |
  //     {kind:'add', name, tag:'AnalogInput', hub, address, portal, port, text}]
  function fixes(modules,result,config){
    const cfg=parsed(config);if(!cfg)return [];const analog=cfg.devices.filter(d=>d.kind==='analog'&&d.module&&!d.module.servoHub),R=RC(),okName=n=>!R?.validName||R.validName(n)&&R.canSend(n);
    const shared=new Set((result?.problems||[]).filter(p=>p.kind==='shared').map(p=>p.found)),desired=new Map(),raws=[];
    for(const m of modules||[]){const e=m.encoder?.name,p=result?.pairs?.[m.key],f=p?.encoder;if(!e||!f||!p.sure||f===e||shared.has(f)||!okName(e))continue;
      if(rawOf(f))raws.push({...rawOf(f),name:e});else if(analog.some(d=>d.name===f))desired.set(f,e);}
    const wanted=new Set([...desired.values(),...raws.map(r=>r.name)]),out=[],moved=new Set();
    const at=d=>({hub:d.hub,address:d.module.address,port:d.port}),found=new Set(Object.values(result?.pairs||{}).map(p=>p.encoder).filter(Boolean));
    for(const r of raws){if(analog.some(d=>d.module.address===r.address&&d.port===r.port))continue;const holder=analog.find(d=>d.name===r.name),hub=cfg.hubs.find(h=>h.address===r.address&&h.tag!=='ServoHub');if(!hub)continue;
      if(holder&&!desired.has(holder.name)&&!found.has(holder.name)&&holder.module.address===r.address){moved.add(holder.name);out.push({kind:'move',name:r.name,hub:holder.hub,address:r.address,from:holder.port,to:r.port,text:`Move ${r.name} from analog port ${holder.port} to analog port ${r.port} on the ${holder.hub}.`});continue;}
      if(holder&&!desired.has(holder.name))continue;// the name stays in use elsewhere: nothing safe to do
      out.push({kind:'add',name:r.name,tag:'AnalogInput',hub:hub.name,address:r.address,portal:hub.portal,port:r.port,text:`Add an Analog Input named ${r.name} on analog port ${r.port} of the ${hub.name}.`});}
    const free=[...desired.keys()].filter(n=>!wanted.has(n)),displaced=analog.filter(d=>wanted.has(d.name)&&!desired.has(d.name)&&!moved.has(d.name));
    const renames=new Map(desired);for(const d of displaced){const n=free.shift();if(n===undefined)return out.filter(f=>f.kind!=='rename');renames.set(d.name,n);}
    for(const [from,to] of renames){const d=analog.find(x=>x.name===from);out.push({kind:'rename',from,to,...at(d),text:`Rename ${from} (analog port ${d.port} on the ${d.hub}) to ${to}.`});}
    return out;}
  // The configuration XML with the fixes made, everything else kept as it was, character for character. Throws in words.
  function fixedConfig(xml,list){
    const R=RC();if(!list?.length)return xml;R.parse(xml);
    const renames=list.filter(f=>f.kind==='rename'),moves=list.filter(f=>f.kind==='move'),adds=list.filter(f=>f.kind==='add');
    // Analog elements with where they are: a tag scan like RobotConfig's, comments blanked out.
    const body=xml.replace(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>/g,m=>' '.repeat(m.length)),stack=[],edits=[];
    for(const t of body.matchAll(/<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g)){
      const [text,close,tag,attrText,self]=t;if(close){const k=stack.lastIndexOf(tag);if(k>=0)stack.length=k;continue;}
      const attr=n=>{const m=new RegExp(`\\b${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attrText);return m?m[1]??m[2]:undefined;};
      const hub=[...stack].reverse().find(s=>s.tag==='LynxModule'),me={tag,port:attr('port')};if(!self)stack.push(me);
      if(!hub||R.kindOf(tag)!=='analog')continue;const name=attr('name')?.replace(/&amp;/g,'&'),address=Number(hub.port),port=Number(me.port);
      const rn=renames.find(f=>f.from===name&&f.address===address&&f.port===port),mv=moves.find(f=>f.name===name&&f.address===address&&f.from===port);
      if(!rn&&!mv)continue;let out=text;
      if(rn)out=out.replace(/(\bname\s*=\s*)("[^"]*"|'[^']*')/,(a,k,v)=>`${k}${v[0]}${rn.to}${v[0]}`);
      if(mv)out=out.replace(/(\bport\s*=\s*)("[^"]*"|'[^']*')/,(a,k,v)=>`${k}${v[0]}${mv.to}${v[0]}`);
      edits.push({start:t.index,end:t.index+text.length,text:out,fix:rn||mv});}
    for(const f of [...renames,...moves])if(!edits.some(e=>e.fix===f))throw Error(f.kind==='rename'?`The configuration has no analog input named ${f.from} on that port.`:`The configuration has no analog input named ${f.name} on analog port ${f.from}.`);
    let out=xml;for(const e of edits.sort((a,b)=>b.start-a.start))out=out.slice(0,e.start)+e.text+out.slice(e.end);
    if(adds.length){const hubs=R.parse(out).hubs;out=R.addDevices(out,adds.map(f=>{const h=hubs.find(x=>x.address===f.address&&x.tag==='LynxModule'&&(f.portal===undefined||x.portal===f.portal));if(!h)throw Error(`The configuration has no ${f.hub}.`);
      return {name:f.name,tag:'AnalogInput',device:'analog',port:f.port,module:{portal:h.portal,address:h.address,name:h.name}};}));}
    const after=R.parse(out).devices,names=new Set();for(const d of after){const k=d.name.toLowerCase();if(names.has(k))throw Error(`Two devices would be named ${d.name}.`);names.add(k);}
    for(const d of after)if(d.kind==='analog'&&d.module){const same=after.filter(x=>x.kind==='analog'&&x.module&&x.module.address===d.module.address&&x.module.portal===d.module.portal&&x.port===d.port);if(same.length>1)throw Error(`Two analog inputs would be on analog port ${d.port}.`);}
    if(out.includes(';'))throw Error('A name in this configuration has ; & < > " or \' in it, which cannot be sent to the robot. Rename it in Configure Robot first.');return out;}

  // ---- the corrected configuration's name ---------------------------------------------------------------------------
  // '<robot type> Chassis MM-DD-YY' on the local date ("Swerve Chassis 12-12-26"): the name is the robot's file name, so
  // dashes, never slashes. Unique against the robot's names by RobotConfig.configurationName (" 2", " 3"…).
  const KIND_WORDS={swerve:'Swerve',diffSwerve:'Differential Swerve',mecanum:'Mecanum'};
  function configName(kind,date=new Date(),existing=[]){
    const k=String(kind||''),word=KIND_WORDS[k]||(/^diffSwerve/.test(k)?'Differential Swerve':/swerve/i.test(k)?'Swerve':/^mecanum/i.test(k)?'Mecanum':'Robot');
    const d=date instanceof Date?date:new Date(date??Date.now()),p=n=>String(n).padStart(2,'0'),day=finite(d.getTime())?`${p(d.getMonth()+1)}-${p(d.getDate())}-${p(d.getFullYear()%100)}`:'';
    const base=`${word} Chassis${day?' '+day:''}`,names=(existing||[]).map(e=>typeof e==='string'?e:e?.name).filter(Boolean),R=RC();
    if(R?.configurationName)return R.configurationName(base,names);let name=base,n=2;while(names.some(e=>e.toLowerCase()===name.toLowerCase()))name=`${base} ${n++}`;return name;}

  // ---- reading while a pulse runs -----------------------------------------------------------------------------------
  // Collects one pulse's readings into analyze's form, with each channel's unwrapped reach. spans: {key: volts a turn}.
  function sampler(spans={},span=3.3){let before=null,last=null;const max={},min={},at={},reach={};
    return {add(v){if(!v)return;if(!before)before={...v};for(const [k,x] of Object.entries(v)){if(!finite(x)||!/^(a|ap):/.test(k))continue;max[k]=Math.max(max[k]??x,x);min[k]=Math.min(min[k]??x,x);
        if(last&&finite(last[k])){at[k]=(at[k]||0)+short(x-last[k],spans[k]??spans[k.slice(2)]??span);if(Math.abs(at[k])>Math.abs(reach[k]||0))reach[k]=at[k];}}last={...v};},
      result:()=>({before:before||{},after:last||{},max:{...max},min:{...min},reach:{...reach}})};}

  // ---- simulated pods -----------------------------------------------------------------------------------------------
  // A small robot for offline runs and tests. Each module's steering turns its pod: a continuous servo with a deadband,
  // a top speed and a short lag; a position servo to (position - 0.5) x range from where it started; a differential module
  // by its two motors' common power; a steering motor like a slow continuous servo. Each encoder reads one pod as a voltage
  // that wraps at its span, with a little noise. Torque Debug's watchdog: a motor or continuous servo power lasts 0.3 s unless
  // commanded again, nothing heard for 0.3 s stops them all, a servo position stays.
  // opts: seed, noise (volts), deadband, top (deg/s at full power), lag (s), motorTop, start ({key: deg}),
  // cross ([[keyA, keyB]]: their encoders read each other's pod), unplug ([key]), ports ({key: port | {hub, port}}: its
  // encoder is on that port instead, unconfigured), still ([key]: its steering does nothing), sense ({key: ±1}), hubs
  // (the configuration's hubs, for expansion addresses), offset ({key: 0..1}: where in its turn its encoder reads 0 V).
  function rng(seed){let a=(seed>>>0)||1;return ()=>{a=a+0x6D2B79F5>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
  function simPods(modules,opts={}){
    modules=modules||[];const rand=rng(opts.seed??1),gauss=()=>{const u=Math.max(1e-12,rand()),v=rand();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);};
    const noise=opts.noise??.003,db=opts.deadband??.07,top=opts.top??420,lag=opts.lag??.06,mdb=opts.motorDeadband??.04,mtop=opts.motorTop??600;
    const pods=modules.map(m=>({m,angle:opts.start?.[m.key]??rand()*360,w:0,target:null}));
    const reads=new Map(modules.map(m=>[m.key,m.key]));for(const [a,b] of opts.cross||[]){const x=reads.get(a),y=reads.get(b);reads.set(a,y);reads.set(b,x);}
    // Each physical encoder: the pod it reads and the port it is on.
    const encoders=[];for(const m of modules){const e=m.encoder;if(!e?.name)continue;if((opts.unplug||[]).includes(m.key))continue;const o=opts.ports?.[m.key],hub=o&&typeof o==='object'?o.hub??e.hub:e.hub,port=o===undefined?e.port:typeof o==='object'?o.port:o;
      encoders.push({pod:pods.find(p=>p.m.key===reads.get(m.key)),address:hubAddress(hub,opts.hubs),port,span:encSpan(e),offset:(()=>{const r=rand();return opts.offset?.[m.key]??r;})(),sense:opts.sense?.[m.key]??-1});}
    const configured=modules.filter(m=>m.encoder?.name).map(m=>({name:m.encoder.name,address:hubAddress(m.encoder.hub,opts.hubs),port:m.encoder.port}));
    const addresses=[...new Set([CONTROL,...configured.map(c=>c.address),...encoders.map(e=>e.address)])].filter(finite);
    let t=0,heard=-Infinity;const powers=new Map(),positions=new Map();
    const actuator=name=>{for(const p of pods){const m=p.m;if(m.steer?.name===name)return {p,kind:kindOf(m.steer)};if(m.second&&(m.drive?.name===name||m.second.name===name))return {p,kind:'diff'};if(m.drive?.name===name)return {p,kind:'drive'};}return null;};
    function command(name,value){heard=t;if(name==='X'){powers.clear();return;}const a=actuator(name);if(!a||!finite(+value))return;
      if(a.kind==='servo'){positions.set(name,clamp(+value,0,1));return;}powers.set(name,{value:clamp(+value,-1,1),at:t});}
    // A Torque Debug command line: M, C, S or X.
    function send(line){const f=String(line).split('\t');if(f[0]==='X')return command('X');if(f[0]==='M'||f[0]==='C'||f[0]==='S')command(f[1],f[2]);else heard=t;}
    const power=name=>{const x=powers.get(name);return x&&t-x.at<=WATCHDOG&&t-heard<=WATCHDOG?x.value:0;};
    const speed=(p,dead,full)=>Math.sign(p)*Math.max(0,Math.abs(p)-dead)/(1-dead)*full;
    function step(seconds){for(let left=seconds;left>1e-9;){const dt=Math.min(.002,left);left-=dt;t+=dt;
      for(const p of pods){const m=p.m;if((opts.still||[]).includes(m.key)){p.w=0;continue;}let want=0;
        if(m.second)want=speed((power(m.drive?.name)+power(m.second.name))/2,mdb,mtop);
        else if(m.steer){const k=kindOf(m.steer);if(k==='crservo')want=speed(power(m.steer.name),db,top);else if(k==='dcmotor')want=speed(power(m.steer.name),mdb,mtop);
          else if(positions.has(m.steer.name)){p.base??=p.angle;const goal=p.base+(positions.get(m.steer.name)-.5)*steerRange(m.steer);want=clamp((goal-p.angle)*25,-(opts.servoSpeed??500),opts.servoSpeed??500);}}
        p.w+=(want-p.w)*Math.min(1,dt/lag);p.angle+=p.w*dt;}}}
    const volts=e=>{const x=e.span*(((e.sense*e.pod.angle/360+e.offset)%1+1)%1)+gauss()*noise;return +(((x%e.span)+e.span)%e.span).toFixed(4);};
    const port=(address,n)=>{const e=encoders.find(x=>x.address===address&&x.port===n);return e?volts(e):+Math.abs(gauss()*.0003).toFixed(4);};
    function values(){const out={},raw={};for(const a of addresses)for(let n=0;n<4;n++)raw[rawKey(a,n)]=port(a,n);
      for(const c of configured)out['a:'+c.name]=raw[rawKey(c.address,c.port)]??port(c.address,c.port);return {...out,...raw};}
    return {command,send,step,values,stop:()=>command('X'),time:()=>t,angles:()=>Object.fromEntries(pods.map(p=>[p.m.key,p.angle])),power};}
  // A plan run on simulated pods, as a caller would run it on the robot: each pulse's power sent again every resendMs (or
  // once with resend:false), read every `every` seconds. -> samples for analyze.
  function runPlan(pods,pulses,{every=.02,resend=true,spans}={}){
    return (pulses||[]).map(p=>{const s=sampler(spans);s.add(pods.values());let since=Infinity;
      for(let at=0;at<p.seconds-1e-9;at+=every){since+=every*1000;if(at===0||(resend&&p.resendMs>0&&since>=p.resendMs)){for(const a of p.actuators)pods.command(a.name,a.value);since=0;}pods.step(every);s.add(pods.values());}
      for(const a of p.actuators)if(a.kind!=='servo')pods.command(a.name,0);for(let at=0;at<p.settle-1e-9;at+=every){pods.step(every);s.add(pods.values());}return s.result();});}

  // The modules of a project from its wiring, until DeckWiring.swerveFeedback is there: DeckWiring's own when it is.
  function modulesOf(project){
    const W=globalThis.DeckWiring;if(W?.swerveFeedback)return W.swerveFeedback(project).modules;
    const C=globalThis.DeckSimConfig||(typeof require==='function'?require('./sim-config.js'):null),r=project?.robot||{},w=r.wiring||{},name=k=>r.devices?.[k]?.name||k,H=HW();
    return (C?.modulesOf(r.drivetrain)||[]).map(m=>{const steerRow=m.steer?w.devices?.['robot.'+m.steer]:null,model=steerRow?.model,mk=H?.MODELS?.[model]?.kind;
      const kind=mk==='motor'||mk==='dcmotor'?'dcmotor':mk==='servo'?'servo':'crservo',forKey=m.steer?'robot.'+m.steer:'robot.'+m.key;
      const s=(w.sensors||[]).find(x=>x.for===forKey&&H?.SENSOR_MODELS?.[x.model]?.family==='analog');
      return {key:m.key,name:m.name,drive:{key:m.key,name:name(m.key)},...(m.second?{second:{key:m.second,name:name(m.second)}}:{}),...(m.steer?{steer:{key:m.steer,name:name(m.steer),kind,...(model?{model}:{})}}:{}),
        encoder:s?{model:s.model,name:s.name,hub:s.hub,port:s.port,voltage:spanOfModel(s.model)}:null};});}

  return {plan,analyze,fixes,fixedConfig,configName,simPods,runPlan,sampler,modulesOf,rawKey,hubAddress,WATCHDOG,RESEND_MS,MOVE_DEG,EMPTY};
});
