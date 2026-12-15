(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DeckFieldCalibrationReference=api;})(globalThis,()=>{
  'use strict';
  const finite=Number.isFinite, radians=Math.PI/180;
  const wrap=degrees=>((degrees%360)+540)%360-180;
  const pose=p=>p&&[p.x,p.y,p.heading].every(finite);
  const time=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
  const sourceOf=fc=>fc?.source?.kind==='local'&&fc.source.deviceId?`local:${fc.source.deviceId}`
    :fc?.source?.kind==='pi'&&fc.source.pi?`pi:${fc.source.pi}`:'';
  const ready=fc=>!!sourceOf(fc)&&fc.camera?.source===sourceOf(fc)&&fc.camera.cam&&fc.setup?.fieldOk===true&&fc.setup?.robotSet===true;
  const close=(left,right,inches,degrees)=>Math.hypot(left.x-right.x,left.y-right.y)<=inches&&Math.abs(wrap(left.heading-right.heading))<=degrees;
  const checked=fc=>fc?.knownPose;

  function aligned(solver,cam,layout,detections){
    const reads=cam.mirrored?solver.mirror([detections],cam.width)[0]:detections;
    const anchors=layout.corners.flatMap(tag=>{
      const detection=reads.find(d=>d.id===tag.id);
      if(!detection||detection.corners?.length!==4)return [];
      const floor=detection.corners.map(pixel=>solver.onPlane(cam,pixel,tag.z));
      if(floor.some(p=>!p))return [Infinity];
      const center=[0,1].map(i=>floor.reduce((sum,point)=>sum+point[i],0)/4);
      return [Math.hypot(center[0]-tag.x,center[1]-tag.y)];
    });
    return anchors.length>=2&&anchors.every(error=>error<=1);
  }

  function register(fc,dependency,known,frames,now){
    if(!ready(fc)||!dependency)throw Error('Finish Field setup and Robot setup with a real field camera first.');
    if(!pose(known))throw Error('Enter the robot center and heading measured on the field.');
    const samples=frames.filter(p=>pose(p)&&finite(p.t)&&now-p.t>=0&&now-p.t<=.65);
    if(samples.length<3||samples.at(-1).t-samples[0].t<.25||now-samples.at(-1).t>.25||
      samples.some((p,i)=>i>0&&(p.t<=samples[i-1].t||p.t-samples[i-1].t>.3))||
      samples.some(p=>!close(p,samples[0],.75,3)))
      throw Error('Keep the robot still and make sure the camera can see at least two aligned corner tags.');
    const observed={x:samples.at(-1).x,y:samples.at(-1).y,heading:samples.at(-1).heading};
    if(!close(observed,known,2,5))throw Error('The camera and field marks disagree by more than 2 in or 5°. Check the field tags and robot tag offset.');
    return {source:sourceOf(fc),dependency,at:new Date().toISOString(),known:{...known},observed};
  }

  function registered(fc,dependency){
    const proof=checked(fc);
    return !!dependency&&ready(fc)&&proof?.source===sourceOf(fc)&&proof.dependency===dependency&&time(proof.at)&&
      pose(proof.known)&&pose(proof.observed)&&close(proof.known,proof.observed,2,5);
  }
  function status(fc,dependency){
    if(!registered(fc,dependency))return null;
    return {kind:'field-camera',dependency,knownPoseChecked:true,tracked:true,usedForFusion:false};
  }
  function beginRecording(fc,dependency,routeVersion){
    if(!registered(fc,dependency))return null;
    return {source:sourceOf(fc),dependency,knownAt:checked(fc).at,routeVersion:routeVersion||''};
  }

  function available(fc,dependency,route){
    const rec=fc?.recording;
    if(!registered(fc,dependency)||rec?.reference?.dependency!==dependency||rec.reference.source!==sourceOf(fc)||
      rec.reference.knownAt!==checked(fc).at||!time(rec.at)||!finite(rec.seconds)||rec.seconds<=0||
      route&&(rec.route!==route.id||rec.reference.routeVersion!==route.version||!route.version))return null;
    return {at:rec.at,seconds:rec.seconds};
  }
  function timeline(fc,dependency,route){
    if(!available(fc,dependency,route))throw Error('Record this run in Field camera → Watch after checking an independent field mark.');
    const chunks=fc.recording.samples;
    if(!Array.isArray(chunks))throw Error('No recorded camera poses are available.');
    const rows=chunks.flat();
    if(rows.length<2||rows.some((r,i)=>!Array.isArray(r)||r.length!==4||!r.every(finite)||i>0&&r[0]<=rows[i-1][0]))
      throw Error('The recording does not contain an ordered camera trace.');
    return rows.map(([t,x,y,heading])=>({t,x,y,heading}));
  }
  function bracket(trace,t){
    if(!finite(t)||t<trace[0].t||t>trace.at(-1).t)throw Error('Choose an elapsed time covered by the recording.');
    const index=trace.findIndex(p=>p.t>=t);
    if(trace[index].t===t)return [index,index];
    return [index-1,index];
  }
  function safePair(a,b){
    if(b.t-a.t>.6||Math.abs(wrap(b.heading-a.heading))>=90)
      throw Error('The camera lost the tag or turned too far between frames. Choose a continuous part of the recording.');
  }
  function interpolate(trace,t,[lo,hi]){
    const a=trace[lo],b=trace[hi];
    if(lo===hi)return {x:a.x,y:a.y,heading:wrap(a.heading)};
    safePair(a,b);
    const fraction=(t-a.t)/(b.t-a.t);
    return {x:a.x+(b.x-a.x)*fraction,y:a.y+(b.y-a.y)*fraction,heading:wrap(a.heading+wrap(b.heading-a.heading)*fraction)};
  }
  function settled(trace,t,actual){
    const near=trace.filter(p=>Math.abs(t-p.t)<=.4);
    if(near.length<2||near.at(-1).t-near[0].t<.19||near.some(p=>!close(p,actual,.75,3)))
      throw Error('Choose a time when the robot is visibly still and the camera is tracking the tag.');
  }
  function endpoint(fc,dependency,route,t){
    const trace=timeline(fc,dependency,route),actual=interpolate(trace,t,bracket(trace,t));
    settled(trace,t,actual);
    return {actual,reference:{...status(fc,dependency),synchronized:true}};
  }
  function travel(fc,dependency,from,to){
    if(!(to>from))throw Error('The end time must come after the start time.');
    const trace=timeline(fc,dependency),startBracket=bracket(trace,from),endBracket=bracket(trace,to);
    const start=interpolate(trace,from,startBracket),end=interpolate(trace,to,endBracket);
    for(let i=startBracket[0];i<endBracket[1];i++)safePair(trace[i],trace[i+1]);
    settled(trace,from,start);settled(trace,to,end);
    const between=[start,...trace.filter(p=>p.t>from&&p.t<to),end];
    const turnDegrees=between.slice(1).reduce((angle,p,i)=>angle+wrap(p.heading-between[i].heading),0);
    const dx=end.x-start.x,dy=end.y-start.y,c=Math.cos(start.heading*radians),s=Math.sin(start.heading*radians);
    return {from,to,start,end,forwardIn:dx*c+dy*s,leftIn:-dx*s+dy*c,turnDegrees};
  }
  return {aligned,register,registered,status,beginRecording,available,endpoint,travel};
});
