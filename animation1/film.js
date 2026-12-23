import * as T from 'three';
import {press,print2D} from './ink.js';
import {human} from './human.js';
import {figure} from './figure.js';
import {pupil} from './pupil.js';
import {meadow} from './meadow.js';
import {water} from './water.js';
import {trees} from './trees.js';
import {fragments} from './debris.js';
import {valley,unfurl} from './dream.js';
import {currents,surface} from './currents.js';

const {sin,cos,PI,min,max,abs,floor,exp}=Math;
const {smoothstep:S,lerp:mix,clamp}=T.MathUtils;
const V=T.Vector3, period=15;
const scene=new T.Scene();
const camera=new T.PerspectiveCamera(48,1,.005,90);
const horizonCamera=new T.PerspectiveCamera(48,1,.005,90);
const actor=figure(), field=meadow(), pool=water(), sky=currents(), touchMarks=surface();
const eye=pupil(), other=pupil(1), hills=valley(), woods=trees(), threads=unfurl();
const debris=fragments(woods,hills);
camera.userData.actor=actor.root;
const landscape=[field.root,sky.air,woods.root,hills.root];
scene.add(pool.root,hills.root,woods.root,threads.root,actor.root,field.root,sky.air,eye.root,other.root,sky.knot,debris.root,camera);
camera.add(touchMarks.root);
const events=[],ray=new T.Raycaster();
const ground=new T.Plane(new V(0,1,0),0);
const center=new V(), aim=new V(), focus=new V(), right=new V();
const viewpoint=new V(), hip=new V(0,.9,0), face=new V(), palm=new V();
const motion=matchMedia('(prefers-reduced-motion: reduce)');
let canvas=document.querySelector('canvas');
let start,elapsed=0,paused=motion.matches,request,drag=0,lastFrame=-1;
let width,height,rows,software=false,travel=0,zoom=1;
let render=press(canvas,replaceCanvas);
if(!render) replaceCanvas(false);
else listen();

function replaceCanvas(resize){
    const copy=canvas.cloneNode();
    canvas.replaceWith(copy);
    canvas=copy;
    software=true;
    render=print2D(canvas);
    listen();
    if(resize)fit();
}

function listen(){
    let press,hold;
    const cancel=()=>{clearTimeout(hold);press=null};
    canvas.onpointerdown=e=>{
        if(e.button!==0||!e.isPrimary){cancel();return}
        canvas.setPointerCapture(e.pointerId);
        press={x:e.clientX,y:e.clientY,dragging:false};
        drag=elapsed;
        // Wait for a tap or drag before reacting. A hold pauses without
        // sending a bright wave through the scene the viewer wants to stop.
        if(!paused)hold=setTimeout(()=>{cancel();pause(true)},480);
    };
    canvas.onpointermove=e=>{
        if(!press||!e.isPrimary||paused)return;
        if(Math.hypot(press.x-e.clientX,press.y-e.clientY)>8){
            clearTimeout(hold);
            press.dragging=true;
        }
        if(press.dragging && elapsed-drag>.145){touch(e.clientX,e.clientY);drag=elapsed}
    };
    canvas.onpointerup=e=>{
        if(!press||!e.isPrimary)return;
        if(paused)pause(false);
        else if(!press.dragging)touch(e.clientX,e.clientY);
        cancel();
    };
    canvas.onpointercancel=canvas.onlostpointercapture=cancel;
    canvas.onwheel=e=>{
        if(!paused||e.ctrlKey||e.metaKey||e.altKey)return;
        e.preventDefault();
        magnify(zoom*exp(-clamp(e.deltaY,-100,100)*.003));
    };
    canvas.oncontextmenu=e=>e.preventDefault();
    // Screen reader activation synthesizes a click without pointer events.
    canvas.onclick=e=>{if(e.detail===0)pause(!paused)};
}

