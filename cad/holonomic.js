import * as T from 'three';

import {fitOdometry} from './odometry.js';
import {floorGrid} from './floor-grid.js';
import {diffyPodTour} from './diffy-swerve.js';
import {joint,rotate,podStudy,colorDrivetrain,fitKiwiTransmission,fitDifferentialPod,fitOmniRollers,prepareRollerMotion,sampleRollers,glide} from './transmissions.js';

const up = new T.Vector3(0,1,0);
const center = part => part.box.getCenter(new T.Vector3());
const clamp = T.MathUtils.clamp;
const ease = t => T.MathUtils.smoothstep(t,0,1);
const arc = angle => Math.atan2(Math.sin(angle),Math.cos(angle));

function ancestors(part) {
    const path = [];
    while (part?.name) { path.unshift(part); part=part.parent; }
    return path;
}

function makeStations(rows) {
    return rows.map(row => {
        const origin = new T.Vector3(...row.origin), axis = new T.Vector3(...row.axis).normalize();
        const mount = {matrix:new T.Matrix4()};
        const steer = row.steer && joint(new T.Vector3(...row.steer),up,mount);
        return {origin, radius:row.radius, mount, steer, members:[], angle:0, spin:0,
            axle:joint(origin,axis,steer || mount), roll:axis.clone().cross(up)};
    });
}

