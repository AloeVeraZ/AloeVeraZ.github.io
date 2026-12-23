import * as T from 'three';

// Every mark on screen is a printable character. The atlas is just type, with
// enough margin around each em to turn the glyph without clipping its corners.
const page = document.createElement('canvas');
page.width = 512;
page.height = 384;
const pen = page.getContext('2d');
pen.font = '23px Menlo, "Courier New", monospace';
pen.textAlign = 'center';
pen.fillStyle = 'white';
for (let i=0; i<96; i++) {
    const x = i%16*32+16, y = (i>>4)*32+24;
    pen.fillText(String.fromCharCode(32+i), x,y);
}
// As in portfolioGlyphs, choose letters by how much ink they actually
// put on this machine's character sheet, in 24 even steps of coverage.
export function rankedGlyphs(){
    const pixels=pen.getImageData(0,0,page.width,page.height).data;
    const candidates=" .`',:;-~^_!i|l/\\()[]{}?+=<>1tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";
    const samples=Array.from(candidates,char=>{
        const id=char.charCodeAt(0)-32;
        const x=id%16*32, y=(id>>4)*32;
        let amount=0;
        for(let j=0;j<32;j++)for(let i=0;i<32;i++)
            amount+=pixels[4*((y+j)*page.width+x+i)+3];
        return {char,amount};
    }).sort((a,b)=>a.amount-b.amount);
    const levels=[samples[0]];
    for(let n=1;n<24;n++){
        const target=samples.at(-1).amount*n/23;
        let best;
        for(const sample of samples)if(sample.amount>levels.at(-1).amount&&
            (!best||Math.abs(sample.amount-target)<Math.abs(best.amount-target)))best=sample;
        if(best)levels.push(best);
    }
    return levels.map(g=>g.char).join('');
}
const atlas = new T.CanvasTexture(page);
atlas.flipY = false;

const lens = new T.Vector4();
const light = { value:1 };
const taps = Array.from({length:4},()=>new T.Vector4());
const paper = 0x07060f;
const type = new T.ShaderMaterial({
    uniforms: { light, page:{value:atlas}, lens:{value:lens}, taps:{value:taps} },
    transparent:true, depthWrite:false, depthTest:false,
    blending:T.CustomBlending, blendSrc:T.OneFactor, blendDst:T.OneMinusSrcAlphaFactor,
    vertexShader:`
        attribute vec3 letter;
        attribute vec4 tint;
        uniform vec4 lens;
        uniform vec4 taps[4];
        varying vec2 origin, axis;
        varying vec4 color;
        void main(){
            vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.);
            float px = length(modelViewMatrix[0].xyz) * letter.y * lens.x / p.w;
            float theta = letter.z;
            float kick = 0.;
            for(int i=0; i<4; i++){
                if(taps[i].w <= 0.) continue;
                vec2 d = (p.xy/p.w - taps[i].xy) * vec2(lens.w,1.);
                float r = length(d);
                float wave = 1.-smoothstep(0.,.19,abs(r - taps[i].z*1.45));
                float power = taps[i].w * wave;
                p.xy += p.w * power * .103 * d / (r+.02) / vec2(lens.w,1.);
                theta += power*3.1;
                kick += power;
            }
            color = tint;
            color.rgb = mix(tint.rgb,vec3(.87,.84,.78),min(.39,kick));
            color.a *= smoothstep(.12,.82,px/lens.y);
            origin = vec2(mod(letter.x,16.),floor(letter.x/16.));
            axis = vec2(cos(theta),sin(theta));
            gl_Position = p;
            gl_PointSize = 1.39*clamp(px,lens.y,lens.z)*(1.+.21*min(1.,kick));
        }`,
    fragmentShader:`
        uniform sampler2D page;
        uniform float light;
        varying vec2 origin, axis;
        varying vec4 color;
        void main(){
            vec2 uv = mat2(axis.x,axis.y,-axis.y,axis.x) * (gl_PointCoord-.5) + .5;
            vec2 edge = abs(uv-.5);
            float alpha = texture2D(page,(origin+uv)/vec2(16.,12.)).a;
            if(max(edge.x,edge.y)>.498) discard;
            float coverage = min(1.,color.a) * alpha;
            gl_FragColor = vec4(color.rgb * light * coverage, coverage);
        }`
});

