(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.DeckFieldTrack=value;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Calibrate → Field camera: what the tracked robot did. Samples are {t (s), x, y (in), heading (deg)} in the
  // field frame Simulate uses (inches, bottom-left origin, +X right, +Y up, heading CCW from +X), as found by
  // ui/field-camera-solve.js at 10–60 Hz, with jitter and the odd dropped frame.
  //
  // smooth: local quadratic fits → position, velocity, acceleration, heading, turn rate, robot-frame speeds.
  // straightRun / turnRun: the chassis numbers Pedro Pathing's velocity and zero-power-acceleration tuners
  //   measure (top speed, acceleration, coasting) plus turn rate and an IMU check, measured from the camera.
  // routeCompare: an autonomous run against the route Simulate planned, phase by phase, with plain findings.
  //
  // No DOM and no dependencies: pure math.
  const D2R=Math.PI/180,R2D=180/Math.PI,finite=Number.isFinite;
  const r1=x=>Math.round(x*10)/10,r0=x=>Math.round(x);
  const wrap=d=>((d%360)+540)%360-180;
  const pct=(a,q)=>{if(!a.length)return 0;const b=[...a].sort((x,y)=>x-y);return b[Math.min(b.length-1,Math.floor(q*(b.length-1)))];};
  // Cruising rate: the median of the samples near the top, which camera noise does not inflate.
  const cruise=a=>{const top=pct(a,.95),near=a.filter(x=>x>=.85*top);return near.length?pct(near,.5):top;};

  function clean(samples){
    const s=(samples||[]).filter(p=>p&&finite(p.t)&&finite(p.x)&&finite(p.y)).map(p=>({t:p.t,x:p.x,y:p.y,heading:finite(p.heading)?p.heading:null})).sort((a,b)=>a.t-b.t);
    let last=null,off=0;
    s.forEach(p=>{if(p.heading===null){p.heading=last??0;return;}if(last!==null){const raw=p.heading+off;off+=360*Math.round((last-raw)/360);}p.heading+=off;last=p.heading;});
    return s;
  }
  // Weighted least squares of y ≈ c0 + c1·d + c2·d² (d = t − t0).
  function quad(ts,ys,ws,t0,degree=2){
    const n=degree+1,A=[...Array(n)].map(()=>Array(n).fill(0)),b=Array(n).fill(0);
    ts.forEach((t,i)=>{const d=t-t0,p=[1,d,d*d].slice(0,n),w=ws[i];for(let a=0;a<n;a++){b[a]+=w*p[a]*ys[i];for(let c=0;c<n;c++)A[a][c]+=w*p[a]*p[c];}});
    return solve(A,b)||[ys.reduce((s,y)=>s+y,0)/ys.length,0,0];
  }
  function solve(A,b){
    const n=A.length,M=A.map((r,i)=>[...r,b[i]]);
    for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;if(Math.abs(M[p][c])<1e-14)return null;[M[c],M[p]]=[M[p],M[c]];
      for(let r=0;r<n;r++){if(r===c)continue;const k=M[r][c]/M[c][c];for(let j=c;j<=n;j++)M[r][j]-=k*M[c][j];}}
    return M.map((r,i)=>r[n]/r[i]);
  }
  // Least-squares line y = a + b·t over points; {a,b} or null.
  function line(ts,ys){
    const n=ts.length;if(n<2)return null;
    const mt=ts.reduce((s,x)=>s+x,0)/n,my=ys.reduce((s,x)=>s+x,0)/n;let sxx=0,sxy=0;
    ts.forEach((t,i)=>{sxx+=(t-mt)**2;sxy+=(t-mt)*(ys[i]-my);});
    if(sxx<1e-12)return null;const b=sxy/sxx;return {a:my-b*mt,b};
  }

  function smooth(samples,{window=.2}={}){
    const s=clean(samples),n=s.length;
    if(!n)return [];
    return s.map((p,i)=>{
      let half=window/2,lo=i,hi=i;
      for(;;){lo=i;hi=i;while(lo>0&&p.t-s[lo-1].t<=half)lo--;while(hi<n-1&&s[hi+1].t-p.t<=half)hi++;if(hi-lo+1>=5||hi-lo+1>=n)break;half*=1.5;}
      const pts=s.slice(lo,hi+1),ts=pts.map(q=>q.t),span=Math.max(half,...ts.map(t=>Math.abs(t-p.t)))*1.05;
      const ws=ts.map(t=>{const u=Math.abs(t-p.t)/span;return (1-u*u*u)**3;});
      const deg=pts.length>=4?2:1;
      const cx=quad(ts,pts.map(q=>q.x),ws,p.t,deg),cy=quad(ts,pts.map(q=>q.y),ws,p.t,deg),ch=quad(ts,pts.map(q=>q.heading),ws,p.t,deg);
      const h=ch[0],vx=cx[1]||0,vy=cy[1]||0,c=Math.cos(h*D2R),sn=Math.sin(h*D2R);
      return {t:p.t,x:cx[0],y:cy[0],heading:h,vx,vy,speed:Math.hypot(vx,vy),ax:2*(cx[2]||0),ay:2*(cy[2]||0),
        turnRate:ch[1]||0,turnAccel:2*(ch[2]||0),forward:vx*c+vy*sn,left:-vx*sn+vy*c,raw:{x:p.x,y:p.y,heading:p.heading}};
    });
  }

  // Interpolate a smoothed series' key at time t.
  function at(series,key,t){
    if(!series.length)return NaN;
    if(t<=series[0].t)return series[0][key];if(t>=series.at(-1).t)return series.at(-1)[key];
    let lo=0,hi=series.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(series[m].t<=t)lo=m;else hi=m;}
    const a=series[lo],b=series[hi],u=(t-a.t)/(b.t-a.t||1);return a[key]+(b[key]-a[key])*u;
  }
  // First time after `from` that value(i) crosses level going up, linearly interpolated.
  function crossing(series,value,level,from=-Infinity,to=Infinity){
    for(let i=1;i<series.length;i++){
      if(series[i].t<=from||series[i-1].t>to)continue;
      const a=value(i-1),b=value(i);
      if(a<level&&b>=level)return series[i-1].t+(series[i].t-series[i-1].t)*(level-a)/(b-a||1);
    }
    return null;
  }

  // Last time before `before` that value(i) crosses level going up (so noise long before the rise is ignored).
  function lastCrossing(series,value,level,before){
    let out=null;
    for(let i=1;i<series.length&&series[i-1].t<before;i++){const a=value(i-1),b=value(i);if(a<level&&b>=level)out=series[i-1].t+(series[i].t-series[i-1].t)*(level-a)/(b-a||1);}
    return out;
  }
  // Speed-up and coasting of one quantity q(t) (inches along the travel, or degrees turned), with its
  // smoothed rate v(i), both already signed so that the commanded motion is positive.
  function profile(series,q,v,cutAt){
    const problems=[],n=series.length;
    const before=series.map((p,i)=>i).filter(i=>series[i].t<=cutAt);
    const vmax=Math.max(...before.map(v));
    if(!before.length||!(vmax>0))return {top:0,problems:['The robot did not move while it had power.']};
    // Top: the steady stretch before the cut (smoothed rate within 10 % of its cruising value, less its
    // first 0.1 s where it may still be rising), then the slope of a line through the raw track there.
    const top0=cruise(before.map(v));
    let end=before.at(-1);while(end>0&&v(end)<.9*top0)end--;
    let start=end;while(start>0&&v(start-1)>=.9*top0)start--;
    const reachedCut=end>=before.at(-1)-2;
    let stretch=[];for(let i=start;i<=end;i++)stretch.push(i);
    if(series[end].t-series[start].t>.3)stretch=stretch.filter(i=>series[i].t>=series[start].t+.1);
    let top=top0,L=null;
    if(stretch.length>=4&&series[stretch.at(-1)].t-series[stretch[0]].t>=.1){L=line(stretch.map(i=>series[i].t),stretch.map(q));if(L&&L.b>0)top=L.b;else L=null;}
    if(!L||!reachedCut||series[end].t-series[start].t<.2)problems.push('reach');
    // Speed-up: the 10 % and 90 % crossings of the smoothed rate give a first guess; a straight-line rise
    // fitted to the raw track then refines it, since smoothing rounds the corner where it reaches top speed.
    const t90=crossing(series,v,.9*top,-Infinity,cutAt),t10=t90===null?null:lastCrossing(series,v,.1*top,t90);
    let accel=t10!==null&&t90!==null&&t90>t10?.8*top/(t90-t10):null,t0=accel?t10-.1*top/accel:null,timeTo90=t0!==null?t90-t0:null;
    // Two shapes of rise are fitted and the closer one kept: a straight line (constant acceleration, then
    // steady) and a first-order rise v = V(1 − e^(−t/τ)), which is how a motor at constant power speeds up.
    // Acceleration is then the mean from 10 % to 90 % of top speed and timeTo90 runs from the start of motion.
    if(accel){
      const lin=rampFit(series,q,t0,top/accel,series[end].t,L?top:null,'line'),exp=rampFit(series,q,t0,top/accel/2.2,series[end].t,null,'exp');
      if(exp&&(!lin||exp.cost<lin.cost)){accel=.8*exp.top/(exp.tau*Math.log(9));timeTo90=exp.tau*Math.log(10);}
      else if(lin){accel=lin.top/lin.tau;timeTo90=.9*lin.tau;}
    }
    // Coasting: speed and place at the cut from the steady line when it runs up to the cut (else a
    // one-sided line over the last 0.3 s), then the distance to where it came to rest.
    let vCut,qCut;
    if(L&&reachedCut){vCut=L.b;qCut=L.a+L.b*cutAt;}
    else{const pre=before.filter(i=>series[i].t>=cutAt-.3),Lc=pre.length>=3?line(pre.map(i=>series[i].t),pre.map(q)):null;vCut=Lc?Lc.b:v(before.at(-1));qCut=Lc?Lc.a+Lc.b*cutAt:q(before.at(-1));}
    let stop=null;for(let i=before.at(-1)+1;i<n;i++)if(series[i].t>cutAt+.05&&v(i)<Math.max(1,.03*top)){stop=i;break;}
    let coast=null;
    if(stop===null)problems.push('stop');
    else{const rest=[];for(let i=stop;i<n&&series[i].t<=series[stop].t+.3;i++)rest.push(q(i));coast=rest.reduce((s,x)=>s+x,0)/rest.length-qCut;}
    const decel=coast>0&&vCut>0?-(vCut*vCut)/(2*coast):null;
    return {top,accel,t10,t90,timeTo90,vCut,coast,decel,stop:stop===null?null:series[stop].t,problems};
  }
  // Fit q(t) = q0 + top·g(t − t0) to the raw track from a little before the rise to the end of the steady
  // stretch; g is a straight-line rise over τ then constant speed ('line'), or a first-order rise with time
  // constant τ ('exp'). q0 and top are linear (top may be held); t0 and τ by Nelder–Mead.
  function rampFit(series,q,t0,tau,tEnd,fixedTop=null,shape='line'){
    const idx=series.map((_,i)=>i).filter(i=>series[i].t>=t0-Math.max(.3,tau)&&series[i].t<=tEnd);
    if(idx.length<8)return null;
    const ts=idx.map(i=>series[i].t),qs=idx.map(q);
    const g=shape==='exp'?(u,T)=>u<=0?0:u-T*(1-Math.exp(-u/T)):(u,T)=>u<=0?0:u<T?u*u/(2*T):u-T/2;
    const solveAt=([a,T])=>{if(!(T>1e-3))return {cost:Infinity};const G=ts.map(t=>g(t-a,T)),n=G.length;
      const mg=G.reduce((s,x)=>s+x,0)/n,mq=qs.reduce((s,x)=>s+x,0)/n;let sgg=0,sgq=0;G.forEach((x,i)=>{sgg+=(x-mg)**2;sgq+=(x-mg)*(qs[i]-mq);});
      if(sgg<1e-12)return {cost:Infinity};const top=fixedTop??sgq/sgg,q0=mq-top*mg;let cost=0;G.forEach((x,i)=>{cost+=(q0+top*x-qs[i])**2;});return {cost,top,q0};};
    let simplex=[[t0,tau],[t0+tau*.2,tau],[t0,tau*1.2]].map(p=>({p,...solveAt(p)}));
    for(let it=0;it<200;it++){
      simplex.sort((a,b)=>a.cost-b.cost);
      const [b,m,w]=simplex,c=[(b.p[0]+m.p[0])/2,(b.p[1]+m.p[1])/2],pt=k=>[c[0]+k*(w.p[0]-c[0]),c[1]+k*(w.p[1]-c[1])];
      const r={p:pt(-1)};Object.assign(r,solveAt(r.p));
      if(r.cost<b.cost){const e={p:pt(-2)};Object.assign(e,solveAt(e.p));simplex[2]=e.cost<r.cost?e:r;}
      else if(r.cost<m.cost)simplex[2]=r;
      else{const k={p:pt(.5)};Object.assign(k,solveAt(k.p));if(k.cost<w.cost)simplex[2]=k;else simplex=[b,...[m,w].map(x=>{const p=[(x.p[0]+b.p[0])/2,(x.p[1]+b.p[1])/2];return {p,...solveAt(p)};})];}
      if(Math.abs(simplex[0].p[1]-simplex[2].p[1])<1e-6&&Math.abs(simplex[0].p[0]-simplex[2].p[0])<1e-6)break;
    }
    simplex.sort((a,b)=>a.cost-b.cost);const best=simplex[0];
    return finite(best.cost)&&best.top>0?{t0:best.p[0],tau:best.p[1],top:best.top,cost:best.cost}:null;
  }
  const cutOf=(series,v,cutAt)=>{
    if(finite(cutAt))return cutAt;
    let best=0;series.forEach((p,i)=>{if(v(i)>v(best))best=i;});return series[best]?.t??0;
  };

  function straightRun(samples,{power=null,axis='forward',sign=1,cutAt,window}={}){
    const s=smooth(samples,{window}),problems=[];
    if(s.length<8)return {ok:false,movedCommandedWay:false,problems:['Torque saw too little of the run to measure it. Keep the robot in the camera\'s view for the whole run.']};
    const sg=sign<0?-1:1,strafe=axis==='strafe',h0=s.slice(0,Math.min(5,s.length)).reduce((a,p)=>a+p.raw.heading,0)/Math.min(5,s.length);
    const ax=strafe?[-Math.sin(h0*D2R),Math.cos(h0*D2R)]:[Math.cos(h0*D2R),Math.sin(h0*D2R)],u=[ax[0]*sg,ax[1]*sg],perp=[-u[1],u[0]];
    const p0=[s[0].raw.x,s[0].raw.y];
    const pre=s.filter(p=>!finite(cutAt)||p.t<=cutAt),last=pre.at(-1)||s.at(-1);
    const disp=[last.x-p0[0],last.y-p0[1]],along=disp[0]*u[0]+disp[1]*u[1],side=disp[0]*perp[0]+disp[1]*perp[1];
    const moved=Math.hypot(...disp);
    const want=strafe?(sg>0?'left':'right'):(sg>0?'forwards':'backwards'),opposite=strafe?(sg>0?'right':'left'):(sg>0?'backwards':'forwards');
    let movedCommandedWay=along>0&&along>=Math.abs(side);
    if(moved<2){problems.push('The robot hardly moved. Check that the drive motors have power and that the run started.');return {ok:false,movedCommandedWay:false,power,problems};}
    if(along<0&&-along>=Math.abs(side))problems.push(`The robot drove ${opposite} when it was told to drive ${want}. ${strafe?'Two of the wheels are probably set to turn the wrong way.':'The drive motors are probably set to turn the wrong way.'}`);
    else if(Math.abs(side)>Math.abs(along))problems.push(strafe?`The robot drove ${side>0===(sg>0)?'forwards':'backwards'} when it was told to strafe ${want}. Two of the wheels are probably set to turn the wrong way.`:`The robot went sideways when it was told to drive ${want}. Two of the wheels are probably set to turn the wrong way.`);
    // Measure along whichever way it actually went, so a reversed robot still gets numbers.
    const dir=Math.abs(side)>Math.abs(along)?(side>0?perp:[-perp[0],-perp[1]]):(along>=0?u:[-u[0],-u[1]]);
    const q=i=>(s[i].raw.x-p0[0])*dir[0]+(s[i].raw.y-p0[1])*dir[1],v=i=>s[i].vx*dir[0]+s[i].vy*dir[1];
    const cut=cutOf(s,v,cutAt),P=profile(s,q,v,cut);
    if(P.problems.includes('reach'))problems.push('The robot was still speeding up when its power was cut, so the top speed is lower than it can really go. Give it a longer run.');
    if(P.problems.includes('stop'))problems.push('The recording ended before the robot stopped, so Torque cannot tell how far it coasts. Keep recording until it is still.');
    P.problems.filter(x=>x.length>6).forEach(x=>problems.push(x));
    const endP=P.stop!==null?s.find(p=>p.t>=P.stop):s.at(-1),total=[endP.x-p0[0],endP.y-p0[1]];
    const tAlong=total[0]*dir[0]+total[1]*dir[1],tSide=total[0]*-dir[1]+total[1]*dir[0];
    const sideDriftPerIn=tAlong>1?tSide/tAlong:null,headingDriftDeg=endP.heading-h0;
    if(sideDriftPerIn!==null&&Math.abs(sideDriftPerIn)>.05)problems.push(`The robot drifted ${r1(Math.abs(tSide))} in to the ${tSide>0?'left':'right'} over ${r0(tAlong)} in.`);
    if(Math.abs(headingDriftDeg)>5)problems.push(`The robot turned ${r0(Math.abs(headingDriftDeg))}° ${headingDriftDeg>0?'counter-clockwise':'clockwise'} while it was meant to drive straight.`);
    movedCommandedWay=movedCommandedWay&&!problems.some(p=>/when it was told/.test(p));
    return {ok:movedCommandedWay&&P.top>0&&P.accel!==null,movedCommandedWay,power,axis:strafe?'strafe':'forward',sign:sg,
      topSpeed:P.top,accel:P.accel,timeTo90:P.timeTo90,coastDecel:P.decel,coastIn:P.coast,speedAtCut:P.vCut,
      sideDriftPerIn,headingDriftDeg,problems};
  }

  function turnRun(samples,{power=null,sign=1,cutAt,imu,window}={}){
    const s=smooth(samples,{window}),problems=[];
    if(s.length<8)return {ok:false,problems:['Torque saw too little of the turn to measure it. Keep the robot in the camera\'s view for the whole turn.']};
    const sg=sign<0?-1:1,h0=s[0].raw.heading,pre=s.filter(p=>!finite(cutAt)||p.t<=cutAt),dh=(pre.at(-1)||s.at(-1)).heading-h0;
    if(Math.abs(dh)<3)return {ok:false,power,direction:null,problems:['The robot hardly turned. Check that the drive motors have power and that the turn started.']};
    const turned=dh>0?1:-1,direction=turned>0?'counter-clockwise':'clockwise';
    const wrongWay=turned!==sg;
    if(wrongWay)problems.push(`The robot turned ${direction} when it was told to turn ${sg>0?'counter-clockwise':'clockwise'}. The drive motors on one side are probably set to turn the wrong way, or the turn's sign is flipped.`);
    const q=i=>(s[i].raw.heading-h0)*turned,v=i=>s[i].turnRate*turned;
    const cut=cutOf(s,v,cutAt),P=profile(s,q,v,cut);
    if(P.problems.includes('reach'))problems.push('The robot was still speeding up its turn when its power was cut, so the turn rate is lower than it can really reach. Let it turn for longer.');
    if(P.problems.includes('stop'))problems.push('The recording ended before the robot stopped turning, so Torque cannot tell how far it coasts. Keep recording until it is still.');
    const drift=Math.hypot(s.at(-1).x-s[0].x,s.at(-1).y-s[0].y);
    if(drift>3)problems.push(`The robot's centre moved ${r1(drift)} in while it turned in place.`);
    let imuScale=null,imuSign=null;
    if(Array.isArray(imu)&&imu.length>=3){
      const I=clean(imu.filter(p=>p&&finite(p.t)&&finite(p.yawDeg)).map(p=>({t:p.t,x:0,y:0,heading:p.yawDeg}))).filter(p=>p.t>=s[0].t&&p.t<=s.at(-1).t);
      const L=I.length>=3?line(I.map(p=>p.heading),I.map(p=>at(s,'heading',p.t))):null;
      const span=I.length?Math.max(...I.map(p=>p.heading))-Math.min(...I.map(p=>p.heading)):0;
      if(L&&span>10){
        imuScale=Math.abs(L.b);imuSign=L.b>0?1:-1;
        if(imuSign<0)problems.push('The IMU\'s heading goes the opposite way to the robot\'s turn. Its direction needs flipping.');
        if(Math.abs(imuScale-1)>.03)problems.push(`The IMU reports ${r0(90/imuScale)}° for every 90° the robot really turns.`);
      }else problems.push('The IMU readings did not cover enough of the turn to check them.');
    }
    return {ok:!wrongWay&&P.top>0,power,direction,turned,wrongWay,rateDegS:P.top,angAccelDegS2:P.accel,timeTo90:P.timeTo90,
      coastDeg:P.coast,coastDecelDegS2:P.decel,rateAtCut:P.vCut,imuScale,imuSign,problems};
  }

  // ---------- route comparison ----------
  const MOVE_IN=1,TURN_DEG=3,W_TURN=.25; // in of progress per degree turned
  function startTime(s){
    const p=s[0];for(const q of s)if(Math.hypot(q.x-p.x,q.y-p.y)>MOVE_IN||Math.abs(q.heading-p.heading)>TURN_DEG)return q.t;
    return s.at(-1).t;
  }
  // Polyline of the planned path with arc length.
  function polyline(s){const pts=[{x:s[0].x,y:s[0].y,s:0}];s.forEach(p=>{const l=pts.at(-1),d=Math.hypot(p.x-l.x,p.y-l.y);if(d>1e-6)pts.push({x:p.x,y:p.y,s:l.s+d});});return pts;}
  // Nearest point on segment j: {s, d (distance), side (+ left of travel)}.
  function onSeg(pl,j,x,y){
    const a=pl[j],b=pl[Math.min(j+1,pl.length-1)],dx=b.x-a.x,dy=b.y-a.y,L2=dx*dx+dy*dy;
    const u=L2>0?Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/L2)):0,px=a.x+u*dx,py=a.y+u*dy;
    const L=Math.sqrt(L2)||1,side=L2>0?((x-a.x)*dy-(y-a.y)*dx)/-L:0;
    return {s:a.s+u*(b.s-a.s),d:Math.hypot(x-px,y-py),side,j};
  }
  // Project a track onto the polyline moving forward only (so a route that crosses itself is not confused). Where legs lie
  // on top of each other (out and back along one line), camera noise makes them equally near, so of the segments within
  // half an inch of the nearest, the first from where the track is now wins: a leg further on is not taken early.
  function project(pl,track){
    let j=0;
    return track.map(p=>{
      const cands=[];const sMax=pl[j].s+30;
      for(let k=Math.max(0,j-2);k<pl.length&&pl[k].s<=sMax;k++)cands.push(onSeg(pl,k,p.x,p.y));
      if(!cands.length)cands.push(onSeg(pl,j,p.x,p.y));
      const dMin=Math.min(...cands.map(r=>r.d)),near=cands.filter(r=>r.d<=dMin+.5);
      const best=near.find(r=>r.j>=j)||near.reduce((a,b)=>b.d<a.d?b:a);
      j=best.j;return best;
    });
  }
  // Cumulative degrees turned, with 2° of backlash so camera noise at rest adds nothing.
  function turned(track){let ref=track[0].heading,sum=0;return track.map(p=>{const d=p.heading-ref;if(Math.abs(d)>2){sum+=Math.abs(d)-2;ref=p.heading-Math.sign(d)*2;}return sum;});}
  // Planned phases: 'straight' while translating, 'turn' while rotating in place, 'still' otherwise.
  function phases(sp){
    const kind=p=>p.speed>=3?'straight':Math.abs(p.turnRate)>=10?'turn':'still';
    const runs=[];sp.forEach((p,i)=>{const k=kind(p);if(runs.length&&runs.at(-1).kind===k)runs.at(-1).end=i;else runs.push({kind:k,start:i,end:i});});
    // Merge blips shorter than 0.15 s into the run before.
    for(let i=1;i<runs.length;i++){const r=runs[i];if(sp[r.end].t-sp[r.start].t<.15&&runs[i-1]){runs[i-1].end=r.end;runs.splice(i,1);i--;}}
    for(let i=1;i<runs.length;i++)if(runs[i].kind===runs[i-1].kind){runs[i-1].end=runs[i].end;runs.splice(i,1);i--;}
    return runs.filter(r=>r.kind!=='still');
  }
  function accelOf(track,from,to,v){
    const seg=track.filter(p=>p.t>=from&&p.t<=to);if(seg.length<4)return null;
    const top=cruise(seg.map(v));
    const t90=crossing(seg,i=>v(seg[i]),.9*top),t10=t90===null?null:lastCrossing(seg,i=>v(seg[i]),.1*top,t90);
    return t10!==null&&t90!==null&&t90>t10?.8*top/(t90-t10):null;
  }
  const place=(x,y)=>`(${r0(x)}, ${r0(y)})`;

  function routeCompare(planned,actual,{window}={}){
    const P0=smooth(planned,{window:.1}),A0=smooth(actual,{window});
    if(P0.length<3||A0.length<3)return {ok:false,phases:[],findings:[],problems:['Torque needs both the planned route and the camera\'s track to compare them.']};
    const tp=startTime(P0),ta=startTime(A0);
    const P=P0.map(p=>({...p,t:p.t-tp})),A=A0.map(p=>({...p,t:p.t-ta}));
    const pl=polyline(P),projP=project(pl,P),projA=project(pl,A),rotP=turned(P),rotA=turned(A);
    const sP=projP.map(r=>r.s),sA=projA.map(r=>r.s);
    const runs=phases(P),out=[],findings=[];
    let aFrom=A.findIndex(p=>p.t>=0);if(aFrom<0)aFrom=0;
    // Actual index where the robot has done what the plan had done by planned index i.
    const reach=(i,from)=>{
      const sb=sP[i],rb=rotP[i];
      for(let k=from;k<A.length;k++)if((sA[k]>=sb-1&&rotA[k]>=rb-3)||sA[k]>sb+1||rotA[k]>rb+3)return k;
      return A.length-1;
    };
    let wrongSeen=false;
    runs.forEach((r,n)=>{
      const a0=n===0?aFrom:out.at(-1).aEnd,a1=n===runs.length-1?A.length-1:reach(r.end,a0);
      const pSeg=P.slice(r.start,r.end+1),aSeg=A.slice(a0,a1+1);
      const ph={kind:r.kind,planned:{t0:P[r.start].t,t1:P[r.end].t},actual:{t0:A[a0].t,t1:A[a1].t},aEnd:a1};
      if(r.kind==='straight'){
        const vp=cruise(pSeg.map(p=>p.speed)),va=cruise(aSeg.map(p=>p.speed));
        ph.speedRatio=vp>0?va/vp:null;
        const ap=accelOf(P,P[r.start].t-.5,P[r.end].t,p=>p.speed),aa=accelOf(A,A[a0].t-.5,A[a1].t,p=>p.speed);
        ph.accelRatio=ap&&aa?aa/ap:null;
        let worst=0,worstAt=null;for(let k=a0;k<=a1;k++){const d=projA[k].side;if(Math.abs(d)>Math.abs(worst)){worst=d;worstAt=A[k];}}
        ph.lateralIn=worst;ph.lateralAt=worstAt;
        let lag=0;pSeg.forEach((p,i)=>{const k=A.findIndex(q=>q.t>=p.t);if(k>=0)lag=Math.max(lag,sP[r.start+i]-sA[k]);});
        ph.lagIn=lag;
        // Time behind the plan: when each got within 1 in of the phase's end.
        const near=(S,T,from,to)=>{for(let k=from;k<=to;k++)if(S[k]>=sP[r.end]-1)return T[k].t;return T[to].t;};
        ph.lagS=near(sA,A,a0,a1)-near(sP,P,r.start,r.end);
        // Overshoot: how far past the phase's end the robot got before it next came to rest.
        const sEnd=sP[r.end];let aStop=a1;while(aStop<A.length-1&&A[aStop].speed>=3&&A[aStop].t<A[a1].t+1.5&&rotA[aStop]<rotA[a1]+3)aStop++;
        let over=0;for(let k=a0;k<=aStop;k++)over=Math.max(over,sA[k]-sEnd);
        ph.overshootIn=over;
        const rotPlan=Math.abs(P[r.end].heading-P[r.start].heading);
        ph.turnRateRatio=rotPlan>10?cruise(aSeg.map(p=>Math.abs(p.turnRate)))/(cruise(pSeg.map(p=>Math.abs(p.turnRate)))||1):null;
        const end=pSeg.at(-1),where=place(end.x,end.y),mid=aSeg[Math.floor(aSeg.length/2)]||A[a0];
        if(!wrongSeen&&vp>5&&ph.speedRatio!==null){
          if(ph.speedRatio<.9)findings.push({kind:'too-slow',at:{t:mid.t,x:mid.x,y:mid.y},size:ph.speedRatio,text:`On the drive to ${where} the robot only reached ${r0(ph.speedRatio*100)} % of the speed Simulate planned.`,suggest:{what:'drive speed',factor:1/ph.speedRatio}});
          else if(ph.speedRatio>1.1)findings.push({kind:'too-fast',at:{t:mid.t,x:mid.x,y:mid.y},size:ph.speedRatio,text:`On the drive to ${where} the robot went ${r0(ph.speedRatio*100)} % of the speed Simulate planned.`,suggest:{what:'drive speed',factor:1/ph.speedRatio}});
          if(ph.accelRatio!==null&&ph.accelRatio<.8){const s0=aSeg[0];findings.push({kind:'accelerates-slowly',at:{t:s0.t,x:s0.x,y:s0.y},size:ph.accelRatio,text:`On the drive to ${where} the robot took ${r1(1/ph.accelRatio)} times as long to get up to speed as Simulate planned.`,suggest:{what:'acceleration',factor:1/ph.accelRatio}});}
        }
        if(!wrongSeen&&Math.abs(worst)>2&&worstAt)findings.push({kind:'drifts',at:{t:worstAt.t,x:worstAt.x,y:worstAt.y},size:Math.abs(worst),text:`On the drive to ${where} the robot drifted ${r1(Math.abs(worst))} in to the ${worst>0?'left':'right'} of the planned path.`,suggest:{what:'sideways correction',factor:null}});
        if(!wrongSeen&&over>1.5){const k=sA.indexOf(Math.max(...sA.slice(a0,aStop+1)));const p=A[k]||A[a1];findings.push({kind:'overshoots',at:{t:p.t,x:p.x,y:p.y},size:over,text:`The robot ran ${r1(over)} in past ${where} before it stopped.`,suggest:{what:'braking',factor:(sEnd-sP[r.start]+over)/Math.max(1,sEnd-sP[r.start])}});}
      }else{
        let aSet=a1;while(aSet<A.length-1&&Math.abs(A[aSet].turnRate)>=8&&A[aSet].t<A[a1].t+1.5)aSet++;
        const dp=P[r.end].heading-P[r.start].heading,ha=A[a0].heading,da=A[aSet].heading-ha;
        ph.plannedDeg=dp;ph.actualDeg=da;
        ph.wrongWay=Math.abs(da)>5&&Math.sign(da)!==Math.sign(dp);
        const wp=cruise(pSeg.map(p=>Math.abs(p.turnRate))),wa=cruise(aSeg.map(p=>Math.abs(p.turnRate)));
        ph.turnRateRatio=wp>0?wa/wp:null;
        const ap=accelOf(P,P[r.start].t-.5,P[r.end].t,p=>Math.abs(p.turnRate)),aa=accelOf(A,A[a0].t-.5,A[a1].t,p=>Math.abs(p.turnRate));
        ph.accelRatio=ap&&aa?aa/ap:null;
        const sgn=Math.sign(dp)||1,next=n+1<runs.length?reach(runs[n+1].start+Math.min(3,runs[n+1].end-runs[n+1].start),a1):A.length-1;
        // Past where the plan itself came to rest: a planned turn that tapers off below the phase's rate still turns a little.
        const pLimit=n+1<runs.length?runs[n+1].start:P.length-1;let pSet=r.end;while(pSet<pLimit&&Math.abs(P[pSet].turnRate)>=1)pSet++;
        const dpRest=Math.max(Math.abs(dp),sgn*(P[pSet].heading-P[r.start].heading));
        let over=0;for(let k=a0;k<=Math.max(a1,next);k++)over=Math.max(over,sgn*(A[k].heading-ha)-dpRest);
        ph.overshootDeg=ph.wrongWay?0:over;ph.headingErrDeg=da-dp;
        ph.lateralIn=null;ph.lagIn=null;ph.speedRatio=null;
        const mid=aSeg[Math.floor(aSeg.length/2)]||A[a0],spot={t:mid.t,x:mid.x,y:mid.y},where=place(mid.x,mid.y),way=d=>d>0?'counter-clockwise':'clockwise';
        if(ph.wrongWay){wrongSeen=true;findings.push({kind:'turns-wrong-way',at:spot,size:Math.abs(da),text:`At ${where} the robot turned ${way(da)} when Simulate planned a ${r0(Math.abs(dp))}° turn ${way(dp)}. The turn direction or the heading is reversed.`,suggest:{what:'heading',factor:-1}});}
        else if(!wrongSeen){
          if(ph.turnRateRatio!==null&&ph.turnRateRatio<.85)findings.push({kind:'turns-slowly',at:spot,size:ph.turnRateRatio,text:`At ${where} the robot turned at ${r0(ph.turnRateRatio*100)} % of the rate Simulate planned.`,suggest:{what:'turn power',factor:1/ph.turnRateRatio}});
          if(ph.overshootDeg>4)findings.push({kind:'overshoots',at:spot,size:ph.overshootDeg,text:`At ${where} the robot turned ${r0(ph.overshootDeg)}° past the planned heading before it stopped.`,suggest:{what:'turn braking',factor:(Math.abs(dp)+ph.overshootDeg)/Math.max(1,Math.abs(dp))}});
        }
      }
      out.push(ph);
    });
    // Whole-run errors.
    const pe=P.at(-1),ae=A.at(-1),endDist=Math.hypot(ae.x-pe.x,ae.y-pe.y),endHeading=wrap(ae.heading-pe.heading);
    let dev={in:0,at:null};
    A.forEach(p=>{let d=Infinity;for(let j=0;j<pl.length;j++)d=Math.min(d,onSeg(pl,j,p.x,p.y).d);if(d>dev.in)dev={in:d,at:{t:p.t,x:p.x,y:p.y}};});
    if(endDist>2||Math.abs(endHeading)>5)findings.push({kind:'ends-off',at:{t:ae.t,x:ae.x,y:ae.y},size:endDist,
      text:`The robot finished ${r1(endDist)} in from where Simulate planned${Math.abs(endHeading)>5?`, facing ${r0(Math.abs(endHeading))}° ${endHeading>0?'counter-clockwise':'clockwise'} of the planned heading`:''}.`,suggest:{what:'final position',factor:null}});
    out.forEach(p=>{delete p.aEnd;});
    return {ok:true,start:{planned:tp,actual:ta},phases:out,endError:{in:endDist,headingDeg:endHeading,planned:{x:pe.x,y:pe.y,heading:pe.heading},actual:{x:ae.x,y:ae.y,heading:ae.heading}},maxDeviation:dev,findings};
  }

  return {smooth,straightRun,turnRun,routeCompare};
});