export function createImportedSimulation(model, rows, batches, bounds, scene, parts, {asBuilt = false} = {}) {
    const stations = makeStations(rows);
    const middle = bounds.getCenter(new T.Vector3());
    const span = bounds.getSize(new T.Vector3()).length();
    const pivot = stations.length ? stations.reduce((v,m)=>v.add(m.origin),new T.Vector3()).divideScalar(stations.length) : middle;
    const body = new T.Matrix4(), offsets = new Map();
    const mounts = [];
    const shot = {detail:0,wheel:0,overview:0,box:bounds};
    function mount(group) {
        if (!offsets.has(group)) {
            const delta = center(group).sub(middle);
            if (delta.length()<span*.04) delta.copy(up);
            const entry = {matrix:new T.Matrix4(),delta:delta.normalize().multiplyScalar(span*.18)};
            offsets.set(group,entry); mounts.push(entry);
        }
        return offsets.get(group);
    }
    for (const station of stations) {
        station.mount.delta=station.origin.clone().sub(pivot).setY(0).normalize().multiplyScalar(span*.20);
        mounts.push(station.mount);
    }
    for (const batch of batches.values()) for (const piece of batch.pieces) {
        const path=ancestors(piece.part), names=path.map(p=>p.name);
        const group=path[1] || path[0];
        if (!group) continue;
        const pos=piece.box.getCenter(new T.Vector3());
        const module=path.find(p=>/^(Omni wheel better|New Moduel v1)/i.test(p.name));
        const stationPos=module ? center(module) : pos;
        const station=stations.reduce((best,m)=>!best || m.origin.distanceToSquared(stationPos)<best.origin.distanceToSquared(stationPos) ? m : best,null);
        if (station && (module || /^(Roller|Drive belt)/i.test(group.name))) {
            station.members.push({piece,names});
            piece.joint=station.mount;
            if (model==='omnibot') {
                piece.joint=station.axle; piece.spinModule=station;
            } else if (names.some(s=>/^v4 Pod/i.test(s))) {
                piece.joint=station.steer; piece.steerModule=station;
                const race=piece.node?.userData.bearingRace;
                if (race && race!=='inner') piece.joint=station.mount;
                const wheel = names.some(s=>/^v4 Wheel/i.test(s)) ||
                    /^(?:Tread|AXON-ROBOTICS_52T_BEVEL|2106 Series Stainless Steel REX Shaft|1611-0514-0008)/i.test(piece.part.name);
                if (wheel) { piece.joint=station.axle; piece.spinModule=station; }
            }
        } else if (group !== path[0]) piece.joint=mount(group);
    }
    for (const m of stations) {
        // The pod alone has no tour of its drive to colour: its belts are black and its pulleys bare, as built.
        if (m.steer) fitKiwiTransmission(m,batches,parts,model!=='kiwi-v1',asBuilt || model==='kiwi-pod',model==='kiwi-pod');
        else fitOmniRollers(m,batches);
    }
    // The differential module has two motors driving a common wheel.
    const differential=model==='gobilda-swerve' ? fitDifferentialPod(batches) : null;
    const cell=.05;
    const grid=floorGrid(cell,span*.79);
    const floorY=stations.length ? Math.min(...stations.map(m=>m.origin.y-m.radius)) : bounds.min.y;
    // Short, slow moves: at the viewer's pace a longer one crossed the screen too fast to follow.
    const distance=span*.22, yaw=Math.PI*.3;
    const odometry=model==='kiwi-v2' && fitOdometry(parts,batches,floorY,scene,pivot,distance);
    // In the room (`asBuilt`) a robot keeps its real finishes; the viewer's tour colours its drive.
    if (stations.length) colorDrivetrain(batches,asBuilt || model==='kiwi-pod');
    grid.position.y=floorY-.0001; grid.visible=false;
    scene.add(grid);
    let explosion=0;
    // Where the chassis has driven to, for the onboard screens to read.
    const motion={dx:0,dz:0,angle:0};
    // Worked by hand during a run (inspection.js): a module's `byHand` turn and steer go on top of the
    // run's own, only while nothing is opened (`free`); opened, they are dropped and the run's pose holds.
    let live=false;
    const handOn=(m,free)=>{ m.free=free; if (!free) m.byHand=null; const h=free && m.byHand; if (h) { m.angle+=h.angle; m.spin+=h.spin; } return h; };
    const handOff=(m,h)=>{ if (h) { m.angle-=h.angle; m.spin-=h.spin; } };
    function manual(value,tour=false,dx=0,dz=0,angle=0) {
        explosion=value;
        Object.assign(motion,{dx,dz,angle});
        for (const m of mounts) m.matrix.makeTranslation(m.delta.x*value,m.delta.y*value,m.delta.z*value);
        for (const m of stations) {
            const h=live && handOn(m,!value);
            if (m.steer) rotate(m.steer,m.angle);
            rotate(m.axle,m.spin);
            m.transmission(tour);
            handOff(m,h);
        }
        if (differential) { const h=live && handOn(differential,!value); differential.transmission(); handOff(differential,h); }
        if (odometry) odometry.pose(dx,dz,angle,tour);
    }

    // Wheel-centre velocity = chassis translation + yaw velocity cross radius.
    // Fixed omni axles take its rolling projection. Each Kiwi pod aligns first
    // and then rolls; the chassis is stationary through each steering transition.
    const moves=[{key:'forward',dx:0,dz:distance,angle:0},
        {key:'sideways',dx:distance,dz:0,angle:0},{key:'turn',dx:0,dz:0,angle:yaw}];
    for (const m of stations) {
        let previous=0;
        m.moves=moves.map(({dx,dz,angle})=>{
            const v=new T.Vector3(dx+angle*(m.origin.z-pivot.z),0,dz-angle*(m.origin.x-pivot.x));
            let heading=previous, travel=v.dot(m.roll);
            if (m.steer) {
                const desired=Math.atan2(v.x,v.z)-Math.atan2(m.roll.x,m.roll.z);
                // Of the two headings that roll this way, take the one that keeps the bevel (on +axis)
                // facing out from the chassis on every pod; when neither does, the shorter turn.
                const out=Math.atan2(m.origin.x-pivot.x,m.origin.z-pivot.z)-Math.atan2(m.axle.axis.x,m.axle.axis.z);
                const facing=Math.cos(desired-out);
                const flip=Math.abs(facing)<.2 ? Math.abs(arc(desired-previous))>Math.PI/2 : facing<0;
                const sign=flip ? -1 : 1, delta=arc(desired+(flip ? Math.PI : 0)-previous);
                heading=previous+delta; travel=sign*v.length();
            }
            const step={from:previous,to:heading,spin:travel/m.radius,lateral:v.dot(m.axle.axis)};
            previous=heading;
            return step;
        });
        if (m.rollers) prepareRollerMotion(m);
    }
    // A pod on its own doesn't travel: it steers through a full turn on the spot while the wheel runs.
    const podOnly=model==='kiwi-pod';
    // OmniBot drives each move in 2.4 s, quicker than the rest: at 4 it crawled. Aloe had its whole run
    // played half as fast again (the drive and the motor's close-up), and Kiwi V1's drive a quarter.
    const quick={omnibot:1.5}[model] ?? 1, driveQuick={omnibot:1.5,'kiwi-v1':1.25}[model] ?? 1;
    const baseLength=model==='omnibot' ? 2.4 : 4, phaseLength=baseLength/driveQuick, half=podOnly ? 4 : phaseLength*moves.length, travelTime=2*half;
    let detailStation=stations[0];
    if (model==='omnibot') {
        // The STEP includes one named gearmotor. Use the wheel on its output axis.
        const motor=parts.find(p=>/^ZGA37RG Motor/.test(p.name));
        const location=center(motor);
        detailStation=stations.reduce((a,b)=>a.origin.distanceToSquared(location)<b.origin.distanceToSquared(location) ? a : b);
        detailStation.driveParts=new Set([...motor.children,...detailStation.members.map(({piece})=>piece.part)]);
    }
    const detailSpan=detailStation?.steer ? 10 : 5.6, detailTime=detailSpan/quick;
    // Top speeds through a move: glide's steepest slope, over the part of a phase spent driving.
    const steepest=1/(.7*(stations[0]?.steer ? .62 : 1)*phaseLength);
    const peak={speed:distance*steepest,yaw:yaw*steepest,
        spin:steepest*Math.max(1e-6,...stations.flatMap(m=>m.moves.map(s=>Math.abs(s.spin))))};
    const powerKey={omnibot:'omniPower','kiwi-v1':'kiwiV1Power','kiwi-v2':'kiwiPower','kiwi-pod':'kiwiPower'}[model];
    const podTour=differential ? diffyPodTour(differential,shot) :
        podOnly ? kiwiPodTour(detailStation,shot,bounds) : null;
    // The run follows the project's card from the top (`cadViewer.debriefs`): each beat shows what a
    // stretch of its words is about, and words about what can't be seen (software, history) get none.
    // A beat drives one of the moves (`move`), drives back home (`back`), stops for a close-up of the
    // drive or the steering (`detail`), or holds while the view closes in on some parts (`hold`, `focus`);
    // a drive can close in on parts as it goes (`focus` with `move`). Between moves the chassis stands
    // where the last one left it.
    const chain=part=>{ const names=[]; for (let q=part;q;q=q.parent) names.push(q.name || ''); return names; };
    const printed=part=>{ const c=chain(part); return c.some(n=>/^(battery|screen) side$/i.test(n)) || (c[0]==='COMPOUND' && /^(bearing side|electronics)$/i.test(c[1] || '')); };
    const named=re=>part=>chain(part).some(n=>re.test(n));
    // The field frames OmniBot from below once the forward roll is complete.
    const plans={
        omnibot:[{key:'omniPower',detail:'power'},{key:'omniPrinted',move:0,focus:!asBuilt && printed},{key:'sideways',move:1},
            {key:'omniDashboard',hold:1.3,focus:named(/^(screen placement|Raspberry Pi 4)/i),direction:new T.Vector3(.55,1.5,.85).normalize()},
            {key:'turn',move:2,brisk:2},{key:'returnHome',back:true,brisk:2}],
        // (As Aloe asked: the steering's close-up held on through the encoders' words, turning the whole time
        // (`then`: the key it goes on to, and when); no look into the Pi's box; the drive forward twice as long
        // (`slow`), the view going once round the whole robot as it goes (`orbit`); V1's drive close-up twice as long (`stretch`).)
        kiwi:[{key:'kiwiIntro',hold:2.4},{key:'kiwiSteering',detail:'steer',span:11.9,then:['kiwiEncoders',8.5]},
            {key:'forward',move:0,slow:2,orbit:true},{key:powerKey,detail:'power',stretch:model==='kiwi-v1' ? 2 : 1},{key:'sideways',move:1},{key:'turn',move:2},{key:'returnHome',back:true}]
    };
    const plan=!podTour && !podOnly && detailStation ? plans[model==='omnibot' ? 'omnibot' : 'kiwi'] : null;
    if (odometry) {
        // V2's belly pan comes first. Drive over the strip when the reader reaches
        // the spring-loaded trackers, after seeing the drive transmission.
        const deck=plan.findIndex(b=>b.key==='forward');
        plan[deck]={key:'forward',hold:6,orbit:!asBuilt,pan:asBuilt};
        plan.splice(deck+2,0,{key:'kiwiOdometry',move:0,slow:2});
    }
    let at=0, travelled=0;
    for (const beat of plan || []) {
        beat.span=(beat.span ?? (beat.detail ? (detailStation.steer ? (beat.detail==='steer' ? 8.5 : 5) : detailSpan) : beat.hold ?? (beat.back ? half : phaseLength)))*(beat.stretch || 1);
        // (OmniBot's drives from its controller, and home, at twice the pace: `brisk`; the one under its drive code at its own.)
        beat.len=(beat.detail ? beat.span/quick : beat.span)/(beat.brisk || 1)*(beat.slow || 1);
        beat.start=at; at+=beat.len;
        if (beat.move!==undefined) { beat.from=beat.move*phaseLength; travelled=beat.from+phaseLength; }
        else if (beat.back) { beat.from=half; travelled=travelTime; }
        else beat.from=travelled;
        if (beat.focus) {
            beat.parts=new Set(parts.filter(beat.focus));
            beat.box=new T.Box3();
            for (const part of beat.parts) if (part.box) beat.box.union(part.box);
            if (beat.box.isEmpty()) delete beat.focus;
        }
    }
    const duration=podTour ? podTour.duration : plan ? at : travelTime+(detailStation ? detailTime : 0);
    // Don't squeeze the whole autoplay into 19.5 seconds as more shots are
    // added. Leave 2.4 seconds to line up and roll a Kiwi, and 1.5 seconds
    // for OmniBot's shortest turn. Scrolling in the room has its own timing.
    const pace=asBuilt ? undefined : podOnly ? 1 :
        plan ? Math.min(...plan.filter(b=>b.move!==undefined).map(b=>b.len))/(model==='omnibot' ? 1.5 : 2.4) : undefined;
    const powerBox=new T.Box3(), steerBox=new T.Box3(), focused=new T.Box3();
    if (detailStation) {
        for (const part of detailStation.driveParts) powerBox.union(part.box);
        for (const part of detailStation.steeringParts || []) { powerBox.union(part.box); steerBox.union(part.box); }
    }
    // Both Kiwi versions read the encoder inside the Axon servo. The 3417 assembly
    // above it is the pulley, and the separate encoder cap is on the drive motor.
    const servoParts=new Set(), servoBox=new T.Box3();
    if (asBuilt && plan && detailStation.steeringParts) for (const part of detailStation.steeringParts) {
        if (!/^axon </i.test(part.parent?.name) && !/^1922-0025-0036/.test(part.name)) continue;
        servoParts.add(part);
        servoBox.union(part.box);
    }
    // The chassis where its drive has taken it at travel time tt: the body moved, the wheels and pods turned.
    function travelPose(tt) {
        const reverse=tt>half, elapsed=reverse ? travelTime-tt : tt;
        const progress=moves.map((_,i)=>clamp(elapsed/phaseLength-i,0,1));
        const align=stations[0]?.steer ? .38 : 0;
        const drive=progress.map(p=>glide((p-align)/(1-align)));
        const dx=distance*drive[1], dz=distance*drive[0], angle=yaw*drive[2];
        body.makeRotationY(angle);
        const translation=pivot.clone().applyMatrix4(body).negate().add(pivot);
        translation.x+=dx; translation.z+=dz;
        body.setPosition(translation);
        grid.position.x=Math.round((pivot.x+dx)/cell)*cell;
        grid.position.z=Math.round((pivot.z+dz)/cell)*cell;
        grid.visible=true;
        for (const m of stations) {
            m.angle=m.spin=0;
            m.moves.forEach((s,i)=>{
                m.angle+=(s.to-s.from)*(align ? glide(progress[i]/align) : 0);
                m.spin+=s.spin*drive[i];
            });
            if (m.rollers) sampleRollers(m,drive);
        }
        const index=Math.min(moves.length-1,Math.floor(elapsed/phaseLength));
        return {dx,dz,angle,key:reverse ? 'returnHome' : progress[index]<align ? 'alignPods' : moves[index].key};
    }
    function sample(t) { live=true; try { return sampleRun(t); } finally { live=false; } }
    function sampleRun(t) {
        shot.parts=null; shot.steeringPod=null; shot.hidden=null;
        shot.detail=0; shot.direction=null; shot.orbit=0;
        if (podTour) {
            const phase=podTour(t);
            manual(0,true);
            return phase;
        }
        if (plan) {
            const beat=plan.findLast(b=>b.start<=t) || plan[0], local=clamp(t-beat.start,0,beat.len);
            const moving=beat.move!==undefined || beat.back;
            const {dx,dz,angle}=travelPose(moving ? beat.from+local/beat.len*(beat.back ? half : phaseLength) : beat.from);
            if (beat.detail) {
                // The close-up of the drive (the motor turning the wheel) or the steering (the pod turned and back), where the chassis stands.
                const s=local*quick, steer=beat.detail==='steer';
                shot.box=focused.copy(steer ? steerBox : powerBox).applyMatrix4(body);
                shot.detail=ease(s/1.7)*ease((beat.span-s)/1.7);
                if (shot.detail>.45) {
                    shot.parts=steer ? detailStation.steeringParts : detailStation.driveParts;
                    if (steer) shot.steeringPod=ancestors(detailStation.members[0].piece.part).find(p=>/^New Moduel v1/.test(p.name));
                }
                // (Held on longer, it turns out and back twice.)
                if (steer) detailStation.angle+=(ease(s/3)-ease((s-4)/3)+(beat.span>9 ? ease((s-6)/2.4)-ease((s-9)/2.4) : 0))*Math.PI*.9;
                else { const k=s/(beat.stretch || 1); detailStation.spin+=(ease((k-.6)/2)-ease((k-2.85)/1.7))*4*Math.PI*(detailStation.tourDriveRatio ?? 1); }
                if (beat.then && s>=beat.then[1]) {
                    if (servoParts.size) {
                        // Close in on the housing and moving output shaft, then
                        // leave the final quarter of the sentence on the whole robot.
                        const u=(s-beat.then[1])/(beat.span-beat.then[1]), close=ease(u/.22);
                        shot.box.min.lerp(servoBox.min,close);
                        shot.box.max.lerp(servoBox.max,close);
                        shot.detail=1-ease((u-.48)/.28);
                        if (u>.08) {
                            shot.steeringPod=null;
                            shot.parts=shot.detail>.5 ? servoParts : null;
                        }
                    }
                    manual(0,true,dx,dz,angle);
                    return beat.then[0];
                }
            } else if (beat.pan) {
                // A full turn in each bearing while the pan stays still. Roll
                // the tires out and back so the next drive starts at rest.
                const turn=2*Math.PI*local/beat.len;
                for (const m of stations) {
                    m.angle=turn;
                    m.spin=.75*Math.PI*(1-Math.cos(turn));
                }
            } else if (beat.key==='kiwiOdometry') {
                const u=local/beat.len;
                shot.detail=ease(u/.45)*ease((1-u)/.2);
                shot.box=odometry.frame(body);
                shot.direction=odometry.direction;
                if (shot.detail>.45) shot.parts=odometry.focus;
            } else if (beat.orbit) shot.orbit=ease(local/beat.len);
            else if (beat.focus) {
                // In on the parts the words are about and back out, over the beat.
                const edge=Math.min(1.1,beat.len/3);
                shot.box=focused.copy(beat.box).applyMatrix4(body);
                shot.direction=beat.direction || null;
                shot.detail=ease(local/edge)*ease((beat.len-local)/edge);
            }
            manual(0,true,dx,dz,angle);
            return beat.key;
        }
        const {dx,dz,angle,key}=travelPose(t);
        manual(0,true,dx,dz,angle);
        return key;
    }
    // Driven by hand (the field, floor-robots.js `drive`): the chassis moving (vx, vz) m/s and turning w
    // rad/s about +y for dt s, the body left where it stands (the robot itself is moved). Each wheel takes
    // the ground speed under it by the run's own formula: an omni wheel what lies along its roll, a Kiwi
    // pod steering the shorter way to it (at most 10 rad/s, a servo's pace) and its wheel slowed by how far off it is.
    function drive(vx,vz,w,dt) {
        shot.detail=0; shot.parts=null; shot.steeringPod=null;
        body.identity(); grid.visible=false;
        for (const m of stations) {
            const v=new T.Vector3(vx+w*(m.origin.z-pivot.z),0,vz-w*(m.origin.x-pivot.x));
            if (!m.steer) { m.spin+=v.dot(m.roll)/m.radius*dt; continue; }
            let speed=v.length(), off=0;
            if (speed>1e-3) {
                off=arc(Math.atan2(v.x,v.z)-Math.atan2(m.roll.x,m.roll.z)-m.angle);
                if (Math.abs(off)>Math.PI/2) { off=arc(off+Math.PI); speed=-speed; }
                m.angle+=clamp(off,-10*dt,10*dt);
            }
            m.spin+=speed*Math.max(0,Math.cos(off))/m.radius*dt;
        }
        manual(0,true);
    }
    function reset() {
        shot.detail=shot.wheel=shot.overview=shot.underside=0;shot.was=null;shot.fade=1;shot.parts=null;shot.steeringPod=null;shot.hidden=null;
        for (const m of stations) { m.angle=m.spin=m.slip=m.kick=0; m.byHand=null; for (const r of m.rollers || []) r.angle=0; }
        if (differential) { differential.angle=differential.spin=0; differential.byHand=null; }
        body.identity(); grid.visible=false; grid.position.x=grid.position.z=0; manual(0);
    }
    reset();
    // The phases played quick on purpose, which the field must not slow down to their card's reading.
    const brisk=new Set((plan || []).filter(b=>b.brisk).map(b=>b.key));
    const cueStart=Object.fromEntries((plan || []).map(b=>[b.key,b.start]));
    const cueEnd=Object.fromEntries((plan || []).map(b=>[b.key,b.start+b.len]));
    return {body,shot,duration,pace,beats:podTour?.beats,cueStart,cueEnd,brisk,floorY,manual,sample,reset,drive,stations,pivot,motion,peak,podParts:stations.map(m=>m.inspectParts).filter(Boolean),
        get explosion(){return explosion;}};
}

