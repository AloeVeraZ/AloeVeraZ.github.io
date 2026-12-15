(function(root,factory){const model=factory();if(typeof module==='object'&&module.exports)module.exports=model;else root.DeckRobotModel=model;})(typeof globalThis==='object'?globalThis:this,()=>{
  'use strict';
  // The team's robot model: one rigid body (every imported part merged, no joints), oriented by
  // which model side is the FRONT and which is the TOP, sitting on the floor and centred on the
  // collision footprint. It is visual only: collisions and planning use the footprint settings.
  // Robot frame: +X front, +Y left, +Z up (inches).
  const AXES={'+x':[1,0,0],'-x':[-1,0,0],'+y':[0,1,0],'-y':[0,-1,0],'+z':[0,0,1],'-z':[0,0,-1]};
  const UNITS={in:1,mm:1/25.4,cm:1/2.54,m:39.3701};
  // Robot-frame directions, named as the view cube shows them.
  const SIDES={front:[1,0,0],back:[-1,0,0],left:[0,1,0],right:[0,-1,0],top:[0,0,1],bottom:[0,0,-1]};
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const axisName=v=>Object.keys(AXES).find(k=>dot(AXES[k],v)>.5);
  function orientation(raw){
    const front=Object.hasOwn(AXES,raw?.front)?raw.front:'+x',top=Object.hasOwn(AXES,raw?.top)?raw.top:'+z';
    return Math.abs(dot(AXES[front],AXES[top]))>.5?{front:'+x',top:'+z'}:{front,top};
  }
  // Rows F, L, T: the model axes that become robot front, left and top.
  function rows(o){const {front,top}=orientation(o),F=AXES[front],T=AXES[top];return [F,cross(T,F),T];}
  // Which model axis currently shows on a robot-frame side (e.g. what the cube calls "left").
  function modelAxisAt(o,side){const d=SIDES[side],[F,L,T]=rows(o);return axisName([0,1,2].map(i=>d[0]*F[i]+d[1]*L[i]+d[2]*T[i]));}
  // Make the model side now showing at `side` the robot's front (or top), keeping the other choice
  // when it stays perpendicular and otherwise taking the previous one.
  function setFront(o,side){const cur=orientation(o),axis=modelAxisAt(cur,side);return Math.abs(dot(AXES[axis],AXES[cur.top]))>.5?{front:axis,top:cur.front}:{front:axis,top:cur.top};}
  function setTop(o,side){const cur=orientation(o),axis=modelAxisAt(cur,side);return Math.abs(dot(AXES[axis],AXES[cur.front]))>.5?{front:cur.top,top:axis}:{front:cur.front,top:axis};}
  function assignSide(o,side,target){const cur=orientation(o),axis=AXES[modelAxisAt(cur,side)],wanted=axis.map(v=>v*(['back','right','bottom'].includes(target)?-1:1));
    const perpendicular=preferred=>[preferred,'+z','+x','+y'].find(a=>Math.abs(dot(wanted,AXES[a]))<.5);
    if(target==='front'||target==='back')return {front:axisName(wanted),top:perpendicular(cur.top)};
    if(target==='top'||target==='bottom')return {front:perpendicular(cur.front),top:axisName(wanted)};
    const top=perpendicular(cur.top);return {front:axisName(cross(wanted,AXES[top])),top};
  }
  // Quarter turns counterclockwise (seen from above) that carry the model, in the robot frame, from orientation a
  // to orientation b; null when the top changed too (then its sides do not simply turn).
  function turnBetween(a,b){const [Fa,,Ta]=rows(a),[Fb,Lb,Tb]=rows(b);if(dot(Ta,Tb)<.5)return null;
    return ((Math.round(Math.atan2(dot(Lb,Fa),dot(Fb,Fa))/(Math.PI/2))%4)+4)%4;}
  function meta(raw){
    if(!raw||typeof raw.id!=='string'||!/^[0-9a-f]{32}\.glb$/.test(raw.id))return null;
    const parts=Array.isArray(raw.parts)?raw.parts.slice(0,64).filter(p=>p&&Array.isArray(p.box)&&p.box.length===6&&p.box.every(Number.isFinite)).map(p=>({name:String(p.name||'').slice(0,80),role:['chassis','intake','shooter','indexer','odometry'].includes(p.role)?p.role:'other',
      ...(['pollen','nectar','both'].includes(p.pieces)?{pieces:p.pieces}:{}),...(['turret','fixed'].includes(p.type)?{type:p.type}:{}),...(['sweeper','siderollers','ramp','kicker'].includes(p.kind)?{kind:p.kind}:{}),...(Array.isArray(p.carries)&&p.carries.length?{carries:p.carries.filter(c=>typeof c==='string').slice(0,4).map(c=>c.slice(0,80))}:{}),...(typeof p.key==='string'?{key:p.key.slice(0,400)}:{}),...(p.chosen===true?{chosen:true}:{}),box:p.box.slice()})):[];
    return {id:raw.id,name:String(raw.name||'Robot model').slice(0,120),units:Object.hasOwn(UNITS,raw.units)?raw.units:'in',...orientation(raw),source:['step','urdf','sdf','mjcf','usd'].includes(raw.source)?raw.source:'mesh',...(parts.length?{parts}:{}),...(raw.autoSize===true?{autoSize:true}:{}),...(raw.bodyChassis===true?{bodyChassis:true}:{}),...(typeof raw.drivetrain==='string'&&/^\w{1,20}$/.test(raw.drivetrain)?{drivetrain:raw.drivetrain}:{}),...(Array.isArray(raw.entered)?{entered:raw.entered.filter(k=>['mass','wheel','rpm'].includes(k))}:{})};
  }
  let THREE=null;
  function three(){if(!THREE){THREE=globalThis.DeckThree;if(!THREE)throw Error('The 3D library did not load.');}return THREE;}
  // ---- one body -------------------------------------------------------------------------
  function geometryFromArrays(m){
    const {THREE:T}=three(),g=new T.BufferGeometry(),colors=new Float32Array(m.colors.length);for(let i=0;i<colors.length;i++)colors[i]=m.colors[i]/255;
    g.setAttribute('position',new T.BufferAttribute(m.positions,3));g.setAttribute('color',new T.BufferAttribute(colors,3));g.setIndex(new T.BufferAttribute(m.index,1));
    // Which part each vertex belongs to, and the assembly tree, so the team can click a part and say what it is.
    if(m.part?.length===m.positions.length/3&&m.tree?.nodes)g.setAttribute('_part',new T.BufferAttribute(m.part,1));if(m.tree?.nodes)g.userData.parts=m.tree;
    if(m.normals&&m.normals.some(v=>v!==0))g.setAttribute('normal',new T.BufferAttribute(m.normals,3));else g.computeVertexNormals();return g;
  }
  async function parseMesh(format,bytes){
    const L=three(),buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
    if(format==='stl')return new L.THREE.Mesh(new L.STLLoader().parse(buffer),new L.THREE.MeshStandardMaterial({color:0x9aa4b2}));
    if(format==='obj')return new L.OBJLoader().parse(new TextDecoder().decode(buffer));
    // Web projects can contain untrusted glTF URIs. Keep the camera's local-network
    // permission separate from model loading, including nested meshes and textures.
    let manager;
    if(globalThis.deck?.web){
      manager=new L.THREE.LoadingManager();
      manager.setURLModifier(url=>{
        if(/^data:(?:application\/(?:octet-stream|gltf-buffer)|image\/(?:png|jpeg|webp|avif|ktx2));base64,/i.test(url)||
          url.startsWith('blob:'+location.origin+'/'))return url;
        throw Error('Use a GLB or glTF with its textures and buffers embedded.');
      });
    }
    const loader=new L.GLTFLoader(manager);loader.setMeshoptDecoder(L.MeshoptDecoder);
    return new Promise((resolve,reject)=>loader.parse(format==='gltf'?new TextDecoder().decode(buffer):buffer,'',gltf=>resolve(gltf.scene),e=>reject(Error('That model could not be read: '+(e?.message||e)))));
  }
  // Every mesh in the file, in its placed position, with its colour baked per vertex, merged.
  function mergeObject(object){
    const L=three(),T=L.THREE,parts=[],nodes=[],leaf=[],keys=new Map();object.updateMatrixWorld(true);
    const nodeOf=o=>{if(!o||o===object)return -1;const parent=nodeOf(o.parent);if(!o.name)return parent;const k=parent+'/'+o.name;let i=keys.get(k);if(i===undefined){i=nodes.length;keys.set(k,i);nodes.push({name:o.name.slice(0,80),parent});}return i;};
    object.traverse(o=>{if(!o.isMesh||!o.geometry?.attributes.position)return;
      let g=o.geometry.clone();g.applyMatrix4(o.matrixWorld);if(g.index)g=g.toNonIndexed();
      const count=g.attributes.position.count,color=new Float32Array(count*3),src=g.attributes.color,mat=[].concat(o.material)[0],base=mat?.color||new T.Color(.62,.65,.7);
      for(let i=0;i<count;i++){color[i*3]=src?src.getX(i):base.r;color[i*3+1]=src?src.getY(i):base.g;color[i*3+2]=src?src.getZ(i):base.b;}
      const clean=new T.BufferGeometry();clean.setAttribute('position',g.attributes.position);clean.setAttribute('color',new T.BufferAttribute(color,3));
      let at=nodeOf(o);if(at<0){at=nodes.length;nodes.push({name:'Part '+(leaf.length+1),parent:-1});}clean.setAttribute('_part',new T.BufferAttribute(new Float32Array(count).fill(leaf.length),1));leaf.push(at);parts.push(clean);});
    if(!parts.length)throw Error('That file has no 3D geometry.');
    const merged=L.mergeGeometries(parts,false);merged.computeVertexNormals();merged.userData.parts={nodes,leaf};return merged;
  }
  async function bodyFromImport(result){
    if(result.kind==='step')return {geometry:geometryFromArrays(result),parts:result.parts,units:'in',source:'step',groups:Array.isArray(result.groups)?result.groups:[]};
    // A robot file with joints (URDF: DeckUrdf; SDFormat, MuJoCo, USD: DeckRobotFormats): its links drawn where the file
    // poses them, each a part under its parent link, and its joints, confirmed. Notes say what the file had that is not read.
    if(['urdf','sdf','mjcf','usd'].includes(result.kind)){const L=three(),urdf=result.kind==='urdf',U=urdf?globalThis.DeckUrdf:globalThis.DeckRobotFormats,u=urdf?U.parse(result.xml):U.parse(result.kind,result.xml),meshes={};
      for(const f of result.files||[]){try{const buffer=f.bytes.buffer.slice(f.bytes.byteOffset,f.bytes.byteOffset+f.bytes.byteLength);
        meshes[f.ref]=f.format==='stl'?new L.STLLoader().parse(buffer):f.format==='obj'?new L.OBJLoader().parse(new TextDecoder().decode(buffer)):await parseMesh(f.format,f.bytes);}catch{}}
      const {group,missing}=U.buildScene(u,L.THREE,{meshes});let parts=0;group.traverse(o=>{if(o.isMesh)parts++;});
      return {geometry:mergeObject(group),parts,units:'m',source:result.kind,format:{urdf:'URDF',sdf:'SDFormat',mjcf:'MuJoCo',usd:'USD'}[result.kind],kinematics:U.toKinematics(u),notes:u.notes||[],
        missing:[...(result.missing||[]),...missing.filter(m=>!(result.missing||[]).some(r=>r.startsWith(m.split(': ')[1])))],groups:[]};}
    const object=await parseMesh(result.format,result.bytes);let parts=0;object.traverse(o=>{if(o.isMesh)parts++;});
    return {geometry:mergeObject(object),parts,units:result.format==='stl'?'mm':result.format==='obj'?'mm':'m',source:'mesh'};
  }
  function material(){const {THREE:T}=three();return new T.MeshStandardMaterial({vertexColors:true,roughness:.65,metalness:.05});}
  async function toGlb(geometry){
    const L=three(),mesh=new L.THREE.Mesh(geometry,material());
    return new Promise((resolve,reject)=>new L.GLTFExporter().parse(mesh,buffer=>resolve(new Uint8Array(buffer)),e=>reject(Error('Could not store the model: '+(e?.message||e))),{binary:true}));
  }
  async function fromGlb(bytes){const scene=await parseMesh('glb',bytes);let geometry=null;scene.traverse(o=>{if(o.isMesh&&!geometry)geometry=o.geometry;});if(!geometry)throw Error('Stored model is empty.');return geometry;}
  // ---- a lighter body for the field views ----------------------------------------------------
  // A CAD body can be millions of triangles, most of them screws, fillets and threads too small to see on the field.
  // The field views (3D, run videos) draw a lighter copy: vertices in the same small cube of space, part and facing
  // merge into one (vertex clustering) and triangles that collapse go; part ids and the assembly tree stay, so parts
  // can still be found. It works in slices so the page keeps drawing, and gives back the same geometry when it is
  // already light.
  async function lighten(geometry,{target=400000}={}){
    const {THREE:T}=three(),pos=geometry?.attributes?.position;if(!pos||geometry.isObject3D)return geometry;
    const index=geometry.index,tris=Math.floor((index?index.count:pos.count)/3);if(tris<=target)return geometry;
    const n=pos.count,plain=(a,size)=>a&&!a.isInterleavedBufferAttribute&&!a.normalized&&a.itemSize===size&&a.array instanceof Float32Array;
    const read=(a,size)=>!a?null:plain(a,size)?a.array:Float32Array.from({length:a.count*size},(_,i)=>a.getComponent(Math.floor(i/size),i%size));
    const P=read(pos,3),N=read(geometry.attributes.normal,3),C=read(geometry.attributes.color,3),ids=read(geometry.attributes._part,1),I=index?index.array:null;
    // Slices of about 12 ms, so the page keeps drawing.
    let since=performance.now();const slice=async()=>{if(performance.now()-since<12)return;await (globalThis.scheduler?.yield?.()??new Promise(r=>setTimeout(r)));since=performance.now();};
    let parts=1;if(ids)for(let i=0;i<n;i++)if(ids[i]>=parts)parts=ids[i]+1;
    geometry.boundingBox||geometry.computeBoundingBox();const lo=geometry.boundingBox.min,span=geometry.boundingBox.getSize(new T.Vector3());
    // A first cell size from a sample of the surface area (about two triangles per merged vertex), corrected once or twice.
    let area=0;const step=Math.max(1,Math.floor(tris/50000));
    for(let t=0;t<tris;t+=step){const a=3*(I?I[3*t]:3*t),b=3*(I?I[3*t+1]:3*t+1),c=3*(I?I[3*t+2]:3*t+2),ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],wx=P[c]-P[a],wy=P[c+1]-P[a+1],wz=P[c+2]-P[a+2];
      area+=Math.hypot(uy*wz-uz*wy,uz*wx-ux*wz,ux*wy-uy*wx)/2*step;}
    let cell=Math.max(1e-6,Math.sqrt(area/(target/2))),clusters=0,m=0;
    const cap=2**Math.ceil(Math.log2(n*1.5+16)),keys=new Float64Array(cap),slot=new Int32Array(cap),of=new Int32Array(n),out=new Uint32Array(tris*3);await slice();
    const sum=new Float32Array(n*3),nsum=N&&new Float32Array(n*3),csum=C&&new Float32Array(n*3),count=new Uint32Array(n),owner=ids&&new Float32Array(n);await slice();
    for(let pass=0;;pass++){
      keys.fill(-1);await slice();for(const a of [sum,nsum,csum,count])if(a){a.fill(0);await slice();}
      const inv=1/cell,ny=Math.ceil(span.y*inv)+2,nz=Math.ceil(span.z*inv)+2;clusters=0;m=0;
      for(let i=0;i<n;i++){
        const j=3*i,x=P[j],y=P[j+1],z=P[j+2],ix=Math.floor((x-lo.x)*inv),iy=Math.floor((y-lo.y)*inv),iz=Math.floor((z-lo.z)*inv),q=ids?ids[i]:0;
        // The facing, in 54 directions (the axis the normal mostly points along, its sign, and where the other two
        // components lie in thirds), so faces that meet at a sharp edge or tooth stay apart.
        let face=0;if(N){const a=N[j],b=N[j+1],c=N[j+2],ax=Math.abs(a),ay=Math.abs(b),az=Math.abs(c);let d=2,s=c,u=a,w=b;if(ax>=ay&&ax>=az){d=0;s=a;u=b;w=c;}else if(ay>=az){d=1;s=b;u=a;w=c;}
          face=((d*2+(s<0?1:0))*3+(u<-.38?0:u>.38?2:1))*3+(w<-.38?0:w>.38?2:1);}
        const extra=q*54+face,key=((ix*ny+iy)*nz+iz)*parts*54+extra;
        let h=(Math.imul(ix,73856093)^Math.imul(iy,19349663)^Math.imul(iz,83492791)^Math.imul(extra,-1640531535))&(cap-1);
        while(keys[h]!==-1&&keys[h]!==key)h=(h+1)&(cap-1);
        if(keys[h]===-1){keys[h]=key;slot[h]=clusters++;}
        const c=slot[h],k=3*c;of[i]=c;count[c]++;sum[k]+=x;sum[k+1]+=y;sum[k+2]+=z;if(owner)owner[c]=q;
        if(nsum){nsum[k]+=N[j];nsum[k+1]+=N[j+1];nsum[k+2]+=N[j+2];}if(csum){csum[k]+=C[j];csum[k+1]+=C[j+1];csum[k+2]+=C[j+2];}
        if((i&8191)===0)await slice();}
      for(let t=0;t<tris;t++){const a=of[I?I[3*t]:3*t],b=of[I?I[3*t+1]:3*t+1],c=of[I?I[3*t+2]:3*t+2];if(a!==b&&b!==c&&a!==c){out[m++]=a;out[m++]=b;out[m++]=c;}if((t&16383)===0)await slice();}
      if(m/3<=target*1.4||pass===2)break;cell*=Math.sqrt(m/3/target);
    }
    const g=new T.BufferGeometry(),position=new Float32Array(clusters*3);for(let c=0;c<clusters;c++)for(let k=0;k<3;k++)position[3*c+k]=sum[3*c+k]/count[c];g.setAttribute('position',new T.BufferAttribute(position,3));await slice();
    if(nsum){const nn=new Float32Array(clusters*3);for(let c=0;c<clusters;c++){const l=Math.hypot(nsum[3*c],nsum[3*c+1],nsum[3*c+2])||1;for(let k=0;k<3;k++)nn[3*c+k]=nsum[3*c+k]/l;}g.setAttribute('normal',new T.BufferAttribute(nn,3));await slice();}
    if(csum){const cc=new Float32Array(clusters*3);for(let c=0;c<clusters;c++)for(let k=0;k<3;k++)cc[3*c+k]=csum[3*c+k]/count[c];g.setAttribute('color',new T.BufferAttribute(cc,3));await slice();}
    if(owner)g.setAttribute('_part',new T.BufferAttribute(owner.slice(0,clusters),1));
    g.setIndex(new T.BufferAttribute(clusters<65536?Uint16Array.from(out.subarray(0,m)):out.slice(0,m),1));if(!nsum)g.computeVertexNormals();
    g.userData={...geometry.userData};g.computeBoundingBox();g.computeBoundingSphere();return g;
  }
  // ---- parts: what the team clicks ---------------------------------------------------------
  // Each part's vertices in a body, worked out once for each _part attribute (a rig's pieces all share the body's): {start,
  // order}, the vertices of part k being order[start[k]] … order[start[k+1] − 1]; null with no parts.
  const VERTS=new WeakMap();
  function vertsOf(geometry){const a=geometry?.attributes?._part;if(!a)return null;let by=VERTS.get(a);if(by&&by.version===a.version)return by;
    const n=a.count,raw=!a.isInterleavedBufferAttribute&&a.itemSize===1?a.array:null;let most=-1;const id=new Int32Array(n);for(let i=0;i<n;i++){const k=Math.round(raw?raw[i]:a.getX(i));id[i]=k;if(k>most)most=k;}
    const start=new Int32Array(most+2);for(let i=0;i<n;i++)if(id[i]>=0)start[id[i]+1]++;for(let k=0;k<=most;k++)start[k+1]+=start[k];
    const at=start.slice(0,most+1),order=new Int32Array(start[most+1]);for(let i=0;i<n;i++)if(id[i]>=0)order[at[id[i]]++]=i;
    by={start,order,version:a.version};VERTS.set(a,by);return by;}
  // The assembly tree of a stored body: each node's key (names from the top, joined by "/"), children and parts.
  function partTree(geometry){
    const t=geometry?.userData?.parts,attr=geometry?.attributes?._part;if(!t?.nodes?.length||!attr)return null;
    const nodes=t.nodes.map((n,i)=>({index:i,name:n.name,parent:n.parent,children:[],meshes:[]}));
    for(const n of nodes){n.key=n.parent>=0?null:n.name;if(n.parent>=0)nodes[n.parent]?.children.push(n);}
    const keyOf=n=>n.key??=(keyOf(nodes[n.parent])+'/'+n.name);for(const n of nodes)keyOf(n);
    (t.leaf||[]).forEach((at,mesh)=>nodes[at]?.meshes.push(mesh));
    // The top: the first level that splits the robot into several assemblies.
    let top=nodes.filter(n=>n.parent<0);while(top.length===1&&top[0].children.length&&!top[0].meshes.length)top=top[0].children;
    const under=n=>{const out=new Set(n.meshes);for(const c of n.children)for(const m of under(c))out.add(m);return out;};
    return {nodes,top,under,byKey:new Map(nodes.map(n=>[n.key,n])),
      // The node a part (mesh) sits in at the level below `inside` (or at the top), for click-to-select then click-to-go-in.
      at(mesh,inside=null){let n=nodes[t.leaf[mesh]];if(!n)return null;const chain=[];for(let x=n;x;x=x.parent>=0?nodes[x.parent]:null)chain.unshift(x);
        const i=inside?chain.indexOf(inside):-1,start=i>=0?i:chain.findIndex(x=>top.includes(x))-1;return chain[start+1]||chain.at(-1);}};
  }
  // The box of some parts (in the model file's frame and units), as [x0,y0,z0,x1,y1,z1].
  function meshesBox(geometry,meshes){
    const p=geometry.attributes.position,a=geometry.attributes._part,lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<p.count;i++){if(!meshes.has(a.getX(i)))continue;const v=[p.getX(i),p.getY(i),p.getZ(i)];for(let k=0;k<3;k++){if(v[k]<lo[k])lo[k]=v[k];if(v[k]>hi[k])hi[k]=v[k];}}
    return lo.every(Number.isFinite)?[...lo,...hi].map(v=>+v.toFixed(3)):null;
  }
  // The named CAD parts as boxes in the robot frame (inches: x forward and y left from the chassis center, or
  // the whole model's when there is no chassis part; z up from the model's bottom).
  function partBoxes(m){
    if(!Array.isArray(m?.parts)||!m.parts.length)return null;
    const [F,L,T]=rows(m),s=UNITS[m.units]||1,to=p=>[dot(F,p)*s,dot(L,p)*s,dot(T,p)*s];
    const boxes=m.parts.map(p=>{const c=[];for(const x of [p.box[0],p.box[3]])for(const y of [p.box[1],p.box[4]])for(const z of [p.box[2],p.box[5]])c.push(to([x,y,z]));
      return {...p,lo:[0,1,2].map(i=>Math.min(...c.map(v=>v[i]))),hi:[0,1,2].map(i=>Math.max(...c.map(v=>v[i])))};});
    const union=list=>({lo:[0,1,2].map(i=>Math.min(...list.map(b=>b.lo[i]))),hi:[0,1,2].map(i=>Math.max(...list.map(b=>b.hi[i])))}),{lo,hi}=union(boxes),body=boxes.filter(b=>b.role!=='intake'&&b.role!=='odometry');
    // Odometry pods hang below the wheels on their springs: the robot stands on the rest. A chassis part is the biggest one
    // named as one that is at least 4 in each way (a part named "frame" inside a pod is not the robot).
    const standing=boxes.filter(b=>b.role!=='odometry'),ground=(standing.length?union(standing):{lo}).lo[2],area=b=>(b.hi[0]-b.lo[0])*(b.hi[1]-b.lo[1]);
    // No assembly named Chassis: in CAD imported since setups gained chassis hitboxes (bodyChassis), the chassis is
    // every part except the intakes, so an intake that sticks out stays outside the robot's size and hitbox.
    const chassis=boxes.filter(b=>b.role==='chassis'&&b.hi[0]-b.lo[0]>=4&&b.hi[1]-b.lo[1]>=4).sort((a,b)=>area(b)-area(a))[0]||(m.bodyChassis&&body.length&&body.length<boxes.length?{name:'All parts except the intakes and odometry pods',derived:true,...union(body)}:null),ref=chassis||{lo,hi};
    const cx=(ref.lo[0]+ref.hi[0])/2,cy=(ref.lo[1]+ref.hi[1])/2,floor=ground;
    return {floor,lift:floor-lo[2],chassis:chassis?{x:cx,y:cy,length:chassis.hi[0]-chassis.lo[0],width:chassis.hi[1]-chassis.lo[1],...(chassis.derived?{name:chassis.name,derived:true}:{})}:null,extent:{length:hi[0]-lo[0],width:hi[1]-lo[1]},
      parts:boxes.map(({lo:a,hi:b,box:_,...p})=>({...p,box:{x0:a[0]-cx,x1:b[0]-cx,y0:a[1]-cy,y1:b[1]-cy,z0:a[2]-floor,z1:b[2]-floor}}))};
  }
  // The kit chassis (the bundled Strafer, tools/simulation/finish-robot.mjs) as one team has it. Its file holds three
  // wheel sets (deckWheel.set: 96, 104 and 140 mm) and its Control Hub, Pinpoint and odometry pods as parts of their own
  // (deckPart.key: hub, pinpoint, podX, podY). kit: {wheel: the diameter in mm (the nearest set is shown), hub, pinpoint,
  // podX, podY: [forward, left, up] inches from where the CAD has each, or null for one the robot does not have,
  // hubFaces: [logo, USB] when the hub is turned from how the CAD has it, logo up and USB backward}. The CAD's frame: the robot's
  // front towards +x and its left towards +y (the kit drives with goBILDA's CAD turned round). A pod's carriage hangs on its four bars, so it sits on the floor under any wheel set.
  const KIT_DIR={forward:[1,0,0],backward:[-1,0,0],left:[0,1,0],right:[0,-1,0],up:[0,0,1],down:[0,0,-1]};
  function kitLook(scene,kit){
    const {THREE:T}=three(),sets=new Set(),all=[];scene.traverse(o=>{all.push(o);if(o.userData.deckWheel?.set)sets.add(o.userData.deckWheel.set);});let floor=Infinity;
    const low=o=>{o.geometry.computeBoundingBox();return o.geometry.boundingBox.min.z+o.position.z;};
    // An older Strafer build has one wheel set and no parts of its own: only the stand-ins drawn for its odometry move.
    if(sets.size){const want=Number.isFinite(kit.wheel)?kit.wheel:104,set=[...sets].sort((a,b)=>Math.abs(a-want)-Math.abs(b-want)||a-b)[0];
      for(const o of all){const w=o.userData.deckWheel;if(!w?.set)continue;if(w.set!==set)o.removeFromParent();else if(o.isMesh)floor=Math.min(floor,low(o));}}
    let hub=null;
    for(const o of all){const p=o.userData.deckPart;if(!p)continue;const d=kit[p.key];if(d===null){o.removeFromParent();continue;}
      if(p.carriage&&o.isMesh&&Number.isFinite(floor))o.position.z+=floor-low(o);
      if(p.key==='hub'&&o.isMesh){hub=o;o.geometry.computeBoundingBox();o.userData.restZ=o.geometry.boundingBox.min.z+o.position.z;}
      if(p.key==='hub'&&o.isMesh&&kit.hubFaces&&KIT_DIR[kit.hubFaces[0]]&&KIT_DIR[kit.hubFaces[1]]&&kit.hubFaces.join()!=='up,backward'){
        // Turned about its own middle: its logo (the CAD's up) and USB side (the robot's back) to where the team says they face.
        const basis=(a,b)=>{const Z=new T.Vector3(...KIT_DIR[a]),Y=new T.Vector3(...KIT_DIR[b]);return new T.Matrix4().makeBasis(Y.clone().cross(Z),Y,Z);};
        const turn=basis(...kit.hubFaces).multiply(basis('up','backward').invert());const c=o.geometry.boundingBox.getCenter(new T.Vector3());
        if(Math.abs(turn.determinant()-1)<1e-6){o.quaternion.setFromRotationMatrix(turn);o.position.add(c.clone().sub(c.clone().applyMatrix4(turn)));}}
      if(Array.isArray(d)){const [f,l,u]=d.map(v=>Number.isFinite(v)?v:0);o.position.x+=f;o.position.y+=l;o.position.z+=u;}}
    if(hub)kitHubRest(scene,hub,kit);
  }
  // The hub stands on what it was screwed to: turned on its side or end it rests on the same plate, not half through it,
  // and moved over a channel it sits on top of the channel. No part of the frame ends up inside it.
  function kitHubRest(scene,hub,kit){
    const {THREE:T}=three();scene.updateMatrixWorld(true);const box=new T.Box3().setFromObject(hub),u=Number.isFinite(kit.hub?.[2])?kit.hub[2]:0;
    let lift=hub.userData.restZ+u-box.min.z;box.min.z+=lift;box.max.z+=lift;
    // Anything of the frame (not the hub, not a wheel, which turns) that reaches into its box from below lifts it clear.
    const e=.04,inside=(v)=>v.x>box.min.x+e&&v.x<box.max.x-e&&v.y>box.min.y+e&&v.y<box.max.y-e&&v.z>box.min.z+e&&v.z<box.max.z;
    let top=-Infinity;const v=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
    scene.traverse(o=>{if(!o.isMesh||o===hub||o.userData.deckWheel)return;for(let q=o.parent;q;q=q.parent)if(q.userData.deckWheel)return;
      const pos=o.geometry.attributes.position,idx=o.geometry.index;if(!pos)return;const ob=new T.Box3().setFromObject(o);if(!ob.intersectsBox(box))return;
      const m=o.matrixWorld,n=idx?idx.count:pos.count;
      for(let i=0;i+2<n;i+=3){const k=j=>idx?idx.getX(i+j):i+j;a.fromBufferAttribute(pos,k(0)).applyMatrix4(m);b.fromBufferAttribute(pos,k(1)).applyMatrix4(m);c.fromBufferAttribute(pos,k(2)).applyMatrix4(m);
        // A triangle's corners and middle: a big flat face of a channel has none of its corners inside.
        for(const p of [a,b,c,v.copy(a).add(b).add(c).divideScalar(3)])if(inside(p))top=Math.max(top,p.z);}});
    if(top>-Infinity)lift+=top-box.min.z;
    if(Math.abs(lift)>1e-6){const w=new T.Vector3(0,0,lift),o=new T.Vector3();hub.parent.worldToLocal(w);hub.parent.worldToLocal(o);hub.position.add(w.sub(o));}
  }
  // The body in the robot frame: scaled to inches, oriented, bottom on the floor, centred on the footprint
  // (on its chassis part when the CAD names one, so intakes that stick out stay where they are).
  function place(geometry,m,footprint,controller){
    const {THREE:T}=three(),[F,L,Up]=rows(m),s=UNITS[m.units]||1,rot=new T.Matrix4().set(F[0],F[1],F[2],0,L[0],L[1],L[2],0,Up[0],Up[1],Up[2],0,0,0,0,1);
    const mesh=geometry.isObject3D?geometry.clone(true):new T.Mesh(geometry,material()),inner=new T.Group(),holder=new T.Group();
    if(m.kit&&geometry.isObject3D)kitLook(mesh,m.kit);
    const transform=new T.Group();transform.matrixAutoUpdate=false;transform.matrix.copy(new T.Matrix4().makeScale(s,s,s).premultiply(rot));transform.add(mesh);if(controller)transform.add(controller.clone());inner.add(transform);holder.add(inner);
    // Measure after the scale and rotation reach the world matrices.
    holder.updateMatrixWorld(true);
    const box=new T.Box3().setFromObject(holder),c=box.getCenter(new T.Vector3()),f=footprint||{front:9,rear:9,half:9};
    const size=box.getSize(new T.Vector3()),pb=partBoxes(m),chassis=pb?.chassis,fit=chassis||{x:c.x,y:c.y,length:size.x,width:size.y};
    // Every model is drawn at its true size. The chassis size typed in Setup → Robot is the hitbox, drawn around the model:
    // stretching the model to it bent rails, wheels and parts out of shape (and would shear every link a robot file turns).
    const sx=1,sy=1;
    inner.scale.set(sx,sy,1);inner.position.set(-fit.x*sx,-fit.y*sy,-(box.min.z+(Number.isFinite(pb?.lift)?pb.lift:0)));holder.updateMatrixWorld(true);
    holder.userData.modelScale={x:sx,y:sy,F,L,c:{x:fit.x,y:fit.y}};holder.userData.nativeSize={length:size.x,width:size.y,height:size.z};holder.userData.size={length:size.x,width:size.y,height:size.z};return holder;
  }
  async function builtin(bytes,meta){
    const {THREE:T}=three(),scene=await parseMesh('glb',bytes),wheels=[],podParts=[];scene.traverse(o=>{if(o.userData.deckWheel)wheels.push(o);if(o.userData.deckSteerBody)podParts.push(o);if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.material.roughness=.52;o.material.metalness=.28;}});
    for(const wheel of wheels){const spec=wheel.userData.deckWheel,location=wheel.position.clone();
      if(spec.kind==='swerve'){const steer=new T.Group();steer.name='DeckSteer';steer.position.copy(location);steer.userData.deckSteer={x:location.x,y:location.y};wheel.parent.add(steer);steer.add(wheel);wheel.position.set(0,0,0);scene.updateMatrixWorld(true);for(const part of podParts)if(part.userData.deckSteerBody.pod===wheel.name)steer.attach(part);}
      wheel.userData.deckWheel={...spec,x:location.x,y:location.y,angle:0,driven:meta?.id!=='swechanum'||spec.kind==='swerve'};
    }
    // A build whose Strafer has its own Pinpoint and pods (deckPart, tools/simulation/finish-robot.mjs) needs no stand-ins.
    {let own=false;scene.traverse(o=>{if(o.userData.deckPart)own=true;});if(meta?.id==='strafer'&&!own)straferOdometry(scene,T);}
    scene.userData.builtin=meta?.id;return scene;
  }
  // Fit the reference enclosure where the stock CAD mounted its controller. The STEP is already in inches, lid up.
  async function motionModule(bytes){
    const scene=await parseMesh('glb',bytes);let mesh;scene.traverse(o=>{if(o.isMesh)mesh=o;});
    if(!mesh)throw Error('MotionModule CAD has no geometry.');
    mesh.geometry.computeBoundingBox();const box=mesh.geometry.boundingBox,c=box.getCenter(mesh.position);
    mesh.geometry.translate(-c.x,-c.y,-box.min.z);mesh.position.set(0,0,0);
    mesh.name='MotionModule';mesh.userData.deckPart={key:'motionmodule'};mesh.castShadow=mesh.receiveShadow=true;
    mesh.material.roughness=.68;mesh.material.metalness=0;return mesh;
  }
  function replaceController(geometry,module){
    const {THREE:T}=three(),controller=module.clone(),box=new T.Box3(),point=new T.Vector3();
    if(geometry.isObject3D){
      const body=geometry.clone();let hub;
      body.traverse(o=>{if(o.userData.deckPart?.key==='hub')hub=o;});if(!hub)return {geometry};
      box.setFromObject(hub);hub.removeFromParent();body.add(controller);geometry=body;
    }else{
      const ids=geometry.attributes._part,index=geometry.index,tree=geometry.userData.parts;
      if(!ids||!index||!tree)return {geometry};
      const parts=Kin().partIndex(tree),hub=parts.nodes.find(n=>n.name==='Control Hub');
      if(!hub)return {geometry};
      const leaves=new Set(parts.leavesUnder(hub)),kept=new index.array.constructor(index.count);
      let count=0;
      for(let i=0;i<index.count;i+=3){
        if(leaves.has(ids.getX(index.getX(i)))){
          for(let j=i;j<i+3;j++)box.expandByPoint(point.fromBufferAttribute(geometry.attributes.position,index.getX(j)));
        }else for(let j=i;j<i+3;j++)kept[count++]=index.getX(j);
      }
      if(box.isEmpty())return {geometry};
      const body=new T.BufferGeometry();
      for(const [key,attr] of Object.entries(geometry.attributes))body.setAttribute(key,attr);
      body.setIndex(new T.BufferAttribute(kept.subarray(0,count),1));body.userData=geometry.userData;geometry=body;
    }
    box.getCenter(controller.position);controller.position.z=box.min.z;
    return {geometry,controller:geometry.isObject3D?null:controller};
  }
  // An older Strafer build (goBILDA's Strafer CAD, before the kit's own assembly) comes without odometry. Its two 4-Bar pods
  // (32 mm wheel) and Pinpoint are drawn where the kit's CAD has its own (DeckMechanisms.KIT: x forward, y left, inches), and
  // carry the same part keys, so a typed position moves them and a robot without them does not show them. The CAD's frame:
  // inches, the wheel axles at z = 0 (the floor 52 mm below), the robot's front toward +x and its left toward +y (turned round).
  function straferOdometry(scene,T){const mm=1/25.4,floor=-52*mm,r=16*mm,mat=c=>new T.MeshStandardMaterial({color:c,roughness:.55,metalness:.2}),black=mat(0x1b1c1e),yellow=mat(0xf2c200),g=new T.Group();g.name='Odometry: goBILDA 4-Bar pods and Pinpoint';
    const K=globalThis.DeckMechanisms?.KIT||{pinpoint:{x:6.614,y:-.157},podX:{x:1.949,y:-3.622},podY:{x:1.791,y:3.465}},cad=q=>[q.x,q.y];
    const mesh=(geo,m,pos,name,part)=>{const o=new T.Mesh(geo,m);o.position.set(pos[0],pos[1],pos[2]);o.name=name;o.castShadow=true;o.receiveShadow=true;o.userData.deckPart=part;g.add(o);return o;};
    for(const [name,key,forward] of [['Odometry pod X (forward)','podX',true],['Odometry pod Y (strafe)','podY',false]]){const [x,y]=cad(K[key]),part={key,carriage:true};
      // A cylinder's axis is y: across the robot, as the forward pod's axle lies; the strafe pod's lies along it.
      for(const o of [mesh(new T.CylinderGeometry(r,r,.28,24),black,[x,y,floor+r],name+' wheel',part),mesh(new T.CylinderGeometry(r*.55,r*.55,.32,16),yellow,[x,y,floor+r],name+' hub',part)])if(!forward)o.rotation.z=Math.PI/2;
      mesh(new T.BoxGeometry(43*mm,.84,1.1),black,[x,y,floor+2*r+.65],name+' body',part);}
    // The Pinpoint sits on whatever the CAD has there.
    const [px,py]=cad(K.pinpoint),part={key:'pinpoint'};let top=24*mm;try{scene.updateMatrixWorld(true);const hit=new T.Raycaster(new T.Vector3(px,py,20),new T.Vector3(0,0,-1)).intersectObject(scene,true)[0];if(hit&&hit.point.z>floor+1)top=hit.point.z;}catch{}
    mesh(new T.BoxGeometry(43*mm,43*mm,.42),black,[px,py,top+.21],'goBILDA Pinpoint',part);mesh(new T.BoxGeometry(43*mm-.4,43*mm-.7,.02),yellow,[px,py+.15,top+.43],'Pinpoint label',part);
    scene.add(g);}
  // ---- mechanisms that move -----------------------------------------------------------------
  // A placed body is split into links by the robot's joints (DeckKinematics): each joint's parts become their own mesh
  // (same vertex buffers, own triangle list, so nothing is copied), in a group whose matrix pose() sets from the
  // joint values. The groups sit straight under the holder: P · W(joint) carries a link from the CAD's rest frame to
  // the robot frame (P is the body's placement, W the joint's motion in the CAD frame). Joints are kept only for the
  // CAD they were made for. A game mechanism with no CAD parts gets a joint of its own (in the robot frame: inches,
  // x forward, y left, z up) so the software still knows it turns: on an imported CAD nothing is drawn for it (the CAD
  // is the robot), on a bundled chassis a plain stand-in shape is. Each moving CAD link carries its hitbox, a box round
  // its parts that moves with it (shown by hitboxes()). userData.kin holds what posing needs, JSON-safe so clones keep
  // it, with kin.boxes (each link's box, CAD frame) and kin.turrets (each drawn turret's shape, for the video cameras).
  const SIDE_DIR={front:[1,0],back:[-1,0],left:[0,1],right:[0,-1]};
  const Kin=()=>globalThis.DeckKinematics||(typeof require==='function'?require('./sim-kinematics.js'):null);
  // Hitbox colours by what drives the link; links not listed (gears that follow, drive wheels, feeders) get none.
  const HITBOX={turret:0x8e4ec6,hood:0xf29d38,deploy:0xe5484d,flywheel:0x2fa84f,roller:0x12a5c9,action:0x4ea1ff,steer:0x7a8594};
  function rig(holder,{meta,mechanisms,kinematics,footprint,height=12}={}){
    const {THREE:T}=three(),K=Kin();if(!K)return holder;
    const model=K.sanitize(kinematics),m=mechanisms?.enabled?mechanisms:null;let mesh=null;holder.traverse(o=>{if(o.isMesh&&!mesh&&o.geometry?.attributes?._part)mesh=o;});
    const cad=mesh&&meta?.id&&model.model===meta.id?model.joints:[],kin={model:{...model,joints:[]},P:null,standIns:[],boxes:{},turrets:[]};
    holder.updateMatrixWorld(true);const P=mesh?new T.Matrix4().copy(holder.matrixWorld).invert().multiply(mesh.matrixWorld):null;if(P)kin.P=P.toArray();
    if(cad.length){
      const g=mesh.geometry,parts=K.partIndex(g.userData.parts),list=K.order({...model,joints:cad}),owner=new Int16Array(Math.max(1,parts.leafCount)).fill(-1);
      // Each part goes to the deepest joint that names it (a flywheel inside a turret goes to the flywheel).
      list.forEach((j,i)=>{for(const k of parts.expand(j.parts))owner[k]=i;});
      const ids=g.attributes._part,src=g.index,n=src?src.count:ids.count,corner=src?i=>src.getX(i):i=>i;
      const count=new Uint32Array(list.length+1);for(let i=0;i<n;i+=3)count[owner[Math.round(ids.getX(corner(i)))]+1]++;
      const big=g.attributes.position.count>65535,lists=[...count].map(c=>big?new Uint32Array(c*3):new Uint16Array(c*3)),fill=new Uint32Array(list.length+1);
      for(let i=0;i<n;i+=3){const o=owner[Math.round(ids.getX(corner(i)))]+1,l=lists[o],at=fill[o];l[at]=corner(i);l[at+1]=corner(i+1);l[at+2]=corner(i+2);fill[o]=at+3;}
      const piece=index=>{const out=new T.BufferGeometry();for(const [name,a] of Object.entries(g.attributes))out.setAttribute(name,a);out.setIndex(new T.BufferAttribute(index,1));out.userData=g.userData;
        out.boundingSphere=g.boundingSphere||(g.computeBoundingSphere(),g.boundingSphere);out.boundingBox=g.boundingBox;return out;};
      mesh.geometry=piece(lists[0]);
      const pos=g.attributes.position,boxOf=index=>{const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=0;i<index.length;i++){const v=index[i];for(let c=0;c<3;c++){const x=pos.getComponent(v,c);if(x<lo[c])lo[c]=x;if(x>hi[c])hi[c]=x;}}return index.length?{lo,hi}:null;};
      const materials=new Map(),hitMaterial=color=>{let mat=materials.get(color);if(!mat){mat=new T.LineBasicMaterial({color,depthTest:false,transparent:true,opacity:.9});mat.visible=false;materials.set(color,mat);}return mat;};
      list.forEach((j,i)=>{const group=new T.Group();group.name='DeckLink:'+j.id;group.matrixAutoUpdate=false;group.matrix.copy(P);group.userData.deckLink=j.id;
        if(lists[i+1].length){const part=new T.Mesh(piece(lists[i+1]),mesh.material);part.castShadow=mesh.castShadow;part.receiveShadow=mesh.receiveShadow;group.add(part);
          const b=boxOf(lists[i+1]),color=HITBOX[j.drive?.signal];kin.boxes[j.id]=b&&{lo:b.lo.map(v=>+v.toFixed(4)),hi:b.hi.map(v=>+v.toFixed(4))};
          // Its hitbox, in the CAD frame like its parts, so it moves with them. Shown only while hitboxes are on.
          if(b&&color!==undefined){const box=new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(b.hi[0]-b.lo[0]||1e-3,b.hi[1]-b.lo[1]||1e-3,b.hi[2]-b.lo[2]||1e-3)),hitMaterial(color));
            box.position.set((b.lo[0]+b.hi[0])/2,(b.lo[1]+b.hi[1])/2,(b.lo[2]+b.hi[2])/2);box.name='DeckHitbox:'+j.id;box.userData.deckHitbox=j.id;box.renderOrder=12;box.raycast=()=>{};group.add(box);}}
        holder.add(group);});
      kin.model.joints.push(...list.map(({parts,alternatives,note,...j})=>j));}
    // Game mechanisms the CAD has no parts (or joint) for: a joint the software can turn, drawn only on a bundled chassis.
    if(m){const driven=new Set(kin.model.joints.map(j=>j.drive&&j.drive.signal+':'+(j.drive.of||''))),drawn=!mesh;
      m.shooters.forEach((s,n)=>{if(s.sharesTurret||s.parts?.length)return;
        if(s.type==='fixed'){if(drawn)fixedShooter(holder,n,s,footprint,height);return;}
        if(!driven.has('turret:shooter:'+n))standIn(holder,kin,{kind:'turret',n,shooter:s,drawn},footprint,height);});
      m.intakes.forEach((i,n)=>{if(!['ramp','kicker'].includes(i.kind)||i.parts?.length||driven.has('deploy:intake:'+n))return;standIn(holder,kin,{kind:'deploy',n,intake:i,drawn},footprint,height);});}
    holder.userData.kin=kin;linkCache.delete(holder);turretShapes(holder);return holder;
  }
  // Each CAD turret's shape at a turret angle of 0, in inches from its pivot (x forward, the way it fires), with what
  // rides on it, into kin.turrets (after the drawn stand-ins): the run-video cameras ride on it and keep out of it.
  function turretShapes(holder){
    const kin=holder.userData.kin,K=Kin(),M=K.math,links=linksOf(holder),stand=new Set(kin.standIns),joints=kin.model.joints;if(!kin.P)return;
    const key=JSON.stringify(joints.filter(j=>j.drive?.signal==='turret').map(j=>[j.id,j.origin,j.axis,j.zero]));if(kin.turretKey===key)return;kin.turretKey=key;
    kin.turrets=kin.turrets.filter(t=>stand.has(`standin-turret${t.n+1}`));
    for(const j of joints){if(j.drive?.signal!=='turret'||stand.has(j.id))continue;const n=+String(j.drive.of||'').split(':')[1]||0,R=M.mul(kin.P,M.about(j.origin,j.axis,-(j.zero||0))),pivot=M.apply(kin.P,j.origin);
      const riders=new Set([j.id]);let grew=true;while(grew){grew=false;for(const x of joints)if(!riders.has(x.id)&&riders.has(x.parent)){riders.add(x.id);grew=true;}}
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
      for(const id of riders){const part=links.get(id)?.children.find(o=>o.isMesh),index=part?.geometry.index,pos=part?.geometry.attributes.position;if(!index)continue;const step=Math.max(1,Math.floor(index.count/6000));
        for(let q=0;q<index.count;q+=step){const v=index.getX(q),p=M.apply(R,[pos.getX(v),pos.getY(v),pos.getZ(v)]),d=[p[0]-pivot[0],p[1]-pivot[1],p[2]];for(let c=0;c<3;c++){if(d[c]<lo[c])lo[c]=d[c];if(d[c]>hi[c])hi[c]=d[c];}}}
      if(lo[0]<=hi[0])kin.turrets.push({n,pivot:[+pivot[0].toFixed(3),+pivot[1].toFixed(3)],z0:+lo[2].toFixed(3),z1:+hi[2].toFixed(3),x0:+lo[0].toFixed(3),x1:+hi[0].toFixed(3),y:+Math.max(-lo[1],hi[1]).toFixed(3),tip:+hi[0].toFixed(3)});}
  }
  // Shows or hides a rig's hitboxes. Clones share their materials, so every view of the same rig follows.
  function hitboxes(holder,on){const seen=new Set();holder?.traverse(o=>{if(o.userData?.deckHitbox&&!seen.has(o.material)){seen.add(o.material);o.material.visible=!!on;}});return seen.size;}
  // An FTC-style shooter, in inches from its pivot at the chassis top (x forward, the way it fires): a turntable ring
  // with a hole through its centre that pieces come up through, two side plates, an indexer roller behind that lifts
  // each piece into a flywheel, and a curved hood over the flywheel that sends it out forward and up. Pieces by colour.
  const SHOOTER_COLORS={frame:0x5b6472,plate:0x2f343c,roller:0x12a5c9,flywheel:0x2fa84f,hood:0xf29d38};
  function shooterParts(T,mergeGeometries,top){
    const parts={frame:[],plate:[],roller:[],flywheel:[],hood:[]},cyl=(r,w,x,z,seg=24)=>{const g=new T.CylinderGeometry(r,r,w,seg);g.translate(x,0,z);return g;};
    // Turntable ring: a lathed washer (outer 4.2, hole 2.2) on the chassis top; the shooter stands on its front half,
    // leaving the back of the hole open where pieces come up.
    const ring=new T.LatheGeometry([[2.2,0],[4.2,0],[4.2,.5],[2.2,.5],[2.2,0]].map(([x,y])=>new T.Vector2(x,y)),40);ring.rotateX(Math.PI/2);ring.translate(0,0,top);parts.frame.push(ring);
    // Side plates either side of the ball path, and a cross brace at the back.
    for(const y of [-2.15,2.15]){const p=new T.BoxGeometry(6.2,.25,5);p.translate(1.9,y,top+3);parts.plate.push(p);}
    const brace=new T.BoxGeometry(.4,4.3,.6);brace.translate(-1,0,top+5.2);parts.frame.push(brace);
    // Indexer: two rollers stacked behind the hole that carry a piece up to the flywheel.
    parts.roller.push(cyl(.5,3.8,-.5,top+2.1,16),cyl(.5,3.8,-.5,top+3.6,16));
    // Flywheel low at the front, the piece passing over it under the hood.
    parts.flywheel.push(cyl(1.5,3.6,3,top+2.3));const axle=new T.CylinderGeometry(.2,.2,4.6,10);axle.translate(3,0,top+2.3);parts.frame.push(axle);
    // Hood: a curved shell round the flywheel from behind its top to out front, opening forward and up.
    const hood=new T.CylinderGeometry(3.6,3.6,3.9,28,1,true,-.55*Math.PI,.82*Math.PI);hood.translate(3,0,top+2.3);parts.hood.push(hood);
    return Object.entries(parts).map(([k,list])=>({color:SHOOTER_COLORS[k],double:k==='hood',geometry:mergeGeometries(list.map(g=>g.index?g.toNonIndexed():g))}));
  }
  // The shooter's meshes in a group, turned to face and set at (ox, oy).
  function shooterGroup(T,mergeGeometries,top,ox,oy,facing=0){
    const group=new T.Group();for(const p of shooterParts(T,mergeGeometries,top)){p.geometry.rotateZ(facing);p.geometry.translate(ox,oy,0);
      const part=new T.Mesh(p.geometry,new T.MeshStandardMaterial({color:p.color,roughness:.55,metalness:.2,side:p.double?T.DoubleSide:T.FrontSide}));part.castShadow=part.receiveShadow=true;group.add(part);}
    return group;
  }
  // A fixed shooter with no CAD parts, drawn on a bundled chassis: the same shooter, bolted on facing its way.
  function fixedShooter(holder,n,shooter,footprint,height){
    const {THREE:T,mergeGeometries}=three(),f=footprint||{front:9,rear:9,half:9},M=globalThis.DeckMechanisms,[ox,oy]=M?M.mountOffset(shooter.mount,{length:f.front+f.rear,width:2*f.half}):[0,0];
    const group=shooterGroup(T,mergeGeometries,Math.max(1,height),ox,oy,(M?.FACING?.[shooter.facing]||0)*Math.PI/180);group.name='DeckFixedShooter:'+(n+1);holder.add(group);
  }
  // A turret (the FTC-style shooter above on a turntable) or ramp plate on a joint of its own; on an imported CAD only
  // the joint (w.drawn false). A drawn turret's shape is kept in kin.turrets (inches from its pivot, turning with it:
  // z0 to z1 high, x0 to x1 and ±y round the turntable and plates, the hood out to tip) for the run-video cameras,
  // which ride on it and keep out of it.
  function standIn(holder,kin,w,footprint,height){
    const {THREE:T,mergeGeometries}=three(),f=footprint||{front:9,rear:9,half:9},id=`standin-${w.kind}${w.n+1}`;let group,joint;
    if(w.kind==='turret'){const M=globalThis.DeckMechanisms,[ox,oy]=M?M.mountOffset(w.shooter.mount,{length:f.front+f.rear,width:2*f.half}):[0,0],top=Math.max(1,height);
      joint={id,name:`Turret · shooter ${w.n+1}`,type:'continuous',origin:[ox,oy,0],axis:[0,0,1],zero:0,drive:{signal:'turret',of:'shooter:'+w.n},source:'standin'};
      group=w.drawn?shooterGroup(T,mergeGeometries,top,ox,oy):new T.Group();
      if(w.drawn)kin.turrets.push({n:w.n,pivot:[ox,oy],z0:top,z1:top+5.9,x0:-4.2,x1:5,y:4.2,tip:6.6});}
    else{const side=(w.intake.sides||['front'])[0],[dx,dy]=SIDE_DIR[side]||SIDE_DIR.front,e=dx>0?f.front:dx<0?f.rear:f.half,width=Math.min(14,(dx?2*f.half:f.front+f.rear)-2);
      const geometry=new T.BoxGeometry(dx?.7:width,dx?width:.7,6.5);geometry.translate(dx*(e+.35),dy*(e+.35),3.6);
      // Hinged along its inner bottom edge, it folds out and down.
      joint={id,name:`${w.intake.kind==='kicker'?'Kicker':'Ramp'} · intake ${w.n+1}`,type:'revolute',origin:[dx*e,dy*e,.35],axis:[-dy,dx,0],states:{raised:0,lowered:80},drive:{signal:'deploy',of:'intake:'+w.n},source:'standin'};
      group=new T.Group();if(w.drawn){const part=new T.Mesh(geometry.toNonIndexed(),new T.MeshStandardMaterial({color:0x8a6d3b,roughness:.55,metalness:.2}));part.castShadow=part.receiveShadow=true;group.add(part);}geometry.dispose();}
    group.name='DeckLink:'+id;group.matrixAutoUpdate=false;group.userData.deckLink=id;
    holder.add(group);kin.model.joints.push(joint);kin.standIns.push(id);
  }
  // Settings that do not change which parts move (pivots, positions, speeds, a turret's heading, couplings, loops,
  // actions) update a rig in place, so editing them does not split the body again.
  function retune(holder,kinematics){const kin=holder?.userData?.kin;if(!kin)return holder;const m=Kin().sanitize(kinematics),byId=new Map(m.joints.map(j=>[j.id,j]));
    kin.model={...m,joints:kin.model.joints.map(j=>{const n=byId.get(j.id);if(!n||kin.standIns.includes(j.id))return j;const {parts,alternatives,note,...rest}=n;return rest;})};turretShapes(holder);return holder;}
  // The link groups under a holder (found again on each clone).
  const linkCache=new WeakMap();
  function linksOf(holder){let c=linkCache.get(holder);if(!c){c=new Map();holder.traverse(o=>{if(o.userData.deckLink)c.set(o.userData.deckLink,o);});linkCache.set(holder,c);}return c;}
  // Values for joints a game drives, from a frame's mechanism state (for stand-ins, and recordings made before the
  // engine sent joint values): turrets by their angle, ramps and kickers by how far down they are.
  function gameValues(model,m){const out={};if(!m)return out;
    for(const j of model.joints){const d=j.drive;if(!d)continue;const n=+String(d.of||'').split(':')[1]||0;
      if(d.signal==='turret')out[j.id]=(m.turrets?.[n]??m.turret??0)-(j.zero||0);
      else if(d.signal==='deploy'){const f=Array.isArray(m.deploy)?m.deploy[n]:null,v=Number.isFinite(f)?f:0,up=j.states?.raised??0,down=j.states?.lowered??0;out[j.id]=up+(down-up)*v;}
      else if(d.signal==='float'){const f=Array.isArray(m.lift)?m.lift[n]:null,v=Number.isFinite(f)?f:0,rest=j.states?.rest??0,top=j.states?.up??rest;out[j.id]=rest+(top-rest)*v;}}
    return out;}
  // Puts every link where the joint values say (degrees and inches; missing ones at home).
  function pose(holder,values={}){
    const kin=holder?.userData?.kin;if(!kin)return null;const K=Kin(),p=K.pose(kin.model,values),links=linksOf(holder),stand=new Set(kin.standIns);
    for(const [id,group] of links){const w=p.W.get(id);if(!w)continue;group.matrix.fromArray(kin.P&&!stand.has(id)?K.math.mul(kin.P,w):w);group.matrixWorldNeedsUpdate=true;}
    return p;
  }
  // Only the two curated CAD assets carry deckWheel metadata. User imports have none. Wheel
  // speeds come from actual chassis velocity at each wheel, including the yaw contribution.
  function animate(holder,frame){
    if(!frame?.truth)return;const {THREE:T}=three(),t=frame.truth,h=t.heading*Math.PI/180,f=t.vx*Math.cos(h)+t.vy*Math.sin(h),left=-t.vx*Math.sin(h)+t.vy*Math.cos(h),omega=t.omega*Math.PI/180;
    const previous=holder.userData.animationTime,dt=previous===undefined?0:Math.max(0,Math.min(.1,frame.time-previous));holder.userData.animationTime=frame.time;
    let scale=holder.userData.modelScale;holder.traverse(o=>{if(o.userData.modelScale)scale=o.userData.modelScale;});scale=scale||{x:1,y:1};
    const F=scale.F||[1,0,0],L=scale.L||[0,1,0],centre=scale.c||{x:0,y:0},velocity=w=>{const x=(F[0]*w.x+F[1]*w.y-centre.x)*scale.x,y=(L[0]*w.x+L[1]*w.y-centre.y)*scale.y,vx=(f-omega*y)/scale.x,vy=(left+omega*x)/scale.y;return {vx:vx*F[0]+vy*L[0],vy:vx*F[1]+vy*L[1]};};
    let rigged=null;
    holder.traverse(o=>{if(o.userData.kin&&!rigged)rigged=o;const s=o.userData.deckSteer;if(s){const {vx,vy}=velocity(s);if(Math.hypot(vx,vy)>.1)o.rotation.z=Math.atan2(vy,vx)-Math.PI/2;}
      const w=o.userData.deckWheel;if(!w||w.driven===false)return;const {vx,vy}=velocity(w),power=w.kind==='swerve'?Math.hypot(vx,vy):vx-Math.sign(w.x*w.y)*vy;
      w.angle=(w.angle+power*dt/w.radius)%(Math.PI*2);o.quaternion.setFromAxisAngle(new T.Vector3(...w.axis),w.angle);
    });
    if(!rigged)return;const kin=rigged.userData.kin,values={...gameValues(kin.model,frame.mechanisms),...(frame.joints||{})};
    // CAD drive wheels turn with the chassis speed where they touch the floor (robot frame, through the placement).
    const wheels=kin.model.joints.filter(j=>j.drive?.signal==='wheel'),steers=kin.model.joints.filter(j=>j.drive?.signal==='steer');
    // Swerve modules point their wheels the way the floor moves under them, turning the short way at the joint's speed:
    // a module more than 90° off flips and rolls its wheel backwards; a module standing still keeps its angle.
    const aims=rigged.userData.steerAims||(rigged.userData.steerAims={});
    if(steers.length&&kin.P){const K=Kin(),x=K.math.applyDir(kin.P,[1,0,0]),offset=Math.atan2(x[1],x[0])*180/Math.PI;
      for(const j of steers){const c=K.math.apply(kin.P,j.origin),v=[f-omega*c[1],left+omega*c[0]],sign=K.math.applyDir(kin.P,j.axis)[2]<0?-1:1,aim=aims[j.id]||(aims[j.id]={deg:0,flip:false,speed:0});
        aim.speed=Math.hypot(v[0],v[1]);if(aim.speed>.5){let to=sign*(Math.atan2(v[1],v[0])*180/Math.PI-offset);const off=((to-aim.deg)%360+540)%360-180;aim.flip=Math.abs(off)>90;to=aim.deg+(aim.flip?((off+360)%360)-180:off);
          const step=(j.speed||720)*dt;aim.deg+=Math.max(-step,Math.min(step,to-aim.deg));}
        values[j.id]=aim.deg;}}
    if(wheels.length&&kin.P){const K=Kin(),turned=rigged.userData.wheelTurns||(rigged.userData.wheelTurns={});
      for(const j of wheels){const c=K.math.apply(kin.P,j.origin),a=K.math.unit(K.math.applyDir(kin.P,j.axis)),v=[f-omega*c[1],left+omega*c[0],0],r=(j.radius||1)*(kin.model.unit||1),aim=j.parent&&aims[j.parent];
        // Rolling: the rim speed matches the floor's along the way the wheel rolls. A mecanum wheel's rollers turn sideways
        // motion into rolling too: one diagonal pair forward, the other back (rollers in an X seen from above). A swerve
        // wheel rolls with its module, forward or (flipped) back.
        const along=K.math.dot(K.math.cross([0,0,-1],a),v),side=j.roll==='mecanum'?-Math.sign(c[0]*c[1])*K.math.dot(a,v):0,spin=aim?(aim.flip?-1:1)*aim.speed/Math.max(.1,r):(along+side)/Math.max(.1,r);turned[j.id]=((turned[j.id]||0)+spin*dt*180/Math.PI)%360;values[j.id]=turned[j.id];}}
    pose(rigged,values);
  }
  // Top-down picture of the placed body for the 2D field, with its extent in robot inches. A `previous` picture of
  // the same model and orientation is reused: a new chassis size does not change the model, so it is not drawn again.
  function silhouette(holder,previous){
    // A top-down render of the model (the 2D field shows it in place of the plain robot shape).
    const {THREE:T}=three(),box=new T.Box3().setFromObject(holder);
    if(previous?.url&&(!globalThis.deck?.web||previous.url.startsWith('data:image/png;base64,')))return {url:previous.url,x0:box.min.x,x1:box.max.x,y0:box.min.y,y1:box.max.y};
    // The motor check can display this same cached image at window size.
    const length=box.max.x-box.min.x,width=box.max.y-box.min.y,ppi=Math.max(16,1024/Math.max(1,length,width));
    const w=Math.max(8,Math.min(2048,Math.round(length*ppi))),h=Math.max(8,Math.min(2048,Math.round(width*ppi)));
    const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});renderer.setSize(w,h,false);renderer.setClearColor(0,0);
    const scene=new T.Scene(),camera=new T.OrthographicCamera(box.min.x,box.max.x,box.max.y,box.min.y,.1,1000);camera.up.set(0,1,0);camera.position.set(0,0,box.max.z+50);camera.lookAt(0,0,0);
    scene.add(new T.HemisphereLight(0xffffff,0x555555,2.4),holder.clone());const sun=new T.DirectionalLight(0xffffff,1.2);sun.position.set(30,-30,100);scene.add(sun);
    renderer.render(scene,camera);const url=renderer.domElement.toDataURL('image/png');renderer.dispose();renderer.forceContextLoss?.();
    return {url,x0:box.min.x,x1:box.max.x,y0:box.min.y,y1:box.max.y};
  }
  // ---- preview with a view cube ---------------------------------------------------------
  // One closed beveled solid: six faces, twelve edges and eight corners, all clickable.
  // Projection from the camera keeps the widget aligned without overlapping CSS planes.
  function cubeGeometry(){
    const a=27,b=21,out=[];
    for(const x of [-1,0,1])for(const y of [-1,0,1])for(const z of [-1,0,1]){
      const direction=[x,y,z],axes=[0,1,2].filter(i=>direction[i]),count=axes.length;if(!count)continue;
      const length=Math.hypot(...direction),normal=direction.map(v=>v/length),side=Object.keys(SIDES).find(k=>SIDES[k].every((v,i)=>v===direction[i])),name=side||direction.map((v,i)=>v?Object.keys(SIDES).find(k=>SIDES[k][i]===v):'').filter(Boolean).join(' ');
      let vertices,right,up;
      if(count===1){up=Math.abs(z)===1?[1,0,0]:[0,0,1];right=cross(up,normal);up=cross(normal,right);vertices=[[-b,-b],[b,-b],[b,b],[-b,b]].map(([u,v])=>normal.map((n,i)=>n*a+right[i]*u+up[i]*v));}
      else if(count===2){const [i,j]=axes,k=[0,1,2].find(n=>!axes.includes(n));vertices=[[a,b,-b],[a,b,b],[b,a,b],[b,a,-b]].map(([u,v,w])=>{const p=[0,0,0];p[i]=direction[i]*u;p[j]=direction[j]*v;p[k]=w;return p;});}
      else vertices=axes.map(i=>direction.map((v,j)=>v*(i===j?a:b)));
      const edge=(p,q)=>q.map((v,i)=>v-p[i]);if(dot(cross(edge(vertices[0],vertices[1]),edge(vertices[0],vertices[2])),normal)<0)vertices.reverse();
      const centre=[0,1,2].map(i=>vertices.reduce((sum,p)=>sum+p[i],0)/vertices.length);out.push({direction,normal,side:side||null,name,kind:count===1?'face':count===2?'edge':'corner',vertices,centre,right,up});
    }
    return out;
  }
  function orbitCamera(camera,controls,dx,dy){
    if(!Number.isFinite(dx)||!Number.isFinite(dy))return;const {THREE:T}=three(),q=new T.Quaternion().setFromUnitVectors(camera.up,new T.Vector3(0,1,0)),offset=camera.position.clone().sub(controls.target).applyQuaternion(q),s=new T.Spherical().setFromVector3(offset);
    s.theta=Math.max(controls.minAzimuthAngle??-Infinity,Math.min(controls.maxAzimuthAngle??Infinity,s.theta-dx*.008));s.phi=Math.max(Math.max(.001,controls.minPolarAngle??0),Math.min(Math.min(Math.PI-.001,controls.maxPolarAngle??Math.PI),s.phi-dy*.008));
    camera.position.copy(new T.Vector3().setFromSpherical(s).applyQuaternion(q.invert())).add(controls.target);camera.lookAt(controls.target);controls.update();
  }
  function viewCube(host,onView,{orbit,controls}={}){
    const ns='http://www.w3.org/2000/svg',node=(tag,attrs={})=>{const el=document.createElementNS(ns,tag);for(const [key,value]of Object.entries(attrs))el.setAttribute(key,value);return el;};
    host.classList.add('view-cube');host.innerHTML='<svg class="view-cube-svg" viewBox="-48 -48 96 96" aria-label="View orientation"><g class="cube"></g></svg><button type="button" class="cube-home" aria-label="Isometric home view" title="Isometric home view"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#glyph-house"/></svg></button>';
    const cube=host.querySelector('.cube'),surface=host.querySelector('.view-cube-svg'),home=host.querySelector('.cube-home'),parts=cubeGeometry(),listeners=[];
    const listen=(target,type,handler,options)=>{target.addEventListener(type,handler,options);listeners.push(()=>target.removeEventListener(type,handler,options));};
    let drag=null,disposed=false,suppressClick=false;
    const select=part=>{for(const p of parts){const selected=p===part;p.element.classList.toggle('selected',selected);p.element.setAttribute('aria-pressed',String(selected));}};
    const choose=part=>{select(part);onView(part.direction.slice(),part.side);};
    for(const part of parts){const g=node('g',{class:'cube-part '+part.kind,role:'button',tabindex:'0','aria-label':part.name+' view','aria-pressed':'false'});if(part.side)g.dataset.side=part.side;
      const title=node('title');title.textContent=part.name+' view';g.append(title);g.append(node('polygon'));if(part.side){const text=node('text',{'text-anchor':'middle',y:'2.5'});text.textContent=part.side.toUpperCase();g.append(text);part.label=text;}
      part.element=g;cube.append(g);listen(g,'click',event=>{if(event.detail>0||suppressClick)return;choose(part);});listen(g,'keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();choose(part);}});
    }
    listen(home,'click',()=>{select(null);onView([1,-1,.8],null,true);});
    surface.setAttribute('aria-description','Click a face, edge or corner to choose a view. Hold and drag to orbit. Escape releases the cursor.');
    function finish(cancel=false){if(!drag)return;const previous=drag;drag=null;host.classList.remove('orbiting');host.dataset.orbiting='false';if(controls)controls.enabled=previous.enabled;
      try{if(host.hasPointerCapture(previous.pointerId))host.releasePointerCapture(previous.pointerId);}catch{}
      if(document.pointerLockElement===host)document.exitPointerLock();
      suppressClick=true;setTimeout(()=>{suppressClick=false;},0);if(!cancel&&!previous.moved&&previous.part)choose(previous.part);
    }
    function move(dx,dy){if(!drag||!Number.isFinite(dx)||!Number.isFinite(dy))return;drag.travel+=Math.hypot(dx,dy);drag.dx+=dx;drag.dy+=dy;
      if(!drag.moved&&drag.travel<3)return;drag.moved=true;select(null);orbit?.(drag.dx,drag.dy);drag.dx=drag.dy=0;
    }
    listen(surface,'pointerdown',event=>{if(event.button!==0||drag||document.pointerLockElement&&document.pointerLockElement!==host)return;event.preventDefault();
      const el=event.target.closest?.('.cube-part'),part=parts.find(p=>p.element===el);drag={pointerId:event.pointerId,part,travel:0,dx:0,dy:0,x:event.clientX,y:event.clientY,moved:false,enabled:controls?.enabled,locked:false};const attempt=drag;
      if(controls)controls.enabled=false;host.classList.add('orbiting');host.dataset.orbiting='true';surface.focus?.({preventScroll:true});try{host.setPointerCapture(event.pointerId);}catch{}
      if(event.pointerType==='mouse'&&host.requestPointerLock){try{const request=host.requestPointerLock();request?.then?.(()=>{if(disposed||drag!==attempt){if(document.pointerLockElement===host)document.exitPointerLock();}}).catch(()=>{});}catch{}}
    });
    listen(host,'pointermove',event=>{if(!drag||document.pointerLockElement===host)return;const dx=event.clientX-drag.x,dy=event.clientY-drag.y;drag.x=event.clientX;drag.y=event.clientY;move(dx,dy);});
    listen(document,'mousemove',event=>{if(drag&&document.pointerLockElement===host)move(event.movementX,event.movementY);});
    listen(document,'pointerup',event=>{if(drag&&event.pointerId===drag.pointerId&&event.button===0)finish();});
    listen(document,'mouseup',event=>{if(drag&&event.button===0)finish();});
    listen(document,'pointercancel',()=>finish(true));listen(window,'blur',()=>finish(true));
    listen(document,'pointerlockchange',()=>{if(!drag)return;if(document.pointerLockElement===host)drag.locked=true;else if(drag.locked)finish(true);});
    listen(host,'keydown',event=>{if(event.key==='Escape')return finish(true);if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();select(null);const delta=(event.shiftKey?90:event.ctrlKey?5:15)*Math.PI/180/.008;orbit?.(event.key==='ArrowLeft'?-delta:event.key==='ArrowRight'?delta:0,event.key==='ArrowUp'?-delta:event.key==='ArrowDown'?delta:0);});
    return {update(camera){const {THREE:T}=three();camera.updateMatrixWorld();const rotation=new T.Matrix4().extractRotation(camera.matrixWorldInverse),project=p=>new T.Vector3(...p).applyMatrix4(rotation);
      for(const part of parts){const n=project(part.normal),visible=n.z>1e-5;part.element.style.display=visible?'':'none';part.element.setAttribute('aria-hidden',String(!visible));part.element.setAttribute('tabindex',visible?'0':'-1');if(!visible)continue;
        const c=project(part.centre);part.depth=c.z;part.element.querySelector('polygon').setAttribute('points',part.vertices.map(v=>{const p=project(v);return `${p.x},${-p.y}`;}).join(' '));
        if(part.label){const r=project(part.right),u=project(part.up);part.label.setAttribute('transform',`matrix(${r.x} ${-r.y} ${-u.x} ${u.y} ${c.x} ${-c.y})`);}
      }
      for(const part of parts.filter(p=>p.element.style.display!=='none').sort((a,b)=>a.depth-b.depth))cube.append(part.element);
    },dispose(){disposed=true;finish(true);for(const remove of listeners)remove();}};
  }
  function preview(host,{onSide,bare,fixed=false}={}){
    const L=three(),T=L.THREE;
    host.innerHTML='<div class="model-view"><div class="model-canvas"></div><div class="view-cube" aria-label="Robot view cube"></div></div>';
    const box=host.querySelector('.model-canvas'),cubeHost=host.querySelector('.view-cube');cubeHost.hidden=!!bare;let renderer;
    try{renderer=new T.WebGLRenderer({antialias:true,alpha:true});}catch{box.textContent='3D preview needs WebGL.';return {update(){},look(){},dispose(){}};}
    renderer.setPixelRatio(Math.min(2,devicePixelRatio||1));box.append(renderer.domElement);
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(35,1,.5,2000);camera.up.set(0,0,1);
    const controls=new L.OrbitControls(camera,renderer.domElement);controls.enablePan=false;controls.enabled=!fixed;
    const navigator=viewCube(cubeHost,(direction,side,home)=>{if(home&&exploring)controls.target.copy(homeTarget);look(direction);onSide?.(side);},{controls,orbit:(dx,dy)=>{orbitCamera(camera,controls,dx,dy);onSide?.(null);draw();}});
    scene.add(new T.HemisphereLight(0xffffff,0x4b525c,2.3));const sun=new T.DirectionalLight(0xffffff,1.4);sun.position.set(40,-30,60);scene.add(sun);
    // bare: the robot alone, with no floor, grid or outline round it (General chassis tuning's view).
    if(!bare){const grid=new T.GridHelper(36,12,0x888888,0x888888);grid.rotation.x=Math.PI/2;grid.material.transparent=true;grid.material.opacity=.25;scene.add(grid);
    const floorMaterials=[new T.MeshStandardMaterial({color:0xabb3bc,transparent:true,opacity:.12,side:T.DoubleSide}),new T.MeshStandardMaterial({color:0x707b89,transparent:true,opacity:.12,side:T.DoubleSide})];for(let x=-18,i=0;x<18;x+=6,i++)for(let y=-18,j=0;y<18;y+=6,j++){const tile=new T.Mesh(new T.PlaneGeometry(6,6),floorMaterials[(i+j)%2]);tile.position.set(x+3,y+3,-.04);scene.add(tile);}}
    let body=null,bodyKey=null,outline=null,raf=0,radius=18,exploring=null,fixedFit=null;const homeTarget=new T.Vector3();
    function frame(){raf=0;const w=Math.max(1,box.clientWidth),h=Math.max(1,box.clientHeight),size=renderer.getSize(new T.Vector2());if(size.x!==w||size.y!==h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
      controls.update();renderer.render(scene,camera);
      // The cube shows the robot frame the way the camera sees it (CSS y points down).
      navigator.update(camera);for(const fn of framed)try{fn();}catch{}}
    // Told after every frame drawn (the camera moved, the model changed, the box resized): the page's labels over the view follow.
    const framed=new Set();const onFrame=fn=>{framed.add(fn);draw();return ()=>framed.delete(fn);};
    const draw=()=>{if(!raf)raf=requestAnimationFrame(frame);};controls.addEventListener('change',draw);
    // Shown after being hidden, or its window or panel resized: draw at the new size.
    const sized=new ResizeObserver(()=>{if(fixedFit&&box.clientWidth&&box.clientHeight)fitBox(fixedFit.bounds,fixedFit.dir);draw();});sized.observe(box);
    // Straight up/down is degenerate for orbit controls, so top/bottom views tilt a hair.
    function look(side){const d=Array.isArray(side)?[...side]:side==='top'?[-.02,0,1]:side==='bottom'?[-.02,0,-1]:SIDES[side]||[1,-1,.8];if(!d[0]&&!d[1])d[0]=-.0001;const dir=new T.Vector3(...d).normalize();
      const aspect=Math.max(.1,box.clientWidth/Math.max(1,box.clientHeight)),halfAngle=Math.atan(Math.tan(camera.fov*Math.PI/360)*Math.min(1,aspect));
      camera.position.copy(dir.multiplyScalar(radius*1.12/Math.sin(halfAngle))).add(controls.target);controls.update();draw();}
    // The view now, to put back later: where the camera is from what it looks at.
    const viewNow=()=>({offset:camera.position.clone().sub(controls.target).toArray(),target:controls.target.toArray()});
    // Turning the view to look from a direction (robot frame, from the target) or to a view kept by viewNow, the shortest
    // way round, over the shared "page arriving" duration (--dur-3), easing out; at once under reduced motion.
    let turning=0;
    function turnTo(to){const from=camera.position.clone().sub(controls.target),start=from.clone().normalize(),r0=from.length();
      const end=to.offset?new T.Vector3(...to.offset):new T.Vector3(...to.dir).normalize().multiplyScalar(r0),r1=end.length(),endDir=end.clone().normalize(),target0=controls.target.clone(),target1=to.target?new T.Vector3(...to.target):target0.clone();
      cancelAnimationFrame(turning);const css=getComputedStyle(host),ms=fixed||(window.DeckMotion?window.DeckMotion.reduced():matchMedia('(prefers-reduced-motion: reduce)').matches)?0:(parseFloat(css.getPropertyValue('--dur-3'))||260);
      const q=new T.Quaternion().setFromUnitVectors(start,endDir),t0=performance.now(),ease=t=>1-Math.pow(1-t,3);
      const step=()=>{const t=ms?Math.min(1,(performance.now()-t0)/ms):1,k=ease(t),d=start.clone().applyQuaternion(new T.Quaternion().slerp(q,k)).multiplyScalar(r0+(r1-r0)*k);
        controls.target.lerpVectors(target0,target1,k);camera.position.copy(controls.target).add(d);controls.update();draw();if(t<1)turning=requestAnimationFrame(step);else turning=0;};step();}
    // Looking at the robot from below, its front at the top of the view (a hair behind straight under it, as top and bottom views tilt).
    const fromBelow=()=>turnTo({dir:[.02,0,-1]});
    const turned=()=>!!turning;
    function update(holder,footprint){
      if(body){scene.remove(body);}body=holder?holder.clone():null;if(body)scene.add(body);
      if(outline){scene.remove(outline);outline.geometry.dispose();outline.material.dispose();outline=null;}
      if(!bare){
        const f=footprint||{front:9,rear:9,half:9};
        const pts=[[f.front,f.half],[-f.rear,f.half],[-f.rear,-f.half],[f.front,-f.half],[f.front,f.half]].map(([x,y])=>new T.Vector3(x,y,.05));
        outline=new T.Line(new T.BufferGeometry().setFromPoints([...pts,new T.Vector3(f.front,0,.05),new T.Vector3(f.front+4,0,.05)]),new T.LineBasicMaterial({color:0xe5484d}));
        scene.add(outline);
      }
      const size=holder?.userData.size||{length:18,width:18,height:12},oldRadius=radius;radius=Math.max(10,Math.hypot(size.length,size.width,size.height)/2);
      // A rebuilt model (a part moved, a number changed) keeps the view the team is looking from: the camera moves with the target, and only a first model or a much bigger or smaller one is framed again.
      const offset=camera.position.clone().sub(controls.target),wasHome=controls.target.equals(homeTarget);if(wasHome)controls.target.set(0,0,size.height/3);homeTarget.set(0,0,size.height/3);camera.position.copy(controls.target).add(offset);camera.far=Math.max(2000,radius*10);camera.updateProjectionMatrix();
      controls.maxDistance=radius*7;zoomRange();
      bodyKey=holder?.uuid;if(!update.looked||Math.abs(radius-oldRadius)>radius*.2){update.looked=true;for(const face of cubeHost.querySelectorAll('.cube-part'))face.classList.remove('selected');look(null);}draw();
    }
    // Picking a point on the model (a click that did not orbit), in the robot frame (inches; x forward,
    // y left, z up), and coloured markers for placed parts.
    // hover: told what is under the pointer while picking (or null), so the page can light up what a click would take.
    // What is picked lights up in the colour's accent (Settings → App colour), read from the page's own --accent each time.
    // Colours come from the theme's tokens, resolved by the browser so any CSS colour a theme uses works (hex, rgb, oklch...):
    // a hidden probe takes var(--token) as its colour and a one-pixel canvas turns that into RGB. The part being set up is
    // drawn in --accent; what the pointer is over, in --ink, so the two never look alike.
    const probe=document.createElement('span');probe.hidden=true;host.append(probe);const swatch=document.createElement('canvas').getContext('2d',{willReadFrequently:true});swatch.canvas.width=swatch.canvas.height=1;
    const token=name=>{probe.style.color=`var(${name})`;const c=getComputedStyle(probe).color;swatch.clearRect(0,0,1,1);swatch.fillStyle='#808080';swatch.fillStyle=c;swatch.fillRect(0,0,1,1);const [r,g,b]=swatch.getImageData(0,0,1,1).data;return (r<<16)|(g<<8)|b;};
    const accent=()=>token('--accent'),ink=()=>token('--ink');
    // A kit's part (one of the kit's wheels, its Control Hub, Pinpoint or a pod: userData.deckWheel / deckPart) is a whole
    // object of its own: the object a mesh belongs to, or null in a CAD imported as one mesh with numbered parts.
    const kitPartOf=o=>{for(let q=o;q&&q!==body?.parent;q=q.parent)if(q.userData?.deckWheel||q.userData?.deckPart)return q;return null;};
    const boxOf=o=>{const b=new T.Box3().setFromObject(o);return {lo:[b.min.x,b.min.y,b.min.z],hi:[b.max.x,b.max.y,b.max.z]};};
    const kitInfo=o=>({kind:o.userData.deckWheel?'wheel':'part',key:o.userData.deckPart?.key||null,set:o.userData.deckWheel?.set??null,name:o.name,...boxOf(o)});
    let picker=null,hover=null,down=null,moved=null,moveRaf=0;const ray=new T.Raycaster(),markerGroup=new T.Group();scene.add(markerGroup);
    // A part's outline (its edges, drawn as lines) has no face and no part: the surface behind it is what was meant.
    function hitAt(e){const r=renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),camera);const hits=ray.intersectObject(body,true).filter(h=>!h.object.userData.glow),hit=hits.find(h=>h.face&&h.object.isMesh)||hits[0],ids=hit?.object.geometry?.attributes._part;
      // local: the point in the CAD's own frame (the hit mesh's), for measuring the part there; face: its triangle's vertices.
      // kit: the kit's whole part under the pointer, with its box in the robot frame (kitInfo), when the body is a kit's.
      const local=hit?hit.object.worldToLocal(hit.point.clone()):null,own=hit&&!ids?kitPartOf(hit.object):null;
      return hit?{x:hit.point.x,y:hit.point.y,z:hit.point.z,part:ids&&hit.face?ids.getX(hit.face.a):null,local:[local.x,local.y,local.z],face:hit.face?[hit.face.a,hit.face.b,hit.face.c]:null,shift:e.shiftKey,...(own?{kit:{...kitInfo(own),uuid:own.uuid}}:null)}:null;}
    renderer.domElement.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY};});
    renderer.domElement.addEventListener('pointerup',e=>{
      if(!down||!body||e.button!==0||Math.hypot(e.clientX-down.x,e.clientY-down.y)>5)return;
      if(!picker){if(exploring){const h=hitAt(e);choose(h&&Number.isFinite(h.part)?Math.round(h.part):null);}return;}hoverMark(null);kitMark(null,'hover');picker(hitAt(e));});
    // Once a frame at most, and not while dragging to turn the view.
    // While picking, what a click would take lights up: the page's hover says which parts (it calls hoverMark), or with
    // none the one part under the pointer does.
    const hoverLeaf=hit=>{hoverMark(hit&&Number.isFinite(hit.part)?new Set([Math.round(hit.part)]):null);kitMark(hit?.kit?[hit.kit.uuid]:null,'hover');};
    function refreshHover(){
      if(moveRaf||!picker||!body||!moved)return;
      moveRaf=requestAnimationFrame(()=>{moveRaf=0;if(picker&&body&&moved)(hover||hoverLeaf)(hitAt(moved));});
    }
    renderer.domElement.addEventListener('pointermove',e=>{if(!picker||!body||e.buttons)return;moved=e;refreshHover();});
    renderer.domElement.addEventListener('pointerleave',()=>{moved=null;if(picker)(hover||hoverLeaf)(null);});
    // The same picker given again (the page drawn again while a wheel is being placed) keeps what is lit under the pointer.
    function pick(fn,opts={}){const same=!!fn&&fn===picker;picker=fn||null;hover=fn&&opts.hover||null;if(picker)chosen=null;if(!same){hoverMark(null);kitMark(null,'hover');}if(!picker)markChosen();box.classList.toggle('picking',!!picker);}
    // The chosen parts glow; a body split into links glows in each link's mesh, so the glow moves with it.
    let glow=[],glowKey=null,lastGlow=[null],lastSeen=null;
    function highlight(meshes,given){lastGlow=[meshes,given];const color=given??accent();
      const list=[];body?.traverse(o=>{if(o.isMesh&&o.geometry.attributes._part&&o.geometry.index&&!o.userData.glow)list.push(o);});const key=list.length&&meshes?.size?list.map(o=>o.uuid).join()+':'+color+':'+[...meshes].join(','):null;
      if(key===glowKey)return;glowKey=key;for(const g of glow){g.parent?.remove(g);g.geometry.dispose();g.material.dispose();}glow=[];
      if(!key){draw();return;}
      for(const target of list){const g=target.geometry,ids=g.attributes._part,src=g.index,out=[];for(let t=0;t<src.count;t+=3)if(meshes.has(Math.round(ids.getX(src.getX(t)))))out.push(src.getX(t),src.getX(t+1),src.getX(t+2));if(!out.length)continue;
        const geometry=new T.BufferGeometry();geometry.setAttribute('position',g.attributes.position);geometry.setIndex(out);
        const mark=new T.Mesh(geometry,new T.MeshBasicMaterial({color,transparent:true,opacity:.55,depthTest:true,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));mark.userData.glow=true;mark.renderOrder=5;target.add(mark);glow.push(mark);}draw();
    }
    // The parts under the pointer while picking: bright and drawn over the rest of the model, so a wheel or pod under the
    // chassis shows too. A layer of its own, so the orange glow of what is being edited never wipes it.
    let hoverGlow=[],hoverKey=null;
    let lastHover=[null];
    // What a click would take on a team's own CAD, as on a kit: washed in the lighter of --ink and --on-ink (white on a dark
    // theme's ink and a light theme's paper alike) with a rim of the darker one round it, never the accent. given: a colour of the caller's, no rim.
    function hoverMark(meshes,given){lastHover=[meshes,given];const tone=v=>{const [r,g,b]=[16,8,0].map(k=>((v>>k)&255)/255);return lum(r,g,b);},ends=[ink(),token('--on-ink')].sort((x,y)=>tone(x)-tone(y)),color=given??ends[1],rim=given===undefined?ends[0]:null;hoverMark.colors={fill:color,rim};hoverMark.lit=meshes?.size?[...meshes]:[];
      const list=[];body?.traverse(o=>{if(o.isMesh&&o.geometry.attributes._part&&o.geometry.index&&!o.userData.glow)list.push(o);});const key=list.length&&meshes?.size?list.map(o=>o.uuid).join()+':'+color+':'+rim+':'+[...meshes].join(','):null;
      if(key===hoverKey)return;hoverKey=key;for(const g of hoverGlow){g.parent?.remove(g);g.geometry.dispose();g.material.dispose();}hoverGlow=[];
      if(!key){draw();return;}
      for(const target of list){const g=target.geometry,ids=g.attributes._part,src=g.index,out=[];for(let t=0;t<src.count;t+=3)if(meshes.has(Math.round(ids.getX(src.getX(t)))))out.push(src.getX(t),src.getX(t+1),src.getX(t+2));if(!out.length)continue;
        const geometry=new T.BufferGeometry();geometry.setAttribute('position',g.attributes.position);geometry.setIndex(out);
        const mark=new T.Mesh(geometry,new T.MeshBasicMaterial({color,transparent:true,opacity:.85,depthTest:false,side:T.DoubleSide}));mark.userData.glow=true;mark.renderOrder=30;target.add(mark);hoverGlow.push(mark);
        // The rim: the part a little bigger, drawn from behind, so only a band round its outline shows past the wash (as kitMark's).
        if(rim!==null){const P=g.attributes.position,lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(const i of out){const v=[P.getX(i),P.getY(i),P.getZ(i)];for(let k=0;k<3;k++){if(v[k]<lo[k])lo[k]=v[k];if(v[k]>hi[k])hi[k]=v[k];}}
          const grow=1.07,band=new T.Mesh(geometry,new T.MeshBasicMaterial({color:rim,depthTest:false,depthWrite:false,side:T.BackSide}));band.scale.setScalar(grow);band.position.set(...lo.map((v,k)=>(v+hi[k])/2*(1-grow)));band.userData.glow=true;band.renderOrder=29;target.add(band);hoverGlow.push(band);}}draw();
    }
    // Parts Torque found by their names (the Control Hub, the Pinpoint, each odometry pod), each group in its own colour and
    // drawn over the rest of the model, so a board or pod inside the chassis shows through it. groups: [{leaves, color}] or null.
    let seenGlow=[],seenKey=null;
    function seeThrough(groups){lastSeen=groups;
      const list=[];body?.traverse(o=>{if(o.isMesh&&o.geometry.attributes._part&&o.geometry.index&&!o.userData.glow)list.push(o);});const use=(groups||[]).map(g=>({color:g.color??accent(),leaves:new Set(g.leaves)})).filter(g=>g.leaves.size);
      const key=list.length&&use.length?list.map(o=>o.uuid).join()+'|'+use.map(g=>g.color+':'+[...g.leaves].join(',')).join('|'):null;
      if(key===seenKey)return;seenKey=key;for(const g of seenGlow){g.parent?.remove(g);g.geometry.dispose();g.material.dispose();}seenGlow=[];
      if(!key){draw();return;}
      for(const target of list){const g=target.geometry,ids=g.attributes._part,src=g.index;
        for(const grp of use){const out=[];for(let t=0;t<src.count;t+=3)if(grp.leaves.has(Math.round(ids.getX(src.getX(t)))))out.push(src.getX(t),src.getX(t+1),src.getX(t+2));if(!out.length)continue;
          const geometry=new T.BufferGeometry();geometry.setAttribute('position',g.attributes.position);geometry.setIndex(out);
          const mark=new T.Mesh(geometry,new T.MeshBasicMaterial({color:grp.color,transparent:true,opacity:.55,depthTest:false,depthWrite:false,side:T.DoubleSide}));mark.userData.glow=true;mark.renderOrder=25;target.add(mark);seenGlow.push(mark);}}
      draw();
    }
    // A kit's parts lit whole, in the accent, drawn over the rest of the model so a part under the chassis shows through it:
    // each mesh of the part gets a tinted copy of itself. Two layers: 'hover', what a click would take, and 'seen', the part
    // being set up, kept lit while it is. uuids: the kit parts' object uuids (kitParts, or a hit's kit.uuid), or null.
    const kitGlow={hover:{key:null,marks:[]},seen:{key:null,marks:[]}};
    // How light a mesh is drawn (its vertex colours, else its material), 0 to 1, worked out once for each geometry.
    const lightOf=new WeakMap(),lum=(r,g,b)=>.2126*r+.7152*g+.0722*b;
    function lightness(m){const g=m.geometry;if(lightOf.has(g))return lightOf.get(g);const c=g.attributes.color;let v;
      if(c){let t=0;const step=Math.max(1,Math.floor(c.count/400));let n=0;for(let i=0;i<c.count;i+=step){t+=lum(c.getX(i),c.getY(i),c.getZ(i));n++;}v=t/n;}else{const k=m.material?.color;v=k?lum(k.r,k.g,k.b):.5;}
      lightOf.set(g,v);return v;}
    const hex=v=>v.toString(16).padStart(6,'0');
    // 'seen': the part tinted in the accent. 'hover': the part washed in whichever of --ink and --on-ink stands out from it
    // (the light one on a black wheel, the dark one on a yellow roller, in either theme) with a rim of the other round it, so what
    // a click takes always shows, and never in the accent.
    function kitMark(uuids,layer='seen'){const L=kitGlow[layer];if(!L)return;L.last=uuids;const want=(uuids||[]).map(u=>body?.getObjectByProperty('uuid',u)).filter(Boolean),hover=layer==='hover',a=accent(),dark=ink(),light=token('--on-ink');
      const tone=v=>{const [r,g,b]=[16,8,0].map(k=>((v>>k)&255)/255);return lum(r,g,b);},ends=[dark,light].sort((x,y)=>tone(x)-tone(y));
      const key=want.length?want.map(o=>o.uuid).join()+':'+(hover?hex(ends[0])+hex(ends[1]):hex(a)):null;
      if(key===L.key)return;L.key=key;L.color=hover?{dark:ends[0],light:ends[1]}:a;for(const m of L.marks){m.parent?.remove(m);m.material.dispose();}L.marks=[];
      for(const o of want)o.traverse(m=>{if(!m.isMesh||m.userData.glow)return;
        if(!hover){const mark=new T.Mesh(m.geometry,new T.MeshBasicMaterial({color:a,transparent:true,opacity:.5,depthTest:false,depthWrite:false,side:T.DoubleSide}));mark.userData.glow=true;mark.renderOrder=25;m.add(mark);L.marks.push(mark);return;}
        const shade=lightness(m)<.5,fill=shade?ends[1]:ends[0],line=shade?ends[0]:ends[1];
        // The rim: the part's own shape a little bigger, drawn from behind, so only a band round its outline shows past the wash.
        if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();const mid=m.geometry.boundingBox.getCenter(new T.Vector3()),grow=1.07;
        const rim=new T.Mesh(m.geometry,new T.MeshBasicMaterial({color:line,depthTest:false,depthWrite:false,side:T.BackSide}));rim.scale.setScalar(grow);rim.position.copy(mid).multiplyScalar(1-grow);
        const wash=new T.Mesh(m.geometry,new T.MeshBasicMaterial({color:fill,transparent:true,opacity:.85,depthTest:false,depthWrite:false,side:T.FrontSide}));
        rim.renderOrder=29;wash.renderOrder=30;for(const x of [rim,wash]){x.userData.glow=true;m.add(x);L.marks.push(x);}});
      draw();}
    // A part just placed by a click flashes: the selected card's see-through accent at once, held, then faded out, its own
    // colours showing again. A layer of its own over the others; only its marks' opacity changes, never the model's materials.
    // get(): what to light now, {kit: [kit part uuids], leaves: [[CAD leaves], ...]}, asked again whenever the body is drawn
    // anew (a clone's uuids are new). Held and faded each over four of the shared "page arriving" durations (--dur-3), easing
    // out as turnTo does; under reduced motion it is shown for the hold and taken away in one step. flash(null) puts it out
    // at once. Frames run only while it fades and stop when it ends.
    const flashing={get:null,marks:[],level:1,timer:0,raf:0,log:[]};
    function flashMarks(){for(const m of flashing.marks){m.parent?.remove(m);if(!m.userData.shared)m.geometry.dispose();m.material.dispose();}flashing.marks=[];
      const t=flashing.get?.();flashing.kit=t?.kit||[];if(!t||!body)return;const a=accent();
      for(const u of t.kit||[])body.getObjectByProperty('uuid',u)?.traverse(m=>{if(!m.isMesh||m.userData.glow)return;
        // A kit mark shares its part's geometry, which is not the mark's to dispose (shared).
        const mark=new T.Mesh(m.geometry,new T.MeshBasicMaterial({color:a,transparent:true,opacity:.5*flashing.level,depthTest:false,depthWrite:false,side:T.DoubleSide}));mark.userData={glow:true,base:.5,shared:true};mark.renderOrder=31;m.add(mark);flashing.marks.push(mark);});
      const groups=(t.leaves||[]).map(l=>new Set(l)).filter(s=>s.size);if(groups.length)body.traverse(o=>{if(!o.isMesh||o.userData.glow||!o.geometry.attributes._part||!o.geometry.index)return;const g=o.geometry,ids=g.attributes._part,src=g.index;
        for(const want of groups){const out=[];for(let i=0;i<src.count;i+=3)if(want.has(Math.round(ids.getX(src.getX(i)))))out.push(src.getX(i),src.getX(i+1),src.getX(i+2));if(!out.length)continue;
          const geometry=new T.BufferGeometry();geometry.setAttribute('position',g.attributes.position);geometry.setIndex(out);
          const mark=new T.Mesh(geometry,new T.MeshBasicMaterial({color:a,transparent:true,opacity:.55*flashing.level,depthTest:false,depthWrite:false,side:T.DoubleSide}));mark.userData={glow:true,base:.55};mark.renderOrder=31;o.add(mark);flashing.marks.push(mark);}});
}
    function flashLevel(v){flashing.level=v;flashing.log.push(+v.toFixed(3));for(const m of flashing.marks)m.material.opacity=m.userData.base*v;draw();}
    function flash(get){clearTimeout(flashing.timer);cancelAnimationFrame(flashing.raf);flashing.timer=flashing.raf=0;flashing.get=get||null;flashing.level=1;flashing.log=get?[1]:[];
      const drop=()=>{flashing.get=null;flashing.timer=flashing.raf=0;flashMarks();flashing.log.push(0);draw();};
      flashMarks();draw();if(!get)return;
      const css=getComputedStyle(host),step=parseFloat(css.getPropertyValue('--dur-3'))||260,hold=4*step,fade=4*step,still=(window.DeckMotion?window.DeckMotion.reduced():matchMedia('(prefers-reduced-motion: reduce)').matches);
      flashing.timer=setTimeout(()=>{flashing.timer=0;if(still||!flashing.marks.length)return drop();const t0=performance.now(),ease=t=>1-Math.pow(1-t,3);
        const tick=()=>{const t=Math.min(1,(performance.now()-t0)/fade);if(t>=1)return drop();flashLevel(1-ease(t));flashing.raf=requestAnimationFrame(tick);};flashing.raf=requestAnimationFrame(tick);},hold);}
    // The kit's parts in the body now: [{uuid, kind: 'wheel'|'part', key, set, name, lo, hi}], boxes in the robot frame.
    function kitParts(){const out=[];if(!body)return out;body.updateMatrixWorld(true);body.traverse(o=>{if((o.userData.deckWheel||o.userData.deckPart)&&!kitPartOf(o.parent))out.push({...kitInfo(o),uuid:o.uuid});});return out;}
    // The vertices of parts, in the robot frame a click's point is in (the scene's world, as hitAt gives it: inches, x
    // forward, y left, z up from the floor), for working out where a part sits and how it is turned (ui/sim-cad-locate.js).
    // ids: kit parts' object uuids (kitParts, a hit's kit.uuid) and/or a CAD's numbered parts (a hit's part). Returns a flat
    // Float32Array [x0,y0,z0, x1,y1,z1, ...]; the highlights drawn over parts are not parts and are left out.
    // A CAD's vertices, part by part (vertsOf), so a wheel's few thousand are read without going through the robot's millions.
    // A rig's pieces share the body's vertices: those placed alike are read once (the same points again would add nothing).
    function partPoints(ids){if(!body)return new Float32Array(0);body.updateMatrixWorld(true);const list=[].concat(ids??[]),out=[],v=new T.Vector3(),leaves=[...new Set(list.filter(Number.isInteger))];
      const take=(m,only)=>{const g=cuts.get(m)?.full||m.geometry,p=g?.attributes?.position;if(!p)return;const put=i=>{v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld);out.push(v.x,v.y,v.z);};
        if(!only){for(let i=0;i<p.count;i++)put(i);return;}const by=vertsOf(g);if(!by)return;for(const k of only){if(!(k>=0&&k+1<by.start.length))continue;for(let j=by.start[k];j<by.start[k+1];j++)put(by.order[j]);}};
      for(const id of list.filter(x=>typeof x==='string'))body.getObjectByProperty('uuid',id)?.traverse(m=>{if(m.isMesh&&!m.userData.glow)take(m);});
      if(leaves.length){const seen=new Map();for(const m of partMeshes()){const g=cuts.get(m)?.full||m.geometry,key=g.attributes.position,at=m.matrixWorld.elements,was=seen.get(key)||[];
        if(was.some(e=>e.every((x,i)=>x===at[i])))continue;was.push([...at]);seen.set(key,was);take(m,leaves);}}
      return new Float32Array(out);}
    // Looking into a team's own CAD (never a kit robot's): zoom right in toward the pointer, move the view with a right-drag or
    // Shift-drag, click a part to select it and press V to hide it (Shift+V: its sub-assembly). Hiding is only for looking: nothing is saved, and the page
    // brings every part back (reveal) when another item is picked. Ctrl+Z (⌘Z) puts back the last part hidden and Ctrl+Shift+Z
    // hides it again, before the robot's own undo. onChange({part, hidden}) says what is selected and how many parts are hidden.
    let chosen=null,alone=null,aloneKit=new Set();const hidden=new Set(),hideUndo=[],hideRedo=[],cuts=new WeakMap();
    function zoomRange(){const on=!!exploring;controls.minDistance=on?.5:bare?1:radius*1.2;controls.enablePan=on;controls.zoomToCursor=on;controls.screenSpacePanning=true;camera.near=on?.05:.5;camera.updateProjectionMatrix();}
    const said=()=>exploring?.onChange?.({part:chosen,hidden:hidden.size});
    function markChosen(){if(picker)return;hoverMark(chosen===null?null:new Set([chosen]));}
    function choose(leaf){chosen=leaf;markChosen();said();}
    // A part's triangles leave the shown mesh (its own copy of the index; the CAD's geometry is shared and never changed), so a
    // hidden part is neither drawn nor clicked. The glows are drawn again from what is left.
    function partMeshes(){const list=[];body?.traverse(o=>{const g=cuts.get(o)?.full||o.geometry;if(o.isMesh&&!o.userData.glow&&g?.attributes?._part&&g.index)list.push(o);});return list;}
    function applyHidden(){
      for(const o of partMeshes()){const full=cuts.get(o)?.full||o.geometry;if(!hidden.size&&!alone||alone&&aloneKit.has(kitPartOf(o)?.uuid)){o.geometry=full;continue;}
        let cut=cuts.get(o)?.cut;if(!cut){cut=new T.BufferGeometry();for(const [name,a] of Object.entries(full.attributes))cut.setAttribute(name,a);for(const g of full.groups)cut.addGroup(g.start,g.count,g.materialIndex);cuts.set(o,{full,cut});}
        const ids=full.attributes._part,src=full.index,out=[];for(let t=0;t<src.count;t+=3){const k=Math.round(ids.getX(src.getX(t)));if(!hidden.has(k)&&(!alone||alone.has(k)))out.push(src.getX(t),src.getX(t+1),src.getX(t+2));}
        if(!full.boundingSphere)full.computeBoundingSphere();cut.setIndex(out);cut.boundingSphere=full.boundingSphere;cut.boundingBox=full.boundingBox;o.geometry=cut;}
      glowKey=seenKey=hoverKey='';highlight(...lastGlow);seeThrough(lastSeen);markChosen();said();draw();}
    // One step hides one part, or with Shift its whole sub-assembly (exploring.group says which parts); undo takes the step back.
    function hide(leaves){const add=[].concat(leaves).filter(k=>Number.isInteger(k)&&!hidden.has(k));if(!add.length)return false;for(const k of add)hidden.add(k);hideUndo.push(add);hideRedo.length=0;if(add.includes(chosen))chosen=null;applyHidden();return true;}
    function reveal(){if(!hidden.size&&!hideUndo.length&&chosen===null)return;hidden.clear();hideUndo.length=hideRedo.length=0;chosen=null;applyHidden();}
    // Parts shown alone (General chassis tuning's view of the check running): keep is {kit: [kit part uuids], leaves: [[CAD
    // leaves], ...]}, or null for the whole robot. Only what is drawn changes (a kit part's visibility, a CAD's shown index), never a material.
    function isolate(keep){alone=keep?new Set((keep.leaves||[]).flat()):null;aloneKit=new Set(keep?.kit||[]);
      body?.traverse(o=>{if(!o.isMesh||o.userData.glow)return;const part=kitPartOf(o);o.visible=!keep||(part?aloneKit.has(part.uuid):!!(cuts.get(o)?.full||o.geometry).attributes?._part);});applyHidden();}
    // Turning to look at parts (keep as isolate's, or null for the whole robot) from a direction (robot frame), near enough that they fill the view.
    function aim(keep,dir){if(!body)return;const b=new T.Box3(),ids=keep?[...(keep.kit||[]),...(keep.leaves||[]).flat()]:[],pts=ids.length?partPoints(ids):null;
      if(pts?.length)for(let i=0;i<pts.length;i+=3)b.expandByPoint(new T.Vector3(pts[i],pts[i+1],pts[i+2]));else b.setFromObject(body);
      if(fixed)fixedFit={bounds:b,dir};fitBox(b,dir);}
    function fitBox(b,dir){
      const aspect=Math.max(.1,box.clientWidth/Math.max(1,box.clientHeight)),slope=Math.tan(camera.fov*Math.PI/360);
      const size=b.getSize(new T.Vector3()),d=new T.Vector3(...dir);if(!d.x&&!d.y)d.x=-.0001;d.normalize();
      let distance=Math.max(1.5,size.length()/2)*1.12/Math.sin(Math.atan(slope*Math.min(1,aspect)));
      if(fixed){
        const right=new T.Vector3().crossVectors(camera.up,d).normalize(),up=new T.Vector3().crossVectors(d,right);
        const half=size.multiplyScalar(.5),corner=new T.Vector3();distance=1;
        // Fit the closest corner in each direction with room around it, including at narrow aspect ratios.
        for(const x of [-half.x,half.x])for(const y of [-half.y,half.y])for(const z of [-half.z,half.z]){
          corner.set(x,y,z);
          const depth=Math.max(camera.near,1.08*Math.abs(corner.dot(right))/(slope*aspect),1.08*Math.abs(corner.dot(up))/slope);
          distance=Math.max(distance,corner.dot(d)+depth);
        }
      }
      turnTo({offset:d.multiplyScalar(distance).toArray(),target:b.getCenter(new T.Vector3()).toArray()});}
    // Parts each washed in a state's colour, drawn over the rest of the model: [{kit, leaves, color: a token's name}] or null.
    let tints=[],lastTint=null;
    function tint(groups){lastTint=groups;for(const m of tints){m.parent?.remove(m);if(!m.userData.shared)m.geometry.dispose();m.material.dispose();}tints=[];
      if(body)for(const g of groups||[]){const color=token(g.color),put=(m,geometry,shared)=>{const mark=new T.Mesh(geometry,new T.MeshBasicMaterial({color,transparent:true,opacity:.85,depthTest:false,depthWrite:false,side:T.DoubleSide}));mark.userData={glow:true,shared};mark.renderOrder=25;m.add(mark);tints.push(mark);};
        for(const u of g.kit||[]){const list=[];body.getObjectByProperty('uuid',u)?.traverse(m=>{if(m.isMesh&&!m.userData.glow)list.push(m);});for(const m of list)put(m,m.geometry,true);}
        const want=new Set((g.leaves||[]).flat());if(want.size)for(const o of partMeshes()){const full=cuts.get(o)?.full||o.geometry,ids=full.attributes._part,src=full.index,out=[];
          for(let t=0;t<src.count;t+=3)if(want.has(Math.round(ids.getX(src.getX(t)))))out.push(src.getX(t),src.getX(t+1),src.getX(t+2));if(!out.length)continue;
          const geometry=new T.BufferGeometry();geometry.setAttribute('position',full.attributes.position);geometry.setIndex(out);put(o,geometry,false);}}
      draw();}
    function explore(on,{onChange,group}={}){const was=!!exploring;exploring=on?{onChange,group}:null;if(was===!!on)return;if(!on)reveal();zoomRange();draw();}
    const typing=e=>!!e.target?.closest?.('input,textarea,select,[contenteditable]')||!!document.querySelector('dialog[open]');
    const showing=()=>!!exploring&&!!body&&box.isConnected&&box.getClientRects().length>0;
    // Capture, so a hide is undone before the robot's own Ctrl+Z (ui/simulation.js) sees the key.
    const keys=e=>{if(!showing()||typing(e)||e.altKey)return;const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
      if(!mod&&key==='v'&&chosen!==null){e.preventDefault();hide(e.shiftKey&&exploring.group?exploring.group(chosen):chosen);return;}
      if(!mod&&key==='escape'&&chosen!==null){choose(null);return;}
      if(!mod)return;const back=key==='z'&&!e.shiftKey,forward=key==='z'&&e.shiftKey||key==='y';
      if(back&&hideUndo.length){e.preventDefault();e.stopImmediatePropagation();const step=hideUndo.pop();for(const k of step)hidden.delete(k);hideRedo.push(step);chosen=step[0];applyHidden();}
      else if(forward&&hideRedo.length){e.preventDefault();e.stopImmediatePropagation();const step=hideRedo.pop();for(const k of step)hidden.add(k);hideUndo.push(step);if(step.includes(chosen))chosen=null;applyHidden();}};
    window.addEventListener('keydown',keys,true);
    // Pivot marks: an axis through each origin, a ring of the pivot's radius and, for a turret, an arrow the way it
    // fires (robot frame). Drawn over the model so they show through it.
    const gizmoGroup=new T.Group();scene.add(gizmoGroup);
    function gizmos(list=[]){
      for(const child of [...gizmoGroup.children]){gizmoGroup.remove(child);child.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});}
      for(const g of list){const color=g.color??0x4ea1ff,mat=()=>new T.MeshBasicMaterial({color,depthTest:false,transparent:true,opacity:g.dim?.35:.95}),o=new T.Vector3(...g.origin),a=new T.Vector3(...g.axis).normalize(),r=Math.max(.3,g.radius||1),q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),a);
        const length=g.length||Math.max(3,2*r+2),rod=new T.Mesh(new T.CylinderGeometry(.06,.06,length,8),mat());rod.quaternion.copy(q);rod.position.copy(o);
        const tip=new T.Mesh(new T.ConeGeometry(.22,.6,12),mat());tip.quaternion.copy(q);tip.position.copy(o).addScaledVector(a,length/2+.3);
        const ring=new T.Mesh(new T.TorusGeometry(r,.05,8,48),mat());ring.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),a);ring.position.copy(o);
        const set=new T.Group();set.add(rod,tip,ring);
        if(g.arrow){const d=new T.Vector3(...g.arrow).normalize(),len=Math.max(3,r+2.5),shaft=new T.Mesh(new T.CylinderGeometry(.09,.09,len,8),mat()),head=new T.Mesh(new T.ConeGeometry(.35,.9,12),mat()),qa=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d),from=o.clone().addScaledVector(a,g.lift||0);
          shaft.quaternion.copy(qa);shaft.position.copy(from).addScaledVector(d,len/2);head.quaternion.copy(qa);head.position.copy(from).addScaledVector(d,len+.45);set.add(shaft,head);}
        set.traverse(m=>{m.renderOrder=20;});gizmoGroup.add(set);}
      draw();
    }
    // Poses the shown body's links (joint values in degrees and inches).
    function posed(values){const p=pose(body,values||{});draw();return p;}
    function markers(list=[]){
      for(const child of [...markerGroup.children]){markerGroup.remove(child);child.geometry.dispose();child.material.dispose();}
      // A marker is a dot, a see-through box when it has a size (an intake's hitbox), or a see-through cylinder from one point
      // to another (an intake's rollers, from one end wheel to the other).
      for(const m of list){
        // An arrow (a sensor's USB end or Y arrow): a shaft and a cone from a point, drawn over the model.
        if(m.arrow){const d=new T.Vector3(...m.arrow.dir).normalize(),len=Math.max(.5,m.arrow.length||3),q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d),o=new T.Vector3(...m.arrow.from),mat=()=>new T.MeshBasicMaterial({color:m.color||0xffffff,depthTest:false,transparent:true,opacity:.95});
          const shaft=new T.Mesh(new T.CylinderGeometry(.08,.08,len,10),mat()),head=new T.Mesh(new T.ConeGeometry(.3,.8,14),mat());shaft.quaternion.copy(q);shaft.position.copy(o).addScaledVector(d,len/2);head.quaternion.copy(q);head.position.copy(o).addScaledVector(d,len+.4);
          shaft.renderOrder=head.renderOrder=12;markerGroup.add(shaft,head);continue;}
        if(m.from&&m.to){const a=new T.Vector3(...m.from),b=new T.Vector3(...m.to),d=b.clone().sub(a),len=Math.max(d.length(),.05),shape=new T.CylinderGeometry(m.radius||1,m.radius||1,len,28,1);
          const mark=new T.Mesh(shape,new T.MeshBasicMaterial({color:m.color||0xffffff,transparent:true,opacity:.35}));mark.position.copy(a.clone().add(b).multiplyScalar(.5));
          if(d.length()>1e-6)mark.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());mark.renderOrder=10;markerGroup.add(mark);
          const edges=new T.LineSegments(new T.EdgesGeometry(shape,30),new T.LineBasicMaterial({color:m.color||0xffffff}));edges.position.copy(mark.position);edges.quaternion.copy(mark.quaternion);edges.renderOrder=11;markerGroup.add(edges);continue;}
        const shape=m.size?new T.BoxGeometry(...m.size):new T.SphereGeometry(m.radius||1.1,20,14),mark=new T.Mesh(shape,new T.MeshBasicMaterial({color:m.color||0xffffff,depthTest:!m.size?false:true,transparent:true,opacity:m.size?.35:.9}));
        mark.position.set(m.x,m.y,m.z);mark.renderOrder=10;markerGroup.add(mark);
        if(m.size){const edges=new T.LineSegments(new T.EdgesGeometry(shape),new T.LineBasicMaterial({color:m.color||0xffffff}));edges.position.copy(mark.position);edges.renderOrder=11;markerGroup.add(edges);}}
      draw();
    }
    // A new colour or theme (ui/themes.js writes a stylesheet and data-look/data-theme on the page) repaints what is lit; each
    // layer's key holds its colour, so only a layer whose colour changed is drawn again.
    let tinted=0;const repaint=()=>{tinted=0;if(!host.isConnected)return;highlight(...lastGlow);hoverMark(...lastHover);seeThrough(lastSeen);kitMark(kitGlow.seen.last,'seen');kitMark(kitGlow.hover.last,'hover');if(lastTint)tint(lastTint);};
    const themeWatch=new MutationObserver(()=>{if(!tinted)tinted=requestAnimationFrame(repaint);});themeWatch.observe(document.documentElement,{attributes:true});themeWatch.observe(document.head,{childList:true,subtree:true,characterData:true});
    const scheme=matchMedia('(prefers-color-scheme: light)'),schemeChange=()=>{if(!tinted)tinted=requestAnimationFrame(repaint);};scheme.addEventListener('change',schemeChange);
    // For the page's checks (tests/hub-place-ui.cjs): what is lit now, and where a robot-frame point shows on screen.
    // xray: every mark of the part being set up (the 'seen' layer and seeThrough) is drawn without depth testing, so it shows
    // through the rest of the model; materials: each mesh's own colour and glow, to check a highlight never touches them.
    const glowing=()=>({xray:[...kitGlow.seen.marks,...seenGlow].every(m=>m.material.depthTest===false),materials:()=>{const out=[];body?.traverse(o=>{if(o.isMesh&&!o.userData.glow)for(const m of [].concat(o.material))out.push([m.uuid,m.color?.getHex?.()??null,m.emissive?.getHex?.()??null,m.opacity,m.depthTest]);});return out;},colors:{seen:kitGlow.seen.key?kitGlow.seen.color:null,hover:kitGlow.hover.key?kitGlow.hover.color:null,accent:accent(),ink:ink(),onInk:token('--on-ink')},seen:kitGlow.seen.key?kitGlow.seen.key.split(':')[0].split(','):[],hover:kitGlow.hover.key?kitGlow.hover.key.split(':')[0].split(','):[],leaves:(lastSeen||[]).map(g=>g.leaves.length),flash:{on:!!flashing.get,marks:flashing.marks.length,xray:flashing.marks.every(m=>m.material.depthTest===false),color:flashing.marks[0]?.material.color.getHex()??null,level:flashing.level,log:[...flashing.log],running:!!(flashing.timer||flashing.raf),kit:flashing.marks.filter(m=>m.userData.shared).length,groups:(flashing.get?.()?.leaves||[]).map(l=>[...l]),kitIds:flashing.get?[...(flashing.kit||[])]:[]},highlight:glowKey?lastGlow[0]?.size||0:0});
    const screenAt=p=>{const v=new T.Vector3(...p).project(camera),r=renderer.domElement.getBoundingClientRect();return {x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height};};
    const api={onFrame,viewNow,turnTo,fromBelow,turned,camera:()=>camera.position.clone().sub(controls.target).toArray(),update(...a){glowKey=null;glow=[];hoverKey=null;hoverGlow=[];seenKey=null;seenGlow=[];for(const L of Object.values(kitGlow)){L.key=null;L.marks=[];}const same=a[0]?.uuid===bodyKey;if(!same){hidden.clear();hideUndo.length=hideRedo.length=0;chosen=null;alone=null;aloneKit=new Set();tints=[];lastTint=null;}const out=update(...a);if(same&&(hidden.size||alone))applyHidden();else if(chosen!==null)markChosen();if(flashing.get)flashMarks();refreshHover();return out;},explore,reveal,hide,isolate,aim,tint,hidden:()=>[...hidden],chosen:()=>chosen,look,pick,highlight,hoverMark,seeThrough,kitMark,flash,kitParts,partPoints,markers,gizmos,posed,body:()=>body,resize:draw,select(side){for(const f of cubeHost.querySelectorAll('.face'))f.classList.toggle('selected',f.dataset.side===side);},dispose(){cancelAnimationFrame(turning);clearTimeout(flashing.timer);cancelAnimationFrame(flashing.raf);window.removeEventListener('keydown',keys,true);themeWatch.disconnect();scheme.removeEventListener('change',schemeChange);cancelAnimationFrame(tinted);sized.disconnect();cancelAnimationFrame(raf);navigator.dispose();controls.dispose();renderer.dispose();renderer.forceContextLoss();host.replaceChildren();},glowing,screenAt};
    host.deckPreview=api;return api;
  }
  return {partTree,meshesBox,partBoxes,AXES,UNITS,SIDES,orientation,rows,modelAxisAt,setFront,setTop,assignSide,turnBetween,meta,bodyFromImport,toGlb,fromGlb,lighten,place,silhouette,preview,viewCube,cubeGeometry,orbitCamera,builtin,motionModule,replaceController,animate,rig,retune,pose,gameValues,linksOf,hitboxes};
});
