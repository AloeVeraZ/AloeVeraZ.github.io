import * as T from 'three';
import {OrbitControls} from '../vendor/controls/OrbitControls.js';
import {RoomEnvironment} from '../vendor/environments/RoomEnvironment.js';
import {GLTFLoader} from '../vendor/loaders/GLTFLoader.js';
import {MeshoptDecoder} from '../vendor/meshopt_decoder.module.js';
import {fitM18Battery} from '../m18-battery.js';

// Test bench: swechanum's chassis with the M18 battery fitted in place of the grey placeholder box.
const canvas=document.querySelector('canvas');
const gl=new T.WebGLRenderer({canvas,antialias:true});
gl.setPixelRatio(Math.min(devicePixelRatio,2));
gl.toneMapping=T.ACESFilmicToneMapping; gl.toneMappingExposure=.8;
const scene=new T.Scene();
scene.background=new T.Color(0x0b0b0e);
scene.environment=new T.PMREMGenerator(gl).fromScene(new RoomEnvironment(),.04).texture;
const key=new T.DirectionalLight(0xfff8eb,1.8); key.position.set(-.3,.5,.4);
scene.add(key,new T.HemisphereLight(0xd8dce6,0x050507,.6));
const chassis=(await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('../models/swechanum.glb')).scene;
fitM18Battery(chassis);
chassis.rotation.x=-Math.PI/2; // the glb is Z-up
scene.add(chassis);
const camera=new T.PerspectiveCamera(35,1,.005,10);
camera.position.set(-.5,.4,.55);
const controls=new OrbitControls(camera,canvas);
controls.target.set(0,.07,.1); controls.enableDamping=true;
function frame() {
    const {clientWidth:w,clientHeight:h}=canvas;
    if (canvas.width!==Math.round(w*gl.getPixelRatio())) { gl.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix(); }
    controls.update(); gl.render(scene,camera); requestAnimationFrame(frame);
}
frame();
window.batteryHolder={scene,camera,controls,chassis};