function touch(x,y) {
    if(paused)return;
    const u=x/canvas.clientWidth, v=1-y/canvas.clientHeight;
    const nx=(2*u-1)*camera.aspect, ny=2*v-1;
    ray.setFromCamera({x:2*u-1,y:ny},camera);
    const mark=ray.ray.intersectPlane(ground,new V());
    const p=center.copy(eye.root.position).project(camera);
    const r=eye.root.scale.x*camera.projectionMatrix.elements[5]/eye.root.position.distanceTo(camera.position);
    const onEye=eye.root.visible && ((nx-p.x*camera.aspect)**2+4*(ny-p.y)**2)<r*r;
    const figure=(onEye||actor.contains(nx,ny))&&!events.some(tap=>tap.figure && elapsed-tap.when<.62);
    events.push({u,v,x:mark?.x||0,z:(mark?.z||0)+travel,when:elapsed,age:0,figure});
    if(events.length>4)events.shift();

}

function fit(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const ratio=software ? min(1.5,1170/w,1180/h) : min(max(w<600?2.6:1.5,devicePixelRatio),2304/w,2000/h);
    width=max(2,Math.round(w*ratio));height=max(2,Math.round(h*ratio));
    // Use CSS dimensions so high pixel densities sharpen the type without
    // making the eyes finer than the rest of the figure.
    rows=clamp(Math.round(h/(w<600?6.88:7.35)),74,149);
    // Bound the number of occupied cells the Canvas renderer has to stamp.
    // Portrait layouts already have few columns, so keep their full detail.
    if(software)rows=min(rows,max(74,Math.round(Math.sqrt(13500*h/w))));
    camera.userData.rows=rows;
    camera.aspect=w/h;
    draw(elapsed);
}

