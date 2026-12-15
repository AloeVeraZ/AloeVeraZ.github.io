(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DeckFieldCameraLine=api;})(globalThis,()=>{
  'use strict';
  const finite=Number.isFinite,rad=Math.PI/180;
  const LIMITS=Object.freeze({home:24,wall:3,heading:12,side:5,fresh:.4,power:.35,seconds:.5,pulses:3,repeats:3,run:55,settle:.9,turnDrift:3});
  const motions={forward:[0,1,0],reverse:[180,-1,0],left:[90,0,1],right:[-90,0,-1]};
  const inverse={forward:'reverse',reverse:'forward',left:'right',right:'left'};
  const wrap=d=>((d%360)+540)%360-180;
  const point=p=>p&&[p.x,p.y].every(finite);
  const pose=p=>point(p)&&finite(p.heading);
  const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y});
  const add=(a,b)=>({x:a.x+b.x,y:a.y+b.y});
  const scale=(a,k)=>({x:a.x*k,y:a.y*k});
  const dot=(a,b)=>a.x*b.x+a.y*b.y;
  const length=a=>Math.hypot(a.x,a.y);
  const left=a=>({x:-a.y,y:a.x});
  const middle=(a,b)=>scale(add(a,b),.5);
  const smooth=(a,b,k)=>add(a,scale(sub(b,a),k));
  const fail=text=>{throw Error(text);};
  const sourceOk=s=>['control-hub','simulation','recording','replay'].includes(s);
  function stripe(raw){
    if(!point(raw?.a)||!point(raw?.b))return fail('Mark both endpoints of the same stripe.');
    const d=sub(raw.b,raw.a),span=length(d);
    if(span<1)return fail('Mark stripe endpoints at least one inch apart.');
    if(raw.width!=null&&(!finite(raw.width)||raw.width<=0||raw.width>span))return fail('Check the tape width and the stripe endpoints.');
    return {a:{...raw.a},b:{...raw.b},axis:scale(d,1/span),center:middle(raw.a,raw.b),span,width:raw.width??null};
  }

  function lane({start,end,stripes,datum={kind:'center'},footprint={front:9,rear:9,half:9},chassis=footprint,bounds={width:144,height:144},
    positionTolerance=1,crossTolerance=2,uncertainty=.5}={}){
    if(![footprint.front,footprint.rear,footprint.half].every(n=>finite(n)&&n>0))return fail('Enter the physical chassis footprint before driving.');
    const edges={front:[chassis.front,0],rear:[-chassis.rear,0],left:[0,chassis.half],right:[0,-chassis.half]};
    const boundsOf={minX:bounds.minX??0,maxX:bounds.maxX??bounds.width,minY:bounds.minY??0,maxY:bounds.maxY??bounds.height};
    if(!Object.values(boundsOf).every(finite)||boundsOf.maxX<=boundsOf.minX||boundsOf.maxY<=boundsOf.minY)return fail('The field bounds are invalid.');
    const local=datum.kind==='edge'?edges[datum.edge]:['roof','offset'].includes(datum.kind)?[datum.forward,datum.left]:[0,0];
    if(!local?.every(finite))return fail('Enter the measured offset or choose the chassis edge to track.');
    if(![positionTolerance,crossTolerance].every(n=>finite(n)&&n>0)||!finite(uncertainty)||uncertainty<0)return fail('Enter valid line tolerances.');
    if(stripes!=null&&(!Array.isArray(stripes)||stripes.length<1||stripes.length>2))return fail('Mark one stripe to check alignment, or both stripes to score travel.');
    const lines=(stripes||[]).map(stripe),alignment=lines.length===1;
    if(alignment){start=lines[0].a;end=lines[0].b;}
    else if(lines.length===2){start=lines[0].center;end=lines[1].center;}
    if(!point(start)||!point(end))return fail('Mark the start and finish on the field.');
    const d=sub(end,start),distance=length(d);
    if(distance<1)return fail('The start and finish need to be at least one inch apart.');
    if([start,end,...lines.flatMap(line=>[line.a,line.b])].some(p=>p.x<boundsOf.minX||p.x>boundsOf.maxX||p.y<boundsOf.minY||p.y>boundsOf.maxY))
      return fail('Put the entire marked lane inside the surveyed field.');
    const unit=scale(d,1/distance),normal=left(unit);
    const targets=alignment?[]:[0,1].map((i)=>{
      const line=lines[i];
      if(!line)return {center:i?end:start,normal:unit,axis:normal,span:null,width:null,obliquity:1};
      let n=left(line.axis);
      if(dot(n,unit)<0)n=scale(n,-1);
      const obliquity=dot(n,unit);
      if(obliquity<Math.cos(20*rad))return fail('Mark two stripes that cross the lane at nearly a right angle.');
      return {...line,normal:n,obliquity};
    });
    if(lines.length===2&&Math.abs(dot(lines[0].axis,lines[1].axis))<Math.cos(15*rad))
      return fail('Choose nearly parallel start and finish stripes.');
    return {start:{...start},end:{...end},distance,unit,normal,targets,alignment,alignmentWidth:alignment?lines[0].width:null,
      kind:alignment?'stripe-alignment':lines.length?'stripes':'virtual',footprint:{...footprint},bounds:boundsOf,
      datum:{...datum,forward:local[0],left:local[1]},positionTolerance,crossTolerance,uncertainty};
  }

  function fromPixels({camera,start,end,stripes,mirroredPixels=false,solver,...opts}){
    const S=solver||globalThis.DeckFieldSolve||require('./field-camera-solve.js');
    const floor=p=>{
      if(!Array.isArray(p)||p.length!==2||!p.every(finite)||!camera||p[0]<0||p[0]>=camera.width||p[1]<0||p[1]>=camera.height)
        return fail('Mark within the calibrated camera image.');
      const uv=mirroredPixels?[camera.width-1-p[0],p[1]]:p;
      const xy=S.onPlane(camera,uv,0);
      if(!xy||!xy.every(finite))return fail('That mark does not project onto the floor.');
      return {x:xy[0],y:xy[1]};
    };
    const lines=stripes?.map(s=>{
      const a=floor(s.a),b=floor(s.b),l=stripe({a,b});
      if(!s.edges)return {a,b,width:s.width};
      if(s.edges.length!==2)return fail('Mark both opposing edges of the tape.');
      const [i,j]=s.edges.map(floor),n=left(l.axis),u=dot(sub(i,l.center),n),v=dot(sub(j,l.center),n);
      if(u*v>=0)return fail('The two width marks must be on opposite edges of the stripe.');
      return {a,b,width:Math.abs(u-v)};
    });
    return lane({...opts,start:start&&floor(start),end:end&&floor(end),stripes:lines});
  }

  // At the view's current resolution, look for a narrow contrasting band near the user's two clicks.
  // A suggestion always requires confirmation on the actual camera image.
  function suggestStripe({image,a,b,search=12}){
    if(!image||!Array.isArray(a)||!Array.isArray(b)||!a.every(finite)||!b.every(finite))return null;
    const {width,height,data}=image,dx=b[0]-a[0],dy=b[1]-a[1],distance=Math.hypot(dx,dy);
    if(!Number.isInteger(width)||!Number.isInteger(height)||data?.length!==width*height*4||distance<20||!finite(search))return null;
    search=Math.max(4,Math.min(24,Math.floor(search)));
    const n=[-dy/distance,dx/distance],rows=Array.from({length:9},(_,i)=>{
      const t=.1+i*.1;
      return Array.from({length:2*search+1},(_,j)=>{
        const x=Math.round(a[0]+t*dx+(j-search)*n[0]),y=Math.round(a[1]+t*dy+(j-search)*n[1]),k=(y*width+x)*4;
        return x>=0&&x<width&&y>=0&&y<height&&data[k+3]===255?(54*data[k]+183*data[k+1]+19*data[k+2])/256:NaN;
      });
    });
    const candidates=[];
    for(let i=2;i<2*search-2;i++)for(let j=i+1;j<=Math.min(i+6,2*search-2);j++){
      const votes=rows.map(r=>{
        const interior=r.slice(i,j+1),lo=Math.min(...interior),hi=Math.max(...interior);
        const a=(r[i-2]+r[i-1])/2,b=(r[j+1]+r[j+2])/2;
        if(![lo,hi,a,b].every(finite)||a>245&&b>245&&lo>230)return 0;
        return lo>Math.max(a,b)+24?lo-Math.max(a,b):hi<Math.min(a,b)-24?hi-Math.min(a,b):0;
      });
      const good=votes.filter(v=>v>0);
      if(good.length>=8)candidates.push({i,j,confidence:good.reduce((sum,x)=>sum+x,0)/9});
    }
    candidates.sort((a,b)=>b.confidence-a.confidence);
    const best=candidates[0];
    if(!best||candidates.some(o=>Math.abs(o.i+o.j-best.i-best.j)>4&&o.confidence>=best.confidence*.85))return null;
    const shift=(best.i+best.j)/2-search,at=(p,j)=>[p[0]+n[0]*j,p[1]+n[1]*j],mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
    return {a:at(a,shift),b:at(b,shift),edges:[at(mid,best.i-search-.5),at(mid,best.j-search+.5)],confidence:best.confidence,requiresConfirmation:true};
  }

  function measure(l,p){
    if(!pose(p))return fail('The camera did not report a usable robot pose.');
    const h=p.heading*rad,forward={x:Math.cos(h),y:Math.sin(h)},side=left(forward);
    const at=(x,y)=>add(p,add(scale(forward,x),scale(side,y)));
    const datum=at(l.datum.forward,l.datum.left),delta=sub(datum,l.start),f=l.footprint,b=l.bounds;
    const corners=[at(f.front,f.half),at(f.front,-f.half),at(-f.rear,-f.half),at(-f.rear,f.half)];
    const clearance=Math.min(...corners.map(p=>Math.min(p.x-b.minX,b.maxX-p.x,p.y-b.minY,b.maxY-p.y)));
    return {datum,along:dot(delta,l.unit),cross:dot(delta,l.normal),clearance,corners,
      stripes:l.targets.map(line=>{
        const offset=sub(datum,line.center),signedDistance=dot(offset,line.normal);
        return {signedDistance,alongError:signedDistance/line.obliquity,
          onStripe:line.span===null||Math.abs(dot(offset,line.axis))<=line.span/2};
      })};
  }

  function preview(l,{motion='forward',power=.25,seconds=.4,pulses=1,repeats=1}={},p){
    if(l.alignment)return fail('Mark both start and end to run a powered trial.');
    if(l.distance>LIMITS.home)return fail('Keep the start and finish within 24 inches for a powered trial.');
    if(!Object.hasOwn(motions,motion)||!finite(power)||power<=0||power>LIMITS.power||!finite(seconds)||seconds<.02||seconds>LIMITS.seconds||
      !Number.isInteger(pulses)||pulses<1||pulses>LIMITS.pulses||!Number.isInteger(repeats)||repeats<1||repeats>LIMITS.repeats)
      return fail('Use at most 35% power, half a second per pulse, three pulses per leg and three repeats.');
    const heading=wrap(Math.atan2(l.unit.y,l.unit.x)/rad-motions[motion][0]);
    const offset=measure(l,{x:0,y:0,heading}).datum;
    const footprints=[l.start,l.end].map(datum=>measure(l,{...sub(datum,offset),heading}));
    if(footprints.some(s=>s.clearance<LIMITS.wall))return fail('Leave at least three inches of wall clearance around the whole chassis at both marks.');
    if(p&&(!pose(p)||Math.abs(wrap(p.heading-heading))>LIMITS.heading||Math.abs(measure(l,p).cross)>l.crossTolerance||
      Math.abs(measure(l,p).stripes[0].alongError)>2||measure(l,p).clearance<LIMITS.wall))
      return fail('Align the chosen chassis reference with the start stripe and face the direction shown.');
    return {motion,heading,power,seconds,pulses,repeats,distance:l.distance,footprints,wallMargin:LIMITS.wall,homeLimit:LIMITS.home};
  }

  // Both axes share the same surveyed home and heading for the entire check.
  function guidedLanes(options,p,length,trialOptions){
    if(!pose(p))return fail('Keep the roof tag and at least two registered corner tags in view.');
    const lanes=[];
    const datum=measure(lane({...options,start:{x:0,y:0},end:{x:1,y:0}}),p).datum;
    for(const directions of [['forward','reverse'],['left','right']]){
      let selected;
      for(const motion of directions){
        const h=(p.heading+motions[motion][0])*rad;
        const end={x:datum.x+length*Math.cos(h),y:datum.y+length*Math.sin(h)};
        const trial=trialOptions({distance:length,motion});
        try{
          const l=lane({...options,start:datum,end});
          l.motion=motion;
          const plan=preview(l,trial,p);
          if(plan.footprints.every(f=>f.clearance>=LIMITS.wall+3)){selected=l;break;}
        }catch{}
      }
      if(!selected)return fail('Move the robot toward the middle of the field. Leave room to drive and slide in both directions.');
      lanes.push(selected);
    }
    return lanes;
  }

  function traceOf(samples){
    if(!Array.isArray(samples)||samples.length<3||samples.length>10000||
      samples.some((p,i)=>!pose(p)||!finite(p.t)||p.seen===false||p.trusted===false||i>0&&
        (!(p.t>samples[i-1].t)||p.t-samples[i-1].t>.6||Math.abs(wrap(p.heading-samples[i-1].heading))>=90)))
      return fail('Use a continuous camera trace with fresh readings throughout the selected move.');
    return samples;
  }
  function section(samples,from,to){
    if(from==null&&to==null)return traceOf(samples);
    from=from??samples[0]?.t;to=to??samples.at(-1)?.t;
    if(!finite(from)||!finite(to)||!(to>from)||from<samples[0]?.t||to>samples.at(-1)?.t)
      return fail('Choose start and end times inside the recording.');
    const first=samples.findIndex(p=>p?.t>=from),last=samples.findIndex(p=>p?.t>=to);
    if(first<0||last<0)return fail('Choose start and end times inside the recording.');
    const trace=traceOf(samples.slice(first>0&&samples[first].t>from?first-1:first,last+1));
    const at=(t,index)=>{
      const a=trace[index],b=trace[index+1];
      if(t===a.t)return a;
      if(t===b?.t)return b;
      const k=(t-a.t)/(b.t-a.t);
      return {...smooth(a,b,k),t,heading:wrap(a.heading+k*wrap(b.heading-a.heading))};
    };
    return traceOf([at(from,0),...trace.filter(p=>p.t>from&&p.t<to),at(to,trace.length-2)]);
  }
  function settled(samples){
    const end=samples.at(-1),near=samples.filter(p=>end.t-p.t<=.45);
    return near.length>=3&&end.t-near[0].t>=.24&&near.every(p=>length(sub(p,end))<=.5&&Math.abs(wrap(p.heading-end.heading))<=3);
  }
  function assessment(error,tolerance,uncertainty){
    if(error-uncertainty>tolerance)return 'miss';
    if(error+uncertainty<=tolerance)return 'within-tolerance';
    return 'uncertain';
  }
  function score(l,samples,{source='recording',direction=1,from,to}={}){
    if(!sourceOk(source)||![-1,1].includes(direction))return fail('Select the camera source and drive direction.');
    if(!Array.isArray(samples))return fail('Choose a recorded camera trace.');
    const trace=section(samples,from,to);
    const p=trace.map(p=>({...measure(l,p),t:p.t,heading:p.heading,x:p.x,y:p.y}));
    const first=p[0],end=p.at(-1),isSettled=settled(trace),turn=wrap(end.heading-first.heading);
    const crossTrack=p.reduce((max,v)=>Math.abs(v.cross)>Math.abs(max)?v.cross:max,0);
    const result={source,direction,mode:l.kind,startedAt:first.t,endedAt:end.t,
      travel:end.along-first.along,crossTrack,finalCrossTrack:end.cross,heading:end.heading,headingChange:turn,
      finalDatum:end.datum,clearance:Math.min(...p.map(x=>x.clearance)),settled:isSettled};
    if(l.alignment)return {...result,outcome:assessment(Math.abs(crossTrack),l.alignmentWidth==null?l.crossTolerance:l.alignmentWidth/2,l.uncertainty)};
    const k=direction===1?1:0,error=s=>direction*s.stripes[k].alongError,target=l.targets[k];
    const signedFinalError=error(end),peakOvershoot=Math.max(0,...p.map(error));
    const position=assessment(Math.abs(signedFinalError),target.width==null?l.positionTolerance:target.width/2,l.uncertainty);
    const lateral=assessment(Math.abs(crossTrack),l.crossTolerance,l.uncertainty);
    let crossing=null;
    for(let i=1;i<p.length&&!crossing;i++){
      const a=p[i-1],b=p[i],ea=error(a),eb=error(b);
      if(ea>=0||eb<0)continue;
      const u=-ea/(eb-ea),datum=smooth(a.datum,b.datum,u);
      if(target.span===null||Math.abs(dot(sub(datum,target.center),target.axis))<=target.span/2)
        crossing={t:a.t+(b.t-a.t)*u,datum};
    }
    let settleTime=null;
    if(isSettled){
      const lastMoving=p.findLastIndex((v,i)=>i>0&&(length(sub(v,end))>.5||Math.abs(wrap(v.heading-end.heading))>3));
      settleTime=p[Math.min(lastMoving+1,p.length-1)].t-first.t;
    }
    const outcome=position==='miss'||lateral==='miss'||!end.stripes[k].onStripe?'miss'
      :!isSettled?'unsettled':position==='uncertain'||lateral==='uncertain'?'uncertain':'within-tolerance';
    return {...result,signedFinalError,peakOvershoot,finalShortfall:Math.max(0,-signedFinalError),crossing,settleTime,outcome,uncertainty:l.uncertainty};
  }

  function scoreTurn(samples,target,{source='recording',tolerance=5,uncertainty=0}={}){
    if(!sourceOk(source)||!finite(target)||!target||Math.abs(target)>150||!finite(tolerance)||tolerance<=0||!finite(uncertainty)||uncertainty<0)
      return fail('Enter a signed turn target and valid angular tolerances.');
    const trace=traceOf(samples),first=trace[0],last=trace.at(-1),direction=Math.sign(target);
    let heading=first.heading,final=0,peak=0;
    const angles=trace.map(p=>{final+=wrap(p.heading-heading);heading=p.heading;peak=Math.max(peak,direction*final);return final;});
    const isSettled=settled(trace),error=final-target;
    const drift=Math.max(...trace.map(p=>length(sub(p,first))));
    const moving=trace.findLastIndex((p,i)=>length(sub(p,last))>.5||Math.abs(angles[i]-final)>3);
    const angle=assessment(Math.abs(error),tolerance,uncertainty);
    return {source,direction,target,peak:peak*direction,final,error,overshoot:Math.max(0,peak-Math.abs(target)),
      undershoot:Math.max(0,-direction*error),drift,settled:isSettled,tolerance,uncertainty,
      startedAt:first.t,endedAt:last.t,seconds:last.t-first.t,settleTime:isSettled?trace[moving+1].t-first.t:null,
      outcome:angle==='miss'?'miss':!isSettled?'unsettled':angle};
  }

  function turnClearance(l,origin,home){
    const radius=Math.hypot(Math.max(l.footprint.front,l.footprint.rear),l.footprint.half);
    const {minX,maxX,minY,maxY}=l.bounds;
    const wallSpace=Math.min(origin.x-minX,maxX-origin.x,origin.y-minY,maxY-origin.y);
    return wallSpace>=radius+LIMITS.wall+LIMITS.turnDrift&&length(sub(origin,home))<=LIMITS.home-LIMITS.turnDrift;
  }
  const turnClearanceProblem='There is not enough clear space for the chassis to turn in place.';

  function simulateStandard({options={},pose:home={x:72,y:72,heading:0},length:inches=8,
    trialOptions=l=>({motion:l.motion,power:.25,seconds:.4,pulses:1,repeats:1}),turnDegrees=45}={}){
    if(turnDegrees!==null&&(!finite(turnDegrees)||turnDegrees<20||turnDegrees>90))return fail('Choose a simulated turn from 20° to 90°.');
    const source='simulation',plan=guidedLanes({...options,uncertainty:0},home,inches,trialOptions);
    const legs=[],turns=[],trace=[];
    function motion(from,to,seconds){
      const count=Math.max(6,Math.ceil(seconds/.1)),start=trace.at(-1)?.t??0;
      const samples=Array.from({length:count+1},(_,i)=>{
        const t=i/count,k=t*t*(3-2*t);
        return {...smooth(from,to,k),heading:wrap(from.heading+wrap(to.heading-from.heading)*k),t:start+t*seconds};
      });
      for(let i=1;i<=5;i++)samples.push({...samples[count],t:start+seconds+i*.1});
      trace.push(...(trace.length?samples.slice(1):samples));
      return samples;
    }
    const lanes=plan.map((l,i)=>{
      const {power,seconds,pulses,repeats}=preview(l,trialOptions(l),home),end={...add(home,scale(l.unit,l.distance)),heading:home.heading};
      const commanded={power,seconds,pulses};
      for(let repeat=1;repeat<=repeats;repeat++)for(const direction of [1,-1]){
        const samples=motion(direction===1?home:end,direction===1?end:home,seconds*pulses);
        legs.push({...score(l,samples,{source,direction}),repeat,motion:direction===1?l.motion:inverse[l.motion],commanded,lane:i});
      }
      return {target:{start:l.start,end:l.end,stripes:l.targets.map(({center,width})=>({center,width})),footprint:l.footprint},
        settings:{...commanded,repeats,motion:l.motion,bearing:Math.atan2(l.unit.y,l.unit.x)/rad,datum:l.datum}};
    });
    const turnsSkipped=turnDegrees!==null&&!turnClearance(plan[0],home,home)?turnClearanceProblem:null;
    if(turnDegrees!==null&&!turnsSkipped){
      const turned={...home,heading:wrap(home.heading+turnDegrees)};
      turns.push(scoreTurn(motion(home,turned,.8),turnDegrees,{source}),scoreTurn(motion(turned,home,.8),-turnDegrees,{source}));
    }
    const scores=[...legs,...turns];
    return {ok:true,source,synthetic:true,outcome:scores.some(s=>s.outcome==='miss')?'miss':
      scores.every(s=>s.outcome==='within-tolerance')?'within-tolerance':'uncertain',plan,lanes,legs,turns,trace,...(turnsSkipped?{turnsSkipped}:{})};
  }

  const realClock={now:()=>performance.now()/1000,wait:ms=>new Promise(resolve=>setTimeout(resolve,ms))};
  function hubDrive({debug,names,signs,imuName,imuKind='hub',yaw,clock=realClock}){
    const manifest=debug?.latest?.()?.manifest;
    const sensor=imuKind==='hub'?'imu':imuKind==='pinpoint'?'pinpoint':'';
    if(!debug?.running?.()||manifest?.chassisPulse!==true||!Array.isArray(names)||names.length!==4||
      new Set(names).size!==4||!names.every(n=>typeof n==='string'&&n&&!/[\t\r\n]/.test(n)&&manifest.motors?.includes(n))||
      !Array.isArray(signs)||signs.length!==4||!signs.every(s=>s===1||s===-1)||!sensor||
      !manifest.i2c?.some(s=>s?.n===imuName&&s.k===sensor)||typeof yaw!=='function')
      return fail('Connect Torque Debug and confirm all four drive motors and the heading sensor before starting.');
    const IC=globalThis.DeckImuDriveCal||require('./imu-drive-cal.js');
    const running=()=>debug.running()&&debug.latest()?.manifest===manifest;
    const ports=names.map(n=>manifest.motors.indexOf(n));
    const currents=v=>names.every(n=>finite(v?.[`m:${n}:amps`])&&v[`m:${n}:cut`]===0);
    let current=null;
    return {bounded:true,running,stop(){current?.stop();},
      async pulse({motion,power,seconds,away}){
        if(current||!running()||!Object.hasOwn(motions,motion)||away?.())return fail('The drive is busy or the robot connection changed.');
        const [,forward,side]=motions[motion],pattern=signs.map((s,i)=>s*(forward+side*([0,3].includes(i)?-1:1)));
        let checkedAt=-Infinity,lastTime=-Infinity,problem='',armed=false;
        const reads=ports.map(()=>({count:0,at:-Infinity}));
        const fresh=()=>clock.now()-checkedAt<=IC.LIMITS.capS&&reads.every(r=>clock.now()-r.at<=IC.LIMITS.capS);
        const values=()=>running()?debug.values():{};
        const link={running,values,send(line){
          if(!running())return false;
          if(line.startsWith('A\t')){
            const v=values();
            if(!fresh()||!currents(v)||names.some(n=>v[`m:${n}:power`]!==0)){
              problem='Current readings are stale, a drive motor is busy, or its current limit tripped.';
              return false;
            }
            armed=true;
          }
          return debug.send(line);
        }};
        const attempt=IC.createRun({boundedPulse:true,link,listen:fn=>debug.listen((frame,v)=>{
          if(finite(frame?.t)&&frame.t>lastTime&&currents(v)){
            checkedAt=clock.now();lastTime=frame.t;
            for(const [i,port] of ports.entries()){
              const count=frame.m?.[port]?.[5];
              if(Number.isSafeInteger(count)&&count>reads[i].count)reads[i]={count,at:checkedAt};
            }
          }
          else if(checkedAt>-Infinity&&(!currents(v)||frame?.t<lastTime)){problem='Live motor current was lost or a current limit tripped.';attempt.stop();}
          fn(frame,v);
        }),clock,names,imuName,imuKind,yaw,away:()=>{
          if(armed&&!fresh()&&!problem)problem='Live motor current readings stopped.';
          return !!problem||!!away?.();
        }});
        current=attempt;
        const off=debug.onEnd?.(()=>attempt.stop());
        try{const result=await attempt.sample(pattern,seconds,power);return problem?{ok:false,stopped:true,text:problem}:result;}
        finally{off?.();current=null;}
      }};
  }

  function hubTurns({project,ch,debug,camera,lanes,home,away=()=>false,clock=realClock,onProgress,angle=45,uncertainty=0}){
    const skip=reason=>({available:false,reason});
    const manifest=debug?.latest?.()?.manifest;
    if(manifest?.relativeTurn!==true||!debug.running())return skip('The Control Hub needs Torque Debug with relative turns.');
    const A=globalThis.DeckAutoCalibration||require('./auto-calibration.js');
    const L=globalThis.DeckLinks||require('./sim-links.js');
    const T=globalThis.DeckChassisTeleop||require('./sim-chassis-teleop.js');
    const I=globalThis.DeckImuDriveCal||require('./imu-drive-cal.js');
    const record=project?.calibration?.chassis?.byGeneral,profile=record?.turnProfile,heading=record?.evidence?.heading;
    const accepted=()=>record===project?.calibration?.chassis?.byGeneral&&record.hardware===A.dependency(project,'drive');
    if(record?.source!=='control-hub'||!accepted()||!profile||
       ![profile.top,profile.least,profile.slowFrom,profile.brake,profile.done].every(finite)||
       profile.top<.1||profile.top>1||profile.least<.02||profile.least>.3||profile.slowFrom<10||profile.slowFrom>180||
       profile.brake<0||profile.brake>.02||profile.done<.5||profile.done>10)
      return skip('Open Calibrate → Robot → Chassis tuning and accept a measured turn profile first.');
    const imu=ch?.imu,up=ch?.up,mount=ch?.mount,expected=L.setupUp(mount);
    const sensorIndex=manifest.i2c?.findIndex(d=>d.k==='imu'&&d.n===imu);
    if(ch?.imuKind!=='hub'||!(sensorIndex>=0)||heading?.name!==imu||heading?.axis!==up?.axis||
      !mount||expected.axis!==up?.axis||![-1,1].includes(up.sign)||/[\t\r\n]/.test(imu))
      return skip('Confirm the Control Hub IMU’s mounting and turn direction in Calibrate → Robot → Chassis tuning.');
    const wheels=['frontLeft','frontRight','backLeft','backRight'].map(k=>record.evidence?.wheels?.[k]);
    if(!wheels.every(w=>w?.name&&manifest.motors?.includes(w.name)&&!/[\t\r\n]/.test(w.name)&&[-1,1].includes(w.driveSign))||
      new Set(wheels.map(w=>w.name)).size!==4)return skip('Confirm all four drive motor directions before turning.');
    const l=lanes?.[0];
    if(!l||!pose(home)||!camera?.pose||!camera?.onPose||!camera?.ready||!finite(angle)||angle<20||angle>90||!finite(uncertainty)||uncertainty<0)
      return skip('Relative turns need a registered camera, a clear lane and an angle from 20° to 90°.');
    const runLink=()=>debug.running()&&debug.latest()?.manifest===manifest;
    const ports=wheels.map(w=>manifest.motors.indexOf(w.name));
    let started=false;
    return {available:true,angle,start(){
      if(started)throw Error('This turn check already ran.');
      started=true;
      const id=Math.floor(Math.random()*1e8),job=T.turnLineOf({job:'check',id,tolerance:profile.done,
        turn:{...profile,top:Math.min(.45,profile.top)},heading:{kind:'hub',name:imu},
        mount:mount.quaternion?{quaternion:mount.quaternion}:{logo:mount.hubLogo,usb:mount.hubUsb},scale:expected.sign*up.sign,
        motors:wheels.map((w,i)=>({name:w.name,power:w.driveSign*(i%2?1:-1)}))});
      const line=job.line?.replace(/^U\tcheck\t/,'U\tangles-auto\t')+'\t'+angle;
      const begun=clock.now(),readYaw=I.yawReader('hub',imu,up),trace=[],segments=[[],[]];
      let origin,last,frameT=-Infinity,frameAt=-Infinity,phase=-1,reply,imuReady=false,stopped='',armed=false,ended=false,stopSent;
      const reads=wheels.map(()=>({count:0,at:-Infinity}));
      const stopOutputs=()=>{
        if(armed&&!stopSent&&runLink())stopSent=Promise.resolve().then(()=>runLink()?debug.send('X'):false).catch(()=>false);
      };
      const stop=reason=>{
        if(ended)return;
        stopped||=reason;
        stopOutputs();
      };
      const cancel=()=>stop('Stopped by the operator.');
      const fresh=()=>clock.now()-frameAt<=I.LIMITS.capS&&reads.every(r=>clock.now()-r.at<=I.LIMITS.capS);
      const check=()=>{
        const now=clock.now();
        if(stopped)throw Error(stopped);
        if(away()||!runLink()||!accepted())throw Error('Stopped because tracking, connection or calibration changed.');
        if(camera.ready()!==true||!last||now-last.t>LIMITS.fresh||now-last.t<-.1)throw Error('Stopped because the camera lost a trusted robot pose.');
        if(armed&&!fresh())throw Error('Stopped because live drive motor current readings paused.');
        if(now-begun>16)throw Error('Stopped because the relative turn timed out.');
      };
      const observe=p=>{
        if(stopped||ended)return;
        if(!pose(p)||!finite(p.t)||p.seen===false||p.trusted===false)return stop('Stopped because the camera lost a trusted robot pose.');
        if(last&&(p.t<last.t||p.t-last.t>LIMITS.fresh||Math.abs(wrap(p.heading-last.heading))>=90))
          return stop('Stopped because the camera pose jumped or its readings paused.');
        if(last?.t===p.t)return;
        if(length(sub(p,home))>LIMITS.home||length(sub(p,origin))>LIMITS.turnDrift||measure(l,p).clearance<LIMITS.wall)
          return stop('Stopped outside the turn’s translation or wall limits.');
        if(phase>=0){
          const start=segments[phase][0],turned=start?wrap(p.heading-start.heading):0;
          if(Math.abs(turned)>150||turned*(phase===0?1:-1)<-20)return stop('Stopped because the robot turned too far or the wrong way.');
        }
        last={t:p.t,x:p.x,y:p.y,heading:p.heading};trace.push(last);
        if(phase>=0)segments[phase].push(last);
      };
      const frame=(f,v)=>{
        if(stopped||ended)return;
        if(!runLink()||!finite(f?.t)||f.t<frameT)return stop('Stopped because Torque Debug telemetry restarted.');
        if(f.t===frameT)return;
        frameT=f.t;frameAt=clock.now();
        for(const [i,port] of ports.entries()){
          const name=wheels[i].name,count=f.m?.[port]?.[5];
          if(v?.[`m:${name}:cut`]!==0||!finite(v[`m:${name}:amps`])||!armed&&v[`m:${name}:power`]!==0)
            return stop('Stopped because a drive motor is busy, lost current telemetry or tripped its current limit.');
          if(Number.isSafeInteger(count)&&count>reads[i].count)reads[i]={count,at:frameAt};
        }
        if([0,-1].includes(f.on?.[sensorIndex]))return stop('Stopped because the Control Hub IMU stopped responding.');
        const age=v?.[`i:${imu}:age`];
        if(!armed)imuReady=finite(age)&&age<=I.LIMITS.capS*1000&&finite(readYaw(v,f.t/1000));
        const tt=f.tt;
        if(!armed||tt?.id!==id)return;
        if(!finite(tt.h))return stop('Stopped because Torque Debug lost the turn’s heading.');
        if(tt.fin){reply=tt;return;}
        const at=tt.state==='Turning left'?0:tt.state==='Turning right'?1:-1;
        if(at>phase){phase=at;if(last)segments[phase].push(last);onProgress?.({direction:phase===0?1:-1,target:phase===0?angle:-angle,stage:'turning'});}
      };
      const done=(async()=>{
        let offPose,offDebug,offEnd;
        try{
          if(job.error)throw Error(job.error);
          origin=camera.pose();
          if(!pose(origin))throw Error('Wait for a fresh registered robot pose before turning.');
          if(!turnClearance(l,origin,home))throw Error(turnClearanceProblem);
          observe(origin);check();
          offPose=camera.onPose(observe);offDebug=debug.listen(frame);offEnd=debug.onEnd?.(()=>stop('Stopped because Torque Debug disconnected.'));
          while(!fresh()||!imuReady){check();if(clock.now()-begun>.8)throw Error('Wait for fresh motor current and Control Hub IMU readings.');await clock.wait(20);}
          check();armed=true;
          let command;
          Promise.resolve(debug.send(line)).then(ok=>{command=ok!==false;},()=>{command=false;});
          const sent=clock.now();
          while(!reply){
            check();
            if(command===false||phase<0&&clock.now()-sent>1.5)throw Error('Torque Debug did not start the relative turn.');
            await clock.wait(20);
          }
          check();
          if(!reply.result)throw Error((reply.state||'Torque Debug did not finish the relative turn.').replace(/^problem: /,''));
          const raw=JSON.parse(reply.result),onboard=raw.turns;
          if(!Array.isArray(onboard)||onboard.length!==2||!onboard.every((t,i)=>t?.target===(i===0?angle:-angle)&&
            [t.peak,t.final,t.seconds].every(finite)&&typeof t.settled==='boolean'))throw Error('Torque Debug did not return both relative turns.');
          const settleBy=clock.now()+.35;
          while(clock.now()<settleBy){check();await clock.wait(20);}
          check();
          const turns=segments.map((samples,i)=>{
            const measured=scoreTurn(samples,onboard[i].target,{source:'control-hub',tolerance:profile.done,uncertainty});
            return {...measured,outcome:measured.outcome==='unsettled'?'uncertain':measured.outcome,onboard:onboard[i]};
          });
          return {ok:true,source:'control-hub',turns,trace};
        }catch(e){stop(e.message);return {ok:false,stopped:true,reason:stopped,source:'control-hub',turns:[],trace};}
        finally{
          offPose?.();offDebug?.();offEnd?.();
          stopOutputs();
          if(stopSent){
            let timer;
            try{
              const sent=await Promise.race([stopSent,new Promise(resolve=>{timer=setTimeout(()=>resolve(false),300);})]);
              if(stopped&&sent===false&&runLink()&&debug.stop)await debug.stop();
            }catch{/* A disconnected hub stops through Torque Debug’s watchdog. */}
            finally{clearTimeout(timer);}
          }
          ended=true;
        }
      })();
      return {cancel,done};
    }};
  }

  function run({lane:l,camera,drive,source,motion,power,seconds,pulses,repeats,away=()=>false,onProgress,clock=realClock}){
    if(!['control-hub','simulation'].includes(source))return fail('A recording can be scored but cannot start a drive trial.');
    if(!camera?.pose||!camera?.onPose||!drive?.pulse||!drive?.stop||!drive?.running?.()||
      source==='control-hub'&&(drive.bounded!==true||camera.ready?.()!==true))
      return fail('Connect the real field camera and the bounded drive on this robot before starting.');
    const settings=preview(l,{motion,power,seconds,pulses,repeats},camera.pose());
    const begun=clock.now(),limits=LIMITS;
    let home=null,last=null,leg=null,currentLeg=null,stopped='',finished=false,powering=false,off=()=>{};
    const legs=[];
    const stop=reason=>{
      if(finished||stopped)return;
      stopped=reason;
      try{drive.stop();}catch{}
    };
    const cancel=()=>stop('Stopped by the operator.');
    const condition=()=>{
      if(stopped)return stopped;
      if(away()||!drive.running())return 'Stopped because the robot or calibration page changed.';
      if(camera.ready?.()===false||!last||clock.now()-last.t>limits.fresh||clock.now()-last.t<-.1)
        return 'Stopped because the field camera lost its registered robot pose.';
      if(clock.now()-begun>limits.run)return 'Stopped because the trial took too long.';
      return '';
    };
    const check=()=>{const why=condition();if(why){stop(why);return fail(why);}};
    function observe(p){
      if(stopped||finished)return;
      if(!pose(p)||!finite(p.t)||p.seen===false||p.trusted===false){stop('Stopped because the field camera lost a trusted robot pose.');return;}
      if(last&&p.t<=last.t)return;
      if(last&&p.t-last.t>limits.fresh){stop('Stopped because the camera readings paused.');return;}
      const previous=last;
      last={t:p.t,x:p.x,y:p.y,heading:p.heading};
      leg?.push(last);
      const m=measure(l,last);
      const radius=home?length(sub(last,home)):0;
      const outward=home&&previous?(radius-length(sub(previous,home)))/(last.t-previous.t):0;
      if(m.clearance<limits.wall||radius>limits.home||powering&&radius>limits.home-6&&radius+Math.max(0,outward)*.2>limits.home||
        m.along<-(limits.side+1)||m.along>l.distance+limits.side+1||
        Math.abs(m.cross)>limits.side||Math.abs(wrap(last.heading-settings.heading))>limits.heading){
        stop('Stopped outside the lane bounds or heading limit.');return;
      }
    }
    function safeToPower(){
      check();
      // Leave stopping room before arming another pulse, even if the current pose is still inside the lane.
      if(measure(l,last).clearance<limits.wall+3||length(sub(last,home))>limits.home-3)
        return fail('Stopped because there is no room for another powered pulse.');
    }
    async function watchPulse(which){
      safeToPower();
      let result,error,over=false;
      const requestedAt=clock.now(),deadline=requestedAt+settings.seconds+3;
      powering=true;
      try{
        Promise.resolve(drive.pulse({motion:which,power:settings.power,seconds:settings.seconds,away:()=>!!condition()}))
          .then(v=>{result=v;over=true;},e=>{error=e;over=true;});
        while(!over){
          check();
          if(clock.now()>deadline)return fail('Stopped because the bounded pulse did not finish.');
          await clock.wait(20);
        }
        check();
        if(error)throw error;
        if(result!==true&&result?.ok!==true)return fail(result?.text||'Stopped because the bounded pulse did not complete.');
        return {requestedAt,reportedAt:clock.now(),...(finite(result?.ran)?{poweredSeconds:result.ran}:{}),...(finite(result?.dYaw)?{imuChangeDeg:result.dYaw}:{})};
      }finally{powering=false;}
    }
    const done=Promise.resolve().then(async()=>{
      try{
        observe(camera.pose());
        check();
        home=last;
        off=camera.onPose(observe);
        for(let r=0;r<settings.repeats;r++)for(const direction of [1,-1]){
          check();
          const which=direction===1?settings.motion:inverse[settings.motion],started=clock.now();
          leg=[last];
          const commanded={power:settings.power,seconds:settings.seconds,pulses:settings.pulses};
          const pulseEvidence=[];
          currentLeg={repeat:r+1,direction,motion:which,commanded,pulseEvidence,trace:leg};
          onProgress?.({repeat:r+1,direction,motion:which,stage:'driving'});
          for(let i=0;i<settings.pulses;i++)pulseEvidence.push(await watchPulse(which));
          onProgress?.({repeat:r+1,direction,motion:which,stage:'settling'});
          const until=clock.now()+limits.settle;
          while(clock.now()<until&&(!settled(leg)||last.t<started+settings.seconds+.25)){
            check();await clock.wait(20);}
          check();
          const evidence=score(l,leg,{source,direction});
          legs.push({...currentLeg,evidence});
          leg=null;currentLeg=null;
          if(!evidence.settled)return fail('Stopped because the robot did not settle before the next leg.');
        }
        return {ok:true,source,legs};
      }catch(error){
        stop(error.message||String(error));
        return {ok:false,stopped:true,reason:stopped,source,legs,
          ...(currentLeg?{aborted:{...currentLeg,evidence:{outcome:'invalid',reason:stopped}}}:{})};
      }finally{
        off?.();
        if(!stopped)try{drive.stop();}catch{}
        finished=true;
      }
    });
    return {cancel,done};
  }

  return {LIMITS,lane,guidedLanes,fromPixels,suggestStripe,measure,preview,score,scoreTurn,simulateStandard,hubDrive,hubTurns,run};
});