// The two fixed motors share the pod's centreline. Follow each belt on its own,
// then look down on the hardware discussed in the driving tests.
function kiwiPodTour(m,shot,bounds) {
    const input=new Set([...m.driveParts].filter(p=>/^(Drive belt|3764N102|Configurable Shaft|5000-0002-0001 motor shaft)/.test(p.name)));
    // The input and belt maintain a uniform speed. At the driven pulley,
    // wind up, jump two teeth, then rebound around the new engagement.
    // Sample the impulse in scroll space so it also plays in reverse.
    const skip = t => T.MathUtils.smootherstep(t,.025,.066);
    const impact = t => {
        if (t<0 || t>=.18) return 0;
        const x=t/.18;
        // Load the output over the first few frames before it kicks back.
        return Math.sin(x*5*Math.PI)*(1-x)**2*(1-Math.exp(-20*x));
    };
    const turn=2*Math.PI;
    return podStudy(m,shot,bounds,[
        {key:'steer',duration:8,view:[1.2,.5,1],steer:turn,roll:turn,arc:.3},
        {key:'kiwiPower',duration:5,view:[1,.65,.75],parts:m.driveParts,roll:turn,arc:.2},
        {key:'kiwiSteering',duration:5,view:[1,.72,.45],parts:m.steeringParts,steer:turn},
        {key:'kiwiBelt',duration:6,travel:760,view:[1,1.75,.08],parts:input,roll:-turn*m.tourDriveRatio*12/7,
            drive(u) {
                m.kick=impact(u-.32)+impact(u-.65);
                m.slip=-turn*(skip(u-.32)+skip(u-.65))/7 + .52*m.kick;
                return (-turn*2*u-m.slip)*m.tourDriveRatio;
            }},
        {key:'kiwiBearing',duration:6,travel:460,view:[1.2,.5,1],steer:turn}
    ]);
}
