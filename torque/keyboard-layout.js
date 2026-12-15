'use strict';
// Keyboard as Controller 1: a standard-mapping gamepad built from physical keys
// (KeyboardEvent.code), so the left-hand cluster stays where WASD is on every layout.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.DeckKeyboard=factory();})(typeof self!=='undefined'?self:this,function(){
const ID='Keyboard (Deck Driver Station standard layout)',INDEX=15;
// Standard gamepad button order: A B X Y LB RB LT RT Back Start L3 R3 Up Down Left Right Guide.
const buttons=[['Space'],['KeyC'],['KeyR'],['KeyF'],['KeyQ'],['KeyE'],['ShiftLeft'],['KeyG'],['Backquote'],['Enter'],['KeyX'],['KeyM'],['KeyI'],['KeyK'],['KeyJ'],['KeyL'],[]];
// [negative, positive] for Left X, Left Y, Right X, Right Y.
const axes=[['KeyA','KeyD'],['KeyW','KeyS'],['ArrowLeft','ArrowRight'],['ArrowUp','ArrowDown']];
const used=new Set([...buttons.flat(),...axes.flat()]);
// Some Windows/virtual keyboards omit code. Prefer physical positions whenever
// supplied; otherwise accept their named keys instead of silently dropping input.
// controller-preload.cjs keeps its own copy of this; change both together.
function code(input){return input.code||(/^[a-z]$/i.test(input.key||'')?'Key'+input.key.toUpperCase():/^[0-9]$/.test(input.key||'')?'Digit'+input.key:({' ':'Space',Shift:'ShiftLeft','`':'Backquote'}[input.key]||input.key));}
function stick(x,y){const length=Math.hypot(x,y);return length>1?[x/length,y/length]:[x,y];}

// Keybinds: each control the keyboard can press, by id, with its default key. A profile's keys are {id: code}, and ''
// is no key. Sticks are eight directions; buttons are the standard gamepad indices (Guide has no key).
const sticks=[['ls-up','Left stick up',1,0],['ls-left','Left stick left',0,0],['ls-down','Left stick down',1,1],['ls-right','Left stick right',0,1],['rs-up','Right stick up',3,0],['rs-left','Right stick left',2,0],['rs-down','Right stick down',3,1],['rs-right','Right stick right',2,1]];
const buttonNames=['A','B','X','Y','LB','RB','LT','RT','Back','Start','Left stick click','Right stick click','D-pad up','D-pad down','D-pad left','D-pad right'];
const INPUTS=[...sticks.map(([id,name,axis,side])=>({id,name,axis,side})),...buttonNames.map((name,button)=>({id:'b'+button,name,button}))];
const DEFAULT_KEYS=Object.freeze(Object.fromEntries(INPUTS.map(input=>[input.id,input.button!==undefined?buttons[input.button][0]:axes[input.axis][input.side]])));
const DEFAULT_NAME='Default';
const clean=keys=>Object.fromEntries(INPUTS.map(input=>[input.id,typeof keys?.[input.id]==='string'?keys[input.id]:'']));
function bindingOf(keys=DEFAULT_KEYS){keys=clean(keys);const id=(axis,side)=>INPUTS.find(input=>input.axis===axis&&input.side===side).id;
  return {buttons:Array.from({length:17},(_,i)=>keys['b'+i]?[keys['b'+i]]:[]),axes:[0,1,2,3].map(axis=>[keys[id(axis,0)],keys[id(axis,1)]])};}
