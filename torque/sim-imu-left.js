'use strict';
// The left turn by hand, for each heading sensor the robot has (a hub's IMU, a Pinpoint): Calibrate → Electronics' step for it,
// and the pop-up that measures the turn, which IMU tuning in Calibrate → Mechanisms opens too. Nothing moves by itself: the
// person stands behind the robot and turns it to its left. What a turn found is kept by DeckLinks (ui/sim-links.js:
// keepLeft, leftOf, leftWords), where every part of Calibrate reads which way is left.
//  photo({wheel, turn}): the robot seen from behind (ui/assets/calibrate/robot-back.avif, a team's own robot cut out of its
//    photo), with one wheel marked (frontLeft, frontRight, backLeft, backRight); or, with turn:'left', the team's film of a
//    person turning it to its left, seen from above (ui/assets/calibrate/imu-turn-left.webm).
//  pane(o): the Electronics step for one heading sensor. o: {name, kind:'imu'|'pinpoint', where (the hub, in words, for a hub's
//    IMU), alone (a Pinpoint with no pods: the robot's IMU), section (a Pinpoint with pods: only its left turn), turnsBy (the
//    robot turns by this one, as IMU tuning reads it), turnsWith (optional: the name of the one it turns by, when that is
//    another), left (DeckLinks.leftOf), words (DeckLinks.leftWords), old (taken from an
//    earlier IMU tuning), disabled}. Its button is [data-elec-left], which Electronics answers by opening leftDialog.
(function(root){
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const L=()=>root.DeckLinks;
  // The photo's geometry, in its own pixels (960×521): each wheel's middle and how big it looks (it is nearer, so bigger, at the
  // back). Seen from about 33° above, a ring on the floor is an ellipse.
  const W=960,H=521;
  const WHEELS={backLeft:[67,412,84,108],backRight:[874,412,84,108],frontLeft:[211,68,56,72],frontRight:[720,68,56,72]};
  const WHEEL_WORDS={backLeft:'back left',backRight:'back right',frontLeft:'front left',frontRight:'front right'};
  const f1=n=>+n.toFixed(1);
  // An arrowhead at the end of a line that arrives at (x, y) going the way (dx, dy).
  const head=(x,y,dx,dy,size)=>{const l=Math.hypot(dx,dy)||1,ux=dx/l,uy=dy/l,bx=x-ux*size,by=y-uy*size,px=-uy*size*.6,py=ux*size*.6;
    return `M${f1(bx+px)} ${f1(by+py)}L${f1(x)} ${f1(y)}L${f1(bx-px)} ${f1(by-py)}`;};
  // One wheel ringed on the floor, with the way it rolls when the robot drives forward: away from you, up the picture.
  function wheelMark(wheel){const g=WHEELS[wheel];if(!g)return '';const [x,y,rx,ry]=g,inner=wheel.endsWith('Left')?1:-1,len=ry*1.6,ax=x+inner*(rx+34),y0=y+len/2,y1=y-len/2;
    return `<svg class="robot-photo-mark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><ellipse class="robot-photo-ring" cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/><path class="robot-photo-way" d="M${f1(ax)} ${f1(y0)}L${f1(ax)} ${f1(y1+4)}"/><path class="robot-photo-way" d="${head(ax,y1,0,-1,40)}"/></svg>`;}
  // turn:'left' is the team's own film of it, from straight above (ui/assets/calibrate/imu-turn-left.webm, 720×720, silent): the
  // robot faces up the picture, its back (where you stand) at the bottom, and a person turns it a quarter turn to its left. It
  // loops by itself. Under reduced motion it never plays: its poster, a still from partway through, stands with an arrow the
  // way it turns (counter-clockwise, seen from above), and a change of that setting pauses or plays every one on screen.
  const motion=()=>root.DeckMotion?.query||root.matchMedia?.('(prefers-reduced-motion: reduce)'),still=()=>!!motion()?.matches;
  function turnVideo(){const t=-100,e=-172,R=300,C=360,at=a=>[C+R*Math.cos(a*Math.PI/180),C+R*Math.sin(a*Math.PI/180)],pts=[];for(let a=t;a>=e;a-=4)pts.push(at(a));
    const [x,y]=at(e),tan=[R*Math.sin(e*Math.PI/180),-R*Math.cos(e*Math.PI/180)];
    return `<video src="assets/calibrate/imu-turn-left.webm" poster="assets/calibrate/imu-turn-left.avif" muted${still()?'':' autoplay'} loop playsinline preload="auto" disablepictureinpicture aria-hidden="true" tabindex="-1"></video><span class="robot-photo-back" aria-hidden="true">Back</span><svg class="robot-photo-still" viewBox="0 0 720 720" aria-hidden="true"><path class="robot-photo-way" d="M${pts.map(p=>p.map(f1).join(' ')).join('L')}"/><path class="robot-photo-way" d="${head(x,y,tan[0],tan[1],40)}"/></svg>`;}
  // Where the robot's back is in the film, in its pixels (720×720), against its time: just inside the back crossbar, by the
  // battery, so the word stays on the robot and off the hands. Read from its frames every 0.25 s: it turns from 0 to about 0.8 s,
  // holds near 45° from 2 to 3 s, is a quarter turn by 5.2 s, holds, and from 6.05 s fades back to the start (FADE), the word with
  // it. STILL is the poster's (about 45° turned), where the word stands under reduced motion (sim-imu-left.css).
  const BACK=[[0,340,410],[.5,340,412],[.75,350,416],[1,372,426],[1.25,390,440],[1.5,400,450],[2,410,455],[2.75,435,457],[3.25,455,455],[3.75,478,446],[4.25,500,437],[4.75,520,405],[5.25,525,388],[6.05,525,388]],FADE=[6.05,6.35,6.65],STILL=[443,458];
  function backAt(t){if(t>=FADE[1])return {x:BACK[0][1],y:BACK[0][2],o:t>=FADE[2]?1:(t-FADE[1])/(FADE[2]-FADE[1])};
    const o=t>FADE[0]?1-(t-FADE[0])/(FADE[1]-FADE[0]):1;let i=BACK.findIndex(k=>k[0]>t);if(i<0)i=BACK.length;if(i===0)i=1;
    const a=BACK[i-1],b=BACK[Math.min(i,BACK.length-1)],k=b[0]>a[0]?Math.min(1,Math.max(0,(t-a[0])/(b[0]-a[0]))):0;return {x:a[1]+(b[1]-a[1])*k,y:a[2]+(b[2]-a[2])*k,o};}
  // A film never played shows its poster, so the word keeps the stylesheet's place for it; once it has played, the word follows
  // its time, every frame while any film plays.
  function placeBack(v){const w=v.parentElement?.querySelector('.robot-photo-back');if(!w)return;
    if(!v.played?.length){w.style.left=w.style.top=w.style.opacity='';return;}const p=backAt(v.currentTime||0);
    w.style.left=`${(p.x/7.2).toFixed(2)}%`;w.style.top=`${(p.y/7.2).toFixed(2)}%`;w.style.opacity=p.o.toFixed(3);}
  let frame=0;const films=()=>root.document?.querySelectorAll('.robot-photo[data-turn] video')||[];
  function follow(){frame=0;let any=false;for(const v of films()){placeBack(v);if(!v.paused)any=true;}if(any)frame=root.requestAnimationFrame(follow);}
  const wake=e=>{if(!e.target?.matches?.('.robot-photo[data-turn] video'))return;placeBack(e.target);if(!frame&&!e.target.paused)frame=root.requestAnimationFrame(follow);};
  try{for(const ev of ['play','playing','pause','seeked','loadeddata'])root.document?.addEventListener(ev,wake,true);}catch{}
  try{motion()?.addEventListener('change',e=>{for(const v of root.document?.querySelectorAll('.robot-photo[data-turn] video')||[]){if(e.matches)v.pause();else{v.muted=true;v.play().catch(()=>{});}}});}catch{}
  // The robot seen from behind: its left is your left, and the word Back under its near side. wheel: one wheel ringed, with the
  // way it rolls forward. turn:'left': the film of the turn (turnVideo), with Back on the robot's back as it turns.
  function photo({wheel='',turn=''}={}){const w=WHEELS[wheel]?wheel:'',t=turn==='left'?'left':'';
    if(t)return `<figure class="robot-photo" data-turn="left" role="img" aria-label="Seen from above, with the back of the robot at the bottom: a person turns the robot a quarter turn to its left">${turnVideo()}</figure>`;
    const label=w?`The robot seen from behind, with its ${WHEEL_WORDS[w]} wheel ringed and an arrow the way it rolls forward`:'The robot seen from behind';
    return `<figure class="robot-photo"${w?` data-wheel="${w}"`:''} role="img" aria-label="${esc(label)}"><div class="robot-photo-robot"><div class="robot-photo-body"><img src="assets/calibrate/robot-back.avif" alt="" draggable="false">${w?wheelMark(w):''}</div><span class="robot-photo-back" aria-hidden="true">Back</span></div></figure>`;}
  // The step for one heading sensor: the robot turning, what to do, the button, and once it is turned, what Torque found.
  const LEFT_SAY='Stand behind the robot and turn it to its left by hand, about a quarter turn.';
  function pane(o){const l=o.left,w=o.words||{said:'',note:'',stale:false},what=o.kind==='imu'?'IMU':'Pinpoint';
    const by=o.turnsBy?`The robot turns by this ${what}.`:o.turnsWith?`The robot turns by ${o.turnsWith}, not this ${what}.`:'';
    const said=!l?'':w.stale?w.said:o.old?'Torque took which way is left from IMU tuning. Turn it left to confirm it.':`Torque knows which way is left on this ${what}.`;
    return `<div class="cal-left-step">${o.section?'<h4 class="cal-group-title">Which way is left</h4>':''}${photo({turn:'left'})}<p class="hint" data-elec-left-hint>${LEFT_SAY}</p>${by?`<p class="hint" data-elec-left-by>${esc(by)}</p>`:''}<div class="cal-elec-controls"><button type="button" class="${l||o.section?'secondary':'primary'}" data-elec-left${o.disabled?' disabled':''}>${l?'Turn it left again':'Turn it left'}</button></div>${l?`<p class="${w.stale?'cal-sense-note bad':'cal-sense-result'}" data-elec-left-said>${esc(said)}</p>${w.note?`<p class="cal-sense-note bad" data-elec-left-note>${esc(w.note)}</p>`:''}`:''}</div>`;}
  // The left turn's pop-up, for Electronics and for IMU tuning. Nothing moves by itself: the person turns the robot and presses
  // Done, and Torque measures the turn from the live readings (leftTurn). o: {listen(fn) -> stop, kind:'hub'|'pinpoint', name,
  // where (the hub, in words), mount (Setup's facing of the hub, DeckSimConfig.hubMounting), alone, flips(record) (true when it
  // says the heading counts the other way from the turn IMU tuning ran with: the pop-up asks before keeping it), done(record,
  // {flipped}), cancel()}.
  // Enter is Done, Esc is Cancel. -> {close}
  function leftDialog(o){const dlg=document.createElement('dialog'),samples=[];let off=null,shut=false;
    dlg.className='cal-hand-dialog cal-left-dialog';dlg.setAttribute('aria-labelledby','cal-left-title');
    dlg.innerHTML=`<h2 id="cal-left-title">Turn the robot to its left</h2><p>Stand behind the robot and turn it to its left by hand, about a quarter turn, then press Done.</p>${photo({turn:'left'})}<p class="cal-left-turned">Turned <span><b class="reading" data-left-turned>0.0</b>°</span></p><p class="hint" role="status" data-left-said></p><div class="button-row" data-left-buttons><button type="button" class="primary" data-left="done">Done</button><button type="button" class="secondary" data-left="cancel">Cancel</button></div>`;
    const say=t=>{const x=dlg.querySelector('[data-left-said]');if(x)x.textContent=t;};
    // A turn that flips a tuned robot is not kept until the person says it was a turn to the left.
    let pending=null;const BUTTONS='<button type="button" class="primary" data-left="done">Done</button><button type="button" class="secondary" data-left="cancel">Cancel</button>';
    // Redrawn buttons take the focus with them: it goes to the safe one (Turn it again on the question, Done after it), never to Keep it.
    const buttons=(html,focus)=>{const x=dlg.querySelector('[data-left-buttons]');if(x){x.innerHTML=html;x.querySelector(`[data-left="${focus}"]`)?.focus();}};
    const close=()=>{if(shut)return;shut=true;off?.();if(dlg.open)dlg.close();dlg.remove();};
    off=o.listen((f,v)=>{if(shut||pending)return;samples.push({t:Number.isFinite(f?.t)?f.t:performance.now(),v:v||{}});if(samples.length>3000)samples.shift();const r=L().leftTurn(o.kind,o.name,samples),x=dlg.querySelector('[data-left-turned]');if(x)x.textContent=r.turned.toFixed(1);if(r.ok)say('');});
    const done=()=>{const r=L().leftTurn(o.kind,o.name,samples);
      if(!samples.length)return say('No reading from the robot yet. Wait a moment, then turn it.');
      if(r.unread)return say(o.kind==='pinpoint'?`Torque Debug gets no reading from ${o.name}. Check that it is in the active configuration and plugged into an I2C port.`:`Torque Debug gets no reading from ${o.name}. Check that it is in the robot’s active configuration.`);
      // Turned about two of the hub's axes almost equally, or a rate and a yaw that disagree: nothing is kept, and the next turn is measured from where it is now.
      if(r.unclear){samples.length=0;return say('Torque couldn’t tell which way the robot turned. Turn it to its left again, keeping it as level as you can.');}
      if(r.disagree){samples.length=0;return say('The IMU’s turn rate and its heading disagreed about which way the robot turned, so Torque did not keep it. Turn it to your left again.');}
      if(r.turned<3)return say(`It has hardly changed (${r.turned.toFixed(1)}°). Keep turning the robot to your left, about a quarter turn in all.`);
      if(!r.ok)return say(`It has turned ${r.turned.toFixed(1)}° so far. Keep turning it to your left, about a quarter turn in all, then press Done.`);
      const rec={name:o.name,kind:o.kind,axis:r.axis,sign:r.sign,turned:+r.turned.toFixed(1),...(o.where?{where:o.where}:{}),...(o.mount&&(!o.where||o.where==='Control Hub')?{mount:L().mountOf(o.mount)}:{}),...(o.alone?{alone:true}:{}),at:new Date().toISOString()};
      if(o.flips?.(rec)){pending=rec;say('This turn says left is the other way from the turn Torque tuned with. If you turned it to your left, press Keep it, then press Run test again in Calibrate → Mechanisms → IMU tuning. If not, press Turn it again.');
        buttons('<button type="button" class="primary" data-left="again">Turn it again</button><button type="button" class="secondary" data-left="keep">Keep it</button><button type="button" class="secondary" data-left="cancel">Cancel</button>','again');return;}
      close();o.done?.(rec,{flipped:false});};
    const keep=()=>{const rec=pending;if(!rec)return;close();o.done?.(rec,{flipped:true});};
    const again=()=>{pending=null;samples.length=0;say('');buttons(BUTTONS,'done');const x=dlg.querySelector('[data-left-turned]');if(x)x.textContent='0.0';};
    const cancel=()=>{close();o.cancel?.();};
    dlg.addEventListener('cancel',e=>{e.preventDefault();cancel();});
    dlg.addEventListener('click',e=>{const b=e.target.closest('[data-left]');if(!b)return;const a=b.dataset.left;if(a==='done')done();else if(a==='keep')keep();else if(a==='again')again();else cancel();});
    dlg.addEventListener('keydown',e=>{if(e.key==='Enter'&&!pending&&!e.target?.closest?.('button')){e.preventDefault();done();}});
    document.body.append(dlg);dlg.showModal();return {close,done};}
  root.DeckImuLeft={photo,pane,leftDialog};
})(typeof globalThis==='object'?globalThis:this);
