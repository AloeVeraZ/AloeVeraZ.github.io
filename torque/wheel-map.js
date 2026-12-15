(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.DeckWheelMap=value;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Chassis tuning's wheel finder, kept (DeckImuDriveCal's result.wheelMap: {wheels: [{key, label, name, forward}], imuFlipped}):
  // the name each drive motor should have so its name says its wheel, and a sheet to print with each wheel's motor, name, hub,
  // port and way round in code. Nothing here talks to a robot; ui/simulation.js puts the configuration on it
  // (DeckRobotConfig.withMotorNames).
  const R=()=>globalThis.DeckRobotConfig||require('./ftc/robot-config.js');
  const WORDS={frontLeft:['front','left'],frontRight:['front','right'],backLeft:['back','left'],backRight:['back','right']};
  const join=l=>l.length>1?`${l.slice(0,-1).join(', ')} and ${l.at(-1)}`:l[0]||'';
  // The wheel a name says (leftFront, lf, back_right_motor...), else null.
  function cornerOf(name){const t=R().tokens(name);for(const [k,w] of Object.entries(WORDS))if(w.every(x=>t.includes(x)))return k;return null;}
  // The name each wheel's motor should have: the team's own four names when each says a different wheel (each goes to the motor
  // really on that wheel, so their code keeps working), else Setup's names for the wheels (frontLeft...).
  function namesFor(wheels){const said={};for(const w of wheels){const c=cornerOf(w.name);if(c)said[c]=w.name;}
    const own=wheels.every(w=>said[w.key]);return Object.fromEntries(wheels.map(w=>[w.key,own?said[w.key]:w.key]));}
  // map: result.wheelMap; config: DeckRobotConfig.parse of the robot's configuration. -> {rows: [{key, label, name (now), to (the
  // name it gets), hub, port, direction ('FORWARD' | 'REVERSE': the way round in code that drives it forward)}], renames: {name:
  // newName} (only those that change), problem?: sentence (the configuration cannot take them)}
  function plan(map,config){const to=namesFor(map.wheels),devices=config?.devices||[];
    const rows=map.wheels.map(w=>{const d=devices.find(x=>x.name===w.name&&x.kind==='motor');
      return {key:w.key,label:w.label,name:w.name,to:to[w.key],hub:d?.hub||'',port:Number.isInteger(d?.port)?d.port:null,direction:w.forward===-1?'REVERSE':'FORWARD'};});
    const renames=Object.fromEntries(rows.filter(r=>r.to!==r.name).map(r=>[r.name,r.to])),missing=rows.filter(r=>r.port===null).map(r=>r.name);
    const taken=devices.find(d=>!Object.hasOwn(renames,d.name)&&Object.values(renames).includes(d.name));
    const problem=missing.length?`The robot’s configuration has no motor named ${join(missing)}.`:taken?`Another device in the robot’s configuration is already called ${taken.name}. Rename it in Setup → Configure first.`:'';
    return {rows,renames,...(problem?{problem}:{})};}

  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  // The sheet to print: the chassis seen from above with each wheel's name and port, then a row a wheel. renamed: the names are
  // the new ones (the configuration with them is on the robot), else the names on the robot now.
  function sheetHtml(p,{robot='',configuration='',date='',renamed=false}={}){const name=r=>renamed?r.to:r.name,by=Object.fromEntries(p.rows.map(r=>[r.key,r]));
    const where=r=>r.port===null?'Not in the configuration':`${r.hub||'Hub'}, motor port ${r.port}`;
    const box=(k,x,y)=>{const r=by[k];return `<g><rect x="${x}" y="${y}" width="150" height="70" rx="6"/><text x="${x+75}" y="${y+30}" class="n">${esc(name(r))}</text><text x="${x+75}" y="${y+52}">${esc(r.port===null?r.direction:`port ${r.port} · ${r.direction}`)}</text></g>`;};
    return `<article class="wheel-sheet"><h1>Which motor is on each wheel</h1>
      <p>${[robot,configuration&&`configuration ${configuration}`,date].filter(Boolean).map(esc).join(' · ')}</p>
      <svg viewBox="0 0 400 330" role="img" aria-label="The chassis seen from above, front at the top"><text x="200" y="20" class="f">Front</text>
        <rect class="body" x="90" y="40" width="220" height="250" rx="10"/>${box('frontLeft',10,50)}${box('frontRight',240,50)}${box('backLeft',10,210)}${box('backRight',240,210)}</svg>
      <table><thead><tr><th>Wheel</th><th>Motor name</th><th>Plugged into</th><th>Direction in code</th></tr></thead>
        <tbody>${p.rows.map(r=>`<tr><td>${esc(r.label)}</td><td>${esc(name(r))}</td><td>${esc(where(r))}</td><td>${esc(r.direction)}</td></tr>`).join('')}</tbody></table>
      <p>Seen from above with the front at the top. Direction in code is what <code>setDirection</code> needs so that positive power drives that wheel forward.</p>
      <p>Torque found these by moving the robot. They hold while each mecanum wheel’s rollers point toward the middle of the robot seen from above.</p></article>`;}
  // Prints the sheet: it alone shows on paper (ui/field-camera.css, @media print).
  function print(p,opts){const doc=globalThis.document;if(!doc?.body||typeof globalThis.print!=='function')return false;
    let box=doc.getElementById('wheel-sheet-print');if(!box){box=doc.createElement('div');box.id='wheel-sheet-print';doc.body.append(box);}
    box.innerHTML=sheetHtml(p,opts);globalThis.print();return true;}

  return {cornerOf,namesFor,plan,sheetHtml,print};
});