function usedOf(keys=DEFAULT_KEYS){return new Set(Object.values(clean(keys)).filter(Boolean));}
// Keys a control cannot take: Esc cancels and leaves full screen, F-keys are Torque's shortcuts, and Ctrl, Alt, the
// Windows or Command key and the lock keys change other keys rather than pressing anything.
function refused(value){
  if(typeof value!=='string'||!/^[A-Za-z][A-Za-z0-9]{0,23}$/.test(value))return 'Torque cannot tell where that key is, so it cannot be a control.';
  if(value==='Escape')return 'Esc cancels, so it cannot be a control.';
  if(/^F([1-9]|1[0-9]|2[0-4])$/.test(value))return 'The F-keys are Torque’s own shortcuts, so they cannot be controls.';
  if(/^(Control|Alt|Meta|OS)(Left|Right)$|^(CapsLock|NumLock|ScrollLock|ContextMenu|Fn|FnLock)$/.test(value))return 'That key changes other keys, so it cannot be a control.';
  return '';
}
// Put a key on a control. A key another control used moves here, and that control is left with no key.
function assign(keys,id,value){
  if(!INPUTS.some(input=>input.id===id))throw Error('Pick a control first.');
  const next=clean(keys),moved=value?INPUTS.find(input=>input.id!==id&&next[input.id]===value)||null:null;
  if(moved)next[moved.id]='';next[id]=value||'';return {keys:next,moved};
}
const inputName=id=>INPUTS.find(input=>input.id===id)?.name||id;
// A profile name: what the person typed, trimmed, up to 40 characters.
function profileName(value){const name=String(value??'').replace(/[\x00-\x1f\x7f]+/g,' ').trim().replace(/\s+/g,' ');
  if(!name)throw Error('Type a name for the profile first.');if(name.length>40)throw Error('Keep the profile name to 40 characters or fewer.');
  if(name.toLowerCase()===DEFAULT_NAME.toLowerCase())throw Error('Default is the set of keys Torque starts with. Pick another name.');return name;}
const FILE_KIND='torque-keybinds';
const fileOf=(name,keys)=>({kind:FILE_KIND,version:1,name,keys:clean(keys)});
// An imported file, checked. Returns {name, keys}, or throws a sentence that says what is wrong with it.
function readFile(text){
  let data;try{data=JSON.parse(String(text).replace(/^﻿/,''));}catch{throw Error('This file is not a Torque keybind profile. It is not JSON text.');}
  if(!data||typeof data!=='object'||data.kind!==FILE_KIND)throw Error('This file is not a Torque keybind profile. Export one from Controller → Keyboard → Change keybinds.');
  if(data.version!==1)throw Error('This keybind profile was made by a newer Torque. Update Torque, then import it again.');
  // Default exported as it is comes back as a copy: Default itself is never replaced.
  const name=String(data.name??'').trim().toLowerCase()===DEFAULT_NAME.toLowerCase()?DEFAULT_NAME+' copy':profileName(data.name);
  if(!data.keys||typeof data.keys!=='object'||Array.isArray(data.keys))throw Error('This keybind profile has no keys in it.');
  const unknown=Object.keys(data.keys).filter(id=>!INPUTS.some(input=>input.id===id));
  if(unknown.length)throw Error(`This keybind profile names controls Torque does not have: ${unknown.slice(0,4).join(', ')}.`);
  const keys=clean(data.keys),seen=new Map();
  for(const input of INPUTS){const value=data.keys[input.id];if(value===undefined||value==='')continue;
    if(typeof value!=='string')throw Error(`In this keybind profile, ${input.name} is not set to a key.`);
    const why=refused(value);if(why)throw Error(`In this keybind profile, ${input.name} uses ${/^[A-Za-z][A-Za-z0-9]{0,23}$/.test(value)?label(value):'a key Torque does not know'}. ${why}`);
    if(seen.has(value))throw Error(`In this keybind profile, ${seen.get(value)} and ${input.name} both use ${label(value)}. A key can press only one control.`);seen.set(value,input.name);}
  return {name,keys};
}
function pad(down,keys=DEFAULT_KEYS){
  const binding=bindingOf(keys),held=code=>code&&down.has(code)?1:0,raw=binding.axes.map(([negative,positive])=>held(positive)-held(negative));
  const values=[...stick(raw[0],raw[1]),...stick(raw[2],raw[3])],pressed=binding.buttons.map(codes=>codes.some(code=>down.has(code))?1:0);
  return {id:ID,index:INDEX,mapping:'standard',connected:true,pressed:pressed.some(Boolean),axesActive:values.some(Boolean),axes:values,buttons:pressed,buttonPressed:pressed.map(Boolean),buttonTouched:pressed.map(Boolean)};
}
const isKeyboard=p=>p?.id===ID;

