(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.DeckFieldPrint=value;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // Calibrate → Field camera: the files a team prints its AprilTags (36h11) from, in millimetres. Runs in the main
  // process (src/field-camera.cjs → makeFiles), so it uses Node's zlib.
  //
  // Two pieces, in the holder's own frame (mm): x right, y up, the top face at z = T.
  //  - corner: the tag square x ∈ [−s, 0], y ∈ [0, s], upright (its "up" along +y), and two arms that rest on the wall tops,
  //    A: x ∈ [0, 88], y ∈ [0, 25] and B: x ∈ [−25, 0], y ∈ [−88, 0], each with two Ø4.5 holes 27 and 76 mm from P = (0, 0).
  //    T = 6 mm. The quadrant x > 0, y < 0 stays empty (the playing area).
  //  - robot: the tag square alone, centred on the origin, T = 3 mm.
  // s (sizeMm) is the outside of the white ring; a tag is 10 × 10 cells of s/10 (ui/field-camera-tags.js cells()).
  //
  // Two kinds of files:
  //  - 'two-colour': the top 1.2 mm of the tag is split into white and black parts, the rest is black. A STEP per piece
  //    with separate solids coloured white and black, and one Bambu Studio .3mf with every piece as an object of two parts
  //    (filament 1 white, filament 2 black).
  //  - 'one-colour': each piece one flat-topped solid, a STEP each and one .3mf, plus a 600 dpi PNG of each tag to print
  //    on paper and tape on, and a README.
  //
  // Solids and meshes are built from extruded planar polygons only (holes are 48-sided), so every face is flat.

  const Tags=require('./field-camera-tags.js');
  let OFFICIAL=null;try{OFFICIAL=require('./field-camera-36h11.js');}catch{}
  const zlib=()=>require('node:zlib');

  const LIMITS=Object.freeze({minSize:30,maxSize:200,defaultSize:64,maxTags:8,maxId:586});
  const CORNER=Object.freeze({thickness:6,arm:88,armWidth:25,holes:[27,76],holeDiameter:4.5,holeSides:48});
  const ROBOT=Object.freeze({thickness:3});
  const FACE=1.2;          // the two-colour top layer
  const PLATE=256,GAP=4;   // Bambu X1/P1 plate, and the space kept between pieces on it
  const WHITE=[1,1,1],BLACK=[0,0,0];

  const codesOf=o=>o?.codes||OFFICIAL||Tags.CODES;
  const grid=(id,codes)=>Tags.cells(id,codes);

  // ---------------------------------------------------------------- 2D layout of a piece
  // A piece is a list of convex polygons (CCW) that tile its footprint: the tag's 100 cells and, for a corner, the arms cut
  // into convex pieces around each hole. Each carries `cell` (row, col and white) or `arm`.
  const key=v=>`${v[0].toFixed(5)},${v[1].toFixed(5)}`;

  function tagCells(s,x0,y0,g){
    const out=[],at=i=>i*s/10;
    for(let r=0;r<10;r++)for(let c=0;c<10;c++){
      const xa=x0+at(c),xb=x0+at(c+1),ya=y0+s-at(r+1),yb=y0+s-at(r);
      out.push({pts:[[xa,ya],[xb,ya],[xb,yb],[xa,yb]],cell:{r,c,white:!!g[r*10+c]}});
    }
    return out;
  }
  // A rectangle [x0,x1]×[y0,y1] with a polygon hole at (cx,cy), cut along rays from the centre into convex pieces.
  function holedBlock(x0,y0,x1,y1,cx,cy,r,n){
    const corners=[[x1,y1],[x0,y1],[x0,y0],[x1,y0]].map(p=>({p,a:norm(Math.atan2(p[1]-cy,p[0]-cx))}));
    const ray=a=>{const dx=Math.cos(a),dy=Math.sin(a);let t=Infinity;
      if(dx>1e-12)t=Math.min(t,(x1-cx)/dx);if(dx<-1e-12)t=Math.min(t,(x0-cx)/dx);if(dy>1e-12)t=Math.min(t,(y1-cy)/dy);if(dy<-1e-12)t=Math.min(t,(y0-cy)/dy);
      return [cx+dx*t,cy+dy*t];};
    const out=[];
    for(let k=0;k<n;k++){
      const a0=2*Math.PI*k/n,a1=2*Math.PI*(k+1)/n,h0=[cx+r*Math.cos(a0),cy+r*Math.sin(a0)],h1=[cx+r*Math.cos(a1),cy+r*Math.sin(a1)];
      const between=corners.filter(c=>c.a>a0+1e-9&&c.a<a1-1e-9).sort((p,q)=>p.a-q.a).map(c=>c.p);
      out.push({pts:dedupe([h0,ray(a0),...between,ray(a1),h1]),arm:true});
    }
    return out;
  }
  const norm=a=>{a%=2*Math.PI;return a<0?a+2*Math.PI:a;};
  const dedupe=pts=>pts.filter((p,i)=>key(p)!==key(pts[(i+pts.length-1)%pts.length]));

  function arms(){
    const {arm:L,armWidth:W,holes:[h1,h2],holeDiameter:d,holeSides:n}=CORNER,r=d/2,mid=(h1+h2)/2;
    return [
      ...holedBlock(0,0,mid,W,h1,W/2,r,n),...holedBlock(mid,0,L,W,h2,W/2,r,n),
      ...holedBlock(-W,-mid,0,0,-W/2,-h1,r,n),...holedBlock(-W,-L,0,-mid,-W/2,-h2,r,n),
    ];
  }
  function layout(id,role,s,codes){
    const g=grid(id,codes);
    if(role==='robot')return tagCells(s,-s/2,-s/2,g);
    return [...tagCells(s,-s,0,g),...arms()];
  }

  // ---------------------------------------------------------------- outlines (STEP and the plate layout)
  // The corner's footprint: the tag square and both arms, one polygon (CCW), and the holes (CW).
  function cornerOutline(s){
    const {arm:L,armWidth:W}=CORNER;
    return [[-s,0],[-W,0],[-W,-L],[0,-L],[0,0],[L,0],[L,W],[0,W],[0,s],[-s,s]];
  }
  function holeLoops(){
    const {arm:L,armWidth:W,holes,holeDiameter:d,holeSides:n}=CORNER,r=d/2;
    const circle=(cx,cy)=>{const p=[];for(let k=n;k>0;k--){const a=2*Math.PI*k/n;p.push([cx+r*Math.cos(a),cy+r*Math.sin(a)]);}return p;};
    return [...holes.map(h=>circle(h,W/2)),...holes.map(h=>circle(-W/2,-h))];
  }
  // The cells of one colour as few rectangles as a greedy sweep finds: [r0,c0,r1,c1) in cells.
  function rects(g,white){
    const used=new Uint8Array(100),want=i=>!used[i]&&!!g[i]===white,out=[];
    for(let r=0;r<10;r++)for(let c=0;c<10;c++){
      if(!want(r*10+c))continue;
      let c1=c+1;while(c1<10&&want(r*10+c1))c1++;
      let r1=r+1;while(r1<10){let ok=true;for(let k=c;k<c1;k++)if(!want(r1*10+k)){ok=false;break;}if(!ok)break;r1++;}
      for(let i=r;i<r1;i++)for(let k=c;k<c1;k++)used[i*10+k]=1;
      out.push([r,c,r1,c1]);
    }
    return out;
  }

  // ---------------------------------------------------------------- solids: extruded polygons
  // prism: {outer (CCW), holes (CW), z0, z1, colour, name}
  function pieceSolids(id,role,kind,s,codes){
    const T=role==='robot'?ROBOT.thickness:CORNER.thickness,x0=role==='robot'?-s/2:-s,y0=role==='robot'?-s/2:0;
    const square=[[x0,y0],[x0+s,y0],[x0+s,y0+s],[x0,y0+s]];
    const foot=role==='robot'?square:cornerOutline(s),holes=role==='robot'?[]:holeLoops();
    if(kind==='one-colour')return [{outer:foot,holes,z0:0,z1:T,colour:BLACK,name:'Holder'}];
    const g=grid(id,codes),at=i=>i*s/10,out=[{outer:foot,holes,z0:0,z1:T-FACE,colour:BLACK,name:'Black'}];
    if(role!=='robot'){
      const {arm:L,armWidth:W}=CORNER,hl=holeLoops(),n=CORNER.holes.length;
      out.push({outer:[[0,0],[L,0],[L,W],[0,W]],holes:hl.slice(0,n),z0:T-FACE,z1:T,colour:BLACK,name:'Black'});
      out.push({outer:[[-W,-L],[0,-L],[0,0],[-W,0]],holes:hl.slice(n),z0:T-FACE,z1:T,colour:BLACK,name:'Black'});
    }
    for(const white of [true,false])for(const [r0,c0,r1,c1] of rects(g,white)){
      const xa=x0+at(c0),xb=x0+at(c1),ya=y0+s-at(r1),yb=y0+s-at(r0);
      out.push({outer:[[xa,ya],[xb,ya],[xb,yb],[xa,yb]],holes:[],z0:T-FACE,z1:T,colour:white?WHITE:BLACK,name:white?'White':'Black'});
    }
    return out;
  }

  // ---------------------------------------------------------------- STEP (AP214, mm)
  const num=v=>{const r=Math.round(v*1e6)/1e6;const t=String(Object.is(r,-0)?0:r);return /[.eE]/.test(t)?t:t+'.';};
  const str=t=>`'${String(t).replace(/'/g,"''").replace(/[^\x20-\x7e]/g,'')}'`;

  function step(id,role,o={}){
    const kind=o.kind||'two-colour',s=size(o.sizeMm),codes=codesOf(o);
    const title=`Torque tag ${id} ${role}`,lines=[];let n=0;
    const add=text=>{lines.push(`#${++n}=${text};`);return `#${n}`;};
    const ctx=add(`APPLICATION_CONTEXT('core data for automotive mechanical design processes')`);
    add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${ctx})`);
    const pctx=add(`PRODUCT_CONTEXT('',${ctx},'mechanical')`),product=add(`PRODUCT(${str(title)},${str(title)},'',(${pctx}))`);
    add(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${product}))`);
    const pdf=add(`PRODUCT_DEFINITION_FORMATION('','',${product})`),pdc=add(`PRODUCT_DEFINITION_CONTEXT('part definition',${ctx},'design')`);
    const pd=add(`PRODUCT_DEFINITION('design','',${pdf},${pdc})`),pds=add(`PRODUCT_DEFINITION_SHAPE('','',${pd})`);
    const mm=add(`(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))`),rad=add(`(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))`),sr=add(`(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())`);
    const unc=add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-05),${mm},'distance_accuracy_value','confusion accuracy')`);
    const gctx=add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${unc}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${rad},${sr}))REPRESENTATION_CONTEXT('Context3D','3D context in millimetres'))`);
    const point=p=>add(`CARTESIAN_POINT('',(${p.map(num).join(',')}))`),dir=d=>add(`DIRECTION('',(${d.map(num).join(',')}))`);
    const origin=add(`AXIS2_PLACEMENT_3D('',${point([0,0,0])},${dir([0,0,1])},${dir([1,0,0])})`);
    const dirs={};const unit=d=>dirs[d.join()]||=dir(d);
    const solids=[],styled=[],styles=new Map();
    const style=c=>{const k=c.join();if(styles.has(k))return styles.get(k);
      const col=add(`COLOUR_RGB(${str(c[0]?'White':'Black')},${c.map(num).join(',')})`),fac=add(`FILL_AREA_STYLE_COLOUR('',${col})`),fa=add(`FILL_AREA_STYLE('',(${fac}))`);
      const ssfa=add(`SURFACE_STYLE_FILL_AREA(${fa})`),sss=add(`SURFACE_SIDE_STYLE('',(${ssfa}))`),ssu=add(`SURFACE_STYLE_USAGE(.BOTH.,${sss})`);
      const psa=add(`PRESENTATION_STYLE_ASSIGNMENT((${ssu}))`);styles.set(k,psa);return psa;};
    for(const prism of pieceSolids(id,role,kind,s,codes)){
      const brep=stepPrism(prism,{add,point,unit});
      solids.push(brep);styled.push(add(`STYLED_ITEM('color',(${style(prism.colour)}),${brep})`));
    }
    const rep=add(`ADVANCED_BREP_SHAPE_REPRESENTATION(${str(title)},(${origin},${solids.join(',')}),${gctx})`);
    add(`SHAPE_DEFINITION_REPRESENTATION(${pds},${rep})`);
    add(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styled.join(',')}),${gctx})`);
    const name=`${title}.step`;
    return ['ISO-10303-21;','HEADER;',`FILE_DESCRIPTION((${str(`${title}, ${s} mm tag, ${kind}`)}),'2;1');`,
      `FILE_NAME(${str(name)},'2026-01-01T00:00:00',(''),(''),'Torque','Torque','');`,
      `FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));`,'ENDSEC;','DATA;',...lines,'ENDSEC;','END-ISO-10303-21;',''].join('\n');
  }
  // One extruded polygon as a MANIFOLD_SOLID_BREP of planar faces. Loops: outer CCW, holes CW (seen from +z).
  function stepPrism({outer,holes,z0,z1,name},{add,point,unit}){
    const loops=[outer,...holes];
    const v=loops.map(l=>l.map(p=>[add(`VERTEX_POINT('',${point([p[0],p[1],z0])})`),add(`VERTEX_POINT('',${point([p[0],p[1],z1])})`)]));
    const line=(a,b)=>{const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],len=Math.hypot(...d);
      return add(`LINE('',${point(a)},${add(`VECTOR('',${unit(d.map(x=>Math.round(x/len*1e9)/1e9))},${num(len)})`)})`);};
    const edge=(va,vb,a,b)=>add(`EDGE_CURVE('',${va},${vb},${line(a,b)},.T.)`);
    // bottom[l][i], top[l][i]: the edge from point i to i+1 of loop l; side[l][i]: up through point i.
    const bottom=[],top=[],side=[];
    loops.forEach((l,li)=>{bottom[li]=[];top[li]=[];side[li]=[];
      l.forEach((p,i)=>{const q=l[(i+1)%l.length];
        bottom[li][i]=edge(v[li][i][0],v[li][(i+1)%l.length][0],[p[0],p[1],z0],[q[0],q[1],z0]);
        top[li][i]=edge(v[li][i][1],v[li][(i+1)%l.length][1],[p[0],p[1],z1],[q[0],q[1],z1]);
        side[li][i]=edge(v[li][i][0],v[li][i][1],[p[0],p[1],z0],[p[0],p[1],z1]);});});
    const oe=(e,f)=>add(`ORIENTED_EDGE('',*,*,${e},${f?'.T.':'.F.'})`);
    const plane=(p,nrm,ref)=>add(`PLANE('',${add(`AXIS2_PLACEMENT_3D('',${point(p)},${unit(nrm)},${unit(ref)})`)})`);
    const face=(bounds,surf)=>add(`ADVANCED_FACE('',(${bounds.join(',')}),${surf},.T.)`);
    const bound=(edges,outerLoop)=>add(`${outerLoop?'FACE_OUTER_BOUND':'FACE_BOUND'}('',${add(`EDGE_LOOP('',(${edges.join(',')}))`)},.T.)`);
    const faces=[];
    // Top (+z): every loop forward. Bottom (−z): every loop backward.
    faces.push(face(loops.map((l,li)=>bound(l.map((_,i)=>oe(top[li][i],true)),li===0)),plane([outer[0][0],outer[0][1],z1],[0,0,1],[1,0,0])));
    faces.push(face(loops.map((l,li)=>bound(l.map((_,i)=>oe(bottom[li][l.length-1-i],false)),li===0)),plane([outer[0][0],outer[0][1],z0],[0,0,-1],[1,0,0])));
    // Sides, outward to the right of each edge: bottom forward, up at the far end, top backward, down at the near end.
    loops.forEach((l,li)=>l.forEach((p,i)=>{const j=(i+1)%l.length,q=l[j],d=[q[0]-p[0],q[1]-p[1]],len=Math.hypot(...d);
      const nrm=[Math.round(d[1]/len*1e9)/1e9,Math.round(-d[0]/len*1e9)/1e9,0],ref=[Math.round(d[0]/len*1e9)/1e9,Math.round(d[1]/len*1e9)/1e9,0];
      faces.push(face([bound([oe(bottom[li][i],true),oe(side[li][j],true),oe(top[li][i],false),oe(side[li][i],false)],true)],plane([p[0],p[1],z0],nrm,ref)));}));
    return add(`MANIFOLD_SOLID_BREP(${str(name||'')},${add(`CLOSED_SHELL('',(${faces.join(',')}))`)})`);
  }

  // ---------------------------------------------------------------- meshes (3MF)
  // A part is a set of the layout's polygons, each with its z range. The mesh is one closed, edge-manifold surface:
  //  - every polygon edge is split at every layout vertex lying on it, so neighbours share vertices (no T-junctions);
  //  - caps are fans from each polygon's centroid; walls are cut at every z level of the part;
  //  - where two columns touch only along a line (tag cells meeting at a corner), each gets its own copy of the vertices
  //    there, found by joining the columns that share a face around each vertex at each level.
  function splitLayout(polys){
    const all=new Map();for(const p of polys)for(const v of p.pts)all.set(key(v),v);
    const verts=[...all.values()];
    return polys.map(p=>{
      const out=[];
      p.pts.forEach((a,i)=>{const b=p.pts[(i+1)%p.pts.length],dx=b[0]-a[0],dy=b[1]-a[1],len2=dx*dx+dy*dy;out.push(a);
        const on=[];for(const v of verts){const t=((v[0]-a[0])*dx+(v[1]-a[1])*dy)/len2;if(t<=1e-9||t>=1-1e-9)continue;
          const ex=a[0]+t*dx-v[0],ey=a[1]+t*dy-v[1];if(ex*ex+ey*ey<1e-12)on.push([t,v]);}
        on.sort((p1,p2)=>p1[0]-p2[0]).forEach(([,v])=>out.push(v));});
      return {...p,pts:dedupe(out)};
    });
  }
  // polys: [{pts, z:[z0,z1]}] (already split). → {vertices: [[x,y,z]], triangles: [[a,b,c]]}
  function meshPart(polys){
    const vid=new Map(),pts2=[];const id2=v=>{const k=key(v);if(!vid.has(k)){vid.set(k,pts2.length);pts2.push(v);}return vid.get(k);};
    const P=polys.map(p=>({ids:p.pts.map(id2),z:p.z,pts:p.pts}));
    const edgeOwner=new Map();P.forEach((p,pi)=>p.ids.forEach((a,i)=>edgeOwner.set(`${a}>${p.ids[(i+1)%p.ids.length]}`,pi)));
    const levels=[...new Set(P.flatMap(p=>p.z))].sort((a,b)=>a-b);
    const around=new Map();P.forEach((p,pi)=>p.ids.forEach(v=>{if(!around.has(v))around.set(v,[]);around.get(v).push(pi);}));
    const shares=(pi,qi,v)=>{const p=P[pi],i=p.ids.indexOf(v),n=p.ids.length,next=p.ids[(i+1)%n],prev=p.ids[(i+n-1)%n];
      return edgeOwner.get(`${next}>${v}`)===qi||edgeOwner.get(`${v}>${prev}`)===qi;};
    // Vertex copies: (v, level, polygon, side) → one index per joined group.
    const copies=new Map(),vertices=[],triangles=[];
    const covers=(pi,L,side)=>{const [a,b]=P[pi].z;return side?a<=L+1e-9&&b>L+1e-9:a<L-1e-9&&b>=L-1e-9;};
    function corner(v,L,pi,side){
      const k=`${v}|${L}`;let groups=copies.get(k);
      if(!groups){
        const items=[];for(const q of around.get(v))for(const sd of [0,1])if(covers(q,L,sd))items.push([q,sd]);
        const parent=items.map((_,i)=>i),find=i=>parent[i]===i?i:(parent[i]=find(parent[i]));
        for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){const [a,sa]=items[i],[b,sb]=items[j];
          if((a===b&&sa!==sb)||(a!==b&&sa===sb&&shares(a,b,v)))parent[find(i)]=find(j);}
        const index=new Map();groups=new Map();
        items.forEach(([q,sd],i)=>{const r=find(i);if(!index.has(r)){index.set(r,vertices.length);vertices.push([pts2[v][0],pts2[v][1],L]);}groups.set(`${q}/${sd}`,index.get(r));});
        copies.set(k,groups);
      }
      const at=groups.get(`${pi}/${side}`);if(at===undefined)throw Error('field camera print: a mesh corner has no solid');
      return at;
    }
    P.forEach((p,pi)=>{
      const [z0,z1]=p.z,n=p.ids.length,cx=p.pts.reduce((s,q)=>s+q[0],0)/n,cy=p.pts.reduce((s,q)=>s+q[1],0)/n;
      const ct=vertices.push([cx,cy,z1])-1,cb=vertices.push([cx,cy,z0])-1;
      for(let i=0;i<n;i++){const a=p.ids[i],b=p.ids[(i+1)%n];
        triangles.push([ct,corner(a,z1,pi,0),corner(b,z1,pi,0)]);
        triangles.push([cb,corner(b,z0,pi,1),corner(a,z0,pi,1)]);
        // The wall on edge a→b: where this column is and the neighbour's is not, cut at every level.
        const qi=edgeOwner.get(`${b}>${a}`),q=qi===undefined?null:P[qi];
        const spans=q?[[z0,Math.min(z1,q.z[0])],[Math.max(z0,q.z[1]),z1]]:[[z0,z1]];
        for(const [lo,hi] of spans){if(hi-lo<1e-9)continue;
          const cuts=[lo,...levels.filter(L=>L>lo+1e-9&&L<hi-1e-9),hi];
          for(let k=0;k+1<cuts.length;k++){const u=cuts[k],w=cuts[k+1];
            const a0=corner(a,u,pi,1),b0=corner(b,u,pi,1),a1=corner(a,w,pi,0),b1=corner(b,w,pi,0);
            triangles.push([a0,b0,b1],[a0,b1,a1]);}}
      }
    });
    return {vertices,triangles};
  }
  // The parts of a piece: [{name, colour, extruder, mesh}].
  function pieceParts(id,role,kind,s,codes){
    const T=role==='robot'?ROBOT.thickness:CORNER.thickness,polys=splitLayout(layout(id,role,s,codes));
    if(kind==='one-colour')return [{name:'Holder',colour:BLACK,extruder:1,mesh:meshPart(polys.map(p=>({...p,z:[0,T]})))}];
    const white=polys.filter(p=>p.cell?.white).map(p=>({...p,z:[T-FACE,T]}));
    const black=polys.map(p=>({...p,z:[0,p.cell?.white?T-FACE:T]}));
    return [{name:'White',colour:WHITE,extruder:1,mesh:meshPart(white)},{name:'Black',colour:BLACK,extruder:2,mesh:meshPart(black)}];
  }

  // ---------------------------------------------------------------- plate layout
  // Up to four corners and a robot piece go on one plate in a pinwheel (below). Otherwise pieces go on 256 mm plates
  // (Bambu X1, P1 and A1), on a 1 mm grid, corners first: each at the first spot, bottom row
  // first, where its footprint grown by half the gap meets nothing, in any of four quarter turns. A piece that fits on no
  // plate so far starts the next one. Plates sit where Bambu Studio puts them: in a grid of compute_colum_count(n) columns,
  // 1.2 plate widths apart, the later rows towards −y. A piece too big for an empty plate gets a plate of its own, centred,
  // and is marked oversize.
  function footprint(role,s){
    if(role==='robot')return {outer:[[-s/2,-s/2],[s/2,-s/2],[s/2,s/2],[-s/2,s/2]]};
    return {outer:cornerOutline(s)};
  }
  const rot=(p,q)=>{const c=[1,0,-1,0][q],sn=[0,1,0,-1][q];return [p[0]*c-p[1]*sn,p[0]*sn+p[1]*c];};
  function inside(poly,x,y){let inn=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [xi,yi]=poly[i],[xj,yj]=poly[j];
    if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)inn=!inn;}return inn;}
  function segDist(px,py,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((px-a[0])*dx+(py-a[1])*dy)/(dx*dx+dy*dy)));return Math.hypot(a[0]+t*dx-px,a[1]+t*dy-py);}
  function raster(poly,grow){
    const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]),x0=Math.floor(Math.min(...xs)-grow),y0=Math.floor(Math.min(...ys)-grow),x1=Math.ceil(Math.max(...xs)+grow),y1=Math.ceil(Math.max(...ys)+grow);
    const cells=[];
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const cx=x+.5,cy=y+.5;
      if(inside(poly,cx,cy)||poly.some((a,i)=>segDist(cx,cy,a,poly[(i+1)%poly.length])<grow+.71))cells.push([x,y]);}
    return {cells,x0:Math.min(...xs),y0:Math.min(...ys),x1:Math.max(...xs),y1:Math.max(...ys)};
  }
  const plateCols=n=>{const v=Math.sqrt(n),r=Math.round(v);return v>r?r+1:r;};
  const STRIDE=PLATE*1.2,EDGE=2;
  function tryPlace(used,shapes){
    for(let y=EDGE;y<PLATE;y++)for(let x=EDGE;x<PLATE;x++)for(const sh of shapes){
      // (x, y) is where the shape's lower-left bounding corner goes.
      const ix=Math.round(x-sh.r.x0),iy=Math.round(y-sh.r.y0);if(sh.r.x1+ix>PLATE-EDGE||sh.r.y1+iy>PLATE-EDGE)continue;
      let ok=true;
      for(const [cx,cy] of sh.r.cells){const gx=cx+ix,gy=cy+iy;if(gx>=0&&gy>=0&&gx<PLATE&&gy<PLATE&&used[gy*PLATE+gx]){ok=false;break;}}
      if(!ok)continue;
      for(const [cx,cy] of sh.r.cells){const gx=cx+ix,gy=cy+iy;if(gx>=0&&gy>=0&&gx<PLATE&&gy<PLATE)used[gy*PLATE+gx]=1;}
      return {q:sh.q,x:ix,y:iy,poly:sh.poly.map(p=>[p[0]+ix,p[1]+iy])};
    }
    return null;
  }
  // The front-left corner of the X1 and P1 plates is kept clear (bed_exclude_area in their machine profiles).
  const EXCLUDE=[18,28];
  // Up to four corners and one robot piece on one plate: the corners in a pinwheel, each a quarter turn from the last,
  // their P points at (a, b), (b, 256 − a), (256 − a, 256 − b) and (256 − b, a), the robot piece in the middle. The widest
  // gap that works is used (at 64 mm tags, 3 mm). null when it does not fit.
  function pinwheel(pieces,s){
    const corners=pieces.flatMap((p,i)=>p.role==='corner'?[i]:[]),robots=pieces.flatMap((p,i)=>p.role==='robot'?[i]:[]);
    if(corners.length>4||robots.length>1)return null;
    for(let g=8;g>=3;g--)for(let m=1;m<=3;m++){
      const a=s+m,b=Math.max(a+CORNER.arm+g,PLATE/2+s/2+g);if(a+b>PLATE-CORNER.armWidth-g)continue;
      const slots=[[0,a,b],[3,b,PLATE-a],[2,PLATE-a,PLATE-b],[1,PLATE-b,a]],out=[];
      corners.forEach((i,k)=>{const [q,x,y]=slots[k];out[i]={q,x,y,plate:0,poly:footprint('corner',s).outer.map(p=>{const r=rot(p,q);return [r[0]+x,r[1]+y];})};});
      robots.forEach(i=>{out[i]={q:0,x:PLATE/2,y:PLATE/2,plate:0,poly:footprint('robot',s).outer.map(p=>[p[0]+PLATE/2,p[1]+PLATE/2])};});
      const polys=out.filter(Boolean).map(o=>o.poly),ex=[[0,0],[EXCLUDE[0],0],[EXCLUDE[0],EXCLUDE[1]],[0,EXCLUDE[1]]];
      const inPlate=polys.every(pl=>pl.every(([x,y])=>x>=1&&y>=1&&x<=PLATE-1&&y<=PLATE-1));
      if(inPlate&&polys.every((A,i)=>polyDist(A,ex)>=1&&polys.every((B,j)=>j<=i||polyDist(A,B)>=g-1e-9)))return {places:out,plates:1};
    }
    return null;
  }
  // The least distance between two simple polygons (0 when they overlap).
  function polyDist(A,B){
    if(A.some(p=>inside(B,p[0],p[1]))||B.some(p=>inside(A,p[0],p[1])))return 0;
    const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
    let d=Infinity;
    for(let i=0;i<A.length;i++){const a=A[i],b=A[(i+1)%A.length];
      for(let j=0;j<B.length;j++){const c=B[j],e=B[(j+1)%B.length];
        if(cross(a,b,c)*cross(a,b,e)<0&&cross(c,e,a)*cross(c,e,b)<0)return 0;
        d=Math.min(d,segDist(a[0],a[1],c,e),segDist(b[0],b[1],c,e),segDist(c[0],c[1],a,b),segDist(e[0],e[1],a,b));}}
    return d;
  }
  // → {places: [{plate (0-based), q (quarter turns), x, y (plate mm, added after the turn), poly, oversize}], plates}
  function arrange(pieces,s){
    const wheel=pinwheel(pieces,s);if(wheel)return wheel;
    const plates=[],out=[],shapesOf={};
    const fresh=()=>{const used=new Uint8Array(PLATE*PLATE),gx=Math.ceil(EXCLUDE[0]+GAP/2),gy=Math.ceil(EXCLUDE[1]+GAP/2);for(let y=0;y<gy;y++)used.fill(1,y*PLATE,y*PLATE+gx);return used;};
    const order=pieces.map((p,i)=>i).sort((a,b)=>(pieces[a].role==='robot')-(pieces[b].role==='robot')||a-b);
    for(const i of order){
      const {role}=pieces[i];
      const shapes=shapesOf[role]||=[0,1,2,3].map(q=>{const poly=footprint(role,s).outer.map(p=>rot(p,q));return {q,poly,r:raster(poly,GAP/2)};});
      let placed=null;
      for(let k=0;k<plates.length&&!placed;k++){const at=tryPlace(plates[k],shapes);if(at)placed={...at,plate:k};}
      if(!placed){const used=fresh(),at=tryPlace(used,shapes);plates.push(used);
        if(at)placed={...at,plate:plates.length-1};
        else{const sh=shapes[0],ix=PLATE/2-(sh.r.x0+sh.r.x1)/2,iy=PLATE/2-(sh.r.y0+sh.r.y1)/2;used.fill(1);
          placed={q:0,x:ix,y:iy,poly:sh.poly.map(p=>[p[0]+ix,p[1]+iy]),plate:plates.length-1,oversize:true};}}
      out[i]=placed;
    }
    const cols=plateCols(plates.length);
    for(const p of out){const ox=(p.plate%cols)*STRIDE,oy=-Math.floor(p.plate/cols)*STRIDE;p.x+=ox;p.y+=oy;p.poly=p.poly.map(q=>[q[0]+ox,q[1]+oy]);}
    return {places:out,plates:plates.length};
  }

  // ---------------------------------------------------------------- 3MF (Bambu Studio project)
  const xmlEsc=t=>String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const f5=v=>{const r=Math.round(v*1e5)/1e5;return String(Object.is(r,-0)?0:r);};
  const hex=c=>'#'+c.map(x=>Math.round(x*255).toString(16).padStart(2,'0')).join('').toUpperCase()+'FF';

  function threeMf(tags,o={}){
    const kind=o.kind||'two-colour',s=size(o.sizeMm),codes=codesOf(o),list=checkTags(tags);
    const {places,plates}=arrange(list,s);
    const two=kind!=='one-colour';
    const materials=two?[['White',WHITE],['Black',BLACK]]:[['Holder',BLACK]];
    const res=[`  <basematerials id="1">`,...materials.map(([n,c])=>`   <base name="${n}" displaycolor="${hex(c)}"/>`),`  </basematerials>`];
    const build=[],config=[],plate=[];let next=2;
    list.forEach((t,i)=>{
      const parts=pieceParts(t.id,t.role,kind,s,codes),objName=`Tag ${t.id} ${t.role}`;
      // The object's own frame: centred on its footprint's bounding box, bottom at z = 0.
      const foot=footprint(t.role,s).outer,cx=(Math.min(...foot.map(p=>p[0]))+Math.max(...foot.map(p=>p[0])))/2,cy=(Math.min(...foot.map(p=>p[1]))+Math.max(...foot.map(p=>p[1])))/2;
      const partIds=[];
      parts.forEach((p,k)=>{
        const pid=next++;partIds.push(pid);
        const v=p.mesh.vertices.map(q=>`     <vertex x="${f5(q[0]-cx)}" y="${f5(q[1]-cy)}" z="${f5(q[2])}"/>`),tr=p.mesh.triangles.map(q=>`     <triangle v1="${q[0]}" v2="${q[1]}" v3="${q[2]}"/>`);
        res.push(`  <object id="${pid}" name="${xmlEsc(`${objName} ${p.name.toLowerCase()}`)}" type="model" pid="1" pindex="${two?k:0}">`,'   <mesh>','    <vertices>',...v,'    </vertices>','    <triangles>',...tr,'    </triangles>','   </mesh>','  </object>');
      });
      const oid=next++;
      res.push(`  <object id="${oid}" name="${xmlEsc(objName)}" type="model">`,'   <components>',...partIds.map(id=>`    <component objectid="${id}"/>`),'   </components>','  </object>');
      // The build item: the footprint's turn about its centre, then onto the plate where arrange() put it.
      const pl=places[i],c=[1,0,-1,0][pl.q],sn=[0,1,0,-1][pl.q],rc=rot([cx,cy],pl.q),tx=rc[0]+pl.x,ty=rc[1]+pl.y;
      build.push(`  <item objectid="${oid}" transform="${[c,sn,0,-sn,c,0,0,0,1,tx,ty,0].map(f5).join(' ')}" printable="1"/>`);
      config.push(`  <object id="${oid}">`,`    <metadata key="name" value="${xmlEsc(objName)}"/>`,`    <metadata key="extruder" value="1"/>`,
        ...parts.flatMap((p,k)=>[`    <part id="${partIds[k]}" subtype="normal_part">`,`      <metadata key="name" value="${xmlEsc(p.name)}"/>`,
          `      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>`,`      <metadata key="extruder" value="${p.extruder}"/>`,`    </part>`]),'  </object>');
      (plate[pl.plate]||=[]).push(`    <model_instance>`,`      <metadata key="object_id" value="${oid}"/>`,`      <metadata key="instance_id" value="0"/>`,`    </model_instance>`);
    });
    const model=['<?xml version="1.0" encoding="UTF-8"?>',
      '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">',
      ` <metadata name="Title">Torque field camera tags</metadata>`,` <metadata name="Designer">Torque</metadata>`,
      ` <metadata name="Description">${xmlEsc(`AprilTag 36h11 holders, ${s} mm tags, ${two?'two colours: filament 1 white, filament 2 black':'one colour'}.`)}</metadata>`,
      ' <resources>',...res,' </resources>',' <build>',...build,' </build>','</model>',''].join('\n');
    const plateXml=Array.from({length:plates},(_,k)=>['  <plate>',`    <metadata key="plater_id" value="${k+1}"/>`,'    <metadata key="plater_name" value=""/>','    <metadata key="locked" value="false"/>',...(plate[k]||[]),'  </plate>']).flat();
    const settings=['<?xml version="1.0" encoding="UTF-8"?>','<config>',...config,...plateXml,'</config>',''].join('\n');
    const types='<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n <Default Extension="config" ContentType="text/xml"/>\n</Types>\n';
    const rels='<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>\n';
    const zip=zipFiles([['[Content_Types].xml',types],['_rels/.rels',rels],['3D/3dmodel.model',model],['Metadata/model_settings.config',settings]]);
    return {bytes:zip,plates,oversize:places.filter(p=>p.oversize).length,places};
  }

  // ---------------------------------------------------------------- zip, CRC32, PNG
  const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
  function crc32(buf,start=0xffffffff){let c=start;for(let i=0;i<buf.length;i++)c=CRC[(c^buf[i])&255]^(c>>>8);return c;}
  const crc=buf=>(crc32(buf)^0xffffffff)>>>0;
  function zipFiles(entries){
    const local=[],central=[];let offset=0;
    for(const [name,content] of entries){
      const data=Buffer.isBuffer(content)?content:Buffer.from(content,'utf8'),packed=zlib().deflateRawSync(data,{level:9}),nameB=Buffer.from(name,'utf8'),c=crc(data);
      const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(0x0800,6);h.writeUInt16LE(8,8);h.writeUInt16LE(0,10);h.writeUInt16LE(0x5b9e,12);
      h.writeUInt32LE(c,14);h.writeUInt32LE(packed.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(nameB.length,26);h.writeUInt16LE(0,28);
      local.push(h,nameB,packed);
      const e=Buffer.alloc(46);e.writeUInt32LE(0x02014b50,0);e.writeUInt16LE(20,4);e.writeUInt16LE(20,6);e.writeUInt16LE(0x0800,8);e.writeUInt16LE(8,10);e.writeUInt16LE(0,12);e.writeUInt16LE(0x5b9e,14);
      e.writeUInt32LE(c,16);e.writeUInt32LE(packed.length,20);e.writeUInt32LE(data.length,24);e.writeUInt16LE(nameB.length,28);e.writeUInt32LE(offset,42);
      central.push(e,nameB);offset+=30+nameB.length+packed.length;
    }
    const cd=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
    return Buffer.concat([...local,cd,end]);
  }
  const DPI=600;
  const pngSize=s=>Math.round(s/25.4*DPI);
  // A greyscale PNG of the tag at s mm, 600 dpi: cell edges on whole pixels (round(i·N/10)), a light grey cut line on
  // the outermost two pixels (the white ring's outer edge), and a light grey triangle in the top of the white ring that
  // points to the tag's top, so a cut-out tag can be taped on the right way up.
  function png(id,o={}){
    const s=size(o.sizeMm),g=grid(id,codesOf(o)),N=pngSize(s),edge=i=>Math.round(i*N/10),line=2;
    const lut=new Uint8Array(N);for(let i=0;i<10;i++)lut.fill(i,edge(i),edge(i+1));
    const ring=edge(1),top=ring*.25,base=ring*.75,half=ring*.35;
    const mark=(x,y)=>y>=top&&y<base&&Math.abs(x+.5-N/2)<=half*(y+.5-top)/(base-top);
    const raw=Buffer.alloc((N+1)*N);
    for(let y=0;y<N;y++){const row=y*(N+1);raw[row]=0;for(let x=0;x<N;x++){
      const border=x<line||y<line||x>=N-line||y>=N-line;raw[row+1+x]=border||mark(x,y)?0xc8:g[lut[y]*10+lut[x]]?255:0;}}
    const chunk=(type,data)=>{const t=Buffer.from(type,'latin1'),len=Buffer.alloc(4),c=Buffer.alloc(4);len.writeUInt32BE(data.length);c.writeUInt32BE(crc(Buffer.concat([t,data])));return Buffer.concat([len,t,data,c]);};
    const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(N,0);ihdr.writeUInt32BE(N,4);ihdr[8]=8;ihdr[9]=0;ihdr[10]=0;ihdr[11]=0;ihdr[12]=0;
    const ppm=Math.round(DPI/0.0254),phys=Buffer.alloc(9);phys.writeUInt32BE(ppm,0);phys.writeUInt32BE(ppm,4);phys[8]=1;
    return Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),chunk('IHDR',ihdr),chunk('pHYs',phys),chunk('IDAT',zlib().deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
  }
  function readme(sizeMm){
    const s=size(sizeMm),black=Math.round(s*.8*100)/100;
    return [`Torque field camera tags, ${s} mm, one colour`,'',
      'These files are for holders printed in one colour, with the tag printed on paper and taped on top.',
      'This is not recommended. Paper curls, shines under the field lights and wears, so Torque reads these tags less reliably than tags printed in two colours. Choose two colours in the tag setup under Calibrate → Field if your printer can.','',
      'To make the paper tags:',
      `1. Print each picture (Torque tag <number>.png) at 100 % (actual size). Turn off "fit to page" or any scaling.`,
      `2. Check with a ruler that the black square measures ${black} mm across. If it does not, the picture was scaled: print it again at actual size.`,
      '3. Cut each tag out on the thin grey line around it.',
      '4. Tape each one flat on the top of its block, the right way up. The small grey triangle in the white border points to the top of the tag.',
      '   Corner blocks: lay the block flat with one arm pointing right and the other pointing towards you, so the square is at the back left. Put the triangle along the square\'s back edge.',
      '   The robot\'s block: put the triangle towards the front of the robot.',
      '5. Tape all the way to the edges so nothing lifts.','',
      'The STEP files open in CAD programs in millimetres. The .3mf file opens in Bambu Studio with every piece on one plate.',''].join('\r\n');
  }

  // ---------------------------------------------------------------- everything for one request
  function size(v){const s=v===undefined||v===null||v===''?LIMITS.defaultSize:Number(v);
    if(!Number.isFinite(s)||s<LIMITS.minSize||s>LIMITS.maxSize)throw Error(`The tag size must be from ${LIMITS.minSize} to ${LIMITS.maxSize} mm.`);return s;}
  function checkTags(tags){
    if(!Array.isArray(tags)||!tags.length)throw Error('Choose at least one tag to print.');
    if(tags.length>LIMITS.maxTags)throw Error(`Torque makes at most ${LIMITS.maxTags} tags at a time.`);
    return tags.map(t=>{const id=Number(t?.id),role=t?.role;
      if(!Number.isInteger(id)||id<0||id>LIMITS.maxId)throw Error(`Tag ids go from 0 to ${LIMITS.maxId}.`);
      if(role!=='corner'&&role!=='robot')throw Error('Each tag is either a corner or the robot.');
      return {id,role};});
  }
  function folderName(kind,sizeMm){return `Torque field camera tags (${f5(size(sizeMm))} mm, ${kind==='one-colour'?'one colour':'two colours'})`;}
  // → {folder, files: [{name, data}], plates (Bambu plates the .3mf uses), oversize (pieces bigger than a plate)}
  function makeFiles({kind,sizeMm,tags,codes}={}){
    if(kind!=='two-colour'&&kind!=='one-colour')throw Error('Choose two colours or one colour.');
    const s=size(sizeMm),list=checkTags(tags),o={kind,sizeMm:s,codes};
    const files=list.map(t=>({name:`Torque tag ${t.id} ${t.role}.step`,data:Buffer.from(step(t.id,t.role,o),'utf8')}));
    const m=threeMf(list,o);files.push({name:'Torque field camera tags.3mf',data:m.bytes});
    if(kind==='one-colour'){
      for(const id of [...new Set(list.map(t=>t.id))])files.push({name:`Torque tag ${id}.png`,data:png(id,o)});
      files.push({name:'README.txt',data:Buffer.from(readme(s),'utf8')});
    }
    return {folder:folderName(kind,s),files,plates:m.plates,oversize:m.oversize};
  }

  return {LIMITS,CORNER,ROBOT,FACE,PLATE,DPI,step,threeMf,png,pngSize,readme,makeFiles,folderName,crc32:crc,zipFiles,
    _internal:{layout,splitLayout,meshPart,pieceParts,pieceSolids,rects,arrange,cornerOutline}};
});