function draw(seconds) {
    const frame=floor(seconds*24+.00001)%(period*24);
    const t=frame/24;
    const clock=t<period/2?t:t-period;
    const beat=(at,length=.21)=>1-S(abs(t-at),0,length);
    const between=(a,b,c,d)=>S(t,a,b)*(1-S(t,c,d));
    while(events.length && seconds-events[0].when>1.75)events.shift();
    let hit=0,dx=0,dy=0;
    for(const tap of events) {
        tap.age=seconds-tap.when;
        const power=exp(-3.3*tap.age);
        if(tap.figure)hit=max(hit,power);
        dx=(tap.u-.5)*power;dy=(tap.v-.5)*power;
    }
    const kick=max(beat(1.46,.25),beat(3.14,.25),beat(4.81,.26),beat(8.85,.2),
        beat(9.44,.26),beat(10.22,.26),beat(12.79,.23),hit);
    const stress=max(beat(.94,.28)*.57,beat(1.47,.39),beat(3.07,.21),hit*.85);
    const reveal=between(1.26,2.09,12.95,13.68);
    const escape=between(1.26,1.96,13.78,14.77);
    const split=S(t,2.96,3.155);
    const form=clamp((t-3.01)/1.94,0,1);
    const loss=S(t,13.14,13.72);
    const reach=S(t,11.93,12.89);
    // Match the sole speed through the walk. Both feet then leave
    // and return to the same patch of water, with no forward drift.
    const ramp=x=>x < -.09 ? 0 : x>.09 ? x : (x+.09)**2/.36;
    const walk=.04+ramp(t-4.9)-ramp(t-9.12);
    const walking=between(4.5,5.1,8.99,9.35);
    const impactTime=10.17;
    const plunge=max(0,t-impactTime);
    // The floor gives way on contact. Open enough for both shoes first,
    // then merge into the wider collapse as the banks fold inward.
    const breakThrough=1-max(0,1-plunge/.085)**2;
    const hole=S(t,impactTime,11.13)+.18*breakThrough*(1-S(plunge,.085,.53));
    const falling=S(t,impactTime,11.4);
    const jump=clamp(t-9.42,0,.75);
    // Carry the downward speed through the splash. The camera catches up
    // over the first turn, meeting the existing path below the rim.
    const momentum=2.72*plunge*(1-S(plunge,.02,.79));
    const drop=max(0,t-10.25);
    const altitude=4.905*(jump*(.75-jump)-drop*drop+max(0,drop-1.69)**2)-momentum;
    travel=(walk-.04)*1.305;
    const waves=events.map(w=>({...w,z:w.z-travel}));
    function impact(when,x,z,power,launch=false){
        const age=t-when;
        if(age>=0&&age<1.81)waves.push({x,z,age,power,launch});
    }
    impact(4.72,0,-travel,1.77);
    for(let i=0;i<7;i++){
        const contact=.344+.6*i;
        impact(4.9+contact,i%2?-.157:.182,(i%2?.349:.366)+1.305*contact-travel,1);
    }
    impact(9.42,0,0,1.32,true);
    impact(impactTime,0,0,2.24);
    const flinch=sin(hit*PI*.81)*hit;
    human.pose(t,walk,walking,falling,flinch,reach);

    const invert=.55*S(t,impactTime,10.99)+.45*S(t,10.65,11.59);
    const bank=between(10.35,11.37,11.82,12.84);
    actor.root.rotation.set(PI*invert+.09*bank*sin(t*3),
        -.23*bank+.13*beat(4.21,.87),.18*bank*sin(t*3.4),'YXZ');
    actor.root.position.copy(hip).applyQuaternion(actor.root.quaternion).negate().add(hip);
    actor.root.position.y+=altitude;
    actor.root.updateMatrixWorld();
    focus.copy(human.eye).applyMatrix4(actor.root.matrixWorld);
    right.copy(human.eye2).applyMatrix4(actor.root.matrixWorld);
    face.copy(human.head).applyMatrix4(actor.root.matrixWorld);
    palm.copy(human.hand).applyMatrix4(actor.root.matrixWorld);
    // Carry the floating eye to the bridge of the nose. As the lids touch,
    // the two corners split and settle into their actual sockets.
    const loose=escape*(1-S(t,2.38,3.1));
    focus.lerp(right,.5*(1-split));
    focus.x+=loose*(.31*sin(t*3.13)+.13);
    focus.y+=loose*(.16*cos(t*4.17)-.21);
    focus.z+=loose*.34*sin(t*3.4);
    const join=between(2.64,3.229,13.83,14.71);
    const eyeSize=.365*(.044**join);
    eye.root.position.copy(focus);
    eye.root.scale.setScalar(eyeSize);
    other.root.position.copy(right).lerp(focus,1-split);
    other.root.scale.setScalar(.016);
    sky.knot.position.copy(focus);
    sky.knot.scale.setScalar(eyeSize);

    const portrait=clamp((1.16-camera.aspect)/.73,0,1);
    const macro=max(.492,.88/camera.aspect)*(1+.018*sin(clock*2.6));
    const pull=S(t,1.45,2.09);
    const approach=S(t,2.11,2.96);
    const head=S(t,3.225,3.74);
    const body=S(t,3.57,5.14);
    const turn=S(t,4.69,7.12);
    const charge=S(t,7.31,9.16);
    const lift=S(t,10.26,11.01);
    const through=S(t,10.87,11.93);
    const chase=S(t,11.29,12.93);
    const dive=S(t,12.86,13.92);
    const rushIn=S(t,12.85,13.32);
    // The lens meets the two eyes before pulling back along the same
    // wave of letters that draws the shoulders, hands, knees and feet.
    let radius=mix(macro,2.48+.84*portrait,pull)-.066*beat(1.45,.34);
    radius=mix(radius,.183+.158*portrait,approach);
    radius+=head*(.422+.19*portrait)+body*(2.18+.24*portrait)+.43*turn-.58*beat(7.52,.97);
    let yaw=.19*loose*sin(t*3)-.37*head+.26*body-1.08*turn-.32*charge;
    let pitch=.076*loose+.14*body-.18*turn+.109*charge;
    let roll=.053*sin(t*4)*loose+.034*kick*sin(19*t)-.09*beat(3.74,.52);
    aim.copy(focus).lerp(right,.5*split*(1-head));
    aim.y-=.24*pull*(1-approach);
    aim.lerp(center.set(0,1.49-.575*body,0),head);
    aim.z+=turn*(.22-.07*portrait)*(1-charge);

    // See the push-off from the side. Rise just enough to see the aperture
    // open below him, drop through it, then bank under the reaching palm.
    const coil=beat(9.17,.3);
    const boom=beat(4.82,.22)+.32*beat(9.49,.15)+.78*beat(10.29,.23);
    radius+=.32*boom;
    const hop=S(t,9.16,9.74);
    pitch+=.076*hop-.146*S(t,9.75,10.16)+.125*lift;
    yaw+=.31*hop-.29*lift;
    aim.y+=altitude*(plunge>0?1:.57)+.8*momentum-.155*coil;
    radius+=.035*charge-.25*coil+.59*hop+.03*lift+1.51*portrait*S(t,9.5,10.76);
    radius-=.75*S(t,10.64,11.7);
    yaw-=.28*lift+.48*through;
    pitch+=.844*lift-1.34*through;
    roll+=.17*lift+.43*through;
    if(chase>0){
        const follow=reach*(1-rushIn);
        center.copy(face).lerp(palm,(.37+.162*portrait)*follow);
        center.y+=.18*(1-reach);
        aim.lerp(center,chase).lerp(focus,rushIn);
        yaw=mix(yaw,-PI-.19*(1-rushIn),chase);
        pitch=mix(pitch,-.878+.31*rushIn,chase);
        roll=mix(roll,PI-.38*(1-rushIn),chase);
        const near=.895+.71*portrait;
        // Logarithmic magnification keeps the last few centimetres as fast
        // as the first metre. Start the next loop on the very same iris.
        const distance=(eyeSize/.365)*macro*(near/(.044*macro))**(1-dive);
        radius=mix(radius,distance,chase);
    }
    // Inspecting a paused frame changes optical magnification while the
    // character size stays fixed. Browser pinch and Ctrl/Cmd zoom stay native.
    camera.zoom=zoom;
    camera.fov=48;
    camera.updateProjectionMatrix();
    viewpoint.set(sin(yaw)*cos(pitch),sin(pitch),cos(yaw)*cos(pitch));
    camera.position.copy(aim).addScaledVector(viewpoint,radius);
    camera.position.x+=.006*radius*kick*sin(t*21);
    camera.position.y+=.005*radius*kick*cos(t*17);
    if(zoom>1)aim.lerp(focus,1-1/(zoom*zoom));
    camera.lookAt(aim);
    camera.rotateZ(roll);
    camera.updateMatrixWorld();

    const blink=max(beat(3.067,.116),...[.7,1.36,2.49,4.6,6.63,8.96,10.34,11.87,14.39]
        .map(at=>1-S(abs(t-at),.008,.109)),hit**4);
    const gaze=.08*sin(clock*2.4)+.48*between(.18,.31,.58,.78)
        -.53*between(.76,.88,1.15,1.3)+.33*beat(2.32,.36)+dx;
    const inspect=S(zoom,1.2,4.5)*between(3.3,4.11,12.22,12.68);
    const lid=1-between(3.91,4.53,12.18,12.66)*(1-inspect);
    const pair=max(inspect,between(3.062,3.133,3.91,4.53)+between(12.18,12.66,13.34,13.58));
    const emRadius=(position,size)=>{
        const depth=-center.copy(position).applyMatrix4(camera.matrixWorldInverse).z;
        return rows*.5*camera.projectionMatrix.elements[5]*size/max(.005,depth);
    };
    // Align the two lids in camera space, even as the horizon rolls over.
    const axes=camera.matrixWorldInverse;
    center.subVectors(right,focus).transformDirection(axes);
    const eyeAngle=Math.atan2(center.y,center.x)*pair;
    eye.root.visible=lid>0;
    if(lid>0) {
        eye.root.quaternion.copy(camera.quaternion);
        eye.root.rotateZ(eyeAngle);
        eye.update(clock,blink,gaze,-.28*beat(2.19,.65)+dy,stress,escape,lid,emRadius(focus,eyeSize),pair);
    }
    other.root.visible=pair>0;
    if(pair>0) {
        other.root.quaternion.copy(camera.quaternion);
        other.root.rotateZ(eyeAngle);
        other.update(clock,blink,gaze,dy,stress,1,pair,emRadius(other.root.position,.016),pair);
    }
    sky.unbind(clock,stress,escape,1-S(escape,.69,1));
    field.root.visible=t>1.44 && t<11.99;
    if(field.root.visible)field.update(t,travel,hole,waves,camera);
    // Keep sampling the skyline as the lens dives. The marks that were
    // mountains and trees have to survive culling to fall into the shot.
    const horizon=between(1.56,2.01,11.07,11.45)*(1-.8*between(2.24,2.84,3.5,4.71));
    let sample=camera;
    if(hole>0 && horizon>0){
        const lock=S(t,impactTime,10.43);
        sample=horizonCamera;
        sample.userData.rows=rows;
        sample.aspect=camera.aspect;
        sample.fov=48+11*lock;
        sample.zoom=camera.zoom;
        sample.updateProjectionMatrix();
        sample.position.copy(camera.position).lerp(center.set(-4.1,.93,1.14),lock);
        sample.lookAt(0,.91,0);
        sample.quaternion.slerp(camera.quaternion,1-lock);
        sample.updateMatrixWorld();
    }
    hills.update(t,travel,horizon,sample);
    woods.update(t,travel,horizon,sample);
    threads.update(t,focus,right,camera,form);
    sky.drift(t,-travel,hole,altitude,reveal,camera);
    pool.update(camera,t,hole,waves);
    pool.disturb(camera,landscape,waves,1-S(t,10.33,10.56));
    if(hole>0)pool.collapse(plunge,camera,sample,landscape);
    debris.update(t,camera);
    actor.update(camera,t,form,loss,hit,kick,rows,lid,pair,hole*2.75);
    actor.clearBehind(camera,rows,[...landscape,pool.root,debris.root]);
    touchMarks.update(camera,events);
    // Limit the brightest strokes during the two fast changes of scale.
    const exposure=.821-.12*between(.42,1.08,10.45,10.98)-.052*beat(1.21,.57)
        -.063*beat(10.4,.51)-.168*between(10.85,11.73,13.81,14.73);
    // A coarser software cell covers more of the image with each stroke.
    render(scene,camera,width,height,events,software ? exposure*.91 : exposure);
}

