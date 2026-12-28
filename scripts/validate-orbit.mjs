// Exercise the real OrbitControls camera math with a synthetic event target. No WebGL or hardware input.
import {PerspectiveCamera} from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {MobileProbe} from '../app/mobile-probe.ts';
import {PointerTap} from '../app/pointer-tap.ts';
import assert from 'node:assert/strict';

const el=Object.assign(new EventTarget(),{
  style:{},clientWidth:360,clientHeight:780,setPointerCapture(){},releasePointerCapture(){}
});
const camera=new PerspectiveCamera(34,360/780,.005,100);
camera.position.set(0,0,5);
const controls=new OrbitControls(camera,el);
const probe=new MobileProbe(),tap=new PointerTap();
function dispatch(kind,id,x){
  const event=Object.assign(new Event('pointer'+kind),{
    pointerId:id,pointerType:'touch',clientX:x,clientY:350,pageX:x,pageY:350
  });
  if (kind==='down') tap.down(id,x,350,12);
  if (kind==='move') tap.move(id,x,350);
  if (kind==='up') assert.equal(tap.up(id,x,350),false);
  el.dispatchEvent(event);
  probe.pointer(event,controls.getDistance());
}
for (const [start,end] of [[240,270],[270,240]]){
  const before=controls.getDistance();
  dispatch('down',1,120);
  dispatch('down',2,start);
  dispatch('move',2,end);
  dispatch('up',2,end);
  dispatch('up',1,120);
  assert.equal(controls.getDistance()<before,end>start);
}
assert.equal(probe.touch.pinches,2);
assert.equal(probe.touch.zooms,2);
assert.equal(probe.touch.unexpectedPicks,0);
assert.equal(probe.touch.untrusted,4);
controls.dispose();
console.log('Simulated spread and pinch changed the Three.js camera in the expected directions without taps.');
