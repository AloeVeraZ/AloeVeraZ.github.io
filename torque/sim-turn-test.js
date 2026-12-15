(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.DeckTurnTest=value;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Calibrate → Mechanisms → IMU turn test, the step after IMU tuning: Torque Debug turns the robot to a row of angles, slowing
  // into each, by the numbers IMU tuning found, and the team says whether it faced each way. It shows whether the robot turns by
  // the right heading before a whole route depends on it. Nothing is sent to the robot. Mechanisms' chassis runs it
  // (ui/sim-chassis-cal.js turnTest, the U line's test job) and tells this card when it changes. The card draws only its own
  // inside: Mechanisms' list shows or hides it. The heading is written in place, so a button is never swapped under the pointer.
  //   o: {box, test() -> null (no turn test for this robot) or {error, pinpoint, live, busy, running: {state, rows, h}|null,
  //       ask: {rows}|null, said, last: {rows}|null, checked}, run(), stop(), answer(yes), connected()}
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const deg=v=>Number.isFinite(v)?(Math.abs(v)<.05?0:v).toFixed(1).replace('-','−'):'—';
  function html(t,sim){const src=t.pinpoint?'the Pinpoint':'the Control Hub’s IMU',run=t.running,list=rows=>rows?.length?`<ul class="cal-sense-rows">${rows.map(y=>`<li>${esc(y)}</li>`).join('')}</ul>`:'';
    const body=t.error?`<p class="cal-sense-note bad">${esc(t.error)}</p>`
      :sim?'<p class="hint" data-sim-robot>No Control Hub is connected. Turn the robot on, then plug in the Control Hub by USB-C or join its Wi-Fi.</p>'
      :run?`<p class="cal-sense-result">Heading: <b class="reading" data-turn-heading>—</b>°</p><div class="button-row"><span class="hint" role="status">${esc(run.state||'Starting…')}</span><button type="button" class="secondary" data-turn="stop">Stop</button></div>${list(run.rows)}`
      :t.ask?`${list(t.ask.rows)}<p><b>Did it stop facing each way in turn: left, ahead, right, ahead, backwards and ahead again?</b></p><div class="button-row"><button type="button" class="primary" data-turn="yes">Yes, it faced each way</button><button type="button" class="secondary" data-turn="no">No, it missed one</button></div>`
      :!t.live?'<p class="hint">The test runs in Torque Debug, the live readings Calibrate uses. It can run once they are on.</p>'
      :`<div class="button-row"><button type="button" class="${t.checked?'secondary':'primary'}" data-turn="run"${t.busy?' disabled':''}>${t.checked||t.last?'Run it again':'Run the turn test'}</button>${t.busy?'<span class="hint">A check or a tune is running in Mechanisms.</span>':''}</div>${t.checked?'<p class="cal-sense-result"><span class="rs-pill ok">Checked</span> It faced each way.</p>':''}${t.last?.rows?.length?list(t.last.rows):''}`;
    return `<h2>IMU turn test</h2><p class="hint">This checks that the robot turns to the right heading, using only ${src}. Put the robot on the floor with room to turn. Torque turns it to 90°, 0°, −90°, 0°, 180° and back to 0°, slowing as it nears each one, by the turning numbers IMU tuning found. 0° is the way the robot faces as the test starts, and turning left is positive. Nothing is sent to the robot. The Starter Mecanum also has this test as a route in Simulate, called “IMU turn test”.</p>
      ${body}${t.said&&!run?`<p class="cal-sense-note" role="status">${esc(t.said)}</p>`:''}`;}
  function create(o){const box=o.box;let drawn='';
    function refresh(){if(!box)return null;const t=o.test?.();if(!t){if(drawn){drawn='';box.innerHTML='';}return null;}
      const h=html(t,!o.connected());if(h!==drawn){drawn=h;box.innerHTML=h;}
      const head=box.querySelector?.('[data-turn-heading]');if(head&&t.running){const v=deg(t.running.h);if(head.textContent!==v)head.textContent=v;}return t;}
    box?.addEventListener('click',e=>{const a=e.target.closest?.('[data-turn]')?.dataset.turn;if(!a)return;({run:()=>o.run?.(),stop:()=>o.stop?.(),yes:()=>o.answer?.(true),no:()=>o.answer?.(false)})[a]?.();refresh();});
    return {refresh};}
  return {create,html};});