function tick(now) {
    if(start===undefined)start=now-elapsed*1000;
    elapsed=(now-start)/1000;
    const frame=floor(elapsed*24+.00001);
    if(frame!==lastFrame){draw(elapsed);lastFrame=frame}
    if(!paused)request=requestAnimationFrame(tick);
}
function sync(){
    cancelAnimationFrame(request);
    start=undefined;
    if(!paused && !document.hidden)request=requestAnimationFrame(tick);
}
// Expose the canvas itself as the playback control. No motion is started on
// focus, pointer movement or by a change away from reduced motion.
const scenes=[0,2.32,3.55,5.6,7.65,9.8,10.45,11.54,12.92,13.36,14.61];
function describe(){
    canvas.setAttribute('aria-label',paused?'Play animation':'Pause animation');
}
function magnify(value){
    zoom=clamp(value,1,36);
    draw(elapsed);
}
function pause(value){
    if(!value && zoom!==1) magnify(1);
    paused=value;
    describe();
    sync();
}
function step(direction){
    zoom=1;
    events.length=0;
    const current=elapsed%period;
    elapsed=direction>0
        ? scenes.find(t=>t>current+.001)??0
        : scenes.filter(t=>t<current-.001).pop()??scenes.at(-1);
    lastFrame=-1;
    start=undefined;
    draw(elapsed);
}
window.onkeydown=e=>{
    if(e.repeat||e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.code==='Escape')pause(true);
    if(paused && ['+','=','-','0'].includes(e.key)){
        e.preventDefault();
        magnify(e.key==='0'?1:e.key==='-'?zoom/1.4:zoom*1.4);
    }
    if(e.code==='Space'||e.code==='Enter'){
        e.preventDefault();
        pause(!paused);
    }
    if(paused && (e.code==='ArrowLeft'||e.code==='ArrowRight')){
        e.preventDefault();
        step(e.code==='ArrowLeft'?-1:1);
    }
    if(e.code==='KeyF'&&document.fullscreenEnabled){
        if(document.fullscreenElement)document.exitFullscreen();
        else document.documentElement.requestFullscreen();
    }
};
document.onvisibilitychange=sync;
motion.onchange=()=>{if(motion.matches)pause(true)};
window.onresize=fit;
describe();
fit();
sync();