// Layout from Chromium's keyboard map (code -> unshifted character) plus the UI language.
function detect(map,language=''){
  const k=code=>String((map&&typeof map.get==='function'?map.get(code):map?.[code])||'').toLowerCase(),region=String(language).split('-')[1]?.toUpperCase()||'';
  if(!k('KeyQ'))return {family:'',name:'Keyboard',known:false};
  const q=k('KeyQ'),w=k('KeyW'),y=k('KeyY'),z=k('KeyZ'),semicolon=k('Semicolon'),quote=k('Quote'),bracket=k('BracketLeft'),minus=k('Minus'),backslash=k('Backslash');
  const family=!/^[a-z',;]$/.test(q)?'Non-Latin':q==='a'&&w==='z'?'AZERTY':y==='z'&&z==='y'?'QWERTZ':q==="'"&&w===','?'Dvorak':k('KeyE')==='f'&&k('KeyR')==='p'?'Colemak':q==='q'&&w==='w'&&y==='y'?'QWERTY':'Other';
  let country='';
  if(family==='QWERTY'){
    if(quote===':')country='Japanese';
    else if(semicolon===';'&&quote==="'")country=backslash==='#'?'English (UK)':region==='CA'?'English (Canada)':region==='AU'?'English (Australia)':region==='IE'?'English (Ireland)':'English (US)';
    else if(semicolon==='ñ')country=region==='ES'||!region?'Spanish':'Spanish (Latin America)';
    else if(semicolon==='ç')country=quote==='~'||region==='BR'?'Portuguese (Brazil)':'Portuguese';
    else if(semicolon==='ò')country='Italian';
    else if(semicolon==='ö'&&quote==='ä')country=region==='FI'?'Finnish':'Swedish';
    else if(semicolon==='ø'&&quote==='æ')country='Norwegian';
    else if(semicolon==='æ'&&quote==='ø')country='Danish';
    else if(semicolon==='ş')country='Turkish';
    else if(semicolon===';'&&bracket==='[')country='English';
  }else if(family==='QWERTZ'){
    if(semicolon==='ö'&&bracket==='ü')country=minus==='ß'?'German':minus==="'"?'Swiss':'German';
    else if(semicolon==='ů')country='Czech';else if(semicolon==='ô')country='Slovak';else if(semicolon==='é')country='Hungarian';else if(semicolon==='č')country='Croatian / Slovenian';else if(semicolon==='ł')country='Polish';
  }else if(family==='AZERTY')country=region==='BE'?'Belgian':'French';
  const name=family==='Non-Latin'?'Keyboard · non-Latin layout':`${country?country+' ':''}${family} keyboard`;
  return {family,country,name,known:family!=='Other'};
}
const names={Space:'Space',ShiftLeft:'Shift',ShiftRight:'Right Shift',Enter:'Enter',NumpadEnter:'Num Enter',Tab:'Tab',Backspace:'Backspace',Delete:'Delete',Insert:'Insert',Home:'Home',End:'End',PageUp:'Page Up',PageDown:'Page Down',ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',Backquote:'`'};
// The keycap printed at that physical position on this layout, e.g. KeyW is "Z" on AZERTY.
function label(code,map){if(!code)return '';if(/^Numpad/.test(code)&&!names[code])return 'Num '+code.slice(6).replace('Decimal','.').replace('Add','+').replace('Subtract','−').replace('Multiply','×').replace('Divide','/');const key=map&&typeof map.get==='function'?map.get(code):map?.[code];if(names[code]&&(code!=='Backquote'||!key))return names[code];return key?String(key).toUpperCase():code.replace(/^Key|^Digit/,'');}
return {ID,INDEX,buttons,axes,used,code,pad,isKeyboard,detect,label,INPUTS,DEFAULT_KEYS,DEFAULT_NAME,bindingOf,usedOf,refused,assign,inputName,profileName,fileOf,readFile};
});
