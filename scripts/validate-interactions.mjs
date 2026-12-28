import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createExplosionLayout} from '../app/explosion-layout.ts';
import {MobileProbe, heapMiB, runSource} from '../app/mobile-probe.ts';
import {PointerTap} from '../app/pointer-tap.ts';
import {atlasTools} from '../app/agent-tools.ts';

for (const file of ['atlas.json']) {
  const atlas=JSON.parse(await readFile(new URL(`../public/models/${file}`,import.meta.url)));
  const groups=[atlas.parts,...[...new Set(atlas.parts.map(p=>p.system))].map(system=>atlas.parts.filter(p=>p.system===system))];
  for(const group of groups) for(const aspect of [.46,1,1.7]) {
    const layout=createExplosionLayout(group,aspect),cells=[...layout.cells.values()];
    assert.equal(cells.length,group.length);
    for(let i=0;i<cells.length;i++) {
      const a=cells[i];
      assert.ok(Math.abs(a.x)+a.width/2<=layout.width/2+1e-8);
      assert.ok(Math.abs(a.y)+a.height/2<=layout.height/2+1e-8);
      for(let j=i+1;j<cells.length;j++) {
        const b=cells[j];
        assert.ok(Math.abs(a.x-b.x)>=(a.width+b.width)/2-1e-8 || Math.abs(a.y-b.y)>=(a.height+b.height)/2-1e-8,'Exploded pieces overlap');
      }
    }
  }
  let selected=null;
  const [find,inspect]=atlasTools(atlas,c=>{selected=c;});
  const results=find.execute({query:'femur'});
  assert.ok(results.length>0);
  inspect.execute({id:results[0].id});
  const previous=selected;
  assert.throws(()=>inspect.execute({id:'nonexistent-structure'}));
  assert.equal(selected,previous);
  assert.throws(()=>find.execute({query:' '}));
  console.log(`${file}: packing at desktop/mobile aspect ratios and search/inspection contracts passed.`);
}
const tap=new PointerTap();
tap.down(1,10,10,5);assert.equal(tap.up(1,12,11),true);
tap.down(1,10,10,5);tap.move(1,40,10);assert.equal(tap.up(1,10,10),false);
tap.down(1,10,10,12);tap.down(2,20,20,12);assert.equal(tap.up(2,20,20),false);assert.equal(tap.up(1,10,10),false);
tap.down(1,10,10,5);tap.cancel(1);assert.equal(tap.up(1,10,10),false);
tap.down(1,10,10,5);assert.equal(tap.up(1,10,10),true);
assert.equal(createExplosionLayout([]).cells.size,0);
console.log('Simulated tap, drag, multitouch, cancellation, and empty-view checks passed.');

// Synthetic inputs and clock only. These numbers never describe a phone.
assert.equal(runSource(true,true),'Automated browser');
assert.equal(runSource(false,false),'Unverified browser');
assert.equal(runSource(false,true),'Galaxy S25 · self-reported');
assert.equal(heapMiB(),null);
assert.equal(heapMiB({usedJSHeapSize:NaN}),null);
assert.equal(heapMiB({usedJSHeapSize:3*1024**2}),3);
const probe=new MobileProbe();
const pointer=(type,id,x,distance=4,pointerType='touch')=>
  probe.pointer({type:'pointer'+type,pointerId:id,clientX:x,clientY:10,pointerType,isTrusted:false},distance);
pointer('down',3,10,4,'mouse');
assert.equal(probe.touch.peak,0);
pointer('down',1,10);
pointer('down',2,60);
pointer('move',2,65);
assert.equal(probe.touch.pinches,0);
pointer('move',2,80);
assert.equal(probe.touch.zooms,0);
pointer('move',2,90,3);
pointer('move',2,95,2);
pointer('cancel',1,10);
pointer('up',2,95);
assert.deepEqual(probe.touch,{peak:2,multi:1,pinches:1,zooms:1,canceled:1,untrusted:2,unexpectedPicks:0});

const original=globalThis.performance;
let now=0;
try {
  globalThis.performance={now:()=>now};
  const state={selected:[],isolate:false,inspectorOpen:false};
  const draw=(time,ready=true,hidden=false)=>{
    now=time;
    probe.drawn(ready,state,{width:585,height:1266},hidden);
  };
  probe.catalogue(2);
  draw(10,false);
  assert.equal(probe.load.firstGeometryMs,null);
  probe.load.chunks=1;
  draw(20,false);
  probe.load.chunks=2;
  draw(100);
  assert.equal(probe.load.firstGeometryMs,20);
  assert.equal(probe.load.readyMs,100);
  assert.equal(probe.snapshot().rendering.fps,null);
  draw(120);
  probe.idle();
  draw(10000);
  draw(10060);
  draw(10070,true,true);
  draw(20000);
  assert.deepEqual(probe.snapshot().rendering,{intervals:2,fps:25,p95Ms:60,over50Ms:1});
  pointer('down',4,50);
  probe.pick(now-2,{id:'test',name:'Test mesh'});
  pointer('up',4,50);
  draw(20010);
  assert.equal(probe.picks[0].highlightMs,null);
  state.selected=['test'];
  state.inspectorOpen=true;
  draw(20020);
  assert.equal(probe.picks[0].highlightMs,22);
  assert.equal(probe.touch.unexpectedPicks,0);
  probe.pick(now);
  assert.equal(probe.misses,1);
  assert.equal(probe.hits,1);
  probe.orientation({type:'portrait-primary',angle:0});
  probe.orientation({type:'portrait-primary',angle:0});
  probe.orientation({type:'landscape-primary',angle:90});
  assert.equal(probe.snapshot().screenOrientations.length,2);
  assert.equal(probe.flips,0);
  probe.resize(390,844,null,state);
  probe.resize(390,820,null,state);
  probe.resize(844,390,'landscape-primary',state);
  probe.resize(390,844,'portrait-primary',state);
  draw(20036);
  assert.equal(probe.flips,2);
  assert.equal(probe.views.at(-1).drawMs,16);
  assert.equal(probe.views.at(-1).selected,'test');
  assert.equal(probe.views.at(-1).buffer,'585×1266');
  for(let i=0;i<650;i++) draw(now+10);
  assert.deepEqual(probe.snapshot().rendering,{intervals:600,fps:100,p95Ms:10,over50Ms:0});
} finally {
  globalThis.performance=original;
}

// A partial or failed load must not turn into a successful timing.
const failed=new MobileProbe();
failed.catalogue(15);
failed.load.chunks=3;
failed.load.error='Interrupted';
failed.drawn(true,{selected:[]},{width:320,height:568},false);
assert.equal(failed.snapshot().load.readyMs,null);
assert.equal(failed.snapshot().rendering.intervals,0);
console.log('Automated mobile diagnostics passed. Physical-device measurements require a separate phone run.');