// A reusable run of movable glyphs. Store the actual letter, em size and
// orientation alongside its location so it keeps its identity while it flies.
export class Ink extends T.Points {
    constructor(capacity) {
        const geo = new T.BufferGeometry();
        super(geo,type);
        this.frustumCulled = false;
        this.count = 0;
        this.capacity = capacity;
        for (const [name,n] of [['position',3],['letter',3],['tint',4]]) {
            const array = this[name+'Data'] = new Float32Array(capacity*n);
            geo.setAttribute(name,new T.BufferAttribute(array,n).setUsage(T.DynamicDrawUsage));
        }
    }

    clear() { this.count=0; }

    add(x,y,z,char,em,rgb,opacity=1,angle=0) {
        if(opacity<.005 || em<=0 || this.count>=this.capacity) return;
        const a=this.positionData,b=this.letterData,c=this.tintData;
        const i=this.count*3, j=this.count*4;
        a[i]=x; a[i+1]=y; a[i+2]=z;
        b[i]=char.charCodeAt(0)-32; b[i+1]=em; b[i+2]=angle;
        c[j]=(rgb>>16)/255; c[j+1]=(rgb>>8&255)/255; c[j+2]=(rgb&255)/255; c[j+3]=opacity;
        this.count++;
    }

    finish() {
        this.geometry.setDrawRange(0,this.count);
        for (const attr of Object.values(this.geometry.attributes)) {
            attr.clearUpdateRanges();
            attr.addUpdateRange(0,this.count*attr.itemSize);
            attr.needsUpdate=true;
        }
    }
}

export function press(canvas,onLoss) {
    const gl=canvas.getContext('webgl2',{alpha:false,antialias:false});
    const info=gl?.getExtension('WEBGL_debug_renderer_info');
    const driver=info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
    const software=/swiftshader|llvmpipe|softpipe|software|basic render/i.test(driver);
    if(!gl || software) return null;
    const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:false});
    renderer.setClearColor(paper);
    canvas.addEventListener('webglcontextlost',onLoss,{once:true});
    return function render(scene,camera,width,height,waves,exposure) {
        light.value=exposure;
        if(canvas.width!==width || canvas.height!==height)renderer.setSize(width,height,false);
        const unit=Math.min(width/700,height/540);
        lens.set(height*.5*camera.projectionMatrix.elements[5],Math.max(4,4.5*unit),70*unit,camera.aspect);
        for(let i=0; i<taps.length; i++) {
            const w=waves[i];
            if(w) taps[i].set(w.u*2-1,w.v*2-1,w.age,Math.exp(-w.age*2.15));
            else taps[i].w=0;
        }
        renderer.render(scene,camera);
    };
}

