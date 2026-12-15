// Calibrate → Field camera, off the page's thread: the simulated camera's picture is drawn here (DeckFieldTags.synth through
// DeckFieldSolve's camera), and every frame's tags are found here (DeckFieldTags.detect), so neither stalls the page.
// The page sends one frame at a time and drops the rest while one is in flight.
//   {seq, kind:'sim', camera, tags:[{id, corners}], shapes?, seed, ids, truth} → the simulated picture, then its tags
//     (shapes: [{points:[[x,y,z],…], shade}], flat polygons such as the walls and corner arms, see DeckFieldTags.synth)
//   {seq, kind:'bitmap', bitmap, ids}                                   → a camera or Pi frame as an ImageBitmap (transferred)
//   {seq, kind:'gray', gray (ArrayBuffer), width, height, ids}          → grey pixels already made (transferred)
// Every request may carry at (when the frame was taken, page seconds), echoed back so samples are timed by capture, not arrival.
// Reply: {seq, width, height, dets:[{id, corners, center}], ms, truth, at, bitmap? (the simulated picture, to show)} or {seq, error}.
importScripts('field-camera-36h11.js','field-camera-tags.js','field-camera-solve.js');
const Tags=self.DeckFieldTags,Solve=self.DeckFieldSolve;
let canvas=null,ctx=null,shown=null,showCtx=null,backdropKey='',backdrop=null;
function surface(w,h){if(!canvas||canvas.width!==w||canvas.height!==h){canvas=new OffscreenCanvas(w,h);ctx=canvas.getContext('2d',{willReadFrequently:true});}return ctx;}
// Grey from RGBA, the usual luma weights in integers.
function grey(rgba,n){const g=new Uint8Array(n);for(let i=0,j=0;i<n;i++,j+=4)g[i]=(rgba[j]*77+rgba[j+1]*150+rgba[j+2]*29)>>8;return g;}
// The simulated picture as a bitmap the page can draw.
function picture(g,w,h){
  if(typeof OffscreenCanvas!=='function')return null;
  if(!shown||shown.width!==w||shown.height!==h){shown=new OffscreenCanvas(w,h);showCtx=shown.getContext('2d');}
  const img=showCtx.createImageData(w,h),d=img.data;for(let i=0,j=0;i<g.length;i++,j+=4){d[j]=d[j+1]=d[j+2]=g[i];d[j+3]=255;}
  showCtx.putImageData(img,0,0);return shown.transferToImageBitmap();
}
self.onmessage=e=>{
  const m=e.data||{},t0=performance.now();
  try{
    let g,w,h,bitmap=null;
    if(m.kind==='sim'){
      w=m.camera.width;h=m.camera.height;
      const project=(x,y,z)=>Solve.project(m.camera,[x,y,z]),key=JSON.stringify([m.camera,m.shapes]);
      if(key!==backdropKey){
        backdrop=Tags.synth({width:w,height:h,project,shapes:m.shapes||[],background:'field'});
        backdropKey=key;
      }
      g=Tags.synth({width:w,height:h,project,tags:m.tags,background:backdrop,noise:2,blur:.6,gradient:.12,seed:m.seed||1});
      bitmap=picture(g,w,h);
    }else if(m.kind==='bitmap'){
      w=m.bitmap.width;h=m.bitmap.height;const c=surface(w,h);c.drawImage(m.bitmap,0,0);m.bitmap.close?.();
      g=grey(c.getImageData(0,0,w,h).data,w*h);
    }else if(m.kind==='gray'){w=m.width;h=m.height;g=new Uint8Array(m.gray);}
    else throw new Error('Unknown frame');
    // 'auto' searches 4K-size frames at half size (tags there are still 24 px or more) and refines and reads at full size
    const dets=Tags.detect(g,w,h,{ids:m.ids,decimate:'auto'});
    const out={seq:m.seq,width:w,height:h,dets,ms:performance.now()-t0,truth:m.truth||null,at:m.at};
    if(bitmap){out.bitmap=bitmap;self.postMessage(out,[bitmap]);}else self.postMessage(out);
  }catch(err){m.bitmap?.close?.();self.postMessage({seq:m.seq,error:String(err?.message||err)});}
};
