'use strict';
// Where a part sits on the robot and how it is turned, from its CAD alone: the Control Hub, an Expansion Hub, the goBILDA
// Pinpoint, a SparkFun OTOS or an IMU board (board), an odometry pod's wheel (pod) and a drive wheel (wheel). Pure maths
// on the part's vertices, so a board on a 30° bracket, tilted 89°, upside down or turned any other way comes out as it is.
// Frame for everything in and out: the robot's, as Setup uses it, inches: x forward, y left, z up from the floor (the
// CAD's 0). pts: a flat array or Float32Array of the part's vertices in that frame, [x0,y0,z0, x1,y1,z1, ...]
// (the preview's partPoints gives it, ui/sim-robot-model.js).
// How a board is read:
//   1. The board inside the part: a team's "Control Hub" often carries a plate, screws or a cable too, so only the
//      board-sized body of it is kept (isolate, find). Its box: the smallest box round those points (the principal axes,
//      then turned in small steps until the box is as small as it gets, so it lies along the board's flat faces, not
//      along wherever its vertices bunch up). Its middle is where the board is; its edges are the board's axes, its tilt.
//   2. Which of the box's edges is which of the board's own axes, and which way each points: every one of the 24 square
//      ways to lay the board's axes on the box's is scored against what the real board looks like. The board's size
//      tells its long, short and thin ways apart; what is on it tells the ends apart. REV's Control Hub (its own STEP,
//      REV-31-1595, as the Starter Mecanum's CAD has it) is a full 143 × 103 mm case under a smaller lid set towards its
//      USB side and its motor end; the Pinpoint has its connectors raised at one end of its top. That shape is kept
//      here as a signature (REF): where the board has material in slices across each of its six sides. The slices'
//      outer edges are what is measured, never how many vertices are there, so a CAD meshed coarser or finer reads the same.
//   3. A shape that cannot tell two ways apart (a plain box, a square OTOS) says so: sure is false, with the best guess,
//      what is in doubt (flips) and a sentence for the team (why). The tilt is known all the same (axes); withFacing
//      names the board the way the team says while keeping it.
// Board frames are ui/sim-sensor-place.js's: X to the board's right, Y out of its b end, Z out of its a face (a hub's
// Z out of its logo, Y out of its USB end). quaternion: the robot-from-board turn in ui/sim-hub-mount.js's frames (robot
// X right, Y forward, Z up, the FTC SDK's), the same {w, x, y, z} its mountOf gives, so either can be kept in one place.
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.DeckCadLocate=api;})(typeof globalThis==='object'?globalThis:this,root=>{
  const rad=d=>d*Math.PI/180,deg=r=>r*180/Math.PI,dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=a=>{const n=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/n,a[1]/n,a[2]/n];},neg=a=>[-a[0],-a[1],-a[2]],r3=v=>+(+v).toFixed(3),r1=v=>+(+v).toFixed(1);
  const Mount=()=>root.DeckHubMount||(typeof require==='function'?require('./sim-hub-mount.js'):null);
  const Place=()=>root.DeckSensorPlace||(typeof require==='function'?require('./sim-sensor-place.js'):null);
  // The points, as finite triples.
  function read(pts){const n=Math.floor((pts?.length||0)/3),out=new Float64Array(n*3);let k=0;
    for(let i=0;i<n;i++){const x=+pts[3*i],y=+pts[3*i+1],z=+pts[3*i+2];if(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z)){out[k++]=x;out[k++]=y;out[k++]=z;}}
    return out.subarray(0,k);}
  // At most `max` of them, evenly through the list, for the searches; what is measured at the end uses all of them.
  function thin(P,max){const n=P.length/3;if(n<=max)return P;const out=new Float64Array(max*3),step=n/max;for(let i=0;i<max;i++){const j=Math.floor(i*step)*3;out[3*i]=P[j];out[3*i+1]=P[j+1];out[3*i+2]=P[j+2];}return out;}
  // Principal axes (Jacobi on the covariance), widest first, as rows.
  function principal(P){const n=P.length/3,c=[0,0,0];for(let i=0;i<P.length;i+=3)for(let k=0;k<3;k++)c[k]+=P[i+k]/n;const a=[[0,0,0],[0,0,0],[0,0,0]];
    for(let i=0;i<P.length;i+=3)for(let r=0;r<3;r++)for(let k=0;k<3;k++)a[r][k]+=(P[i+r]-c[r])*(P[i+k]-c[k])/n;
    const v=[[1,0,0],[0,1,0],[0,0,1]];for(let sweep=0;sweep<50;sweep++)for(const [i,j] of [[0,1],[0,2],[1,2]]){if(Math.abs(a[i][j])<1e-15)continue;const t=.5*Math.atan2(2*a[i][j],a[j][j]-a[i][i]),cs=Math.cos(t),sn=Math.sin(t);
      for(let k=0;k<3;k++){const x=a[k][i],y=a[k][j];a[k][i]=cs*x-sn*y;a[k][j]=sn*x+cs*y;}for(let k=0;k<3;k++){const x=a[i][k],y=a[j][k];a[i][k]=cs*x-sn*y;a[j][k]=sn*x+cs*y;}for(let k=0;k<3;k++){const x=v[k][i],y=v[k][j];v[k][i]=cs*x-sn*y;v[k][j]=sn*x+cs*y;}}
    const list=[0,1,2].map(i=>({value:a[i][i],axis:unit([v[0][i],v[1][i],v[2][i]])})).sort((p,q)=>q.value-p.value),A=list.map(l=>l.axis);A[2]=unit(cross(A[0],A[1]));return {centre:c,axes:A};}
  function extents(P,A){const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<P.length;i+=3)for(let k=0;k<3;k++){const d=A[k][0]*P[i]+A[k][1]*P[i+1]+A[k][2]*P[i+2];if(d<lo[k])lo[k]=d;if(d>hi[k])hi[k]=d;}return {lo,hi};}
  const volume=(P,A)=>{const e=extents(P,A);return (e.hi[0]-e.lo[0]+1e-9)*(e.hi[1]-e.lo[1]+1e-9)*(e.hi[2]-e.lo[2]+1e-9);};
  // The frame turned by d degrees about its own axis k.
  function turn(A,k,d){const i=(k+1)%3,j=(k+2)%3,c=Math.cos(rad(d)),s=Math.sin(rad(d)),B=A.map(a=>[...a]);B[i]=unit(A[i].map((v,n)=>c*v+s*A[j][n]));B[j]=unit(A[j].map((v,n)=>-s*A[i][n]+c*v));return B;}
  // The smallest box round the points: principal axes, a sweep round each axis (a near-square board's principal axes
  // say nothing about its edges), then smaller and smaller turns while the box shrinks, the last on every point.
  function box(input){const P=input instanceof Float64Array?input:read(input);if(P.length<12)return null;const S=thin(P,4000);let A=principal(S).axes,best=volume(S,A);
    for(let k=0;k<3;k++){let pick=A,v0=best;for(let d=3;d<90;d+=3){const B=turn(A,k,d),v=volume(S,B);if(v<v0-1e-12){v0=v;pick=B;}}A=pick;best=v0;}
    const descend=(Q,steps)=>{let v0=volume(Q,A);for(const step of steps)for(let round=0;round<40;round++){let moved=false;for(let k=0;k<3;k++)for(const s of [1,-1]){const B=turn(A,k,s*step),v=volume(Q,B);if(v<v0*(1-1e-10)){v0=v;A=B;moved=true;}}if(!moved)break;}};
    descend(S,[2,1,.5,.25,.1]);descend(P,[.1,.05,.02,.01]);
    const e=extents(P,A),mid=[0,1,2].map(k=>(e.lo[k]+e.hi[k])/2),centre=[0,1,2].map(n=>A[0][n]*mid[0]+A[1][n]*mid[1]+A[2][n]*mid[2]);
    return {centre,axes:A,size:[0,1,2].map(k=>e.hi[k]-e.lo[k]),P};}
  // ---- the signature: where a board has material, slice by slice ----
  // For each side of the box (axis k, its - or + side) and two depths (beyond 20% and 60% of the way from the middle
  // to that side), the box round the points in that slice, along each of the other two axes, from -1 to 1 across the box.
  const DEPTHS=[.2,.6,.85];
  function slices(b){const {P,axes:A,centre,size}=b,half=size.map(v=>v/2||1e-9),q=[0,0,0],n=[0,0,0],c=[0,1,2].map(k=>dot(A[k],centre));
    const S=[0,1,2].map(()=>[0,1].map(()=>DEPTHS.map(()=>({lo:[Infinity,Infinity,Infinity],hi:[-Infinity,-Infinity,-Infinity]}))));
    for(let i=0;i<P.length;i+=3){for(let k=0;k<3;k++){q[k]=A[k][0]*P[i]+A[k][1]*P[i+1]+A[k][2]*P[i+2];n[k]=(q[k]-c[k])/half[k];}
      for(let k=0;k<3;k++){const side=n[k]<0?0:1,far=Math.abs(n[k]);for(let t=0;t<DEPTHS.length;t++){if(far<=DEPTHS[t])break;const s=S[k][side][t];for(let j=0;j<3;j++){if(n[j]<s.lo[j])s.lo[j]=n[j];if(n[j]>s.hi[j])s.hi[j]=n[j];}}}}
    for(const a of S)for(const b2 of a)for(const s of b2)for(let j=0;j<3;j++)if(!Number.isFinite(s.lo[j])){s.lo[j]=0;s.hi[j]=0;}
    return S;}
  // The signature as the board would show it with its axes laid on the box's this way: board axis j is box axis perm[j],
  // pointing sign[j]. 2 sides × 2 depths × 3 axes × the other two axes' (lo, hi) = 48 numbers.
  function signature(S,perm,sign){const out=[];
    for(let j=0;j<3;j++)for(const side of [-1,1])for(let t=0;t<DEPTHS.length;t++){const s=S[perm[j]][side*sign[j]<0?0:1][t];
      for(let a=0;a<3;a++){if(a===j)continue;const k=perm[a],lo=s.lo[k],hi=s.hi[k];out.push(sign[a]>0?lo:-hi,sign[a]>0?hi:-lo);}}
    return out;}
  // The 24 square ways to lay a board's axes on a box's, turns only (no mirror image).
  const LAYS=(()=>{const out=[],perms=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
    for(const perm of perms)for(const s0 of [1,-1])for(const s1 of [1,-1])for(const s2 of [1,-1]){const sign=[s0,s1,s2],M=[0,1,2].map(j=>[0,1,2].map(k=>perm[j]===k?sign[j]:0));
      const det=M[0][0]*(M[1][1]*M[2][2]-M[1][2]*M[2][1])-M[0][1]*(M[1][0]*M[2][2]-M[1][2]*M[2][0])+M[0][2]*(M[1][0]*M[2][1]-M[1][1]*M[2][0]);if(det>0)out.push({perm,sign});}
    return out;})();
  // ---- what each board looks like ----
  // size: its box in inches along its own X, Y, Z. sig: its signature in its own frame (signature(S,[0,1,2],[1,1,1])),
  // measured on the whole of the real part's mesh; tests/cad-locate.test.cjs checks it against the thinned copy kept in
  // tests/fixtures/cad-boards.json.
  // up: the board's Z is taken to face up when the shape cannot say (an OTOS must, its lens looks at the floor).
  const MM=1/25.4;
  const REF={
    // REV Control Hub (REV-31-1595), from the Starter Mecanum kit's CAD. The Expansion Hub is the same case.
    hub:{size:[143*MM,103*MM,29.5*MM],sig:[-1,1,-1,1,-1,1,-1,1,-1,1,-1,0.25,-1,1,-1,1,-1,1,-1,1,-1,1,-1,-0.01,-1,1,-1,1,-1,1,-1,1,-1,1,-1,0.09,-1,1,-1,1,-1,1,-1,1,-1,1,-1,1,-1,1,-1,1,-1,1,-1,1,-1,1,-1,1,-0.92,0.65,-0.69,0.97,-0.71,0.65,-0.69,0.97,-0.71,0.65,-0.69,0.97]},
    // goBILDA Pinpoint (3110-0002-0002), from the same CAD: sticker up, X arrow away from its connectors.
    pinpoint:{size:[42.5*MM,40*MM,18*MM],sig:[-1,1,-1,1,-1,1,-1,1,-1,1,-1,0.73,-1,1,-1,0.73,-1,1,-1,0.73,-1,1,-1,0.73,-1,1,-1,0.84,-0.98,0.98,-1,0.84,-0.94,0.94,-1,0.73,-1,1,-1,1,-0.98,0.98,-1,0.73,-0.94,0.94,-1,0.73,-1,1,-1,1,-1,1,-1,1,-0.99,0.99,-1,1,-1,1,-1,1,-0.96,0.96,-1,1,-0.81,-0.27,0.27,0.54]},
    otos:{size:[25.4*MM,25.4*MM,1.6*MM],up:true},
    navx:{size:[33*MM,23*MM,4*MM],up:true},
    externalImu:{size:[41.5*MM,15*MM,16.8*MM],up:true}};
  const KIND_REF={controlHub:'hub',expansionHub:'hub',pinpoint:'pinpoint',otos:'otos',navx:'navx',externalImu:'externalImu'};
  // How each kind is talked about, and what to check when the CAD cannot tell (Setup's own labels, ui/sim-sensor-place.js):
  // a, the a face in doubt; b, the b end; both, the two at once (one sentence).
  const WORDS={
    controlHub:{a:'Torque can’t tell from the CAD which side of the hub has the logo. Check Logo faces below.',
      b:'Torque can’t tell from the CAD which end of the hub has the USB ports. Check USB ports face below.',
      both:'Torque can’t tell from the CAD which side of the hub has the logo or which end has the USB ports. Check Logo faces and USB ports face below.'},
    pinpoint:{a:'Torque can’t tell from the CAD which side of the Pinpoint has its sticker. Check Sticker faces below.',
      b:'Torque can’t tell from the CAD which way the Pinpoint’s X and Y arrows point. Check the arrows on the board itself.',
      both:'Torque can’t tell from the CAD which side of the Pinpoint has its sticker or which way its arrows point. Check Sticker faces below and the arrows on the board itself.'},
    otos:{a:'Torque can’t tell from the CAD which side of the OTOS is its top. Check which way it faces below.',
      b:'Torque can’t tell from the CAD which way the OTOS’s Y arrow points, because its board is square. Check Its Y arrow points below.',
      both:'Torque can’t tell from the CAD which side of the OTOS is its top or which way its Y arrow points. Check which way it faces and Its Y arrow points below.'},
    imuBoard:{a:'Torque can’t tell from the CAD which side of the IMU board is its top. Check Top faces below.',
      b:'Torque can’t tell from the CAD which way the IMU board’s Y arrow points. Check Its Y arrow points below.',
      both:'Torque can’t tell from the CAD which side of the IMU board is its top or which way its Y arrow points. Check Top faces and Its Y arrow points below.'}};
  WORDS.expansionHub=WORDS.controlHub;WORDS.navx=WORDS.externalImu=WORDS.imuBoard;
  // ---- frames ----
  // The robot frame here is x forward, y left, z up; the SDK's (ui/sim-hub-mount.js) is X right, Y forward, Z up.
  const sdk=v=>[-v[1],v[0],v[2]],fromSdk=v=>[v[1],-v[0],v[2]];
  const DIRS=[['right',[1,0,0]],['left',[-1,0,0]],['forward',[0,1,0]],['backward',[0,-1,0]],['up',[0,0,1]],['down',[0,0,-1]]],axisOf=n=>Math.floor(DIRS.findIndex(d=>d[0]===n)/2);
  const nearest=(v,skip=-1)=>DIRS.filter(d=>axisOf(d[0])!==skip).reduce((best,d)=>dot(v,d[1])>dot(v,best[1])?d:best)[0];
  // A board's three axes (robot frame, x forward y left z up) as Setup names its mounting: {logo, usb, quaternion, off}.
  function mounting(X,Y,Z){const x=sdk(X),y=sdk(Y),z=sdk(Z),m=[[x[0],y[0],z[0]],[x[1],y[1],z[1]],[x[2],y[2],z[2]]],logo=nearest(z),usb=nearest(y,axisOf(logo)),M=Mount();
    const sq=M.squareMatrix(logo,usb);let tr=0;for(let i=0;i<3;i++)for(let j=0;j<3;j++)tr+=m[i][j]*sq[i][j];
    return {logo,usb,quaternion:M.quat(m),off:r1(deg(Math.acos(Math.max(-1,Math.min(1,(tr-1)/2)))))};}
  const KINDS=['controlHub','expansionHub','pinpoint','otos','imuBoard','navx','externalImu'];
  // ---- finding the board inside its part ----
  // A team's "Control Hub" is seldom the hub alone: a plate under it, its screws, a cable out of its USB end. The board is
  // the part of it that is the board's own size: a box that size (a little over, for another maker's CAD) is slid along
  // each axis to where it holds the most of the part, with each of the board's sizes tried on each axis, and only what is
  // inside is kept. Then the smallest box round what is kept gives the axes again, and it is done twice more.
  const PERMS=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  // The window of length w along sorted values v holding the most, and where it sits: the middle of every window
  // overlapping it that holds as many, give or take a few points (so slack round the board is shared out evenly, and a
  // plate face or cable reaching into it does not pull the box over). Returns [count, middle].
  function slide(v,w){const n=v.length,cnt=new Int32Array(n),end=new Int32Array(n);let best=0,at=-1;
    for(let i=0,j=0;i<n;i++){if(j<i)j=i;while(j+1<n&&v[j+1]-v[i]<=w)j++;cnt[i]=j-i+1;end[i]=j;if(cnt[i]>best){best=cnt[i];at=i;}}
    if(at<0)return [0,0];const tol=Math.max(3,Math.ceil(best*.004));let a=v[at],b=v[end[at]];
    for(let i=0;i<n;i++)if(cnt[i]>=best-tol&&v[i]<=v[end[at]]&&v[end[i]]>=v[at]){a=Math.min(a,v[i]);b=Math.max(b,v[end[i]]);}
    return [best,(a+b)/2];}
  function within(Q,A,mid,half){const out=[];for(let i=0;i<Q.length;i+=3){let ok=true;for(let k=0;k<3&&ok;k++){const d=A[k][0]*Q[i]+A[k][1]*Q[i+1]+A[k][2]*Q[i+2]-mid[k];ok=Math.abs(d)<=half[k];}if(ok)out.push(Q[i],Q[i+1],Q[i+2]);}return Float64Array.from(out);}
  // How far a signature is from the board's: the mean difference, the shallowest slices (beyond 20% of the way out)
  // counting a quarter as much as the deeper ones, since that is where a screw head on a flange or a cable end reaches.
  const WEIGHT=(()=>{const w=[];for(let j=0;j<3;j++)for(let side=0;side<2;side++)for(let t=0;t<DEPTHS.length;t++)for(let n=0;n<4;n++)w.push(t===0?.25:1);const sum=w.reduce((p,q)=>p+q,0);return w.map(v=>v*w.length/sum);})();
  function lookOf(sig,ref){let t=0;for(let i=0;i<sig.length;i++)t+=WEIGHT[i]*Math.abs(sig[i]-ref[i]);return t/sig.length;}
  // How much a window of the part looks like the board (lower is more): its box against the board's size, and its
  // signature against the board's, for the best way of laying the board in it.
  function likeness(Q,A,mid,half,R){const kept=within(Q,A,mid,half);if(kept.length<12)return Infinity;const e=extents(kept,A),m=[0,1,2].map(k=>(e.lo[k]+e.hi[k])/2),size=[0,1,2].map(k=>e.hi[k]-e.lo[k]);
    const b={P:kept,axes:A,centre:[0,1,2].map(n=>A[0][n]*m[0]+A[1][n]*m[1]+A[2][n]*m[2]),size},S=slices(b);let best=Infinity;
    for(const lay of LAYS){const sz=lay.perm.map(k=>size[k]),dims=[0,1,2].reduce((t,j)=>t+Math.abs(Math.log((sz[j]+1e-6)/R.size[j])),0)/3;if(dims>best)continue;
      best=Math.min(best,dims+2*lookOf(signature(S,lay.perm,lay.sign),R.sig));}
    return best;}
  // From a starting frame A0 (rows), or the part's own smallest box.
  function frameBox(P,A){const e=extents(P,A),m=[0,1,2].map(k=>(e.lo[k]+e.hi[k])/2);return {P,axes:A,centre:[0,1,2].map(n=>A[0][n]*m[0]+A[1][n]*m[1]+A[2][n]*m[2]),size:[0,1,2].map(k=>e.hi[k]-e.lo[k])};}
  function isolate(P,R,A0){const size=R.size;let b=A0?frameBox(P,A0):box(P);if(!b)return null;const want=size.map(s=>s*1.015+.012);
    for(let round=0;round<3;round++){const Q=thin(b.P,8000),buf=new Float64Array(Q.length/3),A=b.axes,proj=[0,1,2].map(k=>{const o=new Float64Array(Q.length/3);for(let i=0;i<Q.length;i+=3)o[i/3]=A[k][0]*Q[i]+A[k][1]*Q[i+1]+A[k][2]*Q[i+2];return o;});let best=null;
      for(const perm of PERMS){const w=[0,1,2].map(k=>want[perm[k]]),mid=[0,1,2].map(k=>dot(A[k],b.centre));let n=0;
        for(let pass=0;pass<3;pass++)for(let k=0;k<3;k++){let c=0;for(let i=0;i<proj[k].length;i++){let ok=true;for(let j=0;j<3&&ok;j++)if(j!==k)ok=Math.abs(proj[j][i]-mid[j])<=w[j]/2;if(ok)buf[c++]=proj[k][i];}
          const v=buf.subarray(0,c).sort(),[got,m]=slide(v,w[k]);if(got){n=got;mid[k]=m;}}
        if(!best||n>best.n)best={n,mid,half:w.map(x=>x/2)};}
      // Most points is not always the board: a plate meshed densely can outnumber the hub's lid. Where the shape is known
      // (REF sig), the window is then moved along each axis, across all the room the part leaves it, to where what it
      // holds looks most like the board.
      if(R.sig&&round===0){const {mid,half}=best,order=[0,1,2].sort((p,q)=>half[p]-half[q]);for(let pass=0;pass<3;pass++)for(const k of order){let lo=Infinity,hi=-Infinity;
          for(let i=0;i<proj[k].length;i++){let ok=true;for(let j=0;j<3&&ok;j++)if(j!==k)ok=Math.abs(proj[j][i]-mid[j])<=half[j];if(ok){lo=Math.min(lo,proj[k][i]);hi=Math.max(hi,proj[k][i]);}}
          const a=lo+half[k],z=hi-half[k];if(!(z>a+1e-4))continue;const at=t=>{const m=[...mid];m[k]=t;return likeness(Q,A,m,half,R);};
          let bestT=mid[k],bestS=at(mid[k]);const step=(z-a)/16;for(let i=0;i<=16;i++){const t=a+i*step,v=at(t);if(v<bestS-1e-9){bestS=v;bestT=t;}}
          for(const f of [-.5,-.25,.25,.5]){const t=Math.min(z,Math.max(a,bestT+f*step)),v=at(t);if(v<bestS-1e-9){bestS=v;bestT=t;}}mid[k]=bestT;}}
      const kept=within(P,A,best.mid,best.half);if(kept.length<12)break;const nb=box(kept);if(!nb)break;
      b={...nb,P:kept};}
    return b;}
  // The board found in a part. The part's own box is the first guess at the board's axes. If that leaves much of the
  // part outside the board (a plate, a bracket, a cable), the board may be turned on what it is bolted to, so frames
  // turned about the thin axis (every 5° either way to 45°) are tried, and the one whose board-sized box holds the most
  // of the part is where it starts again. The board has far more to it than a plate's strip round it.
  function holds(P,A,want){const Q=thin(P,8000),n=Q.length/3,proj=[0,1,2].map(k=>{const o=new Float64Array(n);for(let i=0;i<n;i++)o[i]=A[k][0]*Q[3*i]+A[k][1]*Q[3*i+1]+A[k][2]*Q[3*i+2];return o;}),buf=new Float64Array(n);let best=0;
    for(const perm of PERMS){const w=[0,1,2].map(k=>want[perm[k]]),mid=[0,1,2].map(k=>{let a=Infinity,b=-Infinity;for(const v of proj[k]){a=Math.min(a,v);b=Math.max(b,v);}return (a+b)/2;});let got=0;
      for(let pass=0;pass<2;pass++)for(let k=0;k<3;k++){let c=0;for(let i=0;i<n;i++){let ok=true;for(let j=0;j<3&&ok;j++)if(j!==k)ok=Math.abs(proj[j][i]-mid[j])<=w[j]/2;if(ok)buf[c++]=proj[k][i];}const [g,m]=slide(buf.subarray(0,c).sort(),w[k]);if(g){got=g;mid[k]=m;}}
      best=Math.max(best,got);}
    return best;}
  function find(P,R){const first=isolate(P,R);if(!first||first.P.length>=P.length*.97||P.length<60)return first;
    const want=R.size.map(s=>s*1.015+.012),A=box(P).axes,e=extents(P,A),thinK=[0,1,2].reduce((p,k)=>e.hi[k]-e.lo[k]<e.hi[p]-e.lo[p]?k:p,0);let bestD=0,bestN=holds(P,A,want);
    for(let d=-45;d<=45;d+=5){if(!d)continue;const n=holds(P,turn(A,thinK,d),want);if(n>bestN*1.02){bestN=n;bestD=d;}}
    if(!bestD)return first;const other=isolate(P,R,turn(A,thinK,bestD));return other&&other.P.length>first.P.length?other:first;}
  // ---- a board ----
  // kind: 'controlHub' | 'expansionHub' | 'pinpoint' | 'otos' | 'imuBoard' (or 'navx' / 'externalImu' by name).
  // Returns null with too few points to measure, or {x, y, z, logo, usb, quaternion, off, sure, why, flips, axes, size}:
  //   x, y, z: the middle of the board's box (the board alone, not what is bolted to it).
  //   logo, usb: the nearest square facings of its a face and b end (a hub's logo and USB end; a Pinpoint's sticker and
  //     Y arrow; an OTOS's top and Y arrow). quaternion: the exact mounting; off: degrees from that square mounting.
  //   axes: {x, y, z}, the board's own X, Y and Z as unit vectors in the robot frame (x forward, y left, z up): its tilt.
  //   flips: what the shape cannot settle, [] or any of 'logo' (the a face may be the other side: a half turn about the
  //     board's Y) and 'usb' (the b end may be the other way: a half turn about its Z; for a square board, any quarter turn).
  //     The axes are known either way, so the tilt is: withFacing keeps it while the team says which way it faces.
  //   sure: flips is empty. why: one sentence for the team when it is not.
  //   size: the box, inches along the board's own X, Y, Z. An imuBoard also says which board it measured like (board).
  function board(pts,{kind='controlHub'}={}){if(!KINDS.includes(kind))kind='controlHub';const P0=read(pts);if(P0.length<12)return null;
    const scored=[];const refs=kind==='imuBoard'?['navx','externalImu']:[KIND_REF[kind]];
    for(const name of refs){const R=REF[name],b=find(P0,R);if(!b)continue;const S=slices(b);
      for(const lay of LAYS){const size=lay.perm.map(k=>b.size[k]),dims=[0,1,2].reduce((t,j)=>t+Math.abs(Math.log((size[j]+1e-6)/R.size[j])),0)/3;
        const ax=[0,1,2].map(j=>lay.sign[j]>0?b.axes[lay.perm[j]]:neg(b.axes[lay.perm[j]]));let look=0;
        if(R.sig)look=lookOf(signature(S,lay.perm,lay.sign),R.sig);
        // With nothing on it to read, a board lies top up: the Z most nearly up wins, and only a little.
        const up=R.up?(1-ax[2][2])*.05:0;scored.push({name,b,lay,ax,score:dims+look*2+up,dims,look});}}
    if(!scored.length)return null;
    scored.sort((p,q)=>p.score-q.score);const best=scored[0],b=best.b;const [X,Y,Z]=best.ax;
    // What else comes close: another way of laying it that scores within the noise of the best. Two layings far apart
    // in size alone (a hub's 143 mm edge as its 29 mm one) are not rivals.
    const close=scored.filter(s=>s!==best&&s.score<=best.score+Math.max(.04,best.score*.35));
    const flips=[];if(close.some(s=>dot(s.ax[2],Z)<.5))flips.push('logo');if(close.some(s=>dot(s.ax[2],Z)>=.5&&dot(s.ax[1],Y)<.5))flips.push('usb');
    const W=WORDS[kind],m=mounting(X,Y,Z),why=flips.length===2?W.both:flips.length?W[flips[0]==='logo'?'a':'b']:'',c=b.centre,v=a=>a.map(n=>+n.toFixed(6));
    return {x:r3(c[0]),y:r3(c[1]),z:r3(c[2]),logo:m.logo,usb:m.usb,quaternion:m.quaternion,off:m.off,sure:!flips.length,why,flips,
      axes:{x:v(X),y:v(Y),z:v(Z)},size:[0,1,2].map(j=>r3(b.size[best.lay.perm[j]])),...(kind==='imuBoard'?{board:best.name}:{})};}
  // The same board faced the way the team says (logo, usb: Setup's names, as board gives them), keeping the tilt the CAD
  // shows: of the 24 ways to name the CAD's axes, the one whose a face is nearest `logo` and b end nearest `usb`.
  // Returns board's result with those facings, the exact quaternion and off for them, axes renamed to match, flips []
  // and sure true (the team has said); null for a result without axes or a pair that cannot be (on one axis).
  const ROBOT={forward:[1,0,0],backward:[-1,0,0],left:[0,1,0],right:[0,-1,0],up:[0,0,1],down:[0,0,-1]};
  function withFacing(result,{logo,usb}={}){const A=result?.axes;if(!A||!ROBOT[logo]||!ROBOT[usb]||Math.abs(dot(ROBOT[logo],ROBOT[usb]))>.5)return null;
    const list=[A.x,A.y,A.z].flatMap(a=>[a,neg(a)]);
    const Z=list.reduce((p,q)=>dot(q,ROBOT[logo])>dot(p,ROBOT[logo])?q:p),Y=list.filter(a=>Math.abs(dot(a,Z))<.5).reduce((p,q)=>dot(q,ROBOT[usb])>dot(p,ROBOT[usb])?q:p),X=unit(cross(Y,Z));
    const m=mounting(X,Y,Z),v=a=>a.map(n=>+n.toFixed(6));
    return {...result,logo,usb,quaternion:m.quaternion,off:m.off,axes:{x:v(X),y:v(Y),z:v(Z)},flips:[],sure:true,why:''};}
  // ---- a wheel ----
  // A round wheel standing on the floor, its axle level: seen along its axle, the underside of the part is a circle
  // sitting on its lowest point; seen any other way it is not (from the side a wheel's underside is flat across its
  // tread, and from between the two it is a circle stretched by the tread's width). So each level direction is tried
  // as the axle: the part's underside seen that way is fitted with a circle, over the lower part of that circle (where
  // nothing but the wheel reaches), and the direction it fits best is the axle. Returns {centre, axle, radius, width,
  // err, th, views} or null. err: how far the underside is from that circle, a fraction of the radius; th: the axle's
  // direction, degrees from forward towards left; views: every direction tried, {th, err}.
  // The underside seen with u across: the lower convex hull of the points (u, z), read in thin slices. A hull, so a
  // wheel meshed with few sides, or knurled, still shows as the circle its outermost points lie on.
  function underside(S,uDir,w){const n=S.length/3,U=new Float64Array(n),order=new Uint32Array(n);for(let i=0;i<n;i++){U[i]=uDir[0]*S[3*i]+uDir[1]*S[3*i+1];order[i]=i;}
    order.sort((p,q)=>U[p]-U[q]||S[3*p+2]-S[3*q+2]);const hu=[],hz=[];
    for(const i of order){const u=U[i],z=S[3*i+2];if(hu.length&&u-hu[hu.length-1]<1e-9){if(z>=hz[hz.length-1])continue;hu.pop();hz.pop();}
      while(hu.length>=2){const k=hu.length,cr=(hu[k-1]-hu[k-2])*(z-hz[k-2])-(hz[k-1]-hz[k-2])*(u-hu[k-2]);if(cr<=0){hu.pop();hz.pop();}else break;}hu.push(u);hz.push(z);}
    const us=[],zs=[];if(hu.length<2)return {us,zs};let j=0;
    for(let u=hu[0]+w/2;u<hu[hu.length-1];u+=w){while(j<hu.length-2&&hu[j+1]<u)j++;const t=(u-hu[j])/((hu[j+1]-hu[j])||1);us.push(u);zs.push(hz[j]+t*(hz[j+1]-hz[j]));}
    return {us,zs};}
  // The circle that best fits points (Kåsa's fit: least squares on u² + z² + Du + Ez + F = 0), and how far they are from it.
  function circle(us,zs){const n=us.length;if(n<5)return null;let mu=0,mz=0;for(let i=0;i<n;i++){mu+=us[i]/n;mz+=zs[i]/n;}
    let suu=0,szz=0,suz=0,a=0,b=0;for(let i=0;i<n;i++){const u=us[i]-mu,z=zs[i]-mz,q=u*u+z*z;suu+=u*u;szz+=z*z;suz+=u*z;a+=u*q;b+=z*q;}
    const det=suu*szz-suz*suz;if(Math.abs(det)<1e-18)return null;const cu=(a*szz-b*suz)/(2*det),cz=(b*suu-a*suz)/(2*det);let r2=0;
    for(let i=0;i<n;i++)r2+=((us[i]-mu-cu)**2+(zs[i]-mz-cz)**2)/n;const R=Math.sqrt(r2);let e=0;for(let i=0;i<n;i++)e+=(Math.hypot(us[i]-mu-cu,zs[i]-mz-cz)-R)**2/n;
    return {cu:cu+mu,cz:cz+mz,R,rms:Math.sqrt(e)};}
  function findWheel(pts){const P=read(pts);if(P.length<30)return null;let zmin=Infinity,zmax=-Infinity,lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];
    for(let i=0;i<P.length;i+=3){zmin=Math.min(zmin,P[i+2]);zmax=Math.max(zmax,P[i+2]);for(let k=0;k<2;k++){lo[k]=Math.min(lo[k],P[i+k]);hi[k]=Math.max(hi[k],P[i+k]);}}
    const L=Math.max(hi[0]-lo[0],hi[1]-lo[1],zmax-zmin);if(!(L>0))return null;const binW=L/150;
    // Only a point lowest over its own spot of floor can be on the underside from any side: the lowest in each cell of a
    // fine grid is kept (all of them would do, but a pod's CAD has tens of thousands).
    const S=(()=>{const n=100,cell=L/n,keep=new Map();for(let i=0;i<P.length;i+=3){const k=Math.floor((P[i]-lo[0])/cell)*(n+2)+Math.floor((P[i+1]-lo[1])/cell),j=keep.get(k);if(j===undefined||P[i+2]<P[j+2])keep.set(k,i);}
      const out=new Float64Array(keep.size*3);let m=0;for(const i of keep.values()){out[m++]=P[i];out[m++]=P[i+1];out[m++]=P[i+2];}return out;})();
    // One direction: the circle over the lower 60% of its own radius (out to 66° each side of the bottom), found by
    // fitting, taking that much of the underside, and fitting again. A view that does not reach that far round is no wheel.
    const view=th=>{const ax=[Math.cos(rad(th)),Math.sin(rad(th)),0],uDir=[-ax[1],ax[0],0],e=underside(S,uDir,binW);let h=.3*(zmax-zmin),c=null;
      for(let pass=0;pass<4;pass++){const us=[],zs=[];for(let i=0;i<e.us.length;i++)if(e.zs[i]<zmin+h){us.push(e.us[i]);zs.push(e.zs[i]);}const f=circle(us,zs);if(!f||!(f.R>0))break;
        let a=Infinity,b=-Infinity;for(const u of us){a=Math.min(a,u-f.cu);b=Math.max(b,u-f.cu);}c={...f,span:Math.min(-a,b)/f.R};h=.6*f.R;}
      if(!c)return {th,err:Infinity};
      // Short of the arc it should cover (a flat underside fitted by a huge circle), or not resting on the lowest point: no wheel.
      const err=c.rms/c.R+Math.max(0,.75-c.span)+Math.abs(c.cz-c.R-zmin)/c.R;
      return {th,ax,uDir,...c,err};};
    const coarse=[];for(let th=0;th<180;th+=3)coarse.push(view(th));const sorted=[...coarse].sort((p,q)=>p.err-q.err);let best=sorted[0];
    if(!Number.isFinite(best.err))return null;
    // Near the best the fit is as good a degree or two either way (a knurled tread, a mesh of few sides): the middle of
    // that dip is the axle.
    const fine=[];{for(let th=best.th-6;th<=best.th+6.001;th+=.25)fine.push(view(th));const low=Math.min(...fine.map(t=>t.err)),dip=fine.filter(t=>t.err<=low*1.6+5e-4),mid=dip.reduce((a,t)=>a+t.th,0)/dip.length;
      // The dip's middle can land where no circle fits (a dip of one view, or none): then the best view that fits stands.
      const at=Number.isFinite(mid)?view(mid):null,fitted=[...fine,...coarse].filter(t=>t.ax).sort((p,q)=>p.err-q.err)[0];
      best=at?.ax?{...at,err:Number.isFinite(low)?low:at.err}:fitted||best;}
    if(!best?.ax)return null;
    const {ax,uDir,cu,cz,R}=best;
    // Along the axle: the middle of its tread, the points on the wheel's rim in its lower half.
    let a0=Infinity,a1=-Infinity;{const tol=Math.max(.02,R*.05);for(let i=0;i<P.length;i+=3){const u=uDir[0]*P[i]+uDir[1]*P[i+1],z=P[i+2];if(z>cz-.3*R)continue;const d=Math.hypot(u-cu,z-cz);if(Math.abs(d-R)>=tol)continue;const s=ax[0]*P[i]+ax[1]*P[i+1];a0=Math.min(a0,s);a1=Math.max(a1,s);}}
    if(!Number.isFinite(a0)){a0=a1=0;}const along=(a0+a1)/2,centre=[ax[0]*along+uDir[0]*cu,ax[1]*along+uDir[1]*cu,cz];
    // The axle written with its largest part positive, so the same wheel always reads the same.
    const big=[0,1,2].reduce((m,k)=>Math.abs(ax[k])>Math.abs(ax[m])?k:m,0),axle=ax[big]<0?neg(ax):ax;
    return {centre,axle,radius:R,width:a1-a0,err:best.err,th:((best.th%180)+180)%180,views:coarse.concat(fine).map(t=>({th:t.th,err:t.err}))};}
  // How far from a circle a wheel's underside may be (a fraction of its radius) and still be a wheel.
  const WHEEL_ERR=.03;
  // A drive wheel: its middle, radius and axle. Returns {x, y, z, radius, axle, sure} or null.
  // Points it cannot read at all (not a list of numbers, an error inside): a clear answer rather than an error.
  const unread=why=>({x:null,y:null,z:null,radius:null,axle:null,sure:false,why});
  const UNREAD='Torque could not read a wheel from this part’s shape. Click the wheel itself, or type where it is.';
  function safeWheel(pts){try{return findWheel(pts);}catch{return undefined;}}
  function wheel(pts){const w=safeWheel(pts);if(w===undefined)return unread(UNREAD);if(!w)return null;return {x:r3(w.centre[0]),y:r3(w.centre[1]),z:r3(w.centre[2]),radius:r3(w.radius),axle:w.axle.map(v=>+v.toFixed(4)),sure:w.err<WHEEL_ERR};}
  // An odometry pod: its wheel's middle and axle, and which way it measures. A wheel that rolls as the robot drives
  // forward has its axle left and right, and measures forward (X); one turned a quarter turn measures sideways (Y).
  // off: degrees the axle is from straight left-right or straight forward-back. Returns {x, y, z, axle, measures, off,
  // sure, why, radius} or null. x, y, z: the wheel's middle; axle: a unit vector, its largest part positive.
  function pod(pts){const w=safeWheel(pts);if(w===undefined)return {...unread(UNREAD),measures:null,off:null};if(!w)return null;const [ax,ay]=w.axle,measures=Math.abs(ay)>=Math.abs(ax)?'forward':'sideways';
    const off=r1(deg(Math.atan2(Math.min(Math.abs(ax),Math.abs(ay)),Math.max(Math.abs(ax),Math.abs(ay)))));let why='';
    // Its rival: the best fit with the axle the other way round (measuring the other way), at least 20° from this one.
    const other=w.views.filter(t=>(Math.abs(Math.sin(rad(t.th)))>=Math.abs(Math.cos(rad(t.th)))?'forward':'sideways')!==measures&&Math.abs(((t.th-w.th+90+360)%180)-90)>=20),rival=Math.min(Infinity,...other.map(t=>t.err));
    if(!(w.err<WHEEL_ERR))why='Torque can’t find a round wheel in this part, so it can’t tell which way the pod measures. Click the pod’s wheel itself, or check which way it measures below.';
    else if(off>35)why=`This pod’s wheel is turned ${off}° from straight, so it measures forward and sideways about equally. Check which way it measures below.`;
    else if(rival<Math.max(2*w.err,.004))why='Torque can’t tell from the CAD which way this pod’s wheel rolls. Check which way it measures below.';
    return {x:r3(w.centre[0]),y:r3(w.centre[1]),z:r3(w.centre[2]),axle:w.axle.map(v=>+v.toFixed(4)),measures,off,sure:!why,why,radius:r3(w.radius)};}
  return {board,withFacing,pod,wheel,_findWheel:findWheel,box,mounting,REF,KINDS,_slices:slices,_signature:signature,sdk,fromSdk};
});
