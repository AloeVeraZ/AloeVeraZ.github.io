'use strict';
// Reduce motion: one switch for the whole app (the three-dot menu, and Simulate → Video editor's Cameras tab). On, the
// root carries data-reduce-motion and every moving thing obeys it: ui/tokens.css stops CSS animations and transitions,
// and scripts ask DeckMotion.reduced() (or watch it) before they move a camera, a background or a picture. It starts as
// the computer's own setting (prefers-reduced-motion) and follows it until the user ticks or unticks the box; then the
// choice is kept on this device, so unticking under a system that asks for less motion really turns motion back on.
// Runs in <head>, before the stylesheets paint, so nothing moves before the choice is known. docs/MOTION.md says why.
(function(root){
  const KEY='deck-reduce-motion',doc=root.document,html=doc.documentElement,system=root.matchMedia?root.matchMedia('(prefers-reduced-motion: reduce)'):null;
  const saved=()=>{try{const v=root.localStorage.getItem(KEY);return v==='on'||v==='off'?v:'';}catch{return '';}};
  const listeners=new Set();
  const reduced=()=>html.hasAttribute('data-reduce-motion');
  function apply(){
    const pick=saved(),on=pick?pick==='on':!!system?.matches,was=reduced();
    html.toggleAttribute('data-reduce-motion',on);html.setAttribute('data-motion-known','');
    // Restoring CSS animations would replay the entrance of every visible page, menu and row.
    if(was&&!on)for(const animation of doc.getAnimations()){
      if(animation instanceof root.CSSAnimation&&Number.isFinite(animation.effect.getComputedTiming().endTime))animation.finish();
    }
    if(on!==was)for(const fn of [...listeners]){try{fn(on);}catch(e){console.error(e);}}
  }
  // on: true or false keeps the choice; null forgets it and follows the computer again.
  function set(on){try{if(on===null)root.localStorage.removeItem(KEY);else root.localStorage.setItem(KEY,on?'on':'off');}catch{}apply();}
  // fn(on) runs whenever the answer changes: the box, the computer's setting, or another Torque window (the Driver Station).
  function watch(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
  // The same answer shaped like a MediaQueryList, for code written against matchMedia('(prefers-reduced-motion: reduce)').
  const changeFns=new Map();
  const query={get matches(){return reduced();},media:'(prefers-reduced-motion: reduce)',
    addEventListener(type,fn){if(type!=='change'||changeFns.has(fn))return;changeFns.set(fn,watch(on=>fn({matches:on,media:query.media})));},
    removeEventListener(type,fn){changeFns.get(fn)?.();changeFns.delete(fn);}};
  system?.addEventListener?.('change',apply);
  root.addEventListener('storage',e=>{if(e.key===KEY||e.key===null)apply();});
  apply();
  // How a script scrolls something into view: at once under Reduce motion (CSS's scroll-behavior does not reach a script's own).
  const scroll=()=>reduced()?'instant':'smooth';
  // A control or place waiting on something (ui/base.css draws the turning ring): on while the work runs, off once it ends.
  const busy=(el,on)=>{if(!el)return;if(on)el.setAttribute('aria-busy','true');else el.removeAttribute('aria-busy');};
  root.DeckMotion={reduced,set,watch,query,scroll,busy,chosen:()=>saved()!==''};
})(window);
