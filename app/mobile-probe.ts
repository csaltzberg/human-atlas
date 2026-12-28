import type {Part, SceneState} from './anatomy';

type Touch = Pick<PointerEvent, 'type' | 'pointerId' | 'pointerType' | 'clientX' | 'clientY' | 'isTrusted'>;
type PickResult = {atMs:number; id:string | null; name:string | null; pickMs:number; highlightMs:number | null};
type Viewport = {
  atMs:number; width:number; height:number; orientation:string; screenType:string | null;
  selected:string | null; isolated:boolean; drawMs:number | null; buffer:string | null;
};

export function heapMiB(memory?: {usedJSHeapSize?:number}) {
  const bytes = memory?.usedJSHeapSize;
  return bytes && Number.isFinite(bytes) && bytes > 0 ? Math.round(bytes / 1048576 * 10) / 10 : null;
}

export function runSource(automated:boolean, confirmed:boolean) {
  return automated ? 'Automated browser' : confirmed ? 'Galaxy S25 · self-reported' : 'Unverified browser';
}

// One instance per page load. No telemetry, storage, scene mutations or extra render loop.
export class MobileProbe {
  load = {catalogueMs:null as number|null, firstGeometryMs:null as number|null,
    readyMs:null as number|null, chunks:0, total:0, error:''};
  heap = {start: this.readHeap(), ready:null as number|null};
  touch = {peak:0, multi:0, pinches:0, zooms:0, canceled:0, untrusted:0, unexpectedPicks:0};
  picks:PickResult[] = [];
  hits = 0;
  misses = 0;
  views:Viewport[] = [];
  flips = 0;
  private orientations: {atMs:number; type:string; angle:number}[] = [];
  private fingers = new Map<number, {x:number; y:number}>();
  private pair?: {span:number; distance:number; pinched:boolean; zoomed:boolean};
  private multi = false;
  private pending?: PickResult;
  private previous?: number;
  private intervals:number[] = [];
  private samples = 0;

  readHeap() {
    try {
      return heapMiB((performance as Performance & {memory?:{usedJSHeapSize:number}}).memory);
    } catch {
      return null;
    }
  }

  catalogue(total:number) {
    this.load.catalogueMs = performance.now();
    this.load.total = total;
  }

  pointer(e:Touch, distance:number) {
    if (e.pointerType !== 'touch') return;
    const {pointerId:id, clientX:x, clientY:y} = e;
    const points = this.fingers;
    if (e.type === 'pointerdown') {
      if (!e.isTrusted) this.touch.untrusted++;
      if (!points.size) this.multi = false;
      points.set(id,{x,y});
      this.touch.peak = Math.max(this.touch.peak,points.size);
      if (points.size === 2 && !this.multi) {
        this.multi = true;
        this.touch.multi++;
        this.pair = {span:this.span(), distance, pinched:false, zoomed:false};
      }
      if (points.size > 2) this.pair = undefined;
    } else if (points.has(id)) {
      if (e.type === 'pointermove') {
        points.set(id,{x,y});
        const pair = this.pair;
        if (!pair) return;
        if (!pair.pinched && Math.abs(this.span() - pair.span) >= 12) {
          pair.pinched = true;
          this.touch.pinches++;
        }
        if (pair.pinched && !pair.zoomed && Math.abs(distance / pair.distance - 1) >= .01) {
          pair.zoomed = true;
          this.touch.zooms++;
        }
      } else {
        if (e.type === 'pointercancel') this.touch.canceled++;
        points.delete(id);
        this.pair = undefined;
      }
    }
  }

  private span() {
    const [a,b] = this.fingers.values();
    return Math.hypot(a.x-b.x,a.y-b.y);
  }

  // Called only for touch releases accepted by the viewer's own tap recognizer.
  pick(atMs:number, part?:Pick<Part,'id'|'name'>) {
    const result = {atMs, id:part?.id ?? null, name:part?.name ?? null,
      pickMs:performance.now()-atMs, highlightMs:null};
    if (part) {
      this.hits++;
      if (this.multi) this.touch.unexpectedPicks++;
      this.pending = result;
    } else {
      this.pending = undefined;
      this.misses++;
    }
    this.picks.push(result);
    if (this.picks.length > 12) this.picks.shift();
  }

  orientation({type, angle}: Pick<ScreenOrientation, 'type'|'angle'>) {
    const previous = this.orientations.at(-1);
    if (previous?.type === type && previous.angle === angle) return;
    this.orientations.push({atMs:performance.now(), type, angle});
    if (this.orientations.length > 20) this.orientations.shift();
  }

  resize(width:number, height:number, screenType:string|null, state:SceneState) {
    const orientation = width > height ? 'landscape' : 'portrait';
    const last = this.views.at(-1);
    if (last?.width === width && last.height === height && last.screenType === screenType) return;
    if (last && last.orientation !== orientation) this.flips++;
    this.views.push({atMs:performance.now(), width, height, orientation, screenType,
      selected:state.selected[0] ?? null, isolated:state.isolate, drawMs:null, buffer:null});
    if (this.views.length > 20) this.views.shift();
    this.idle();
  }

  idle() { this.previous = undefined; }

  drawn(ready:boolean, state:SceneState, canvas:Pick<HTMLCanvasElement,'width'|'height'>, hidden:boolean) {
    const now = performance.now();
    const view = this.views.at(-1);
    if (view && view.drawMs === null) {
      view.drawMs = now - view.atMs;
      view.buffer = canvas.width + '×' + canvas.height;
    }
    if (this.load.chunks && this.load.firstGeometryMs === null) this.load.firstGeometryMs = now;
    if (!ready || this.load.error) return;
    if (this.load.readyMs === null) {
      this.load.readyMs = now;
      this.heap.ready = this.readHeap();
    }
    if (this.pending?.id && state.selected.includes(this.pending.id) && state.inspectorOpen) {
      this.pending.highlightMs = now - this.pending.atMs;
      this.pending = undefined;
    }
    if (hidden) return this.idle();
    if (this.previous !== undefined && now > this.previous) {
      this.intervals[this.samples++ % 600] = now - this.previous;
    }
    this.previous = now;
  }

  snapshot() {
    const times = [...this.intervals].sort((a,b)=>a-b);
    const n = times.length;
    return {
      load:this.load, heapMiB:{...this.heap, current:this.readHeap()}, touch:this.touch,
      hits:this.hits, misses:this.misses, recentTaps:this.picks,
      viewportFlips:this.flips, recentViews:this.views, screenOrientations:this.orientations,
      rendering:{intervals:n, fps:n ? 1000*n/times.reduce((a,b)=>a+b,0) : null,
        p95Ms:n ? times[Math.ceil(n*.95)-1] : null, over50Ms:times.filter(t=>t>50).length}
    };
  }
}
