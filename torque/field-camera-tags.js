(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.DeckFieldTags=value;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Calibrate → Field camera: AprilTag 36h11 in pure JavaScript, in pixels only (the camera geometry lives elsewhere).
  //  - cells(id) draws a tag as a 10×10 grid, exactly as Torque's 3D view does.
  //  - detect(gray,w,h,opts) finds tags in a grey camera frame and returns their outer black-border corners.
  //  - synth(opts) renders tags, flat shapes (walls, the corner pieces' arms) and an FTC floor through any forward projection:
  //    the tests' camera and the simulated overhead camera.
  //  - printSheet(id,sizeIn) is an SVG in real inches for teams to print.
  //
  // Image coordinates: u to the right, v down, and integer (u,v) is the centre of that pixel (OpenCV style),
  // so pixel (0,0) covers [-0.5,0.5]².
  //
  // Tag corners follow AprilTag's convention, in the tag's own frame as printed upright with x right and y up:
  // 0 = lower-left (−s/2,−s/2), 1 = lower-right (+s/2,−s/2), 2 = upper-right (+s/2,+s/2), 3 = upper-left (−s/2,+s/2),
  // where s is the side of the black square. On the 10×10 grid (gx = column, gy = row, growing down, white ring included)
  // the black square is [1,9]² and the corners are 0 → (1,9), 1 → (9,9), 2 → (9,1), 3 → (1,1).

  // Bit placement: BIT_X/BIT_Y match AprilTag 3's tag36h11.c bit_x/bit_y; bit 0 is the code's most significant bit and
  // 1 means white. The codes are the official table of all 587 in ui/field-camera-36h11.js (DeckFieldTags36h11 on a page
  // or in a worker, which loads it first; require in Node). Never add a code that was not copied from an official 36h11 table.
  const BIT_X=[1,2,3,4,5,2,3,4,3,6,6,6,6,6,5,5,5,4,6,5,4,3,2,5,4,3,4,1,1,1,1,1,2,2,2,3];
  const BIT_Y=[1,1,1,1,1,2,2,2,3,1,2,3,4,5,2,3,4,3,6,6,6,6,6,5,5,5,4,6,5,4,3,2,5,4,3,4];
  const CODES=globalThis.DeckFieldTags36h11||(typeof module==='object'&&module.exports&&typeof require==='function'?require('./field-camera-36h11.js'):null);
  if(!CODES||CODES.length!==587)throw new Error('Field camera tags: load field-camera-36h11.js before field-camera-tags.js');
  const CORNER_GRID=[[1,9],[9,9],[9,1],[1,1]];

  function cells(id,codes=CODES){
    const code=codes[id];
    if(code===undefined)throw new Error(`Field camera tags: no 36h11 code for tag ${id}`);
    const g=new Uint8Array(100).fill(1);
    for(let r=0;r<8;r++)for(let c=0;c<8;c++)g[(r+1)*10+c+1]=0;
    for(let e=0;e<36;e++)g[(BIT_Y[e]+1)*10+BIT_X[e]+1]=Math.floor(code/2**(35-e))%2;
    return g;
  }

  // ---- Code table: each code as two 18-bit halves, in all four quarter turns ----
  const rotateCw=g=>{const o=new Uint8Array(100);for(let r=0;r<10;r++)for(let c=0;c<10;c++)o[r*10+c]=g[(9-c)*10+r];return o;};
  const halves=g=>{let hi=0,lo=0;for(let e=0;e<36;e++){const b=g[(BIT_Y[e]+1)*10+BIT_X[e]+1]&1;if(e<18)hi=hi*2+b;else lo=lo*2+b;}return [hi,lo];};
  const tables=new WeakMap();
  function codeTable(codes){
    let t=tables.get(codes);if(t)return t;
    const ids=Object.keys(codes).map(Number),n=ids.length;
    t={id:Int32Array.from(ids),hi:new Int32Array(n*4),lo:new Int32Array(n*4)};
    ids.forEach((id,i)=>{let g=cells(id,codes);for(let r=0;r<4;r++){const [hi,lo]=halves(g);t.hi[i*4+r]=hi;t.lo[i*4+r]=lo;g=rotateCw(g);}});
    tables.set(codes,t);return t;
  }
  const pop=x=>{x-=(x>>>1)&0x55555555;x=(x&0x33333333)+((x>>>2)&0x33333333);return (((x+(x>>>4))&0x0f0f0f0f)*0x01010101)>>>24;};

  // ---- Small geometry helpers ----
  // Homography taking src[i] to dst[i] (4 points each), as 9 numbers, row major, h[8]=1.
  function homography(src,dst){
    const A=[];
    for(let i=0;i<4;i++){
      const [x,y]=src[i],[u,v]=dst[i];
      A.push([x,y,1,0,0,0,-u*x,-u*y,u]);A.push([0,0,0,x,y,1,-v*x,-v*y,v]);
    }
    for(let c=0;c<8;c++){
      let p=c;for(let r=c+1;r<8;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;
      if(Math.abs(A[p][c])<1e-12)return null;
      [A[c],A[p]]=[A[p],A[c]];
      for(let r=0;r<8;r++){if(r===c)continue;const f=A[r][c]/A[c][c];if(f)for(let k=c;k<9;k++)A[r][k]-=f*A[c][k];}
    }
    const h=new Float64Array(9);for(let i=0;i<8;i++)h[i]=A[i][8]/A[i][i];h[8]=1;return h;
  }
  const applyH=(h,x,y)=>{const w=h[6]*x+h[7]*y+h[8];return [(h[0]*x+h[1]*y+h[2])/w,(h[3]*x+h[4]*y+h[5])/w];};
  function diagonalCross(q){
    const [a,b,c,d]=q,r=[c[0]-a[0],c[1]-a[1]],s=[d[0]-b[0],d[1]-b[1]],den=r[0]*s[1]-r[1]*s[0];
    if(Math.abs(den)<1e-12)return [(a[0]+b[0]+c[0]+d[0])/4,(a[1]+b[1]+c[1]+d[1])/4];
    const t=((b[0]-a[0])*s[1]-(b[1]-a[1])*s[0])/den;return [a[0]+t*r[0],a[1]+t*r[1]];
  }
  const area=q=>{let s=0;for(let i=0;i<4;i++){const a=q[i],b=q[(i+1)&3];s+=a[0]*b[1]-b[0]*a[1];}return s/2;};

  function bilinear(img,w,h,x,y){
    if(!(x>=0&&y>=0&&x<=w-1&&y<=h-1))return NaN;
    let x0=x|0,y0=y|0;if(x0>=w-1)x0=w-2;if(y0>=h-1)y0=h-2;
    const fx=x-x0,fy=y-y0,i=y0*w+x0;
    return (img[i]*(1-fx)+img[i+1]*fx)*(1-fy)+(img[i+w]*(1-fx)+img[i+w+1]*fx)*fy;
  }

  // ---- Detection ----
  // 1. Optional decimation (block mean). 2. Adaptive threshold from the min and max of 4×4 tiles over a 3×3 tile
  // neighbourhood; low-contrast places are left unknown so plain foam tiles and noise segment to nothing.
  // 3. Dark pixels grouped by runs and union-find. 4. Each component's outline (row extremes) gives four corners by
  // farthest-point picking, checked for size, shape, straight sides and fill. 5. Edges refined at full resolution with
  // sub-pixel steps (a curved fit, so lens distortion does not bias the corners). 6. The 10×10 cells read through the
  // homography, sharpened when cells are small (as AprilTag 3's decode_sharpening, against blur): black border, white
  // ring, 36 bits matched against all 587 codes in four turns (a popcount scan of about 2,350 words, about 3 µs a quad on an M5).
  //
  // Options: ids (only these are returned; the rest of the table still decodes, so a near miss never lands on a wanted id),
  // codes (another id → code table), maxHamming (2; the family is 11 apart, so 2 leaves 9 bits of room), decimate
  // (1, 2, … or 'auto': 2 above 6 megapixels, so a 4K frame's quad search runs at 1920×1080 while edges and bits stay at
  // full resolution; 4K tags of 24 px or more still read), minSize (10: the smallest black square searched for, full-
  // resolution px), minContrast (20 grey levels), sharpen (default 1 at 2 px a cell easing to 0 at 5 px a cell).
  // Reliable sizes (the black square in px, 98% or more of 300 random placements; tests/field-camera-tags.test.cjs checks a
  // few): clean or the simulated camera's noise 2 + blur 0.6, 12 px; noise 4 + blur 1, 16 px; at decimate 2, 24 px.
  const autoDecimate=(W,H)=>W*H>6e6?2:1;
  function detect(gray,width,height,opts={}){
    const W=width|0,H=height|0;
    if(!gray||gray.length<W*H)throw new Error('Field camera tags: the image is smaller than width × height');
    const codes=opts.codes||CODES,table=codeTable(codes),maxHam=opts.maxHamming??2;
    const want=opts.ids==null?null:new Set(Array.from(opts.ids,Number));
    const d=opts.decimate==='auto'?autoDecimate(W,H):Math.max(1,Math.floor(opts.decimate||1));
    const minContrast=opts.minContrast??20;
    // 1. decimate
    let img=gray,w=W,h=H;
    if(d>1){
      w=Math.floor(W/d);h=Math.floor(H/d);img=new Uint8Array(w*h);
      const n=d*d;for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0;for(let j=0;j<d;j++){const o=(y*d+j)*W+x*d;for(let i=0;i<d;i++)s+=gray[o+i];}img[y*w+x]=(s/n+.5)|0;}
    }
    // 2. threshold
    const T=4,tw=Math.ceil(w/T),th=Math.ceil(h/T),tmin=new Uint8Array(tw*th),tmax=new Uint8Array(tw*th);
    for(let ty=0;ty<th;ty++)for(let tx=0;tx<tw;tx++){
      let mn=255,mx=0;const y1=Math.min(h,ty*T+T),x1=Math.min(w,tx*T+T);
      for(let y=ty*T;y<y1;y++){const o=y*w;for(let x=tx*T;x<x1;x++){const v=img[o+x];if(v<mn)mn=v;if(v>mx)mx=v;}}
      tmin[ty*tw+tx]=mn;tmax[ty*tw+tx]=mx;
    }
    const nmin=new Uint8Array(tw*th),nmax=new Uint8Array(tw*th);
    for(let ty=0;ty<th;ty++)for(let tx=0;tx<tw;tx++){
      let mn=255,mx=0;
      for(let j=Math.max(0,ty-1);j<=Math.min(th-1,ty+1);j++)for(let i=Math.max(0,tx-1);i<=Math.min(tw-1,tx+1);i++){const k=j*tw+i;if(tmin[k]<mn)mn=tmin[k];if(tmax[k]>mx)mx=tmax[k];}
      nmin[ty*tw+tx]=mn;nmax[ty*tw+tx]=mx;
    }
    const dark=new Uint8Array(w*h);
    for(let y=0;y<h;y++){const ty=(y/T)|0,o=y*w;for(let x=0;x<w;x++){const k=ty*tw+((x/T)|0),mn=nmin[k],mx=nmax[k];if(mx-mn>=minContrast&&img[o+x]*2<mn+mx)dark[o+x]=1;}}
    // 3. runs and union-find (8-connected)
    let cap=4096,rx0=new Int32Array(cap),rx1=new Int32Array(cap),ry=new Int32Array(cap),par=new Int32Array(cap),nr=0;
    const grow=()=>{cap*=2;const g=a=>{const b=new Int32Array(cap);b.set(a);return b;};rx0=g(rx0);rx1=g(rx1);ry=g(ry);par=g(par);};
    const find=a=>{while(par[a]!==a){par[a]=par[par[a]];a=par[a];}return a;};
    let prevStart=0,prevEnd=0;
    for(let y=0;y<h;y++){
      const o=y*w,start=nr;let x=0,p=prevStart;
      while(x<w){
        if(!dark[o+x]){x++;continue;}
        const x0=x;while(x<w&&dark[o+x])x++;
        if(nr===cap)grow();
        rx0[nr]=x0;rx1[nr]=x;ry[nr]=y;par[nr]=nr;
        while(p<prevEnd&&rx1[p]<x0)p++;
        for(let q=p;q<prevEnd&&rx0[q]<=x;q++){const a=find(q),b=find(nr);if(a!==b){if(a<b)par[b]=a;else par[a]=b;}}
        nr++;
      }
      prevStart=start;prevEnd=nr;
    }
    // component stats
    const stats=new Map();
    for(let r=0;r<nr;r++){
      const root=find(r);let s=stats.get(root);
      if(!s){s={n:0,x0:1e9,x1:-1,y0:ry[r],y1:ry[r],runs:[]};stats.set(root,s);}
      s.n+=rx1[r]-rx0[r];if(rx0[r]<s.x0)s.x0=rx0[r];if(rx1[r]>s.x1)s.x1=rx1[r];s.y1=ry[r];s.runs.push(r);
    }
    const minSide=Math.max(4,(opts.minSize??10)/d),out=[];
    for(const s of stats.values()){
      const bw=s.x1-s.x0,bh=s.y1-s.y0+1;
      if(bw<minSide||bh<minSide||s.x0<=0||s.y0<=0||s.x1>=w||s.y1>=h-1)continue;
      if(s.n<minSide*minSide*.15)continue;
      const quad=fitQuad(s,rx0,rx1,ry,minSide);
      if(!quad)continue;
      const full=quad.map(([x,y])=>[(x+.5)*d-.5,(y+.5)*d-.5]);
      const det=refineAndDecode(gray,W,H,full,table,maxHam,d,opts);
      if(det&&(!want||want.has(det.id)))out.push(det);
    }
    // one detection per id and place
    out.sort((a,b)=>a.hamming-b.hamming||b.margin-a.margin);
    const kept=[];
    for(const t of out){
      const side=Math.sqrt(Math.abs(area(t.corners)));
      if(!kept.some(k=>k.id===t.id&&Math.hypot(k.center[0]-t.center[0],k.center[1]-t.center[1])<side*.5))kept.push(t);
    }
    return kept;
  }

  // Four corners of a dark component from its outline, or null when it is not a tag-like quad.
  function fitQuad(s,rx0,rx1,ry,minSide){
    // row extremes as pixel edges (outer outline)
    const pts=[];let row=-1,lo=0,hi=0;
    const flush=()=>{if(row>=0){pts.push([lo-.5,row],[hi-.5,row]);}};
    for(const r of s.runs){if(ry[r]!==row){flush();row=ry[r];lo=rx0[r];hi=rx1[r];}else{if(rx0[r]<lo)lo=rx0[r];if(rx1[r]>hi)hi=rx1[r];}}
    flush();
    // top and bottom rows give the whole near-horizontal edges' ends; nudge them to the pixel edge
    const n=pts.length;if(n<8)return null;
    let cx=0,cy=0;for(const p of pts){cx+=p[0];cy+=p[1];}cx/=n;cy/=n;
    const far=(fx,fy)=>{let b=-1,bi=0;for(let i=0;i<n;i++){const dx=pts[i][0]-fx,dy=pts[i][1]-fy,dd=dx*dx+dy*dy;if(dd>b){b=dd;bi=i;}}return bi;};
    const a=pts[far(cx,cy)],c=pts[far(a[0],a[1])];
    const ex=c[0]-a[0],ey=c[1]-a[1],diag=Math.hypot(ex,ey);if(diag<minSide)return null;
    let bmax=0,bmin=0,b=null,dd=null;
    for(const p of pts){const sd=(ex*(p[1]-a[1])-ey*(p[0]-a[0]))/diag;if(sd>bmax){bmax=sd;b=p;}if(sd<bmin){bmin=sd;dd=p;}}
    if(!b||!dd||bmax<diag*.1||-bmin<diag*.1)return null;
    let q=[a,b,c,dd];
    if(area(q)<0)q=[a,dd,c,b];
    // shape: sides, angles, convexity
    const L=[0,1,2,3].map(i=>Math.hypot(q[(i+1)&3][0]-q[i][0],q[(i+1)&3][1]-q[i][1]));
    const Lmin=Math.min(...L),Lmax=Math.max(...L);
    if(Lmin<minSide*.7||Lmax>Lmin*5)return null;
    for(let i=0;i<4;i++){
      const p=q[(i+3)&3],m=q[i],nx=q[(i+1)&3];
      const ux=p[0]-m[0],uy=p[1]-m[1],vx=nx[0]-m[0],vy=nx[1]-m[1];
      const cos=(ux*vx+uy*vy)/Math.hypot(ux,uy)/Math.hypot(vx,vy);
      if(Math.abs(cos)>.9)return null;
      if(ux*vy-uy*vx>0)return null;// all turns one way (positive area means the cross at each vertex, prev→cur→next, is negative here)
    }
    // straight sides: outline points lie near the quad's boundary
    const tol=Math.max(2,.08*(Lmin+Lmax)/2);let bad=0;
    for(const p of pts){
      let best=1e9;
      for(let i=0;i<4;i++){
        const A=q[i],B=q[(i+1)&3],vx=B[0]-A[0],vy=B[1]-A[1],l2=vx*vx+vy*vy;
        let t=((p[0]-A[0])*vx+(p[1]-A[1])*vy)/l2;t=t<0?0:t>1?1:t;
        const dx=A[0]+t*vx-p[0],dy=A[1]+t*vy-p[1],dist=dx*dx+dy*dy;if(dist<best)best=dist;
      }
      if(best>tol*tol)bad++;
    }
    if(bad>Math.max(3,n*.08))return null;
    const fill=s.n/area(q);
    if(fill<.03||fill>1.3)return null;// big tags leave their cells' middles unknown, so fill can be low
    // the outline runs through the top and bottom rows' centres: push each corner half a pixel outward
    const mx=(q[0][0]+q[1][0]+q[2][0]+q[3][0])/4,my=(q[0][1]+q[1][1]+q[2][1]+q[3][1])/4;
    return q.map(([x,y])=>{const l=Math.hypot(x-mx,y-my)||1;return [x+(x-mx)/l*.5,y+(y-my)/l*.5];});
  }

  // Sub-pixel edge points along each side, a line or curve fitted to each, and corners where neighbours meet.
  // radius(cell) gives the search distance for an edge whose border cell is `cell` pixels deep.
  function refineEdges(gray,W,H,q,radius){
    const fits=[],qa=Math.abs(area(q)),len=i=>Math.hypot(q[(i+1)&3][0]-q[i][0],q[(i+1)&3][1]-q[i][1]);
    for(let i=0;i<4;i++){
      const A=q[i],B=q[(i+1)&3],vx=B[0]-A[0],vy=B[1]-A[1],L=Math.hypot(vx,vy);
      const cell=qa/((L+len((i+2)&3))/2)/8,rad=radius(cell);
      const ux=vx/L,uy=vy/L,nx=uy,ny=-ux;// outward normal for positive-area order in v-down images
      const m=Math.max(6,Math.min(80,Math.round(L/1.5))),pts=[];
      const step=.25,K=Math.ceil(rad/step),prof=new Float64Array(2*K+1);
      for(let j=0;j<m;j++){
        const t=.08+.84*(j+.5)/m,px=A[0]+vx*t,py=A[1]+vy*t;let ok=true;
        for(let k=-K;k<=K;k++){const v=bilinear(gray,W,H,px+nx*k*step,py+ny*k*step);if(v!==v){ok=false;break;}prof[k+K]=v;}
        if(!ok)continue;
        let best=0,bk=-1;for(let k=1;k<2*K;k++){const g=prof[k+1]-prof[k-1];if(g>best){best=g;bk=k;}}
        // an edge through a pixel centre is a straight ramp in the bilinear profile: take the middle of the steepest run
        if(bk>0){let k1=bk;while(k1<2*K-1&&prof[k1+2]-prof[k1]>=best*.97)k1++;bk=(bk+k1)>>1;}
        if(bk<2||bk>2*K-2)continue;
        let lo=255,hi=0;for(let k=0;k<=bk;k++)if(prof[k]<lo)lo=prof[k];for(let k=bk;k<=2*K;k++)if(prof[k]>hi)hi=prof[k];
        if(hi-lo<15)continue;
        const mid=(lo+hi)/2;let kk=bk;
        while(kk>0&&prof[kk]>mid)kk--;while(kk<2*K-1&&prof[kk+1]<=mid)kk++;
        const a=prof[kk],b=prof[kk+1];if(!(a<=mid&&b>=mid)||b===a)continue;
        const off=(kk-K+(mid-a)/(b-a))*step;
        pts.push([t*L,off]);
      }
      if(pts.length<4)return null;
      fits.push(fitEdge(A,ux,uy,nx,ny,pts,L));
    }
    const out=[];
    for(let i=0;i<4;i++){const p=intersect(fits[(i+3)&3],fits[i],q[i]);if(!p)return null;out.push(p);}
    return out;
  }
  // Offset o along the outward normal as a function of distance s along the edge: o = a + b·s + c·s². The curve term is
  // kept only when it explains much more than noise would (lens distortion bends edges; noise must not).
  function fitEdge(A,ux,uy,nx,ny,pts,L){
    const solve=(P,k)=>{
      const M=Array.from({length:k},()=>new Float64Array(k+1));
      for(const [s0,o] of P){const s=s0/L,f=k===3?[1,s,s*s]:[1,s];for(let i=0;i<k;i++){for(let j=0;j<k;j++)M[i][j]+=f[i]*f[j];M[i][k]+=f[i]*o;}}
      for(let c=0;c<k;c++){let p=c;for(let r=c+1;r<k;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;[M[c],M[p]]=[M[p],M[c]];if(Math.abs(M[c][c])<1e-12)return null;for(let r=0;r<k;r++){if(r===c)continue;const f=M[r][c]/M[c][c];for(let j=c;j<=k;j++)M[r][j]-=f*M[c][j];}}
      const co=M.map((r,i)=>r[k]/r[i]);return {a:co[0],b:co[1]/L,c:k===3?co[2]/(L*L):0};
    };
    const rss=(P,co)=>P.reduce((t,[s,o])=>t+(o-(co.a+co.b*s+co.c*s*s))**2,0);
    const best=P=>{
      const line=solve(P,2);if(!line||P.length<10||L<16)return line;
      const curve=solve(P,3);if(!curve)return line;
      const r2=rss(P,line),r3=rss(P,curve),noise=Math.max(r3/(P.length-3),1e-4);
      return (r2-r3)/noise>12?curve:line;
    };
    let co=best(pts);
    if(co){
      const res=pts.map(([s,o])=>Math.abs(o-(co.a+co.b*s+co.c*s*s)));
      const sorted=[...res].sort((x,y)=>x-y),lim=Math.max(.35,3*sorted[sorted.length>>1]);
      const kept=pts.filter((_,i)=>res[i]<=lim);
      if(kept.length>=4&&kept.length<pts.length){const c2=best(kept);if(c2)co=c2;}
    }
    if(!co)co={a:0,b:0,c:0};
    return {ox:A[0],oy:A[1],ux,uy,nx,ny,...co};
  }
  function intersect(e1,e2,guess){
    let x=guess[0],y=guess[1];
    for(let it=0;it<8;it++){
      const f=[],g=[];
      for(const e of [e1,e2]){
        const dx=x-e.ox,dy=y-e.oy,s=dx*e.ux+dy*e.uy,o=dx*e.nx+dy*e.ny,slope=e.b+2*e.c*s;
        f.push(o-(e.a+e.b*s+e.c*s*s));g.push([e.nx-slope*e.ux,e.ny-slope*e.uy]);
      }
      const det=g[0][0]*g[1][1]-g[0][1]*g[1][0];if(Math.abs(det)<1e-9)return null;
      const sx=(f[0]*g[1][1]-f[1]*g[0][1])/det,sy=(g[0][0]*f[1]-g[1][0]*f[0])/det;
      x-=sx;y-=sy;if(sx*sx+sy*sy<1e-10)break;
    }
    return Number.isFinite(x)&&Number.isFinite(y)?[x,y]:null;
  }

  const QUAD_GRID=[[1,1],[9,1],[9,9],[1,9]];// observed grid points of q[0..3] (positive area order)
  function refineAndDecode(gray,W,H,q0,table,maxHam,d,tune={}){
    let q=q0;
    const side=Math.sqrt(Math.abs(area(q)));
    for(const r of [cell=>Math.max(1.5,Math.min(cell*.7,1.5*d+1.5)),cell=>Math.max(1.5,Math.min(cell*.35,2))]){
      const n=refineEdges(gray,W,H,q,r);if(!n)return null;
      if(n.some((p,i)=>Math.hypot(p[0]-q[i][0],p[1]-q[i][1])>side*.2))return null;
      q=n;
    }
    if(area(q)<=0)return null;
    const Hm=homography(QUAD_GRID,q);if(!Hm)return null;
    const ringOf=(r,c)=>r===0||r===9||c===0||c===9,borderOf=(r,c)=>!ringOf(r,c)&&(r===1||r===8||c===1||c===8);
    // sample every cell of the 10×10 grid: 3×3 points round its centre, closer together on small cells
    const raw=new Float64Array(100),cellPx=Math.sqrt(Math.abs(area(q)))/8,sp=tune.spread??(cellPx<4?.15:.25);
    for(let r=0;r<10;r++)for(let c=0;c<10;c++){
      let s=0;
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const [u,v]=applyH(Hm,c+.5+sp*i,r+.5+sp*j);s+=bilinear(gray,W,H,u,v);}
      if(s!==s&&!ringOf(r,c))return null;// only the white ring may run off the frame
      raw[r*10+c]=s/9;
    }
    const k=tune.sharpen??Math.max(0,Math.min(1,(5-cellPx)/3)),val=k?new Float64Array(100):raw;
    if(k)for(let r=0;r<10;r++)for(let c=0;c<10;c++){
      const v=raw[r*10+c];if(v!==v){val[r*10+c]=v;continue;}
      let lap=0;for(const [dr,dc] of [[-1,0],[1,0],[0,-1],[0,1]]){const rr=r+dr,cc=c+dc,n=rr>=0&&rr<10&&cc>=0&&cc<10?raw[rr*10+cc]:v;lap+=v-(n===n?n:v);}
      val[r*10+c]=v+k*lap;
    }
    // black and white levels as planes over the tag, from the border and the white ring
    const plane=pick=>{
      const M=[[0,0,0,0],[0,0,0,0],[0,0,0,0]];let n=0,sum=0;
      for(let r=0;r<10;r++)for(let c=0;c<10;c++){const v=val[r*10+c];if(!pick(r,c)||v!==v)continue;const f=[1,c-4.5,r-4.5];n++;sum+=v;for(let i=0;i<3;i++){for(let j=0;j<3;j++)M[i][j]+=f[i]*f[j];M[i][3]+=f[i]*v;}}
      for(let c=0;c<3;c++){for(let r=0;r<3;r++){if(r===c)continue;const f=M[r][c]/M[c][c];for(let j=c;j<4;j++)M[r][j]-=f*M[c][j];}}
      const p={a:M[0][3]/M[0][0],b:M[1][3]/M[1][1],c:M[2][3]/M[2][2],mean:sum/n,n};
      return Number.isFinite(p.a+p.b+p.c)?p:{a:p.mean,b:0,c:0,mean:p.mean,n};
    };
    const black=plane(borderOf),white=plane(ringOf);
    if(white.n<18||white.mean-black.mean<25)return null;
    const thr=(r,c)=>((black.a+white.a)+(black.b+white.b)*(c-4.5)+(black.c+white.c)*(r-4.5))/2;
    let badBorder=0,badRing=0;
    for(let r=0;r<10;r++)for(let c=0;c<10;c++){
      if(borderOf(r,c)&&val[r*10+c]>thr(r,c))badBorder++;
      else if(ringOf(r,c)&&val[r*10+c]<thr(r,c))badRing++;
    }
    if(badBorder>2||badRing>6)return null;
    let hi=0,lo=0,wSum=0,wN=0,bSum=0,bN=0;
    for(let e=0;e<36;e++){
      const r=BIT_Y[e]+1,c=BIT_X[e]+1,diff=val[r*10+c]-thr(r,c),bit=diff>0?1:0;
      if(bit){wSum+=diff;wN++;}else{bSum-=diff;bN++;}
      if(e<18)hi=hi*2+bit;else lo=lo*2+bit;
    }
    let best=99,bi=-1;
    for(let i=0;i<table.hi.length;i++){const hd=pop(table.hi[i]^hi)+pop(table.lo[i]^lo);if(hd<best){best=hd;bi=i;}}
    if(best>maxHam)return null;
    const id=table.id[bi>>2],rot=bi&3;
    // canonical corner k sits at rot quarter turns (clockwise) of its grid point in the observed grid
    const corners=CORNER_GRID.map(([x,y])=>{for(let k=0;k<rot;k++)[x,y]=[10-y,x];const i=QUAD_GRID.findIndex(([a,b])=>a===x&&b===y);return q[i];});
    const margin=Math.min(wN?wSum/wN:255,bN?bSum/bN:255);// grey levels after sharpening
    return {id,hamming:best,margin:Math.round(margin*10)/10,corners:corners.map(p=>[p[0],p[1]]),center:diagonalCross(corners)};
  }

  // ---- Synthetic camera frames ----
  // A seeded random: mulberry32.
  const rng=seed=>{let a=(seed>>>0)||1;return ()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};};
  const LEVEL={black:28,white:222,sky:38,surround:58,seam:78,tile:128};

  // What a surface looks like at texture point (s,t). tex.flat set: one grey (a shape). tex.tag set: a tag's 10×10 cells
  // at grid point (s,t). Otherwise the floor at (x,y) inches: 24 in tiles of slightly different greys, darker seams and a darker surround.
  // One function for both keeps the fill loop's call monomorphic, which roughly halves synth's time.
  const SEAM=.35;// half-width of a seam, inches
  function shadeAt(tex,s,t){
    if(tex.flat!==null)return tex.flat;
    const g=tex.tag;
    if(g!==null){const c=s<0?0:s>=10?9:s|0,r=t<0?0:t>=10?9:t|0;return g[r*10+c]?LEVEL.white:LEVEL.black;}
    if(s<0||t<0||s>=144||t>=144)return LEVEL.surround;
    const fx=s-24*Math.round(s/24),fy=t-24*Math.round(t/24);
    if(fx<SEAM&&fx>-SEAM||fy<SEAM&&fy>-SEAM)return LEVEL.seam;
    return tex.tone[((t/24)|0)*6+((s/24)|0)];
  }
  // Fill one projected triangle. P are image points, T the texture coordinates at them (interpolated affinely, so
  // triangles must be small). Each pixel whose centre is inside averages k×k samples of the texture.
  function fillTriangle(buf,W,H,P,T,tex,k,off){
    const x0=P[0][0],y0=P[0][1],x1=P[1][0],y1=P[1][1],x2=P[2][0],y2=P[2][1];
    const det=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0);if(Math.abs(det)<1e-9)return;
    const sgn=det>0?1:-1;
    // affine texture map: tex = T0 + (sx,tx)·(u−x0) + (sy,ty)·(v−y0)
    const inv=1/det,ds1=T[1][0]-T[0][0],ds2=T[2][0]-T[0][0],dt1=T[1][1]-T[0][1],dt2=T[2][1]-T[0][1];
    const sx=(ds1*(y2-y0)-ds2*(y1-y0))*inv,sy=(ds2*(x1-x0)-ds1*(x2-x0))*inv;
    const tx=(dt1*(y2-y0)-dt2*(y1-y0))*inv,ty=(dt2*(x1-x0)-dt1*(x2-x0))*inv;
    const u0=Math.max(0,Math.ceil(Math.min(x0,x1,x2)-1e-9)),u1=Math.min(W-1,Math.floor(Math.max(x0,x1,x2)+1e-9));
    const v0=Math.max(0,Math.ceil(Math.min(y0,y1,y2)-1e-9)),v1=Math.min(H-1,Math.floor(Math.max(y0,y1,y2)+1e-9));
    if(u0>u1||v0>v1)return;
    // edge i: e = A·u + B·v + C ≥ eps inside
    const eps=-1e-7*Math.abs(det),n=k*k;
    const EA=[-sgn*(y1-y0),-sgn*(y2-y1),-sgn*(y0-y2)],EB=[sgn*(x1-x0),sgn*(x2-x1),sgn*(x0-x2)];
    const EC=[sgn*((y1-y0)*x0-(x1-x0)*y0),sgn*((y2-y1)*x1-(x2-x1)*y1),sgn*((y0-y2)*x2-(x0-x2)*y2)];
    const T00=T[0][0],T01=T[0][1];
    for(let v=v0;v<=v1;v++){
      let lo=u0,hi=u1;
      for(let e=0;e<3;e++){
        const A=EA[e],r=eps-EB[e]*v-EC[e];// need A·u ≥ r
        if(A>1e-12){const b=Math.ceil(r/A-1e-9);if(b>lo)lo=b;}
        else if(A<-1e-12){const b=Math.floor(r/A+1e-9);if(b<hi)hi=b;}
        else if(r>0){lo=1;hi=0;}
      }
      const row=v*W;
      for(let u=lo;u<=hi;u++){
        const s0=T00+sx*(u-x0)+sy*(v-y0),t0=T01+tx*(u-x0)+ty*(v-y0);
        let acc=0;
        for(let j=0;j<k;j++){const oj=off[j];for(let i=0;i<k;i++){const oi=off[i];acc+=shadeAt(tex,s0+sx*oi+sy*oj,t0+tx*oi+ty*oj);}}
        buf[row+u]=acc/n;
      }
    }
  }
  // Project an (s,t) mesh over a surface and fill it. world(s,t) → [x,y,z].
  function drawSurface(buf,W,H,project,world,s0,s1,t0,t1,ns,nt,tex,k){
    const P=new Array((ns+1)*(nt+1)),S=new Float64Array(ns+1),Tt=new Float64Array(nt+1),off=new Float64Array(k);
    for(let i=0;i<k;i++)off[i]=(i+.5)/k-.5;
    for(let i=0;i<=ns;i++)S[i]=s0+(s1-s0)*i/ns;for(let j=0;j<=nt;j++)Tt[j]=t0+(t1-t0)*j/nt;
    for(let j=0;j<=nt;j++)for(let i=0;i<=ns;i++){const p=project(...world(S[i],Tt[j]));P[j*(ns+1)+i]=p&&Number.isFinite(p[0])&&Number.isFinite(p[1])?p:null;}
    for(let j=0;j<nt;j++)for(let i=0;i<ns;i++){
      const a=P[j*(ns+1)+i],b=P[j*(ns+1)+i+1],c=P[(j+1)*(ns+1)+i+1],dd=P[(j+1)*(ns+1)+i];
      if(!a||!b||!c||!dd)continue;
      const lo=Math.min(a[0],b[0],c[0],dd[0]),hi=Math.max(a[0],b[0],c[0],dd[0]),lv=Math.min(a[1],b[1],c[1],dd[1]),hv=Math.max(a[1],b[1],c[1],dd[1]);
      if(hi<-1||lo>W||hv<-1||lv>H)continue;
      const ta=[S[i],Tt[j]],tb=[S[i+1],Tt[j]],tc=[S[i+1],Tt[j+1]],td=[S[i],Tt[j+1]];
      fillTriangle(buf,W,H,[a,b,c],[ta,tb,tc],tex,k,off);fillTriangle(buf,W,H,[a,c,dd],[ta,tc,td],tex,k,off);
    }
  }

  // A flat polygon in 3D (convex or not, points in order around it) filled with one grey: walls, the corner pieces' arms.
  // It is cut into triangles in its own plane, and each triangle into a mesh about 3 in across, so lens distortion bends
  // its edges as it bends the floor's. Shapes are drawn in the order given, after the floor and before the tags.
  function drawShape(buf,W,H,project,sh){
    const P=(sh&&sh.points||[]).map(p=>[+p[0],+p[1],+(p[2]||0)]),shade=Math.max(0,Math.min(255,+sh.shade));
    if(P.length<3||!P.every(p=>p.every(Number.isFinite))||!Number.isFinite(shade))throw new Error('Field camera tags: a shape needs three or more [x,y,z] points and a shade from 0 to 255');
    // the plane: Newell's normal, an axis along the longest edge from the first point, and 2D coordinates in it
    let nx=0,ny=0,nz=0;
    for(let i=0;i<P.length;i++){const a=P[i],b=P[(i+1)%P.length];nx+=(a[1]-b[1])*(a[2]+b[2]);ny+=(a[2]-b[2])*(a[0]+b[0]);nz+=(a[0]-b[0])*(a[1]+b[1]);}
    const nl=Math.hypot(nx,ny,nz);if(nl<1e-9)return;
    nx/=nl;ny/=nl;nz/=nl;
    let ux=0,uy=0,uz=0,ul=0;for(const p of P){const dx=p[0]-P[0][0],dy=p[1]-P[0][1],dz=p[2]-P[0][2],l=Math.hypot(dx,dy,dz);if(l>ul){ul=l;ux=dx/l;uy=dy/l;uz=dz/l;}}
    const vx=ny*uz-nz*uy,vy=nz*ux-nx*uz,vz=nx*uy-ny*ux;
    const Q=P.map(p=>{const dx=p[0]-P[0][0],dy=p[1]-P[0][1],dz=p[2]-P[0][2];return [dx*ux+dy*uy+dz*uz,dx*vx+dy*vy+dz*vz];});
    const tris=earClip(Q),tex={flat:shade,tag:null,tone:null},off=new Float64Array([0]);
    const ip=(a,b,c,i,j,n)=>{const f=i/n,g=j/n;const p=[0,1,2].map(k=>a[k]+f*(b[k]-a[k])+g*(c[k]-a[k]));const q=project(p[0],p[1],p[2]);return q&&Number.isFinite(q[0])&&Number.isFinite(q[1])?q:null;};
    const ZT=[[0,0],[0,0],[0,0]];
    for(const [i0,i1,i2] of tris){
      const a=P[i0],b=P[i1],c=P[i2],longest=Math.max(Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]),Math.hypot(c[0]-a[0],c[1]-a[1],c[2]-a[2]),Math.hypot(c[0]-b[0],c[1]-b[1],c[2]-b[2]));
      const n=Math.max(1,Math.min(48,Math.ceil(longest/3))),V=[];
      for(let j=0;j<=n;j++){const row=[];for(let i=0;i<=n-j;i++)row.push(ip(a,b,c,i,j,n));V.push(row);}
      for(let j=0;j<n;j++)for(let i=0;i<n-j;i++){
        const p=V[j][i],q=V[j][i+1],r=V[j+1][i];
        if(p&&q&&r)fillTriangle(buf,W,H,[p,q,r],ZT,tex,1,off);
        if(i+j+1<n){const s=V[j+1][i+1];if(q&&s&&r)fillTriangle(buf,W,H,[q,s,r],ZT,tex,1,off);}
      }
    }
  }
  // Triangles of a simple polygon (2D points), as index triples: ear clipping.
  function earClip(Q){
    const n=Q.length;let a2=0;for(let i=0;i<n;i++){const p=Q[i],q=Q[(i+1)%n];a2+=p[0]*q[1]-q[0]*p[1];}
    const idx=[...Array(n).keys()];if(a2<0)idx.reverse();
    const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
    const out=[];let guard=0;
    while(idx.length>3&&guard++<n*n){
      let cut=false;
      for(let k=0;k<idx.length;k++){
        const ia=idx[(k+idx.length-1)%idx.length],ib=idx[k],ic=idx[(k+1)%idx.length],A=Q[ia],B=Q[ib],C=Q[ic];
        if(cr(A,B,C)<=1e-12)continue;
        let inside=false;
        for(const j of idx){if(j===ia||j===ib||j===ic)continue;const p=Q[j];if(cr(A,B,p)>=0&&cr(B,C,p)>=0&&cr(C,A,p)>=0){inside=true;break;}}
        if(inside)continue;
        out.push([ia,ib,ic]);idx.splice(k,1);cut=true;break;
      }
      if(!cut)break;// not a simple polygon: fill what is left as a fan
    }
    for(let k=1;k+1<idx.length;k++)out.push([idx[0],idx[k],idx[k+1]]);
    return out;
  }

  // synth({width, height, project(x,y,z) → [u,v] or null, background: 'field' | grey | Uint8ClampedArray backdrop | none, shapes: [{points, shade}],
  //   tags: [{id, corners: four [x,y,z] in AprilTag order, at any height}], blur, noise, gradient, seed, codes}).
  // World units are inches; the field's frame has its origin at the bottom-left corner, +X right, +Y up, +Z up.
  function synth(o={}){
    const W=o.width|0,H=o.height|0,project=o.project,seed=o.seed??1;
    if(!(W>0&&H>0))throw new Error('Field camera tags: synth needs a width and a height');
    if(typeof project!=='function')throw new Error('Field camera tags: synth needs project(x,y,z) → [u,v]');
    const cached=o.background instanceof Uint8ClampedArray;
    if(cached&&o.background.length!==W*H)throw new Error('The background size must match the camera frame.');
    const buf=cached?new Float32Array(o.background):new Float32Array(W*H).fill(LEVEL.sky);
    if(o.background==='field'){
      const r=rng(seed^0x9e3779b9),tone=new Float32Array(36);for(let i=0;i<36;i++)tone[i]=LEVEL.tile+(r()-.5)*14;
      // 6 in mesh over the floor and a 48 in surround, so lens distortion bends the seams
      drawSurface(buf,W,H,project,(x,y)=>[x,y,0],-48,192,-48,192,40,40,{flat:null,tag:null,tone},2);
    }else if(typeof o.background==='number')buf.fill(o.background);
    for(const sh of o.shapes||[])drawShape(buf,W,H,project,sh);
    for(const tag of o.tags||[]){
      const g=cells(tag.id,o.codes||CODES),[c0,c1,c2,c3]=tag.corners;
      if(!c0||!c1||!c2||!c3)throw new Error('Field camera tags: each tag needs four corners');
      // grid point (gx,gy) = c3 + (gx−1)/8·(c2−c3) + (gy−1)/8·(c0−c3); [0,10]² includes the white ring
      const world=(gx,gy)=>{const a=(gx-1)/8,b=(gy-1)/8;return [0,1,2].map(i=>c3[i]+a*(c2[i]-c3[i])+b*(c0[i]-c3[i]));};
      drawSurface(buf,W,H,project,world,0,10,0,10,20,20,{flat:null,tag:g,tone:null},4);
    }
    if(o.blur>0)blurInPlace(buf,W,H,o.blur);
    if(o.gradient){const g=o.gradient;for(let v=0;v<H;v++){const o2=v*W;for(let u=0;u<W;u++)buf[o2+u]*=1+g*((u/(W-1)-.5)*.8+(v/(H-1)-.5)*.4);}}
    const out=new Uint8ClampedArray(W*H);
    if(o.noise>0){
      // a table of Gaussian values from the seed, picked by a fast integer hash
      const r=rng(seed),N=8192,tab=new Float32Array(N);
      for(let i=0;i<N;i+=2){const a=Math.sqrt(-2*Math.log(r()+1e-12)),b=2*Math.PI*r();tab[i]=a*Math.cos(b)*o.noise;tab[i+1]=a*Math.sin(b)*o.noise;}
      let s=(seed*2654435761)>>>0;
      for(let i=0;i<W*H;i++){s^=s<<13;s^=s>>>17;s^=s<<5;out[i]=buf[i]+tab[(s>>>0)&(N-1)];}
    }else for(let i=0;i<W*H;i++)out[i]=buf[i];
    return out;
  }
  function blurInPlace(buf,W,H,sigma){
    const R=Math.max(1,Math.ceil(sigma*3)),k=new Float32Array(2*R+1);let s=0;
    for(let i=-R;i<=R;i++){k[i+R]=Math.exp(-i*i/(2*sigma*sigma));s+=k[i+R];}for(let i=0;i<k.length;i++)k[i]/=s;
    const tmp=new Float32Array(W*H),K=2*R+1;
    // rows: clamped at the ends, a plain loop in between
    for(let y=0;y<H;y++){
      const o=y*W;
      for(let x=0;x<W;x++){
        let a=0;
        if(x>=R&&x<W-R){const b=o+x-R;for(let i=0;i<K;i++)a+=buf[b+i]*k[i];}
        else for(let i=-R;i<=R;i++){let xx=x+i;xx=xx<0?0:xx>=W?W-1:xx;a+=buf[o+xx]*k[i+R];}
        tmp[o+x]=a;
      }
    }
    // columns, a row at a time so memory is read in order
    buf.fill(0);
    for(let y=0;y<H;y++){
      const o=y*W;
      for(let i=-R;i<=R;i++){let yy=y+i;yy=yy<0?0:yy>=H?H-1:yy;const src=yy*W,w=k[i+R];for(let x=0;x<W;x++)buf[o+x]+=tmp[src+x]*w;}
    }
  }

  // ---- Print sheet ----
  function printSheet(id,sizeIn,opts={}){
    const size=Number(sizeIn);
    if(!(size>0))throw new Error('Field camera tags: the tag size must be a positive number of inches');
    const g=cells(id,opts.codes||CODES),cell=size/8,margin=opts.margin??.25,text=Math.max(.14,Math.min(.4,size*.05));
    const fmt=v=>String(Math.round(v*10000)/10000);
    const w=size*1.25+2*margin,h=size*1.25+2*margin+text*2;
    const rects=[];
    for(let r=0;r<10;r++){let c=0;while(c<10){if(g[r*10+c]){c++;continue;}const c0=c;while(c<10&&!g[r*10+c])c++;rects.push(`<rect x="${fmt(margin+c0*cell)}" y="${fmt(margin+r*cell)}" width="${fmt((c-c0)*cell)}" height="${fmt(cell)}"/>`);}}
    const label=`Tag ${id} · ${fmt(size)} in`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(w)}in" height="${fmt(h)}in" viewBox="0 0 ${fmt(w)} ${fmt(h)}">`+
      `<rect width="${fmt(w)}" height="${fmt(h)}" fill="#fff"/>`+
      `<g fill="#000" shape-rendering="crispEdges">${rects.join('')}</g>`+
      `<text x="${fmt(w/2)}" y="${fmt(margin+size*1.25+text*1.3)}" font-family="Inter, Helvetica, Arial, sans-serif" font-size="${fmt(text)}" text-anchor="middle" fill="#000">${label}</text></svg>`;
  }

  return {CODES,BIT_X,BIT_Y,cells,detect,synth,printSheet,homography};
});
