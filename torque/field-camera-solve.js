(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.DeckFieldSolve=value;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Calibrate → Field camera: the geometry. A camera over the field sees four AprilTags on the field's corners (where the
  // field is) and one on top of the robot (where the robot is).
  //
  // Field frame (shared with Simulate, see ui/sim-export.js): inches, origin at the field's bottom-left (red's left, red's
  // alliance along the bottom), +X right, +Y up, +Z up from the floor; headings in degrees counter-clockwise from +X. A flat
  // tag with yaw 0 has its printed "up" (tag +y) along field +Y.
  //
  // The corner tags sit in 3D-printed L pieces (mm): P is the origin; the tag (its white border's outside, s = 64 by
  // default) fills x ∈ [−s, 0], y ∈ [0, s]; arm A x ∈ [0, 88], y ∈ [0, 25]; arm B x ∈ [−25, 0], y ∈ [−88, 0]; the piece is
  // 6 thick and the playing area is the quadrant x > 0, y < 0. "On top of the walls" (the default): the arms rest on the two
  // wall tops at a corner and P sits over the field's inner corner, so the tag hangs over the corner just outside the field,
  // its face at 12 in + 6 mm. "Flat on the floor": the piece lies in the corner with its tag touching both walls, 6 mm up.
  // Either way a corner's piece is turned 90°·(corner + 1) so its playing area faces in, and how the tag sits in its piece is
  // found from the picture (90° steps).
  //
  // Which tag is where is found too, with no ids fixed to a role: the four outermost tags in the picture are the corners and
  // the one inside them is the robot's (calibrate() with robot id null, checked after solving by how well that tag sits at
  // the robot's height). Which corner is red's left cannot come from the tags, since the four rotations of the field fit
  // the picture equally well: allianceSide() looks for red and blue along the field's sides in the camera's colour picture,
  // and only when that is unsure does the team press the tag at red's left. relabel() turns the answer to match.
  //
  // Detections are {id, corners:[[u,v]×4], center:[u,v]} in pixels, u right, v down, from ui/field-camera-tags.js.
  // Integer (u,v) is the centre of a pixel (OpenCV style), so the default principal point is ((W−1)/2, (H−1)/2).
  // Corner order is the tag's own frame printed upright: 0 (−s/2,−s/2) lower-left, 1 (+s/2,−s/2)
  // lower-right, 2 (+s/2,+s/2) upper-right, 3 (−s/2,+s/2) upper-left. Seen from above, 0→1→2→3 runs
  // counter-clockwise in field (x,y), so its shoelace area in (u,v) is negative; a mirrored picture makes it positive.
  //
  // Camera: pinhole, fx = fy = f, principal point (cx,cy), Brown radial k1,k2; Xc = R·Xw + t with OpenCV
  // axes (x right, y down, z forward). The camera centre is −Rᵀt.
  //
  // No DOM and no dependencies: pure math.
  const D2R=Math.PI/180,R2D=180/Math.PI,finite=Number.isFinite;
  const FIELD=144; // the field size Simulate uses (ui/field-model.js and ui/sim-planner.js: SIZE=144)
  const SIGMA_PX=.5; // assumed corner noise for weighting and conditioning, per averaged frame
  const CORNER_NAMES=['bottom-left','bottom-right','top-right','top-left'];
  const MM=1/25.4,WALL_H=12,PIECE_MM=6,ARM_W_MM=25,ARM_L_MM=88,TAG_MM=64,BLACK=.8,WALL_T=1;
  // The size a tag's black square needs in the picture (pixels across, the square root of its area) to read every time on a
  // real camera: about 14 px, and 24 px in pictures over 6 megapixels, which the reader searches at half size.
  const minPx=(width,height)=>(width||0)*(height||0)>6e6?24:14,MIN_PX=14;
  // ---------- small linear algebra ----------
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const norm=a=>Math.sqrt(dot(a,a));
  const scale=(a,k)=>a.map(x=>x*k);
  const sub=(a,b)=>a.map((x,i)=>x-b[i]);
  const add=(a,b)=>a.map((x,i)=>x+b[i]);
  const mulMV=(M,v)=>M.map(r=>dot(r,v));
  const mulMM=(A,B)=>A.map(r=>B[0].map((_,j)=>r.reduce((s,x,k)=>s+x*B[k][j],0)));
  const T=M=>M[0].map((_,j)=>M.map(r=>r[j]));
  // Solve A x = b by Gaussian elimination with partial pivoting; null when singular.
  function solve(A,b){
    const n=A.length,M=A.map((r,i)=>[...r,b[i]]);
    for(let c=0;c<n;c++){
      let p=c;for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;
      if(!(Math.abs(M[p][c])>1e-300))return null;
      [M[c],M[p]]=[M[p],M[c]];
      for(let r=0;r<n;r++){if(r===c)continue;const k=M[r][c]/M[c][c];if(k)for(let j=c;j<=n;j++)M[r][j]-=k*M[c][j];}
    }
    return M.map((r,i)=>r[n]/r[i]);
  }
  // Inverse of a symmetric positive (semi)definite matrix through scaling to unit diagonal; a near-null
  // direction comes back as a huge variance, which is what the conditioning check wants.
  function invSym(A){
    const n=A.length,d=A.map((r,i)=>Math.sqrt(Math.max(r[i],1e-300)));
    const S=A.map((r,i)=>r.map((x,j)=>x/(d[i]*d[j])));
    for(let i=0;i<n;i++)S[i][i]+=1e-12;
    const out=[...Array(n)].map(()=>Array(n).fill(0));
    for(let j=0;j<n;j++){const e=Array(n).fill(0);e[j]=1;const x=solve(S,e);if(!x)return null;for(let i=0;i<n;i++)out[i][j]=x[i]/(d[i]*d[j]);}
    return out;
  }
  // Jacobi eigen-decomposition of a symmetric matrix: {values, vectors (columns)}.
  function eigSym(A){
    const n=A.length,a=A.map(r=>[...r]),v=[...Array(n)].map((_,i)=>[...Array(n)].map((_,j)=>i===j?1:0));
    for(let sweep=0;sweep<100;sweep++){
      let off=0;for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)off+=a[i][j]*a[i][j];
      if(off<1e-30)break;
      for(let p=0;p<n;p++)for(let q=p+1;q<n;q++){
        if(Math.abs(a[p][q])<1e-300)continue;
        const th=(a[q][q]-a[p][p])/(2*a[p][q]),t=Math.sign(th||1)/(Math.abs(th)+Math.sqrt(th*th+1)),c=1/Math.sqrt(t*t+1),s=t*c;
        for(let k=0;k<n;k++){const akp=a[k][p],akq=a[k][q];a[k][p]=c*akp-s*akq;a[k][q]=s*akp+c*akq;}
        for(let k=0;k<n;k++){const apk=a[p][k],aqk=a[q][k];a[p][k]=c*apk-s*aqk;a[q][k]=s*apk+c*aqk;}
        for(let k=0;k<n;k++){const vkp=v[k][p],vkq=v[k][q];v[k][p]=c*vkp-s*vkq;v[k][q]=s*vkp+c*vkq;}
      }
    }
    return {values:a.map((r,i)=>r[i]),vectors:v};
  }
  // Rotation exp([w]×) (Rodrigues).
  function expRot(w){
    const th=norm(w);if(th<1e-12)return [[1,-w[2],w[1]],[w[2],1,-w[0]],[-w[1],w[0],1]];
    const k=scale(w,1/th),c=Math.cos(th),s=Math.sin(th),C=1-c,[x,y,z]=k;
    return [[c+x*x*C,x*y*C-z*s,x*z*C+y*s],[y*x*C+z*s,c+y*y*C,y*z*C-x*s],[z*x*C-y*s,z*y*C+x*s,c+z*z*C]];
  }
  // Nearest rotation to M (polar decomposition through the eigenvectors of MᵀM).
  function orthonormalize(M){
    const {values,vectors}=eigSym(mulMM(T(M),M));
    const inv=vectors.map(r=>r.map((x,j)=>x/Math.sqrt(Math.max(values[j],1e-300))));
    const S=mulMM(inv,T(vectors)); // (MᵀM)^(-1/2)
    let R=mulMM(M,S);
    if(det3(R)<0)R=R.map(r=>r.map(x=>-x));
    return R;
  }
  const det3=M=>dot(M[0],cross(M[1],M[2]));

  // Generic Levenberg–Marquardt on a state object. fn(state) → residual array; step(state, dx) → new state.
  function lm(state,n,fn,step,{iterations=200,h=1e-6}={}){
    let r=fn(state),cost=dot(r,r),lambda=1e-3;
    const jac=s=>{const r0=fn(s),J=r0.map(()=>Array(n).fill(0));
      for(let j=0;j<n;j++){const e=Array(n).fill(0);e[j]=h;const rp=fn(step(s,e));e[j]=-h;const rm=fn(step(s,e));for(let i=0;i<r0.length;i++)J[i][j]=(rp[i]-rm[i])/(2*h);}
      return J;};
    let J=jac(state);
    for(let it=0;it<iterations;it++){
      const A=[...Array(n)].map((_,i)=>[...Array(n)].map((_,j)=>J.reduce((s,row)=>s+row[i]*row[j],0)));
      const g=[...Array(n)].map((_,i)=>J.reduce((s,row,k)=>s+row[i]*r[k],0));
      let accepted=false;
      for(let tries=0;tries<12&&!accepted;tries++){
        const M=A.map((row,i)=>row.map((x,j)=>i===j?x+lambda*Math.max(x,1e-12):x));
        const dx=solve(M,g.map(x=>-x));
        if(!dx||dx.some(x=>!finite(x))){lambda*=10;continue;}
        const s2=step(state,dx),r2=fn(s2),c2=dot(r2,r2);
        if(finite(c2)&&c2<cost){
          const gain=cost-c2;state=s2;r=r2;const done=gain<1e-12*(1+cost)||norm(dx)<1e-12;cost=c2;lambda=Math.max(lambda/3,1e-12);accepted=true;
          if(done)return {state,r,cost,J:jac(state)};
        }else lambda*=4;
      }
      if(!accepted)break;
      J=jac(state);
    }
    return {state,r,cost,J};
  }
  const normalMatrix=J=>{const n=J[0]?.length||0;return [...Array(n)].map((_,i)=>[...Array(n)].map((_,j)=>J.reduce((s,row)=>s+row[i]*row[j],0)));};

  // ---------- layout ----------
  // The corner pieces, in field inches. A point (x, y) of the holder frame (mm) on corner i: the corner's point plus the
  // frame turned 90°·(i + 1); on the floor the piece first moves (s, −s) so its tag sits inside the corner.
  const turn=([x,y],deg)=>{const c=Math.round(Math.cos(deg*D2R)*1e12)/1e12,s=Math.round(Math.sin(deg*D2R)*1e12)/1e12;return [c*x-s*y,s*x+c*y];};
  function cornerPoint(field,i){return [[0,0],[field.w,0],[field.w,field.h],[0,field.h]][i];}
  function holderToField(field,fit,tagMm,i,[x,y]){
    const s=tagMm,q=fit==='floor'?[x+s,y-s]:[x,y],[a,b]=turn(q,90*(i+1)),C=cornerPoint(field,i);
    return [C[0]+a*MM,C[1]+b*MM];
  }
  // How high a corner tag's face is: on the walls, the wall's top plus the piece; on the floor, the piece.
  const cornerZ=fit=>fit==='floor'?PIECE_MM*MM:WALL_H+PIECE_MM*MM;
  // One corner piece: its outline (the L with the tag), the tag's square and the black square, all [x, y] in field inches.
  function cornerPiece(field,fit,tagMm,i){
    const s=tagMm,f=p=>holderToField(field,fit,tagMm,i,p),b=(1-BLACK)/2*s;
    return {
      outline:[[-s,s],[-s,0],[-ARM_W_MM,0],[-ARM_W_MM,-ARM_L_MM],[0,-ARM_L_MM],[0,0],[ARM_L_MM,0],[ARM_L_MM,ARM_W_MM],[0,ARM_W_MM],[0,s]].map(f),
      armA:[[0,0],[ARM_L_MM,0],[ARM_L_MM,ARM_W_MM],[0,ARM_W_MM]].map(f),
      armB:[[-ARM_W_MM,0],[-ARM_W_MM,-ARM_L_MM],[0,-ARM_L_MM],[0,0]].map(f),
      tag:[[-s,0],[0,0],[0,s],[-s,s]].map(f),
      black:[[-s+b,b],[-b,b],[-b,s-b],[-s+b,s-b]].map(f),
      centre:f([-s/2,s/2]),z:cornerZ(fit),
    };
  }
  // Where the tags are. `over`: {field, fit: 'walls' (default) | 'floor', tagMm (the white border's outside, 64), corners,
  // turns, robot}. corners: ids for bottom-left, bottom-right, top-right, top-left (null: not known yet), or objects that
  // replace any of {id, x, y, z, yaw, size} (inches; size is the black square). turns: each corner tag's quarter turns in
  // its piece (null: found from the picture). robot: merged into {id: 0, size (black, 51.2 mm), height, dx (forward of the
  // robot's centre), dy (left of it), yaw}; id null: not known yet, calibrate() finds it.
  function layout(over={}){
    const field={w:FIELD,h:FIELD,...(over.field||{})},fit=over.fit==='floor'?'floor':'walls';
    const tagMm=finite(over.tagMm)&&over.tagMm>0?over.tagMm:TAG_MM,size=tagMm*BLACK*MM;
    const ids=Array.isArray(over.corners)?over.corners:[],turns=Array.isArray(over.turns)?over.turns:[];
    const corners=[0,1,2,3].map(i=>{
      const piece=cornerPiece(field,fit,tagMm,i),c=ids[i],o=c&&typeof c==='object'?c:{id:c};
      const id=o.id===null||o.id===undefined||o.id===''||!finite(Number(o.id))?null:Number(o.id),k=finite(turns[i])?((turns[i]%4)+4)%4:null;
      return {id,index:i,x:piece.centre[0],y:piece.centre[1],z:piece.z,size,turn:k,yaw:90*(i+1)+90*(k||0),yawSet:o.yaw!==undefined,...o,id};
    });
    const robot={id:0,size,height:12,dx:0,dy:0,yaw:0,...(over.robot||{})};
    return {field,fit,tagMm,corners,robot};
  }
  // Four 3D corners of a flat tag {x,y,z,yaw (deg),size} in the detector's corner order.
  function tagCorners(p){
    const h=p.size/2,c=Math.cos((p.yaw||0)*D2R),s=Math.sin((p.yaw||0)*D2R),z=p.z||0;
    return [[-h,-h],[h,-h],[h,h],[-h,h]].map(([a,b])=>[p.x+c*a-s*b,p.y+s*a+c*b,z]);
  }

  // ---------- camera model ----------
  function project(cam,X){
    const Xc=add(mulMV(cam.R,X),cam.t);
    if(!(Xc[2]>1e-6))return null;
    const x=Xc[0]/Xc[2],y=Xc[1]/Xc[2],r2=x*x+y*y,d=1+(cam.k1||0)*r2+(cam.k2||0)*r2*r2;
    return [cam.f*x*d+cam.cx,cam.f*y*d+cam.cy];
  }
  // Pixel → undistorted normalized image coordinates (Newton on the radial polynomial).
  function undistort(cam,[u,v]){
    const xd=(u-cam.cx)/cam.f,yd=(v-cam.cy)/cam.f,rd=Math.hypot(xd,yd),k1=cam.k1||0,k2=cam.k2||0;
    if(rd<1e-12||(!k1&&!k2))return [xd,yd];
    let r=rd;
    for(let i=0;i<30;i++){const r2=r*r,f=r*(1+k1*r2+k2*r2*r2)-rd,df=1+3*k1*r2+5*k2*r2*r2;if(Math.abs(df)<1e-9)break;const nr=r-f/df;if(!finite(nr)||nr<0)break;if(Math.abs(nr-r)<1e-14){r=nr;break;}r=nr;}
    return [xd*r/rd,yd*r/rd];
  }
  const centre=cam=>scale(mulMV(T(cam.R),cam.t),-1);
  // Ray through a pixel: {origin, dir} in the field frame (dir unit length).
  function ray(cam,uv){
    const [x,y]=undistort(cam,uv),d=mulMV(T(cam.R),[x,y,1]);
    return {origin:centre(cam),dir:scale(d,1/norm(d))};
  }
  // Where a pixel's ray meets the horizontal plane at height z: [x,y], or null when it never does.
  function onPlane(cam,uv,z=0){
    const {origin:o,dir:d}=ray(cam,uv);
    if(Math.abs(d[2])<1e-12)return null;
    const s=(z-o[2])/d[2];
    return s>0?[o[0]+s*d[0],o[1]+s*d[1]]:null;
  }
  // A camera placed at `position` looking at `target` (both field inches), rolled about its axis. For tests and previews.
  function lookAt({position,target,f,width,height,cx,cy,k1=0,k2=0,roll=0}){
    const z=sub(target,position),zn=scale(z,1/norm(z));
    let up=[0,0,1];if(Math.abs(dot(up,zn))>.999)up=[0,1,0];
    let x=cross(zn,up);x=scale(x,1/norm(x)); // image right
    let y=cross(zn,x); // image down
    if(roll){const c=Math.cos(roll*D2R),s=Math.sin(roll*D2R),x2=add(scale(x,c),scale(y,s)),y2=add(scale(x,-s),scale(y,c));x=x2;y=y2;}
    const R=[x,y,zn];
    return finishCamera({R,t:scale(mulMV(R,position),-1),f,cx:cx??(width-1)/2,cy:cy??(height-1)/2,k1,k2,width,height});
  }
  // Where the camera is and where it points, for drawing it over a top-down field.
  function describe(cam){
    const C=centre(cam),fwd=cam.R[2];
    const tilt=Math.acos(Math.max(-1,Math.min(1,-fwd[2])))*R2D;
    const heading=Math.hypot(fwd[0],fwd[1])>1e-9?Math.atan2(fwd[1],fwd[0])*R2D:null;
    const W=cam.width||2*cam.cx+1,H=cam.height||2*cam.cy+1;
    return {
      position:C,aim:onPlane(cam,[cam.cx,cam.cy],0),tiltDeg:tilt,headingDeg:heading,
      hfovDeg:2*Math.atan(W/2/cam.f)*R2D,vfovDeg:2*Math.atan(H/2/cam.f)*R2D,
      footprint:[[-.5,-.5],[W-.5,-.5],[W-.5,H-.5],[-.5,H-.5]].map(p=>onPlane(cam,p,0)),
    };
  }
  function finishCamera(c){
    const cam={width:c.width,height:c.height,f:c.f,cx:c.cx,cy:c.cy,k1:c.k1||0,k2:c.k2||0,R:c.R.map(r=>[...r]),t:[...c.t]};
    return Object.assign(cam,describe(cam));
  }

  // ---------- homography ----------
  function normalizer(pts){
    const m=[0,1].map(k=>pts.reduce((s,p)=>s+p[k],0)/pts.length);
    const d=pts.reduce((s,p)=>s+Math.hypot(p[0]-m[0],p[1]-m[1]),0)/pts.length||1,k=Math.SQRT2/d;
    return [[k,0,-k*m[0]],[0,k,-k*m[1]],[0,0,1]];
  }
  // H maps floor (x,y,1) to pixels; null with fewer than 4 points.
  function homography(world,image){
    if(world.length<4)return null;
    const Nw=normalizer(world),Ni=normalizer(image),rows=[];
    world.forEach((w,i)=>{
      const [X,Y]=mulMV(Nw,[w[0],w[1],1]),[u,v]=mulMV(Ni,[image[i][0],image[i][1],1]);
      rows.push([-X,-Y,-1,0,0,0,u*X,u*Y,u],[0,0,0,-X,-Y,-1,v*X,v*Y,v]);
    });
    const {values,vectors}=eigSym(normalMatrix(rows));
    const k=values.indexOf(Math.min(...values)),h=vectors.map(r=>r[k]);
    const Hn=[h.slice(0,3),h.slice(3,6),h.slice(6,9)];
    // H = Ni⁻¹ Hn Nw
    const NiInv=[[1/Ni[0][0],0,-Ni[0][2]/Ni[0][0]],[0,1/Ni[1][1],-Ni[1][2]/Ni[1][1]],[0,0,1]];
    return mulMM(mulMM(NiInv,Hn),Nw);
  }
  // Camera from a homography for a given focal length (principal point at cx,cy, no distortion).
  function fromHomography(H,f,cx,cy,width,height){
    const Kinv=[[1/f,0,-cx/f],[0,1/f,-cy/f],[0,0,1]],B=mulMM(Kinv,H),b=[0,1,2].map(j=>B.map(r=>r[j]));
    let l=2/(norm(b[0])+norm(b[1]));if(b[2][2]*l<0)l=-l;
    const r1=scale(b[0],l),r2=scale(b[1],l),R=orthonormalize(T([r1,r2,cross(r1,r2)]));
    return {R,t:scale(b[2],l),f,cx,cy,k1:0,k2:0,width,height};
  }

  // ---------- robot tag on a plane ----------
  // Fit a square of the tag's size to four points on the plane: tag centre and yaw (deg).
  function procrustes(points,size){
    const h=size/2,model=[[-h,-h],[h,-h],[h,h],[-h,h]];
    const c=[0,1].map(k=>points.reduce((s,p)=>s+p[k],0)/4);
    let sc=0,ss=0;points.forEach((p,i)=>{const a=model[i],b=[p[0]-c[0],p[1]-c[1]];sc+=a[0]*b[0]+a[1]*b[1];ss+=a[0]*b[1]-a[1]*b[0];});
    return {x:c[0],y:c[1],yaw:Math.atan2(ss,sc)*R2D};
  }
  const wrap=d=>((d%360)+540)%360-180;
  // Robot centre and heading from the robot tag's pose (centre x,y and yaw ψ in deg).
  function robotFromTag(tag,robot){
    const heading=wrap(tag.yaw+90-(robot.yaw||0)),c=Math.cos(heading*D2R),s=Math.sin(heading*D2R),dx=robot.dx||0,dy=robot.dy||0;
    return {x:tag.x-(c*dx-s*dy),y:tag.y-(s*dx+c*dy),heading};
  }
  // And back: where the robot tag is for a robot at (x,y,heading). Used by tests and previews.
  function tagFromRobot(pose,robot){
    const c=Math.cos(pose.heading*D2R),s=Math.sin(pose.heading*D2R),dx=robot.dx||0,dy=robot.dy||0;
    return {x:pose.x+c*dx-s*dy,y:pose.y+s*dx+c*dy,z:robot.height,yaw:pose.heading+(robot.yaw||0)-90,size:robot.size};
  }

  // Robot pose from one detection of its tag.
  function robotPose(det,cam,lay){
    lay=lay&&lay.robot?lay:layout(lay);
    const rb=lay.robot;
    if(!det||!Array.isArray(det.corners)||det.corners.length!==4)return null;
    if(cam.mirrored)det=mirror([[det]],cam.width)[0][0];
    const pts=det.corners.map(uv=>onPlane(cam,uv,rb.height));
    if(pts.some(p=>!p))return null;
    const p0=procrustes(pts,rb.size);
    const fn=s=>{const out=[];tagCorners({...s,z:rb.height,size:rb.size}).forEach((X,i)=>{const q=project(cam,X);if(!q){out.push(1e6,1e6);return;}out.push(q[0]-det.corners[i][0],q[1]-det.corners[i][1]);});return out;};
    const step=(s,d)=>({x:s.x+d[0],y:s.y+d[1],yaw:s.yaw+d[2]*R2D});
    const fit=lm(p0,3,fn,step,{iterations:30,h:1e-5});
    const tag=fit.state,pose=robotFromTag(tag,rb);
    return {x:pose.x,y:pose.y,heading:pose.heading,tagX:tag.x,tagY:tag.y,errPx:Math.sqrt(fit.cost/8)};
  }

  // Inches per pixel at a floor point, in the worst direction: 1/σmin of d(pixel)/d(x,y). The robot tag's
  // plane is used (z = robot height) since that is what the camera tracks; pass z to override.
  function precision(cam,lay,[x,y],z){
    lay=lay&&lay.robot?lay:layout(lay);
    const zz=finite(z)?z:lay.robot.height,h=.05,p=project(cam,[x,y,zz]),px=project(cam,[x+h,y,zz]),py=project(cam,[x,y+h,zz]);
    if(!p||!px||!py)return null;
    const a=(px[0]-p[0])/h,c=(px[1]-p[1])/h,b=(py[0]-p[0])/h,d=(py[1]-p[1])/h;
    // singular values of [[a,b],[c,d]]
    const s1=a*a+b*b+c*c+d*d,s2=Math.sqrt(Math.max(0,s1*s1-4*(a*d-b*c)**2)),smin=Math.sqrt(Math.max(0,(s1-s2)/2));
    return smin>1e-12?1/smin:Infinity;
  }

  // ---------- calibration ----------
  // Average each tag's corners over the frames it was seen in. Also the spread, to notice movement.
  function average(frames){
    const acc=new Map();
    (frames||[]).forEach(list=>(list||[]).forEach(d=>{
      if(!d||!Array.isArray(d.corners)||d.corners.length!==4||d.corners.some(p=>!p||!finite(p[0])||!finite(p[1])))return;
      if(!acc.has(d.id))acc.set(d.id,[]);acc.get(d.id).push(d.corners);
    }));
    const out=new Map();
    acc.forEach((list,id)=>{
      const n=list.length,mean=[0,1,2,3].map(i=>[0,1].map(k=>list.reduce((s,c)=>s+c[i][k],0)/n));
      const spread=n>1?Math.sqrt(list.reduce((s,c)=>s+c.reduce((t,p,i)=>t+(p[0]-mean[i][0])**2+(p[1]-mean[i][1])**2,0),0)/(n*4)):0;
      out.set(id,{corners:mean,n,spread});
    });
    return out;
  }

  const where=c=>`the tag in the ${CORNER_NAMES[c.index]} corner (tag ${c.id})`;
  const listWords=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a.at(-1);
  const shoelace=q=>{let a=0;for(let i=0;i<q.length;i++){const p=q[i],n=q[(i+1)%q.length];a+=p[0]*n[1]-n[0]*p[1];}return a/2;};
  // A tag's middle in the picture: where its diagonals cross (the corners' mean is off under perspective).
  function middle(q){
    const [a,b,c,d]=q,r=[c[0]-a[0],c[1]-a[1]],s=[d[0]-b[0],d[1]-b[1]],den=r[0]*s[1]-r[1]*s[0];
    if(Math.abs(den)<1e-12)return [(a[0]+b[0]+c[0]+d[0])/4,(a[1]+b[1]+c[1]+d[1])/4];
    const t=((b[0]-a[0])*s[1]-(b[1]-a[1])*s[0])/den;return [a[0]+t*r[0],a[1]+t*r[1]];
  }
  // A mirrored picture (some webcams flip it, as a mirror does): u → W − 1 − u, the corners' order kept.
  function mirror(frames,width){const w=(width||1280)-1;return (frames||[]).map(list=>(list||[]).map(d=>d&&Array.isArray(d.corners)?{...d,corners:d.corners.map(p=>[w-p[0],p[1]]),center:d.center?[w-d.center[0],d.center[1]]:d.center}:d));}
  // Seen from above, every tag's corners run with a negative shoelace area in (u, v); a picture where most run the other
  // way is mirrored.
  function looksMirrored(frames){let neg=0,pos=0;(frames||[]).forEach(l=>(l||[]).forEach(d=>{if(!d||!Array.isArray(d.corners)||d.corners.length!==4)return;const a=shoelace(d.corners);if(a<0)neg++;else if(a>0)pos++;}));return pos>neg;}
  // Homography from field (x, y) to pixels through four or more points, and a point through it.
  const through=(H,[x,y])=>{const w=H[2][0]*x+H[2][1]*y+H[2][2];return [(H[0][0]*x+H[0][1]*y+H[0][2])/w,(H[1][0]*x+H[1][1]*y+H[1][2])/w];};
  // How well tags fit corners in a given order: a homography through the tags' middles, then each tag's quarter turn the
  // one whose corners land nearest. → {rms (px), turns}.
  function orderFit(order,obs,places){
    const H=homography(places.map(c=>[c.x,c.y]),order.map(id=>middle(obs.get(id).corners)));if(!H)return {rms:Infinity,turns:null};
    let se=0;const turns=order.map((id,j)=>{const q=obs.get(id).corners,c=places[j];let best=Infinity,bk=0;
      for(let k=0;k<4;k++){let e=0;tagCorners({...c,yaw:90*(c.index+1)+90*k}).forEach((X,i)=>{const p=through(H,X);e+=(p[0]-q[i][0])**2+(p[1]-q[i][1])**2;});if(e<best){best=e;bk=k;}}
      se+=best;return bk;});
    return {rms:Math.sqrt(se/(4*order.length)),turns};
  }
  // Tags round the picture in the field's corner order (counter-clockwise on the field: a negative shoelace area in u, v),
  // starting from the lowest id.
  function ringOrder(ids,obs){
    const m=ids.map(id=>({id,p:middle(obs.get(id).corners)})),c=[0,1].map(k=>m.reduce((s,x)=>s+x.p[k],0)/m.length);
    m.sort((a,b)=>Math.atan2(a.p[1]-c[1],a.p[0]-c[0])-Math.atan2(b.p[1]-c[1],b.p[0]-c[0]));
    if(shoelace(m.map(x=>x.p))>0)m.reverse();
    const k=m.reduce((bi,x,i)=>x.id<m[bi].id?i:bi,0);return [...m.slice(k),...m.slice(0,k)].map(x=>x.id);
  }
  // Which of the tags that are not the robot's are the four corner tags: the four spanning the biggest area that fit corner
  // pieces; unsure when another four fit about as well. → {order, turns, rms, unsure}
  function pickCorners(ids,obs,places){
    const sets=[],n=ids.length;
    for(let a=0;a<n;a++)for(let b=a+1;b<n;b++)for(let c=b+1;c<n;c++)for(let d=c+1;d<n;d++){const order=ringOrder([ids[a],ids[b],ids[c],ids[d]],obs);sets.push({order,area:Math.abs(shoelace(order.map(id=>middle(obs.get(id).corners))))});}
    if(!sets.length)return null;
    const big=Math.max(...sets.map(x=>x.area)),near=sets.filter(x=>x.area>=.6*big).map(x=>({...x,...orderFit(x.order,obs,places)})).sort((x,y)=>x.rms-y.rms);
    const best=near[0],other=near.find(x=>x!==best&&x.rms<1.5*best.rms+1);
    return {...best,unsure:!!other};
  }

  // Find the camera. frames: detections from a few still frames; lay: layout(); image: {width, height}; opts: {cameraHeight}.
  // → {ok, camera, rmsPx, robotRmsPx, fieldErrIn, seen, problems, notes, mirrored, corners: {ids, turns, known} | null,
  // roles: {robot: id | null, corners: [ids]} | null}. With corner ids not known yet, the four corner tags are taken in the
  // order the picture shows them (known: false): allianceSide() or the team then says which is at red's left and relabel()
  // fixes the ids. With the robot's id null too, the roles are found (findRoles), the robot's tag checked after solving.
  function calibrate(frames,lay,image,opts={}){
    lay=lay&&lay.robot&&lay.corners?lay:layout(lay);
    const frames0=frames,width=image?.width||1280,height=image?.height||720,problems=[];
    const mirrored=looksMirrored(frames);if(mirrored)frames=mirror(frames,width);
    const avg=average(frames),seen={};let robotId=lay.robot.id;
    const known0=lay.corners.every(c=>c.id!==null);
    // The robot's tag not known: the four outermost tags are the corners and any tag inside them may be the robot's. One
    // inside is taken and checked once solved; several are each tried, and the one that sits best at the robot's height kept.
    if((robotId===null||robotId===undefined)&&!known0){
      const r=findRoles(avg);
      if(r.unsure||!r.corners)return calibrate(frames0,{...lay,robot:{...lay.robot,id:-1}},image,opts);// -1: no tag is the robot's; the corner checks say what is wrong
      if(!r.inside.length)return named(calibrate(frames0,{...lay,robot:{...lay.robot,id:-1}},image,opts),null);
      const tries=r.inside.slice(0,6).map(id=>({id,c:calibrate(frames0,{...lay,robot:{...lay.robot,id}},image,opts)}));
      const fits=tries.filter(t=>robotFits(t.c,lay)).sort((a,b)=>a.c.robotRmsPx-b.c.robotRmsPx);
      if(fits.length>1&&fits[1].c.robotRmsPx<1.5*fits[0].c.robotRmsPx+.3){
        const out=calibrate(frames0,{...lay,robot:{...lay.robot,id:-1}},image,opts);
        return named({...out,ok:false,camera:null,problems:[`Torque sees ${listWords(r.inside.map(String))} inside the field and cannot tell which is on the robot. Take the others off the field, then press Find the field again.`]},null);}
      if(fits.length)return named(fits[0].c,fits[0].id);
      // Nothing inside the field sits like the robot's tag: found without it, and said.
      const out=named(calibrate(frames0,{...lay,robot:{...lay.robot,id:-1}},image,opts),null);
      out.problems=[...out.problems,`Torque sees ${r.inside.length===1?`tag ${r.inside[0]}`:`tags ${listWords(r.inside.map(String))}`} inside the field, but not at the robot’s height, so it left ${r.inside.length===1?'it':'them'} out. If ${r.inside.length===1?'it is':'one is'} on the robot, check the robot’s height in Setup → Robot.`];
      return out;
    }
    if(robotId===null||robotId===undefined)robotId=-1;
    // Tags read but smaller than the reader needs to read them every time, smallest first, and the size that would read.
    const need=minPx(width,height),small=[...avg].map(([id,o])=>({id,px:tagPx(o.corners)})).filter(t=>t.px<need).sort((a,b)=>a.px-b.px);
    const tooSmall=small.length?{tags:small,needPx:need,sizeMm:sizeFor(small[0].px,lay.tagMm||TAG_MM,need)}:null;
    const fail=extra=>({ok:false,camera:null,rmsPx:null,fieldErrIn:null,seen,problems:extra?[...problems,extra]:problems,notes:[],mirrored,corners:null,tooSmall});
    let corners=lay.corners,known=corners.every(c=>c.id!==null);
    if(known){
      corners.forEach(c=>{seen[c.id]=avg.has(c.id);});
      const missing=corners.filter(c=>!seen[c.id]);
      if(missing.length)problems.push(`Torque cannot see ${listWords(missing.map(where))}. Check that ${missing.length>1?'they are':'it is'} in place and inside the camera's picture.`);
      if(corners.some(c=>c.turn===null&&!c.yawSet)){
        // How each tag sits in its piece is not known yet: it needs all four.
        if(missing.length)return fail('Torque needs all four corner tags in view the first time it finds the field.');
        const f=orderFit(corners.map(c=>c.id),avg,corners);
        corners=corners.map((c,i)=>({...c,turn:f.turns[i],yaw:90*(i+1)+90*f.turns[i]}));
      }
    }else{
      const others=[...avg.keys()].filter(id=>id!==robotId).sort((a,b)=>a-b);
      others.forEach(id=>{seen[id]=true;});
      if(others.length<4)return fail(others.length
        ?`Torque sees ${others.length===1?'one tag':`${others.length} tags`} besides the robot's (${listWords(others.map(String))}). It needs all four corner tags in view the first time it finds the field, so it can tell which corner each is on.`
        :'Torque cannot see any corner tags. Check that the four corner pieces are in place and inside the camera\'s picture.');
      const pick=others.length===4?{order:ringOrder(others,avg),unsure:false}:pickCorners(others,avg,corners);
      if(pick.unsure)return fail(`Torque sees ${others.length} tags besides the robot's (${listWords(others.map(String))}) and cannot tell which four are on the corners. Cover the others or turn them away, then press Find the field again.`);
      const f=orderFit(pick.order,avg,corners);
      corners=corners.map((c,i)=>({...c,id:pick.order[i],turn:f.turns[i],yaw:90*(i+1)+90*f.turns[i]}));
    }
    if(robotId>=0)seen[robotId]=avg.has(robotId);
    const floor=corners.map(c=>({...c,obs:avg.get(c.id)})).filter(c=>c.obs);
    let rob=avg.get(robotId)||null;
    const assignment={ids:corners.map(c=>c.id),turns:corners.map(c=>c.turn),known};
    const done=r=>({...r,mirrored,corners:assignment,tooSmall,roles:{robot:rob?robotId:null,corners:assignment.ids}});
    if(floor.length<3)return fail('Torque needs at least three of the four corner tags in view to find the field. Move or tilt the camera until it sees them.');
    if(rob&&rob.n>1&&rob.spread>2){problems.push('The robot moved while the camera was measuring, so Torque left its tag out. Keep the robot still and measure again if the camera needs it.');rob=null;}

    const cx0=(width-1)/2,cy0=(height-1)/2,H0=finite(opts.cameraHeight)&&opts.cameraHeight>0?opts.cameraHeight:null;
    const world=[],img=[];floor.forEach(c=>{tagCorners(c).forEach((X,i)=>{world.push(X);img.push(c.obs.corners[i]);});});
    const zc=floor.reduce((a,c)=>a+(c.z||0),0)/floor.length,H=homography(world,img);
    if(!H)return fail('Torque could not work out the field from the tags it sees.');

    const rb=lay.robot,robotTag=rob?{x:0,y:0,yaw:0}:null;
    const floorErr=cam=>{let s=0,n=0;floor.forEach(c=>{const w=Math.sqrt(c.obs.n)/SIGMA_PX;tagCorners(c).forEach((X,i)=>{const q=project(cam,X);if(!q){s+=1e12;n++;return;}s+=w*w*((q[0]-c.obs.corners[i][0])**2+(q[1]-c.obs.corners[i][1])**2);n++;});});return s;};
    const robotInit=cam=>{const pts=rob.corners.map(uv=>onPlane(cam,uv,rb.height));if(pts.some(p=>!p))return null;return procrustes(pts,rb.size);};
    const robotErr=(cam,pose)=>{if(!pose)return 1e12;const w=Math.sqrt(rob.n)/SIGMA_PX;let s=0;tagCorners({...pose,z:rb.height,size:rb.size}).forEach((X,i)=>{const q=project(cam,X);s+=q?w*w*((q[0]-rob.corners[i][0])**2+(q[1]-rob.corners[i][1])**2):1e12;});return s;};

    // Initial guess: decompose H across 40°–130° horizontal field of view, keep the best.
    let best=null;
    for(let fov=40;fov<=130;fov+=.5){
      const f=width/2/Math.tan(fov/2*D2R),cam=fromHomography(H,f,cx0,cy0,width,height);
      // The homography is of the corner tags' plane, z = zc: move the camera up by it.
      cam.t=sub(cam.t,scale([cam.R[0][2],cam.R[1][2],cam.R[2][2]],zc));
      if(!(centre(cam)[2]>zc+1))continue; // a camera under the tags sees them from below
      let score=floorErr(cam);
      if(rob)score+=robotErr(cam,robotInit(cam));
      if(H0)score+=((centre(cam)[2]-H0)/1)**2;
      if(!best||score<best.score)best={score,cam};
    }
    if(!best)return fail('The tags Torque sees do not fit a camera above the field. Check that the corner pieces are where Tags says they are.');

    // Bundle: f, k1, k2, R, t (and cx, cy when well conditioned), plus the robot tag's pose when seen.
    // lens: which distortion terms are free ('k12', 'k1' or 'none'; fixed ones stay where start has them).
    const run=(start,fitCentre,lens='k12')=>{
      const names=['f',...(lens==='none'?[]:lens==='k1'?['k1']:['k1','k2']),'w0','w1','w2','t0','t1','t2'];
      if(fitCentre)names.push('cx','cy');
      if(rob)names.push('rx','ry','ryaw');
      const fn=s=>{
        const out=[];
        floor.forEach(c=>{const w=Math.sqrt(c.obs.n)/SIGMA_PX;tagCorners(c).forEach((X,i)=>{const q=project(s,X);if(!q){out.push(1e4,1e4);return;}out.push(w*(q[0]-c.obs.corners[i][0]),w*(q[1]-c.obs.corners[i][1]));});});
        if(rob){const w=Math.sqrt(rob.n)/SIGMA_PX;tagCorners({...s.robot,z:rb.height,size:rb.size}).forEach((X,i)=>{const q=project(s,X);if(!q){out.push(1e4,1e4);return;}out.push(w*(q[0]-rob.corners[i][0]),w*(q[1]-rob.corners[i][1]));});}
        if(lens!=='none')out.push(s.k1/.5);if(lens==='k12')out.push(s.k2/.5); // weak prior: lenses are rarely far from k = 0
        if(H0)out.push((centre(s)[2]-H0)/1);
        return out;
      };
      // Step in scaled units so f (hundreds of px) and rotation (radians) move comparably.
      const step=(s,d)=>{
        const o={...s,t:[...s.t],robot:s.robot&&{...s.robot}};
        names.forEach((k,i)=>{const x=d[i];if(!x)return;
          if(k==='f')o.f=s.f*(1+x*.01);
          else if(k==='k1')o.k1=s.k1+x*.01;else if(k==='k2')o.k2=s.k2+x*.01;
          else if(k==='cx')o.cx=s.cx+x;else if(k==='cy')o.cy=s.cy+x;
          else if(k[0]==='t')o.t[+k[1]]=s.t[+k[1]]+x;
          else if(k==='rx')o.robot.x=s.robot.x+x;else if(k==='ry')o.robot.y=s.robot.y+x;else if(k==='ryaw')o.robot.yaw=s.robot.yaw+x;
        });
        const w=[d[names.indexOf('w0')]||0,d[names.indexOf('w1')]||0,d[names.indexOf('w2')]||0].map(x=>x*.001);
        if(w.some(Boolean))o.R=mulMM(expRot(w),s.R);
        return o;
      };
      const fit=lm(start,names.length,fn,step,{iterations:300,h:1e-4});
      return {...fit,names,step,lens};
    };
    const start={...best.cam,robot:rob?robotInit(best.cam)||{x:lay.field.w/2,y:lay.field.h/2,yaw:0}:null};
    // Covariance in the step's scaled units (σ of each corner taken as SIGMA_PX per averaged frame).
    const covOf=f=>invSym(normalMatrix(f.J));
    const sd=(f,C,name,unit)=>{const i=f.names.indexOf(name);return i<0?0:C?Math.sqrt(Math.max(0,C[i][i]))*unit:Infinity;};
    // Distortion is only measurable when the tags sit at different distances from the middle of the
    // picture. A camera straight over the middle sees all four at the same distance, where a bend in the
    // lens and the focal length look the same; then k2, and if need be k1, are held at 0 and a note says so.
    let fit=run(start,false,'k12'),cov=covOf(fit),notes=[];
    if(sd(fit,cov,'k1',.01)>.03||sd(fit,cov,'k2',.01)>.1){
      fit=run({...fit.state,k2:0},false,'k1');cov=covOf(fit);
      if(sd(fit,cov,'k1',.01)>.03){fit=run({...fit.state,k1:0,k2:0},false,'none');cov=covOf(fit);
        notes.push('The corner tags all sit about the same distance from the middle of the picture, so Torque could not measure how much the lens bends straight lines and assumed it does not. With a wide-angle lens the robot may read up to an inch off between the corners.');}
    }
    const fc=opts.fitCentre===undefined?'auto':opts.fitCentre;
    if(fc===true||fc==='auto'){
      const free=run(fit.state,true,fit.lens),C=covOf(free),ix=free.names.indexOf('cx'),iy=free.names.indexOf('cy');
      const sx=C?Math.sqrt(Math.max(0,C[ix][ix])):Infinity,sy=C?Math.sqrt(Math.max(0,C[iy][iy])):Infinity;
      if(fc===true||(sx<10&&sy<10&&fit.cost-free.cost>9)){fit=free;cov=C;}
    }
    const s=fit.state,cam=finishCamera(s);

    // Conditioning: how sure is the fit of the camera's height, its focal length, and where a robot tag
    // at the robot's height would land? A near-null direction (straight down, floor only) shows up here.
    const grad=g=>{const n=fit.names.length,h=1e-4,out=[];for(let j=0;j<n;j++){const e=Array(n).fill(0);e[j]=h;const a=g(fit.step(s,e));e[j]=-h;const b=g(fit.step(s,e));out.push(a===null||b===null?NaN:(a-b)/(2*h));}return out;};
    const sigma=g=>{if(!cov)return Infinity;const v=grad(g);if(v.some(x=>!finite(x)))return Infinity;let q=0;for(let i=0;i<v.length;i++)for(let j=0;j<v.length;j++)q+=v[i]*cov[i][j]*v[j];return Math.sqrt(Math.max(0,q));};
    const sigmaHeight=sigma(c=>centre(c)[2]),sigmaF=sigma(c=>c.f)/s.f;
    const zr=Math.max(rb.height||0,6),W=lay.field.w,Hh=lay.field.h;
    let sigmaPose=0;
    [[.5,.5],[.15,.15],[.85,.15],[.85,.85],[.15,.85],[.5,.15],[.5,.85],[.15,.5],[.85,.5],[.33,.33],[.67,.67]].map(([a,b])=>[W*a,Hh*b]).forEach(([x,y])=>{
      const uv=project(s,[x,y,zr]);if(!uv)return;
      const sx=sigma(c=>{const p=onPlane(c,uv,zr);return p?p[0]:null;}),sy=sigma(c=>{const p=onPlane(c,uv,zr);return p?p[1]:null;});
      sigmaPose=Math.max(sigmaPose,Math.hypot(sx,sy));
    });
    // Relative checks too: far along a null direction (a camera "miles" up with a huge focal length) the
    // linearised pose error looks small while the answer is wrong.
    const conditioned=finite(sigmaPose)&&sigmaPose<.75&&sigmaF<.15&&sigmaHeight<.15*Math.max(1,centre(s)[2]);

    // Errors: pixel RMS over the averaged corners, and the same mapped onto the floor in inches.
    let se=0,n=0,fe=0,fn=0;
    floor.forEach(c=>tagCorners(c).forEach((X,i)=>{const q=project(cam,X);if(q){se+=(q[0]-c.obs.corners[i][0])**2+(q[1]-c.obs.corners[i][1])**2;n++;}const p=onPlane(cam,c.obs.corners[i],X[2]);if(p){fe+=(p[0]-X[0])**2+(p[1]-X[1])**2;fn++;}}));
    if(rob)tagCorners({...s.robot,z:rb.height,size:rb.size}).forEach((X,i)=>{const q=project(cam,X);if(q){se+=(q[0]-rob.corners[i][0])**2+(q[1]-rob.corners[i][1])**2;n++;}});
    let rse=0;if(rob)tagCorners({...s.robot,z:rb.height,size:rb.size}).forEach((X,i)=>{const q=project(cam,X);rse+=q?(q[0]-rob.corners[i][0])**2+(q[1]-rob.corners[i][1])**2:1e6;});
    const rmsPx=Math.sqrt(se/Math.max(1,n)),fieldErrIn=Math.sqrt(fe/Math.max(1,fn)),robotRmsPx=rob?Math.sqrt(rse/4):null;
    // How well the robot's tag would fit lying on the floor instead, with this camera: a tag on the floor fits there better
    // than at the robot's height, the robot's own the other way round.
    const robotFloorPx=rob&&rb.height>2?fitFlat(cam,rob.corners,rb.size,0):null;
    cam.sigma={heightIn:sigmaHeight,focal:sigmaF,poseIn:sigmaPose};
    cam.usedRobotTag=!!rob;cam.usedHeight=!!H0;cam.lensFit=fit.lens;cam.mirrored=mirrored;
    if(rob)cam.robot=robotFromTag(s.robot,rb);

    if(!conditioned){
      const down=cam.tiltDeg<25;
      let text;
      if(!rob&&!H0)text=down
        ?'The camera is looking almost straight down, so Torque cannot tell from the corner tags alone how high it is. Stand the robot on the field with its tag in view and measure again, or type the camera\'s height above the floor.'
        :'Torque cannot tell from the corner tags alone how high the camera is or how wide its lens is. Stand the robot on the field with its tag in view and measure again, or type the camera\'s height above the floor.';
      else text='Torque still cannot tell how high the camera is. Measure the camera\'s height above the floor and type it in, or tilt the camera so it looks at the field from the side.';
      return {...fail(text),camera:null,rmsPx,robotRmsPx,robotFloorPx,fieldErrIn,conditioning:cam.sigma,notes,corners:assignment,roles:{robot:rob?robotId:null,corners:assignment.ids},unsolved:cam};
    }
    if(rmsPx>3)problems.push(`The tags do not line up with the camera's picture as well as they should (off by ${rmsPx.toFixed(1)} pixels). Check that the corner pieces sit as Tags says, flat and square on their corners, and that the camera did not move.`);
    return done({ok:rmsPx<=3,camera:cam,rmsPx,robotRmsPx,robotFloorPx,fieldErrIn,seen,problems,notes});
  }
  // A result's roles said plainly: robot the tag found on the robot (null: none).
  function named(c,robot){return {...c,roles:c.corners?{robot,corners:c.corners.ids}:null};}
  // Whether the tag tried as the robot's sits like it once solved: its corners land within 2 px (or 3 times the corners'
  // error) at the robot's height, closer than they would lying on the floor, and the robot's middle is on the field.
  function robotFits(c,lay){const p=(c.camera||c.unsolved)?.robot;if(!p||!finite(c.robotRmsPx))return false;
    const m=8,W=lay.field.w,H=lay.field.h,floor=finite(c.robotFloorPx)?c.robotRmsPx<c.robotFloorPx:true;
    return floor&&c.robotRmsPx<=Math.max(2,3*c.rmsPx)&&p.x>-m&&p.x<W+m&&p.y>-m&&p.y<H+m;}
  // The pixel error of a flat tag of this size at height z that best fits four corners, the camera held still.
  function fitFlat(cam,corners,size,z){
    const pts=corners.map(uv=>onPlane(cam,uv,z));if(pts.some(p=>!p))return Infinity;
    const fn=s=>{const out=[];tagCorners({...s,z,size}).forEach((X,i)=>{const q=project(cam,X);if(!q){out.push(1e6,1e6);return;}out.push(q[0]-corners[i][0],q[1]-corners[i][1]);});return out;};
    const fit=lm(procrustes(pts,size),3,fn,(s,d)=>({x:s.x+d[0],y:s.y+d[1],yaw:s.yaw+d[2]*R2D}),{iterations:30,h:1e-5});
    return Math.sqrt(fit.cost/4);}

  // Which tag is which, from the picture alone: the corners are the four outermost tags (the corners of the tags' convex
  // hull, or the four spanning the biggest area that fit corner pieces where the hull has more), the rest inside them may be
  // the robot's. dets: one frame's detections, or average()'s Map. → {corners: [ids] in order round the picture | null,
  // inside: [ids], outside: [ids], robot: the only id inside | null, unsure}
  function findRoles(dets){
    const obs=dets instanceof Map?dets:new Map((dets||[]).filter(d=>d&&Array.isArray(d.corners)&&d.corners.length===4).map(d=>[d.id,{corners:d.corners}]));
    const ids=[...obs.keys()].sort((a,b)=>a-b),none={corners:null,inside:[],outside:[],robot:null,unsure:false};
    if(ids.length<4)return none;
    const mid=id=>middle(obs.get(id).corners);
    let order=null,unsure=false;
    if(ids.length===4)order=ringOrder(ids,obs);
    else{const hull=convexHull(ids.map(id=>({id,p:mid(id)})));
      if(hull.length===4)order=ringOrder(hull.map(h=>h.id),obs);
      else{const pick=pickCorners(ids,obs,layout().corners);order=pick?.order||null;unsure=!!pick?.unsure;}}
    if(!order)return none;
    const quad=order.map(mid),rest=ids.filter(id=>!order.includes(id)),inside=rest.filter(id=>insidePolygon(mid(id),quad)),outside=rest.filter(id=>!inside.includes(id));
    return {corners:order,inside,outside,robot:inside.length===1?inside[0]:null,unsure};
  }
  // Convex hull of [{id, p:[u,v]}] (Andrew's monotone chain), the points on it in order.
  function convexHull(pts){
    const p=[...pts].sort((a,b)=>a.p[0]-b.p[0]||a.p[1]-b.p[1]);if(p.length<3)return p;
    const x=(o,a,b)=>(a.p[0]-o.p[0])*(b.p[1]-o.p[1])-(a.p[1]-o.p[1])*(b.p[0]-o.p[0]),lo=[],hi=[];
    for(const q of p){while(lo.length>=2&&x(lo.at(-2),lo.at(-1),q)<=0)lo.pop();lo.push(q);}
    for(const q of [...p].reverse()){while(hi.length>=2&&x(hi.at(-2),hi.at(-1),q)<=0)hi.pop();hi.push(q);}
    return [...lo.slice(0,-1),...hi.slice(0,-1)];
  }
  function insidePolygon([x,y],poly){let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [xi,yi]=poly[i],[xj,yj]=poly[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)inside=!inside;}return inside;}

  // Red against blue along the field's sides. cam: a camera found with the corners in a provisional order (its field frame
  // one of the four rotations of the real one); picture: {data (RGBA), width, height} as the camera sees it, in the same
  // pixels as the tags were read in (turned back when the camera mirrors, as cam.mirrored says). Each side's strip just
  // inside the wall (1 to 12 in in, the middle 70% of its length) is sampled for how much redder than blue it is. The
  // reddest side is red's alliance when the side opposite is the bluest and both stand clear of the other two.
  // → {side: 0 bottom, 1 right, 2 top, 3 left (red's, in cam's frame) | null, sure, scores: [4]}. Red's left is then
  // provisional corner `side` (corners run bottom-left, bottom-right, top-right, top-left).
  function allianceSide(cam,picture,{field={w:FIELD,h:FIELD},margin=.06}={}){
    const {data,width:w,height:h}=picture||{},out={side:null,sure:false,scores:[0,0,0,0]};
    if(!cam||!data||!(w>0&&h>0))return out;
    const W=field.w,H=field.h,mir=!!cam.mirrored;
    const at=(side,a,d)=>side===0?[a*W,d]:side===1?[W-d,a*H]:side===2?[W-a*W,H-d]:[d,H-a*H];
    const scores=[0,1,2,3].map(side=>{let rb=0,lum=0,n=0;
      for(let i=0;i<=20;i++)for(const d of [1.5,3,4.5,6,7.5,9,10.5,12]){const [x,y]=at(side,.15+.7*i/20,d),q=project(cam,[x,y,0]);if(!q)continue;
        let u=Math.round(mir?w-1-q[0]:q[0]),v=Math.round(q[1]);if(u<0||v<0||u>=w||v>=h)continue;const k=(v*w+u)*4;
        rb+=data[k]-data[k+2];lum+=data[k]+data[k+1]+data[k+2];n++;}
      return n>=20?rb/Math.max(1,lum/3):NaN;});
    out.scores=scores;if(scores.some(x=>!finite(x)))return out;
    const red=scores.indexOf(Math.max(...scores)),blue=(red+2)%4,others=[0,1,2,3].filter(i=>i!==red&&i!==blue);
    const sure=scores[blue]===Math.min(...scores)&&scores[red]-Math.max(...others.map(i=>scores[i]))>margin&&Math.min(...others.map(i=>scores[i]))-scores[blue]>margin;
    return {side:sure?red:null,sure,scores};
  }

  // The team said which tag is at red's left: the same answer turned so that tag is on the bottom-left corner. How each tag
  // sits in its piece does not change. → {ids, turns, known: true}, or null when that tag is not a corner tag.
  function relabel(corners,redLeftId){
    const j=corners?.ids?.indexOf(redLeftId);if(!(j>=0))return null;
    const rot=a=>[0,1,2,3].map(i=>a?.[(i+j)%4]??null);return {ids:rot(corners.ids),turns:rot(corners.turns),known:true};
  }

  // ---------- is the camera good enough? ----------
  // A tag's size in the picture: the side of a square with its area, in pixels.
  const tagPx=q=>Math.sqrt(Math.abs(shoelace(q)));
  // The tag size (mm, the white border's outside, in 5 mm steps) at which a tag now `px` across, `tagMm` big, would be `need`.
  const sizeFor=(px,tagMm,need=MIN_PX)=>Math.ceil(need*tagMm/Math.max(px,1e-6)/5)*5;
  // With nothing read, a guess from the picture alone: the field (with its walls) fills the picture's short side.
  const sizeForPicture=(width,height)=>Math.ceil(minPx(width,height)/(Math.min(width,height)/((FIELD+2*WALL_T)*25.4))/BLACK/5)*5;
  // How big each corner tag, and the robot's tag at its farthest from the camera, show in a found camera's picture.
  // → {corners: [{index, id, px}], robot: px}
  function tagSizes(cam,lay){
    lay=lay&&lay.robot?lay:layout(lay);
    const px=p=>{const q=tagCorners(p).map(X=>project(cam,X));return q.some(x=>!x)?0:tagPx(q);};
    let robot=Infinity;
    for(const x of [9,40,72,104,135])for(const y of [9,40,72,104,135])for(const yaw of [0,45])robot=Math.min(robot,px({x,y,z:lay.robot.height,yaw,size:lay.robot.size}));
    return {corners:lay.corners.map(c=>({index:c.index,id:c.id,px:px(c)})),robot};
  }

  return {layout,cornerPiece,cornerZ,tagCorners,project,ray,onPlane,undistort,describe,lookAt,calibrate,relabel,findRoles,allianceSide,mirror,looksMirrored,robotPose,precision,homography,robotFromTag,tagFromRobot,
    tagPx,minPx,sizeFor,sizeForPicture,tagSizes,FIELD,MM,WALL_H,WALL_T,TAG_MM,BLACK,MIN_PX,CORNER_NAMES};
});