// The same layout and choreography on a 2D canvas when WebGL is unavailable.
// Cache tinted type pages so even a long exposure only prints tiny sub-images.
export function print2D(canvas) {
    const c=canvas.getContext('2d',{alpha:false});
    const palette=[0xfff4dd,0xffc4bc,0xf193bb,0xd4b4ff,0x9774e1,0x7351ae,0x6671b5,
        0x88b0ce,0x9ceadd,0x9db295,0x5f947e,0x59829e,0x6a597f,0x544c66,0xf1b471];
    const tiles=palette.map(color=>{
        const sheet=page.cloneNode(),g=sheet.getContext('2d');
        g.drawImage(page,0,0);
        g.globalCompositeOperation='source-in';
        g.fillStyle='#'+color.toString(16);
        g.fillRect(0,0,page.width,page.height);
        return sheet;
    });
    const cached=new Map();
    function closest(r,g,b){
        const key=(r*31|0)*1024+(g*31|0)*32+(b*31|0);
        if(cached.has(key)) return cached.get(key);
        let err=Infinity,index=0;
        for(let k=0;k<palette.length;k++) {
            const n=palette[k];
            const d=(r*255-(n>>16))**2+(g*255-(n>>8&255))**2+(b*255-(n&255))**2;
            if(d<err){err=d;index=k}
        }
        const entry={sheet:tiles[index],opacity:Math.min(1,Math.max(r,g,b)*255/Math.max(palette[index]>>16,palette[index]&255))};
        cached.set(key,entry);
        return entry;
    }
    const m=new T.Matrix4(),vp=new T.Matrix4(),q=new T.Vector3();
    // On the CPU, dozens of distant blades can project to the same letter
    // cell. Keep the strongest stroke per cell before compositing the actor.
    let coverage=new Float32Array(),background=[];
    function stamp(sheet,letter,x,y,s,angle,alpha) {
        const sn=Math.sin(angle),cs=Math.cos(angle);
        c.globalAlpha=Math.min(1,alpha);
        c.setTransform(cs,-sn,sn,cs,x,y);
        c.drawImage(sheet,letter%16*32,(letter>>4)*32,32,32,-s/2,-s/2,s,s);
    }
    return (scene,camera,width,height,waves,exposure)=>{
        if(canvas.width!==width || canvas.height!==height){canvas.width=width;canvas.height=height}
        c.resetTransform();c.globalAlpha=1;
        c.fillStyle='#07060f';c.fillRect(0,0,width,height);
        scene.updateMatrixWorld();
        vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
        const layers=[];
        const scale=camera.userData.rows/height;
        const cols=Math.ceil(width*scale*1.46)+2;
        const cells=cols*(camera.userData.rows+2);
        if(coverage.length<cells)coverage=new Float32Array(cells);
        coverage.fill(0);
        let filled=false;
        scene.traverseVisible(o=>{if(o.isPoints) layers.push(o)});
        for(const run of layers.sort((a,b)=>a.renderOrder-b.renderOrder)){
            const compress=run.renderOrder<0;
            if(!compress && filled) {
                for(let k=0;k<cells;k++)if(coverage[k]){
                    const v=background[k];
                    stamp(v.sheet,v.char,v.x,v.y,v.size,v.angle,Math.min(exposure,coverage[k]+.25*v.overlap));
                }
                filled=false;
            }
            m.multiplyMatrices(vp,run.matrixWorld);
            const a=run.positionData,b=run.letterData,d=run.tintData;
            for(let k=0;k<run.count;k++){
                const i=k*3,j=k*4;
                q.fromArray(a,i).applyMatrix4(m);
                if(Math.abs(q.x)>1.08||Math.abs(q.y)>1.08||Math.abs(q.z)>1)continue;
                const depth=m.elements[3]*a[i]+m.elements[7]*a[i+1]+m.elements[11]*a[i+2]+m.elements[15];
                const size=run.scale.x*b[i+1]*height*.5*camera.projectionMatrix.elements[5]/depth;
                if(size<1.2)continue;
                const tile=closest(d[j],d[j+1],d[j+2]);
                const alpha=exposure*d[j+3]*tile.opacity*Math.min(1,size/3.2);
                if(alpha<.035)continue;
                const s=Math.max(4,Math.min(108,size))*1.39,angle=b[i+2];
                const x=width*(1+q.x)/2,y=height*(1-q.y)/2;
                if(compress){
                    if(x<0 || x>width || y<0 || y>height)continue;
                    filled=true;
                    const cell=Math.floor(y*scale)*cols+Math.floor(x*scale*1.46);
                    const v=background[cell]??={};
                    if(!coverage[cell])v.overlap=0;
                    else v.overlap+=Math.min(coverage[cell],alpha);
                    if(coverage[cell]>=alpha)continue;
                    v.sheet=tile.sheet;v.char=b[i];v.x=x;v.y=y;v.size=s;v.angle=angle;
                    coverage[cell]=alpha;
                }else stamp(tile.sheet,b[i],x,y,s,angle,alpha);
            }
        }
    };
}
