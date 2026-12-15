(function(root){
  'use strict';
  // Setup → Mechanisms: the robot's mechanisms as one list. + Add mechanism picks what each one is from the kinds FTC
  // robots of every season, FRC robots and robots in general use (DeckMechanismTypes). Each card says what drives it (a
  // servo to set positions, a continuous servo, a DC motor with an encoder or a linear servo, as the FTC part it is:
  // DeckActuators), its name in the robot configuration, and its named positions both as the part moves (degrees,
  // inches) and as the robot code sends them (a servo position from 0 to 1, a motor's encoder count). Configure from
  // CAD (simulation.js) finds each one in the CAD by name.
  // The game's intakes and shooters (BIOBUZZ) are cards of their own that simulation.js draws in the same list; this
  // module draws the moving mechanisms (DeckKinematics joints) and the picker. It never touches the project directly.
  const K=()=>root.DeckKinematics,TY=()=>root.DeckMechanismTypes,A=()=>root.DeckActuators;
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>`&#${c.charCodeAt(0)};`),finite=Number.isFinite,fix=(v,d=2)=>+(+v).toFixed(d);
  // The BIOBUZZ game's own mechanisms: the game physics picks up and shoots pieces with them.
  const GAME=[
    {id:'game:intake:sweeper',name:'Intake · sweeper roller',blurb:'A roller across an edge sweeps pieces off the floor into the robot.'},
    {id:'game:intake:siderollers',name:'Intake · side rollers',blurb:'Two rollers grip pieces from the sides. It can reach into flowers.'},
    {id:'game:intake:ramp',name:'Intake · deployable ramp',blurb:'A servo folds a ramp with rollers down in front of the robot. It can reach into flowers.'},
    {id:'game:intake:kicker',name:'Intake · kicker',blurb:'A servo arm swings down, scoops pieces and swings them in.'},
    {id:'game:shooter:turret',name:'Shooter · turret',blurb:'A flywheel on a turntable that turns to aim by itself.'},
    {id:'game:shooter:fixed',name:'Shooter · fixed',blurb:'A flywheel fixed to the frame. The robot turns to aim it.'}];
  // On BIOBUZZ these types are the game's own intake or shooter (the physics picks up and shoots with them).
  const AS_GAME={'roller-intake':['intake','sweeper'],'deploy-intake':['intake','ramp'],flywheel:['shooter','fixed'],turret:['shooter','turret']};
  // What drives a part: FTC's four, then other robots' actuators.
  const FTC_KINDS=['servo','crservo','dcmotor','linear'],SERVO_KINDS=[['servo','Set position'],['crservo','Continuous'],['linear','Linear']];
  function create({host,picker,api}){
    // parentOf: the mechanism the next one added rides on (+ Add to this), or null for one on the robot itself.
    let picking=false,lastKey='',parentOf=null;
    const kin=()=>api.kinematics(),status=t=>api.status?.(t||'');
    // The mechanisms listed: parts of a mechanism type moved by route actions, a part riding on another under it.
    // Parts that only follow another (a claw's second finger) and the game's own parts (under its intakes and shooters)
    // are not listed; the Moving parts panel shows every one.
    function listed(){
      const k=kin(),follows=new Set(k.couplings.map(c=>c.to)),mech=k.joints.filter(j=>api.isMechanism(j)&&!follows.has(j.id)),ids=new Set(mech.map(j=>j.id)),out=[];
      const visit=(j,d)=>{out.push([j,d]);for(const c of mech.filter(x=>x.parent===j.id))visit(c,d+1);};
      for(const j of mech)if(!j.parent||!ids.has(j.parent))visit(j,0);return out;}
    const unitOf=j=>j.type==='prismatic'?'in':'°';
    const opt=(v,t,on)=>`<option value="${esc(v)}"${on?' selected':''}>${esc(t)}</option>`;
    const num=(attr,v,{label,min='',max='',step='any',hint=''}={})=>`<div><label>${label}<input type="number" data-slider="off" ${attr} value="${finite(v)?+(+v).toPrecision(6):''}" min="${min}" max="${max}" step="${step}"${hint?` title="${esc(hint)}"`:''}></label></div>`;
    function badge(j){if(j.source==='metadata')return ['sure','From the file'];if(j.matched||j.source==='inferred'&&j.parts?.length)return [(j.confidence??.7)>=.7||j.matched?'likely':'check',j.matched?'Found in your CAD':'Found, check it'];
      if(j.parts?.length)return ['user','Parts chosen'];return ['stand','Not in your CAD yet'];}
    // Named positions: as the part moves, and as the robot code sends them.
    function positions(j,a){
      const st=Object.entries(j.states||{}),u=unitOf(j),servoLike=a&&(a.kind==='servo'||a.kind==='linear')&&A(),motor=a?.kind==='dcmotor'&&A();
      const rows=st.map(([k,v])=>`<div class="sim-mech-pos" data-state="${esc(k)}"><input aria-label="Position name" data-m-state-name value="${esc(k)}" maxlength="24">
        <label>${u}<input type="number" data-slider="off" aria-label="${esc(k)}, ${u==='in'?'inches':'degrees'} from where the CAD has it" data-m-state-value value="${fix(v,2)}" step="any"></label>
        ${servoLike?`<label>Servo<input type="number" data-slider="off" aria-label="${esc(k)}, servo position" data-m-state-pos value="${fix(A().position(a,v),3)}" min="0" max="1" step="0.005"></label>`:motor?`<span class="sim-mech-ticks" title="RUN_TO_POSITION target">${A().ticks(a,v)} counts</span>`:''}
        <button type="button" class="secondary" data-m="state-show" data-v="${esc(k)}">Show</button><button type="button" class="icon-button" data-m="unstate" data-v="${esc(k)}" aria-label="Remove ${esc(k)}">×</button></div>`).join('');
      return `<span class="sim-mech-label">Named positions</span>${rows}<button type="button" class="secondary" data-m="state">+ Position</button>
        <p class="hint">${st.length?`A route action named “${esc(j.name)} ${esc(st[0][0])}” moves it there. `:''}${u==='in'?'Inches':'Degrees'} are measured from where your CAD has it.${servoLike?' The servo column is the position the code sends (Servo.setPosition).':motor?' Counts are the encoder targets the code sends (RUN_TO_POSITION).':''}</p>`;}
    // What drives it: one Runs on list, how many motors or servos (− 2 +), and which way it turns. Its model and the numbers
    // the robot code needs (servo positions, encoder counts, power) are under Change with its positions: Configure from CAD
    // works them out. Each motor's or servo's name and port are set in Setup → Configure. Returns {main, extra}.
    function actuator(j,a){
      if(j.type==='fixed')return {main:'',extra:''};
      const kinds=K().ACTUATORS,kind=a?.kind||'none',u=unitOf(j),Ax=A();
      // An FTC robot is offered only what a Control Hub can run.
      const ftc=api.ftc?.()!==false,others=Object.keys(kinds).filter(k=>!FTC_KINDS.includes(k)&&k!=='none'&&(!ftc||k===kind));
      const choices=SERVO_KINDS.filter(([k])=>j.type!=='continuous'||k==='crservo'||k===kind);
      const kindSelect=`<select data-m-f="actuator" aria-label="Runs on">${opt('dcmotor','Motor',kind==='dcmotor')}${choices.map(([k])=>opt(k,{servo:'Position servo',crservo:'Continuous servo',linear:'Linear servo'}[k]||t,k===kind)).join('')}${others.map(k=>opt(k,ftc?`${kinds[k]} (not legal on an FTC robot)`:kinds[k],k===kind)).join('')}${opt('none','Nothing: it moves at its own speed',kind==='none')}</select>`;
      let main=`<div class="start-xy"><div><label>Runs on${kindSelect}</label></div></div>`,extra='';
      if(!a)main+=`<div class="start-xy">${num('data-m-f="speed"',j.speed??90,{label:`Moves at · ${u}/s`,min:.01})}</div>`;
      else{
        const models=Ax?Ax.of(a.kind):[],model=models.length?`<div><label>Model<select data-m-f="model">${opt('','Another one (set its numbers)',!a.model)}${models.map(md=>opt(md.id,md.name,md.id===a.model)).join('')}</select></label></div>`:'';
        const rev=a.kind==='servo'||a.kind==='linear'?'Higher positions move it the other way':'Turns the other way';
        if(['dcmotor','servo','crservo','linear'].includes(a.kind)){const word=a.kind==='dcmotor'?'Motors':'Servos',n=1+(a.device2?1:0)+(a.device2?(a.more||[]).length:0),max=2+(root.DeckKinematics?.MORE_DEVICES??5);
          main+=`<div class="sim-mech-count-step"><span class="sim-mech-label">${word}</span><div class="sim-wire-stepper"><button type="button" class="secondary" data-m="count-less"${n<=1?' disabled title="This mechanism needs at least one."':''} aria-label="One fewer: ${word.toLowerCase()}"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#glyph-minus"/></svg></button><output aria-label="${word}">${n}</output><button type="button" class="secondary" data-m="count-more"${n>=max?' disabled title="This mechanism has reached its limit."':''} aria-label="One more: ${word.toLowerCase()}"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#glyph-plus"/></svg></button></div></div>`;}
        main+=`<label class="check sim-mech-reverse"><input type="checkbox" data-m-f="reversed"${a.reversed?' checked':''}> ${rev}</label>${a.device2?`<label class="check sim-mech-reverse"><input type="checkbox" data-m-f="reversed2"${a.reversed2?' checked':''}> The second one is mounted mirrored</label>`:''}`;
        if(model)main+=`<div class="start-xy">${model}</div>`;
        if((a.kind==='servo'||a.kind==='linear')&&Ax){const s=Ax.servo(a),lim=Ax.limits(a),per=Ax.perUnit(a),lu=a.kind==='linear'?'in':'°';
          extra+=`<span class="sim-mech-label">Servo positions · 0–1</span><div class="sim-grid3">${num('data-m-servo="min"',s.min,{label:'Lowest it may go',min:0,max:1,step:.01})}${num('data-m-servo="center"',s.center,{label:'Where your CAD has it',min:0,max:1,step:.01})}${num('data-m-servo="max"',s.max,{label:'Highest it may go',min:0,max:1,step:.01})}</div>
            <div class="start-xy">${num('data-m-servo="range"',s.range,{label:`Turns across its rated pulses · ${lu}`,min:1})}<div><label>Pulses for 0 and 1<select data-m-servo="pwm">${opt('standard','600–2400 µs (FTC default)',s.pwm.join()==='600,2400')}${opt('full','500–2500 µs (setPwmRange)',s.pwm.join()==='500,2500')}${!['600,2400','500,2500'].includes(s.pwm.join())?opt('custom',`${s.pwm[0]}–${s.pwm[1]} µs`,true):''}</select></label></div></div>
            <p class="hint">From ${fix(s.min,2)} to ${fix(s.max,2)} it moves the part from ${fix(lim[0],1)} to ${fix(lim[1],1)} ${u==='in'?'in':'°'}.${per*(1)>0?` Position ${fix(s.center,2)} holds it where your CAD has it.`:''}</p>`;}
        else if(a.kind==='dcmotor'&&Ax){
          extra+=`<div class="start-xy">${num('data-m-f="cpr"',finite(a.cpr)?a.cpr:Ax.MODELS[a.model]?.cpr,{label:'Encoder counts per turn of its output',min:.01})}${num('data-m-f="power"',a.power??1,{label:'Power · 0–1',min:.05,max:1,step:.05})}</div>
            <p class="hint">${fix(Ax.countsPer(a),2)} counts per ${u==='in'?'inch':'degree'}.</p>`;}
        else if(a.kind==='crservo'&&Ax)extra+=`<div class="start-xy">${num('data-m-f="power"',a.power??1,{label:'Power while it runs · 0–1',min:.05,max:1,step:.05})}</div>`;
        else main+=`<div class="start-xy">${num('data-m-f="speed"',a.speed,{label:`Moves at · ${u}/s`,min:.01})}</div>`;
        if(['dcmotor','servo','crservo'].includes(a.kind))extra+=`<div data-mech-gearing><h4>Power transmission</h4>${api.joints().gearing(a.transmission)}</div>`;
      }
      return {main,extra};}
    // Its named positions in one sentence, from its type or its CAD, and Change to show them and its name and type
    // (simulation.js toggles the fields; api.worked says which are showing).
    function worked(j,t,fields){const key=`kin:${j.id}`,open=!!api.worked?.(key),u=unitOf(j),st=Object.entries(j.states||{}),id=`mech-worked-kin-${String(j.id).replace(/\W/g,'-')}`;
      const at=([k,v])=>`${esc(k)} (${fix(v,1)}${u==='in'?' in':'°'})`,list=st.length>1?`${st.slice(0,-1).map(at).join(', ')} and ${at(st.at(-1))}`:st.length?at(st[0]):'';
      const line=j.type==='continuous'?`It spins${finite(j.rpm)?` at up to ${fix(j.rpm,0)} rpm`:''}.`:st.length?`It moves between ${list}, measured from where your CAD has it.`:'It has no named positions yet.';
      return `<div class="sim-worked" data-worked="${esc(key)}"><button type="button" class="secondary" data-worked-change="${esc(key)}" data-worked-label="Change name and positions" aria-expanded="${open}" aria-controls="${id}" title="${esc(line)}">${open?'Done':'Change name and positions'}</button></div><div class="sim-worked-fields" id="${id}" data-worked-fields="${esc(key)}"${open?'':' hidden'}>${fields}</div>`;}
    function card(j,depth){
      const T=TY(),t=T.TYPES[j.kind],k=kin(),a=k.actuators.find(x=>x.joint===j.id),act=actuator(j,a),[lv,said]=badge(j),parent=depth?k.joints.find(x=>x.id===j.parent):null,cad=api.cad();
      const where=j.matched?`In your CAD: “${esc(j.matched)}”.`:j.parts?.length?'Its parts are chosen on the model.':cad?'Press Configure from CAD to find it in your CAD by its name, or choose its parts on the model.':'Import your robot’s CAD in Setup → Robot to see it move.';
      return `<section class="sim-mech-part sim-mech-moving" data-mech="${esc(j.id)}" data-depth="${Math.min(depth,3)}"${parent?` data-parent="${esc(parent.id)}"`:''}><div class="sim-mech-head"><h4>${esc(j.name)}<em class="sim-joint-kind">${esc(t.name)}${parent?` · on ${esc(parent.name)}`:''}</em></h4><small class="sim-joint-badge" data-level="${lv}">${said}</small><button type="button" class="icon-button" data-m="remove" aria-label="Remove ${esc(j.name)}" title="Remove">×</button></div>
        ${!cad||j.matched||j.parts?.length?'':`<p class="hint">${where}</p>`}${j.product?`<p class="sim-mech-product" data-product><b>${esc(j.product.vendor)}</b> ${esc(j.product.name)}${j.product.sku?` · <code>${esc(j.product.sku)}</code>`:''}${j.product.url?` · <span class="hint">${esc(j.product.url.replace(/^https:\/\/(www\.)?/,'').split('/')[0])}</span>`:''}</p>`:''}
        ${act.main}<div class="sim-joint-buttons">${cad?`<button type="button" class="secondary" data-m="show">Show on model</button><button type="button" class="secondary" data-m="choose">${j.parts?.length?'Change its parts':'Choose its parts'}</button>`:''}${TY().CHASSIS_ONLY?'':`<button type="button" class="secondary" data-m="sub" title="Add a mechanism that rides on this one, like a claw on an arm or a wrist on a lift">+ Add to ${esc(j.name)}</button>`}</div>
        ${worked(j,t,`<div class="start-xy"><div><label>Name<input data-m-f="name" maxlength="40" autocomplete="off" value="${esc(j.name)}"></label></div><div><label>Mechanism<select data-m-f="kind">${T.grouped({mechanismsOnly:true}).map(g=>`<optgroup label="${esc(g.name)}">${g.types.map(x=>opt(x.id,x.name,x.id===j.kind)).join('')}</optgroup>`).join('')}</select></label></div></div>
        ${j.type==='fixed'?'':positions(j,a)}${act.extra}`)}<div class="sim-wire-block" data-wire-for="kin:${esc(j.id)}"></div></section>`;}
    // + Add mechanism: a pop-up. Categories across the top (what it does), then where it comes from: Generic (any team's own
    // build) or a vendor's FTC kit or part (DeckMechCatalog), each a picture card. Search looks in every category.
    // pickSrc: '' shows every card of the category; a company's id shows only its products.
    let pickCat=null,pickSrc='';
    // The reference library (DeckMechLibrary, records in DeckMechLibraryData): a card per record, opened for what it is,
    // how it works, its numbers, its trade-offs and its sources. A record that replaces a generic kind (its id is that
    // kind's) adds under the kind's own value; the rest add as lib:<id>. A record with no joint type is reference only.
    const L=()=>root.DeckMechLibrary,LIB=()=>Array.isArray(root.DeckMechLibraryData)?root.DeckMechLibraryData:[];let libIndex=null,libFrom=null;
    const libById=()=>{if(libFrom!==LIB()||libIndex.size!==LIB().length){libFrom=LIB();libIndex=new Map(libFrom.map(r=>[r.id,r]));}return libIndex;};
    const libOf=v=>{v=String(v||'');if(v.startsWith('lib:'))return libById().get(v.slice(4))||null;const r=libById().get(v);return r&&r.type===v?r:null;};
    const libValue=r=>TY().TYPES[r.id]&&r.type===r.id?r.id:'lib:'+r.id;
    // A record's picture: the photo another card already reads when it is the same one, else its own (mech:lib:<id>).
    function libFig(r){const Art=globalThis.DeckDeviceArt,P=Art?.PHOTOS;if(!P||!r.image?.page)return '';const own=L()?.photos?.([r])||{};for(const [k,v] of Object.entries(own))if(!P[k])P[k]=v;
      const same=Object.keys(P).find(k=>k.startsWith('mech:')&&!k.startsWith('mech:lib:')&&P[k][0]===r.image.page&&(P[k][2]?.image||null)===(r.image.src||null));return same||(P['mech:lib:'+r.id]?'mech:lib:'+r.id:'');}
    const seasonName=s=>s==='general'?'Any season':s==='biobuzz'?'BIOBUZZ':/^historical:/.test(s)?'Past game: '+s.slice(11).replace(/-/g,' '):s;
    const LEGAL={'not-verified':'Not checked against the rules yet','rule-checked':'Checked against the rules','not-allowed':'Not allowed'};
    const libPhoto=r=>({'gobilda-pinpoint':'goBILDAPinpoint','two-dead-wheel-odometry':'goBILDAOdometryPod','three-dead-wheel-odometry':'goBILDAOdometryPod','sparkfun-otos':'SparkFunOTOS','mecanum-drive-odometry':'goBILDA5202SeriesMotor'}[r.id]||(['mechanism-photo','component-photo','cad'].includes(r.image?.kind)?libFig(r):''));
    function libCard(r){
      const f=libPhoto(r),chassis=root.DeckMechCatalog.CHASSIS[r.id],v=libValue(r),name=r.name.replace(/\s*\([^)]*\)$/,'');
      return `<div class="sim-mech-type sim-mech-pic sim-mech-lib" data-lib="${esc(r.id)}" data-cat="${esc(r.category)}" data-src="library" data-find="${esc(L().words(r))}" title="${esc(r.short)}">
        <button type="button" class="sim-mech-lib-open" data-lib-open="${esc(r.id)}" aria-label="About ${esc(r.name)}">${f?`<span class="sim-mech-type-art" data-fig="${esc(f)}"></span>`:''}<strong>${esc(name)}</strong></button>
        <span class="sim-mech-lib-foot"><button type="button" class="text-button" data-lib-open="${esc(r.id)}">Details</button>
        <button type="button" class="secondary sim-mech-lib-add" data-m="add" data-v="${esc(v)}" aria-label="${chassis?'Configure':'Add'} ${esc(r.name)}">${chassis?'Configure':'Add'}</button></span></div>`;}
    // The record opened: overview, how it works, its numbers, engineering notes and references, then Add to robot.
    function libDetail(r){const Lb=L(),C=root.DeckMechCatalog,fig=libPhoto(r),list=(t,xs)=>xs?.length?`<h4>${t}</h4><ul>${xs.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'',row=(t,v)=>v==null||v===''?'':`<dt>${t}</dt><dd>${v}</dd>`;
      // A choice shows its choices (read only: the part's own card is where its numbers change once it is added).
      const params=(r.params||[]).map(p=>p.unit==='choice'?`<li data-param="${esc(p.key)}"><b>${esc(p.label)}</b> ${esc(p.default??(p.choices||[]).join(', '))}${p.estimate?' <em class="sim-mech-lib-est">estimate</em>':''}</li>`:(()=>{const u=p.unit?` ${esc(p.unit)}`:'',range=p.min!=null||p.max!=null?` <span class="hint">${p.min??''}–${p.max??''}${u}</span>`:'';return `<li data-param="${esc(p.key)}"><b>${esc(p.label)}</b> ${p.default!=null?`${esc(p.default)}${u}`:''}${range}${p.estimate?' <em class="sim-mech-lib-est">estimate</em>':''}</li>`;})()).join('');
      const legal=r.legality||{},host=u=>{try{return new URL(u).hostname.replace(/^www\./,'');}catch{return '';}};
      const refs=(r.refs||[]).map(f=>`<li><b>${esc(f.title)}</b> <span class="hint">${esc(host(f.url))} · ${esc(f.kind)}</span> <button type="button" class="text-button" data-m="ref" data-v="${esc(f.url)}">${root.deck?.openExternal?'Open':'Copy link'}</button></li>`).join('');
      const kind=r.image&&fig===libFig(r)?Lb.IMAGES[r.image.kind]||'':'';
      return `<div class="sim-mech-lib-top"><button type="button" class="secondary" data-lib-back>All mechanisms</button><span class="sim-mech-lib-chip">${esc(Lb.ENTRIES[r.entry]||r.entry)}</span></div>
        <div class="sim-mech-lib-hero">${fig?`<figure><span class="sim-mech-type-art" data-fig="${esc(fig)}"></span>${kind?`<figcaption class="sim-mech-lib-img">${esc(kind)}${r.image.shows?`: ${esc(r.image.shows)}`:''}${r.image.credit?` · ${esc(r.image.credit)}`:''}</figcaption>`:''}</figure>`:''}
        <div><h3>${esc(r.name)}</h3>${r.aliases?.length?`<p class="hint">Also called ${r.aliases.map(esc).join(', ')}</p>`:''}
        <button type="button" class="primary" data-m="add" data-v="lib:${esc(r.id)}" data-lib-add>${root.DeckMechCatalog.CHASSIS[r.id]?'Configure chassis':'Add to robot'}</button></div></div>
        <section data-lib-section="overview"><h4>Overview</h4><p>${esc(r.short)}</p><dl>${row('What it is',esc(Lb.ENTRIES[r.entry]||r.entry))}${row('Difficulty',esc(r.difficulty))}${row('Status',esc(r.status))}${row('Used in',(r.seasons||[]).map(s=>esc(seasonName(s))).join(', '))}</dl>${list('Where it is used',r.uses)}</section>
        <section data-lib-section="how"><h4>How it works</h4><p>${esc(r.how)}</p><dl>${r.motion?row('Motion',`${esc(r.motion.input)} → ${esc(r.motion.output)}`):''}${row('Degrees of freedom',r.dof==null?'':esc(r.dof))}${row('Driven by',esc(r.actuation))}${r.type?row('Moves on the model as',esc(TY().TYPES[r.type]?.name||r.type)):''}</dl></section>
        ${params?`<section data-lib-section="configure"><h4>Configure</h4><ul class="sim-mech-lib-params">${params}</ul>${(r.params||[]).some(p=>p.estimate)?'<p class="hint">An estimate is only a starting point. Measure it on your robot.</p>':''}</section>`:''}
        <section data-lib-section="notes"><h4>Engineering notes</h4><div class="sim-mech-lib-cols">${list('Pros',r.pros)}${list('Cons',r.cons)}${list('How it fails',r.failures)}</div>
          <dl>${row('Legality',esc(LEGAL[legal.status]||legal.status||'')+(legal.rules?.length?` (${legal.rules.map(esc).join(', ')})`:'')+(legal.note?` · ${esc(legal.note)}`:''))}${row('Confidence',esc(r.confidence))}${row('Last checked',esc(r.verified))}</dl></section>
        <section data-lib-section="refs"><h4>References</h4><ul class="sim-mech-lib-refs">${refs}</ul></section>`;}
    function openLib(id){const box=picker.querySelector('.sim-mech-types'),r=libById().get(id),d=box?.querySelector('.sim-mech-lib-detail');if(!r||!d)return;
      d.innerHTML=libDetail(r);d.hidden=false;box.dataset.detail=id;globalThis.DeckPartPicker?.dress?.(d);d.scrollTop=0;d.querySelector('[data-lib-back]')?.focus();}
    function closeLib(){const box=picker.querySelector('.sim-mech-types'),d=box?.querySelector('.sim-mech-lib-detail');if(!d||d.hidden)return;const id=box.dataset.detail;d.hidden=true;d.innerHTML='';delete box.dataset.detail;
      box.querySelector(`[data-lib-open="${CSS.escape(id||'')}"]`)?.focus();}
    function pickerHtml(){
      const T=TY(),C=root.DeckMechCatalog,game=api.game()&&!T.CHASSIS_ONLY,cards=[],records=[],only=T.CHASSIS_ONLY;
      const card=({id,name,blurb,find,cat,src,art,note='',specs=[],warn='',family='',more=0})=>{
        const fig=globalThis.DeckDeviceArt?.photoOf?.('mech:'+id);
        const summary=specs[0]||blurb;
        return `<button type="button" class="sim-mech-type sim-mech-pic" data-m="add" data-v="${esc(id)}" data-cat="${esc(cat)}" data-src="${esc(src)}" data-find="${esc(find)}"${family?` data-family="${esc(family)}"`:''} title="${esc([blurb,...specs].join(' '))}">
          ${fig?`<span class="sim-mech-type-art" data-fig="mech:${esc(id)}"></span>`:''}
          <strong>${esc(name)}</strong>${summary?`<small>${esc(summary)}</small>`:''}
          ${note?`<em>${esc(note)}</em>`:''}${warn?`<em class="sim-mech-type-warn" title="${esc(warn)}">Check R301</em>`:''}
          ${more?`<em class="sim-mech-type-more">+${more} sizes under ${esc(C.vendor(src).name)}</em>`:''}</button>`;
      };
      for(const it of C.ITEMS){
        if(it.category==='drive'&&(!C.DRIVE_KITS[it.id]||parentOf)||only&&it.category!=='drive')continue;
        const t=T.TYPES[it.type],v=C.vendor(it.vendor);if(!t)continue;
        const cat=C.category(it),name=it.name,base={name,blurb:it.blurb||t.blurb,cat,src:it.vendor,specs:it.specs,warn:it.legal,note:[v.name,it.sku].filter(Boolean).join(' · ')};
        const search=[name,it.blurb,v.name,it.sku,t.name,cat,...(it.specs||[])].join(' ').toLowerCase();
        const family=it.id==='os-btsk-belt'?'lead':/^os-(btsk-|ultimate-)/.test(it.id)?'rest':'';
        cards.push(card({...base,id:'cat:'+it.id,find:search,family,more:family==='lead'?2:0}));
      }
      for(const [cat,,ids] of C.COMMON){
        if(parentOf&&['drive','odometry'].includes(cat)||only&&!['drive','odometry'].includes(cat))continue;
        for(const id of ids.split(' ').filter(Boolean)){
          const r=libById().get(id);if(!r)continue;
          if(cat==='odometry'&&api.sensors&&!api.sensors().includes(C.CHASSIS[id]))continue;
          records.push({...r,category:cat});
        }
      }
      for(const [type,cat,name] of only?[]:C.COMMON_TYPES){
        const t=T.TYPES[type];
        cards.push(card({id:cat==='custom'?type:'type:'+name,name,cat,src:'generic',blurb:t.blurb,find:[name,t.name,t.blurb].join(' ').toLowerCase()}));
      }
      for(const r of records)cards.push(libCard(r));
      if(game&&!parentOf)for(const g of GAME)cards.push(card({...g,cat:'game',src:'generic',find:(g.name+' '+g.blurb+' biobuzz').toLowerCase()}));
      const cats=C.CATEGORIES.filter(([k])=>cards.some(c=>c.includes(`data-cat="${k}"`)));
      if(game&&!parentOf)cats.push(['game','BIOBUZZ']);
      if(!cats.some(([k])=>k===pickCat))pickCat=cats[0]?.[0]||null;
      const srcs=C.VENDORS.map(v=>[v.id,v.name]);
      const on=parentOf&&kin().joints.find(x=>x.id===parentOf);
      return `<div class="sim-mech-types" role="group" aria-label="${on?`Add to ${esc(on.name)}`:'Add a mechanism'}" data-pick-cat="${esc(pickCat||'')}" data-pick-src="${esc(pickSrc)}">
        <div class="sim-mech-types-head"><h2>${on?`Add to ${esc(on.name)}`:'Add a mechanism'}</h2><input type="search" data-types-search aria-label="Search mechanisms" placeholder="${only?'Search: Strafer, Pinpoint, dead wheels…':'Search: claw, Viper slide, turret, hang…'}"><button type="button" class="secondary dialog-close" data-m="close" aria-label="Close"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#glyph-x"/></svg></button></div>
        ${only?'<p class="hint" data-chassis-only>Torque sets up the chassis only for now. Adding mechanisms comes in a later version.</p>':''}${on?`<p class="sim-mech-adding" data-adding-to="${esc(on.id)}">It rides on <b>${esc(on.name)}</b> and moves with it.</p>`:''}
        <div class="sim-mech-cats" role="tablist" aria-label="What it does">${cats.map(([k,n])=>`<button type="button" role="tab" class="sim-mech-cat" data-pick-cat="${esc(k)}" aria-selected="${k===pickCat}">${esc(n)}</button>`).join('')}</div>
        <div class="sim-mech-srcs" role="group" aria-label="Only one company’s parts"><span class="sim-mech-srcs-label">Only from</span>${srcs.map(([k,n])=>`<button type="button" class="sim-mech-src" data-pick-src="${esc(k)}" aria-pressed="${k===pickSrc}">${esc(n)}</button>`).join('')}</div>
        <div class="sim-mech-type-grid">${cards.join('')}</div><div class="sim-mech-lib-detail" role="region" aria-label="About this mechanism" hidden></div>
        <p class="hint sim-mech-types-none" hidden>No matching mechanisms.</p></div>`;}
    function refilter(){
      const box=picker.querySelector('.sim-mech-types');if(!box)return;
      const words=box.querySelector('[data-types-search]').value.toLowerCase().trim().split(/\s+/).filter(Boolean);
      const cards=[...box.querySelectorAll('[data-find]')];
      const matches=c=>words.length?words.every(w=>c.dataset.find.includes(w)):c.dataset.cat===pickCat;
      const vendors=[...box.querySelectorAll('button[data-pick-src]')];
      for(const b of vendors)b.hidden=!cards.some(c=>c.dataset.src===b.dataset.pickSrc&&matches(c));
      if(!vendors.some(b=>!b.hidden&&b.dataset.pickSrc===pickSrc))pickSrc='';
      box.querySelector('.sim-mech-srcs').hidden=vendors.every(b=>b.hidden);
      for(const b of vendors)b.setAttribute('aria-pressed',String(b.dataset.pickSrc===pickSrc));
      for(const b of box.querySelectorAll('button[data-pick-cat]'))b.setAttribute('aria-selected',String(!words.length&&b.dataset.pickCat===pickCat));
      for(const c of cards){
        c.hidden=!matches(c)||(pickSrc?c.dataset.src!==pickSrc:!words.length&&c.dataset.family==='rest');
        const more=c.querySelector('.sim-mech-type-more');if(more)more.hidden=!!pickSrc||!!words.length;
      }
      box.querySelector('.sim-mech-types-none').hidden=cards.some(c=>!c.hidden);
      globalThis.DeckPartPicker?.dress?.(box);
    }
    function render(){
      const typing=(host.contains(document.activeElement)||picker.contains(document.activeElement))&&document.activeElement.matches('input:not([type=checkbox]),select');
      const k=kin(),key=JSON.stringify([k.joints,k.actuators,k.couplings,api.cad(),api.game()]);
      if(!typing&&key!==lastKey){lastKey=key;const open=new Set([...host.querySelectorAll('details[open]')].map(d=>d.closest('[data-mech]')?.dataset.mech));
        host.innerHTML=listed().map(([j,d])=>card(j,d)).join('');for(const d of host.querySelectorAll('details'))d.open=open.has(d.closest('[data-mech]')?.dataset.mech);}
      picker.hidden=!picking;if(picking&&!picker.firstChild){picker.innerHTML=pickerHtml();refilter();}
      api.counted?.(listed().length);api.decorate?.(host);
    }
    function setPicking(on,parent=null){picking=on;parentOf=on?parent:null;picker.innerHTML='';render();api.adding?.(on);if(on)picker.querySelector('[data-types-search]')?.focus();}
    // Changes go through a copy of the model, committed at once.
    function change(fn){const next=structuredClone(kin());if(fn(next)===false)return;api.commit(next);}
    const jointOf=(next,id)=>next.joints.find(x=>x.id===id),actOf=(next,id)=>next.actuators.find(x=>x.joint===id);
    // A motor's id: its part's with "_motor" (ids are 32 characters at most), unique.
    function motorId(next,jid){let mid=jid.slice(0,24)+'_motor',n=2;while(next.actuators.some(x=>x.id===mid)||next.joints.some(x=>x.id===mid))mid=jid.slice(0,22)+'_motor'+n++;return mid;}
    // A record that is more than one joint (a whole robot design, a 2-link arm, a 6-leg platform) adds one of its joints.
    function partial(r){return r.entry==='architecture'||Number.isInteger(r.dof)&&r.dof>1;}
    // A part's name: the record's, without its explanation in brackets, short enough for a name box and a route action and
    // never ending on "with" or "for". One joint of a bigger design is named for the joint ("Hip"), not the whole design.
    const shortName=r=>{if(partial(r))return TY().TYPES[r.type]?.name||r.name;let n=r.name.replace(/\s*\([^)]*\)\s*/g,' ').replace(/\s+/g,' ').trim();
      if(n.length>40)n=n.slice(0,40).replace(/\s+\S*$/,'');while(/\s(with|for|and|or|of|to|the|a)$/i.test(n))n=n.replace(/\s+\S+$/,'');return n;};
    // What drives a record's part when the record says (a motor-driven wrist, a continuous-servo feeder), not the type's
    // usual one; a servo that slides is a linear servo.
    const kindOf=r=>r.id==='servo-linear-actuator'?'linear':({motor:'dcmotor',servo:'servo',crservo:'crservo'})[r.actuation];
    function add(id){
      // A library record adds as its joint type; one with none moves nothing and is not added.
      const catalog=root.DeckMechCatalog,rec=libOf(id),custom=catalog.COMMON_TYPES.find(([,cat,name])=>cat!=='custom'&&id==='type:'+name);
      if(custom)id=custom[0];
      const key=rec&&catalog.CHASSIS[rec.id];
      if(key||id.startsWith('cat:')&&catalog.DRIVE_KITS[id.slice(4)]){
        setPicking(false);api.chassis(key||id.slice(4));return;
      }
      if(TY().CHASSIS_ONLY){setPicking(false);status('Torque sets up the chassis only for now. Adding mechanisms comes in a later version.');return;}
      const passive=rec&&catalog.PASSIVE.includes(rec.id),assembly=rec&&catalog.ASSEMBLIES[rec.id];
      if(rec){id=passive?'custom-pivot':assembly?.[0]||rec.type;if(!TY().TYPES[id])return;}
      if(kin().joints.length+(assembly?.length||1)>96){status('This robot can have up to 96 joints.');return;}
      if(id.startsWith('game:')){const [,what,kind]=id.split(':');const label=api.addGame(what,kind);setPicking(false);status(label?api.addedSaid?.():`The robot already has as many ${what}s as BIOBUZZ allows.`);return;}
      if(!parentOf&&api.game()&&AS_GAME[id]&&id!=='turret'){
        const as=rec?.id==='vertical-roller-intake'?['intake','siderollers']:AS_GAME[id];
        const variant=rec?.id||(custom?custom[2].toLowerCase().replace(/ /g,'-'):undefined);
        const label=api.addGame(...as,variant);setPicking(false);status(label?api.addedSaid?.():'Remove an existing intake or shooter first.');return;
      }
      const C=root.DeckMechCatalog,item=id.startsWith('cat:')?C?.ITEMS.find(x=>x.id===id.slice(4)):null;if(item)id=item.type;
      if(item&&!parentOf&&api.game()&&item.biobuzz&&item.type!=='turret'&&item.id!=='am-conveyance-kit'){const as=AS_GAME[item.type]||(item.biobuzz==='shooter'?['shooter','fixed']:['intake','sweeper']),label=api.addGame(...as,item.id);if(label){setPicking(false);status(api.addedSaid?.());return;}}
      const on=parentOf,jid=api.joints().add(id,{name:item?.name||custom?.[2]||(rec?(assembly?TY().short(TY().TYPES[id]):shortName(rec)):undefined),independent:true});setPicking(false);if(!jid)return;
      // A library record: its named positions, travel and speed on the new part, and its motor or servo refitted to them.
      if(rec)change(next=>{const j=jointOf(next,jid),p=assembly?{}:rec.preset||{};let i=next.actuators.findIndex(x=>x.joint===jid);if(!j)return false;
        j.recipe=rec.id;
        if(passive||rec.actuation==='spring'){j.type='fixed';delete j.states;delete j.drive;delete j.lower;delete j.upper;delete j.speed;}
        if(passive||rec.actuation==='spring'){if(i>=0)next.actuators.splice(i,1);return;}
        if(p.states&&typeof p.states==='object')j.states={...p.states};for(const k of ['upper','lower'])if(finite(p[k]))j[k]=p[k];if(finite(p.speed))j.speed=p.speed;
        const want=assembly?null:kindOf(rec),a0=next.actuators[i];
        if(A()&&want&&a0?.kind!==want&&FTC_KINDS.includes(want)){
          const motor=A().create({id:a0?.id||motorId(next,jid),joint:jid,name:j.name,spec:{kind:want},speed:j.speed??90,travel:A().travelOf(j),states:j.states});
          motor.device=a0?.device||A().freeDevice(next.actuators,motor.device);
          if(i<0)i=next.actuators.length;
          next.actuators[i]=motor;
        }
        const a=i>=0?next.actuators[i]:null;if(a&&A()&&FTC_KINDS.includes(a.kind)){const spec=TY().motorFor(id);if(spec.kind===a.kind)next.actuators[i]={...A().create({id:a.id,joint:jid,name:j.name,spec,speed:j.speed??90,travel:A().travelOf(j),states:j.states}),...(a.device?{device:a.device}:{})};
          if(rec.id==='dual-servo-claw'){const servo=next.actuators[i];servo.device2=A().freeDevice(next.actuators,servo.device);servo.reversed2=true;}if(finite(p.speed))next.actuators[i].speed=p.speed;if(!finite(p.upper)&&!finite(p.lower))fitLimits(j,next.actuators[i]);}});
      if(item)change(next=>{const j=jointOf(next,jid),i=next.actuators.findIndex(x=>x.joint===jid);if(!j)return false;const r=C.apply(item,j,i>=0?next.actuators[i]:null,{A:A()});Object.assign(j,r.joint);if(i>=0&&r.actuator){next.actuators[i]=r.actuator;fitLimits(j,next.actuators[i]);}});
      if(assembly){
        let prev=jid;
        for(const part of assembly.slice(1)){
          const child=api.joints().add(part,{independent:true});if(!child)break;
          change(next=>{const j=jointOf(next,child);j.parent=prev;
            if(rec.id==='elbow'&&part==='elbow'){
              const a=actOf(next,child);
              if(a)next.actuators[next.actuators.indexOf(a)]=A().create({id:a.id,joint:child,name:j.name,spec:TY().motorFor('arm')});
            }});
          prev=child;
        }
      }
      // Added to another mechanism: it rides on it.
      if(on&&kin().joints.some(x=>x.id===on))change(next=>{const j=jointOf(next,jid);if(!j)return false;j.parent=on;});
      status('');
      requestAnimationFrame(()=>host.querySelector(`[data-mech="${CSS.escape(jid)}"]`)?.scrollIntoView({block:'nearest',behavior:window.DeckMotion?.scroll()||'smooth'}));}
    // Positions kept as the code sends them while a servo's center moves (the team found them on the robot); the part's
    // limits follow its servo's lowest and highest positions.
    function servoChange(next,j,a,patch){const before=Object.fromEntries(Object.entries(j.states||{}).map(([k,v])=>[k,A().position(a,v)]));
      a.servo={...A().servo(a),...patch};if('center' in patch)for(const [k,p] of Object.entries(before))j.states[k]=+A().valueAt(a,p).toFixed(3);
      fitLimits(j,a);}
    function mirrorCenter(a){
      if(!a.servo)return;
      const {min,max,center}=A().servo(a);
      a.servo.center=min+max-center;
    }
    function fitLimits(j,a){if(!(a.kind==='servo'||a.kind==='linear')||!A()||!(j.type==='revolute'||j.type==='prismatic'))return;const [lo,hi]=A().limits(a);j.lower=+lo.toFixed(3);j.upper=+hi.toFixed(3);
      for(const k of Object.keys(j.states||{}))j.states[k]=Math.max(j.lower,Math.min(j.upper,j.states[k]));}
    function editStage(el){
      const id=el.closest('[data-mech]').dataset.mech;
      el.blur();change(next=>{
        const a=actOf(next,id);if(!a)return false;
        api.joints().editStage(a,el);fitLimits(jointOf(next,id),a);
      });
    }
    host.addEventListener('click',e=>{
      const stage=e.target.closest('[data-mech-gearing] button[data-j]');if(stage)return editStage(stage);
      const b=e.target.closest('[data-m]');if(!b)return;const id=b.closest('[data-mech]')?.dataset.mech,what=b.dataset.m;
      if(what==='remove'){change(next=>{next.joints=next.joints.filter(x=>x.id!==id);for(const x of next.joints)if(x.parent===id)x.parent=null;next.couplings=next.couplings.filter(c=>c.from!==id&&c.to!==id);});status('Removed.');return;}
      if(['more-add','count-more','count-less'].includes(what)){change(next=>{
        const a=actOf(next,id);if(!a)return false;
        if(what==='count-less'){
          if(a.more?.length){a.more.pop();if(!a.more.length)delete a.more;}
          else if(a.device2){delete a.device2;delete a.reversed2;delete a.more;}
          else return false;
          return;
        }
        const device=A().freeDevice(next.actuators,a.device||A().camel(a.name));
        if(!a.device2)a.device2=device;else a.more=[...(a.more||[]),{device}];
      });return;}
      if(what==='more-off'){change(next=>{const a=actOf(next,id);if(!a?.more)return false;a.more.splice(+b.dataset.v,1);if(!a.more.length)delete a.more;});return;}
      if(what==='show'){api.joints().open(id);return;}
      if(what==='sub'){setPicking(true,id);api.picking?.();return;}
      if(what==='choose'){api.joints().open(id,{choose:what==='choose'});return;}
      if(what==='state'){change(next=>{const j=jointOf(next,id),s=j.states||{};let n=Object.keys(s).length+1,name='position '+n;while(name in s)name='position '+ ++n;s[name]=0;j.states=s;});return;}
      if(what==='unstate'){change(next=>{const j=jointOf(next,id);delete j.states[b.dataset.v];});return;}
      if(what==='state-show'){const j=kin().joints.find(x=>x.id===id),v=j?.states?.[b.dataset.v];if(finite(v))api.joints().pose?.(id,v);return;}});
    picker.addEventListener('click',e=>{
      {const o=e.target.closest('[data-lib-open]');if(o)return openLib(o.dataset.libOpen);if(e.target.closest('[data-lib-back]'))return closeLib();
        // A reference opens in the browser when the app can, else its link is copied: the app window never leaves Torque.
        const ref=e.target.closest('[data-m="ref"]');if(ref){const url=ref.dataset.v;if(!/^https:\/\//.test(url))return;if(root.deck?.openExternal)void root.deck.openExternal(url);else void navigator.clipboard?.writeText(url).then(()=>{ref.textContent='Copied';},()=>{ref.textContent=url;});return;}}
      const c=e.target.closest('button[data-pick-cat]');if(c){pickSrc='';pickCat=c.dataset.pickCat;const q=picker.querySelector('[data-types-search]');if(q)q.value='';return refilter();}const r=e.target.closest('button[data-pick-src]');if(r){pickSrc=pickSrc===r.dataset.pickSrc?'':r.dataset.pickSrc;return refilter();}
      const b=e.target.closest('[data-m]');if(!b)return;if(b.dataset.m==='close')setPicking(false);else if(b.dataset.m==='add')add(b.dataset.v);});
    picker.addEventListener('input',e=>{if(e.target.matches('[data-types-search]')){pickSrc='';closeLib();refilter();}});

    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&picking&&picker.isConnected)setPicking(false);});
    host.addEventListener('change',e=>{
      const el=e.target,id=el.closest('[data-mech]')?.dataset.mech;if(!id)return;const v=el.type==='number'?el.valueAsNumber:el.type==='checkbox'?el.checked:el.value;
      if(el.dataset.stageF)return editStage(el);
      const row=el.closest('[data-state]')?.dataset.state;
      if(el.matches('[data-m-state-name]')){const name=String(v).trim().slice(0,24);if(!name||name===row)return;change(next=>{const j=jointOf(next,id);if(name in j.states)return false;j.states=Object.fromEntries(Object.entries(j.states).map(([k,x])=>[k===row?name:k,x]));});return;}
      if(el.dataset.mMore!==undefined){const name=String(v).trim();if(!/^[A-Za-z][\w .-]{0,39}$/.test(name)){status('A name in the robot configuration must start with a letter and use only letters, digits, spaces, _ . or -.');return;}change(next=>{const x=actOf(next,id)?.more?.[+el.dataset.mMore];if(!x)return false;x.device=name;});return;}
      if(el.dataset.mMoreRev!==undefined){change(next=>{const x=actOf(next,id)?.more?.[+el.dataset.mMoreRev];if(!x)return false;if(v)x.reversed=true;else delete x.reversed;});return;}
      if(el.matches('[data-m-state-value]')){if(!finite(v))return;change(next=>{const j=jointOf(next,id);j.states[row]=v;});return;}
      if(el.matches('[data-m-state-pos]')){if(!finite(v))return;change(next=>{const j=jointOf(next,id),a=actOf(next,id);if(!a)return false;j.states[row]=+A().valueAt(a,Math.max(0,Math.min(1,v))).toFixed(3);});return;}
      if(el.dataset.mServo){const f=el.dataset.mServo;change(next=>{const j=jointOf(next,id),a=actOf(next,id);if(!a)return false;
        if(f==='pwm'){if(v==='custom')return false;servoChange(next,j,a,{pwm:A().PWM[v]});return;}if(!finite(v))return false;
        servoChange(next,j,a,{[f]:f==='range'?Math.max(1,v):Math.max(0,Math.min(1,v))});});return;}
      const f=el.dataset.mF;if(!f)return;
      if(f==='name'){const name=String(v).trim().slice(0,40);if(!name)return;change(next=>{if(next.joints.some(x=>x.id!==id&&x.name.toLowerCase()===name.toLowerCase())){status(`Another part is already called “${name}”. Give each part its own name, because route actions find parts by name.`);return false;}
        const j=jointOf(next,id),a=actOf(next,id);j.name=name;if(a){a.name=name;}});return;}
      if(f==='kind'){const t=TY().TYPES[v];if(!t)return;change(next=>{const j=jointOf(next,id),r=TY().retype(j,v,{rows:api.rows?.()});for(const k of Object.keys(j))delete j[k];Object.assign(j,r);
        const a=actOf(next,id),spec=TY().motorFor(v);if(!a||a.kind!==spec.kind){next.actuators=next.actuators.filter(x=>x.joint!==id);if(j.drive?.signal==='action'&&t.motor)next.actuators.push({...A().create({id:a?.id||motorId(next,id),joint:id,name:j.name,spec,speed:j.speed??90,travel:A().travelOf(j),states:j.states}),...(a?.device?{device:a.device}:{})});}
        else fitLimits(j,a);});return;}
      if(f==='actuator'){el.blur();change(next=>{const j=jointOf(next,id),a=actOf(next,id);next.actuators=next.actuators.filter(x=>x.joint!==id);if(v==='none')return;
        const usual=TY().motorFor(j.kind),kit=j.product?.url&&root.DeckMechCatalog?.ITEMS.find(item=>item.url===j.product.url)?.preset?.motor;
        const spec=kit?.kind===v?{...kit}:usual.kind===v?{...usual}:{kind:v};
        if(v!=='linear'&&(a?.transmission?.length||kit?.transmission))spec.transmission=a?.transmission?.length?a.transmission:kit.transmission;
        if(v==='crservo'&&A()?.MODELS[a?.model]?.cr)spec.model=A().MODELS[a.model].cr;
        if(v==='servo'&&a?.kind==='crservo')spec.model=A()?.SERVOS.find(m=>m.cr===a.model)?.id||spec.model;
        const fresh=A()&&FTC_KINDS.includes(v)?A().create({id:a?.id||motorId(next,id),joint:id,name:j.name,spec,speed:j.speed??90,travel:A().travelOf(j),states:j.states}):{id:a?.id||motorId(next,id),name:j.name,joint:id,kind:v,mode:'position',speed:j.speed??90,...(v==='pneumatic'?{response:'pneumatic'}:{})};
        if(fresh.servo&&spec.pulses&&spec.model===kit?.model){
          const [low,high]=spec.pulses.map(us=>A().at(fresh,us));Object.assign(fresh.servo,{min:low,center:low,max:high});
        }
        for(const k of ['device','device2','more','reversed','reversed2'])if(a?.[k])fresh[k]=a[k];
        if(fresh.reversed)mirrorCenter(fresh);
        if(!a?.device&&fresh.device)fresh.device=A().freeDevice(next.actuators,fresh.device);
        next.actuators.push(fresh);fitLimits(j,fresh);});return;}
      if(f==='model'){change(next=>{const j=jointOf(next,id),i=next.actuators.findIndex(x=>x.joint===id);if(i<0)return false;next.actuators[i]=A().withModel(next.actuators[i],v);fitLimits(j,next.actuators[i]);});return;}
      if(f==='device'){const name=String(v).trim();if(!/^[A-Za-z][\w .-]{0,39}$/.test(name)){status('A name in the robot configuration must start with a letter and use only letters, digits, spaces, _ . or -.');return;}change(next=>{actOf(next,id).device=name;});return;}
      if(f==='device2'){const name=String(v).trim();if(name&&!/^[A-Za-z][\w .-]{0,39}$/.test(name)){status('A name in the robot configuration must start with a letter and use only letters, digits, spaces, _ . or -.');return;}change(next=>{const a=actOf(next,id);if(!a)return false;if(name)a.device2=name;else{delete a.device2;delete a.reversed2;delete a.more;}});return;}
      if(f==='reversed2'){change(next=>{const a=actOf(next,id);if(v)a.reversed2=true;else delete a.reversed2;});return;}
      if(f==='reversed'){change(next=>{const a=actOf(next,id);if(!!a.reversed!==!!v)mirrorCenter(a);if(v)a.reversed=true;else delete a.reversed;fitLimits(jointOf(next,id),a);});return;}
      if(['cpr','power'].includes(f)){if(!finite(v)||v<=0)return;change(next=>{actOf(next,id)[f]=f==='power'?Math.min(1,v):v;});return;}
      if(f==='speed'){if(!finite(v)||v<=0)return;change(next=>{const a=actOf(next,id);if(a)a.speed=v;else jointOf(next,id).speed=v;});return;}
    });
    return {render,open:({parent=null}={})=>setPicking(parent?true:!picking,parent),close:()=>setPicking(false),listed,adding:()=>picking?parentOf||'':null};
  }
  root.DeckMechanismList={create,GAME,AS_GAME};
})(typeof globalThis==='object'?globalThis:this);
