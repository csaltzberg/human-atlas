import {useEffect, useState} from 'react';
import type {MobileProbe} from './mobile-probe';

export const build = document.querySelector<HTMLMetaElement>('meta[name="atlas-history"]')?.content;
type Metrics = ReturnType<MobileProbe['snapshot']>;
type Run = {
  seq:number;
  savedAt:string;
  report:{
    build:string; source:string; browser:string; dpr:number;
    measurements:Metrics;
    observations:{checks:Record<string,string>;notes:string};
  };
};

export async function accountRequest(path:string, body?:string) {
  const res = await fetch('/api/runs'+path, {
    method:body ? 'POST' : 'GET', body, credentials:'same-origin', cache:'no-store',
    redirect:'error', headers:body ? {'Content-Type':'application/json','X-Atlas-History':'1'} : {}
  });
  if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) throw Error('History unavailable');
  return res.json() as Promise<unknown>;
}

const date = (iso:string) => new Date(iso).toLocaleString(undefined,{dateStyle:'short',timeStyle:'short'});
const label = (run:Run) => '#'+run.seq+' · '+new Date(run.savedAt).toLocaleDateString()+' · '+run.report.build;
const fmt = (n:number|null) => n === null ? '—' : n.toFixed(1);

function summary(m:Metrics) {
  const highlights=m.recentTaps.flatMap(t=>t.highlightMs===null ? [] : [t.highlightMs]);
  const r=m.rendering;
  return {
    'Full load (s)':m.load.readyMs===null ? null : m.load.readyMs/1000,
    'First draw (s)':m.load.firstGeometryMs===null ? null : m.load.firstGeometryMs/1000,
    'Active FPS':r.fps,
    'p95 (ms)':r.p95Ms,
    'Over 50 ms (%)':r.intervals ? 100*r.over50Ms/r.intervals : null,
    'Highlight (ms)':highlights.length ? highlights.reduce((a,b)=>a+b,0)/highlights.length : null,
    'Ready heap (MiB)':m.heapMiB.ready
  };
}

function RunDetails({run}:{run:Run}) {
  const {observations,measurements:m,browser,dpr,source}=run.report;
  const view=m.recentViews.at(-1);
  return <section>
    <h3>Run #{run.seq} · {run.report.build}</h3>
    <small>{date(run.savedAt)} · {source}</small>
    {m.load.error && <p role="alert">{m.load.error}</p>}
    <p>{m.rendering.intervals} frame intervals · {m.hits} hits · {m.misses} misses</p>
    <p>{m.touch.zooms} zooms · {m.touch.pinches} pinches · {m.touch.unexpectedPicks} unexpected picks · {m.viewportFlips} viewport flips</p>
    {observations.notes && <blockquote>{observations.notes}</blockquote>}
    <details>
      <summary>Environment and observations</summary>
      <p>{view ? view.width+' × '+view.height+' · ' : ''}{dpr}× pixel ratio</p>
      <small>{browser}</small>
      {Object.entries(observations.checks).map(([key,value])=><p key={key}>{key} · {value}</p>)}
      <textarea aria-label={'Full report for run '+run.seq} readOnly rows={5}
        value={JSON.stringify(run.report,null,2)} onClick={e=>e.currentTarget.select()}/>
    </details>
  </section>;
}

function Comparison({runs,selected}:{runs:Run[];selected:Run}) {
  const others=runs.filter(r=>r.seq!==selected.seq && selected.report.source===r.report.source);
  const [baseline,setBaseline]=useState<number>();
  const base=others.find(r=>r.seq===baseline) ??
    others.find(r=>r.seq<selected.seq && r.report.build!==selected.report.build) ??
    others.find(r=>r.seq<selected.seq) ?? others[0];
  const a=summary(selected.report.measurements), b=base && summary(base.report.measurements);
  const view=(r:Run)=>r.report.measurements.recentViews.at(-1);
  const mismatch=base && (base.report.browser!==selected.report.browser || base.report.dpr!==selected.report.dpr ||
    view(base)?.width!==view(selected)?.width || view(base)?.height!==view(selected)?.height);
  return <>
    <small>{selected.report.source}</small>
    {base ? <label>Compare with
      <select value={base.seq} onChange={e=>setBaseline(Number(e.target.value))}>
        {others.map(r=><option key={r.seq} value={r.seq}>{label(r)}</option>)}
      </select>
    </label> : <p>Save another run with this source to compare, or load older runs.</p>}
    {mismatch && <p className="history-caution">Browser or display settings differ. Treat changes as approximate.</p>}
    <table>
      <thead><tr><th>Metric</th><th>#{selected.seq}</th>{base && <><th>#{base.seq}</th><th>Change</th></>}</tr></thead>
      <tbody>{(Object.keys(a) as Array<keyof typeof a>).map(k=>{
        const x=a[k],y=b?.[k] ?? null;
        const delta=x!==null && y!==null ? x-y : null;
        return <tr key={k}><th>{k}</th><td>{fmt(x)}</td>
          {base && <><td>{fmt(y)}</td><td>{delta!==null && delta>0?'+':''}{fmt(delta)}</td></>}
        </tr>;
      })}</tbody>
    </table>
    <small>{base && 'Change is the selected run minus the comparison run. '}Highlight is the mean of recent measured taps. A dash means no reading.</small>
    <RunDetails run={selected}/>
    {base && <RunDetails run={base}/>}
  </>;
}

export function RunHistory() {
  const [runs,setRuns]=useState<Run[]>([]);
  const [selected,setSelected]=useState<number>();
  const [before,setBefore]=useState<number|null>();
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState(false);
  async function load() {
    setBusy(true);
    setError(false);
    try {
      const data=await accountRequest(before ? '?before='+before : '') as {rows:Run[];before:number|null};
      if(!Array.isArray(data.rows)) throw Error();
      setRuns(old=>[...old,...data.rows]);
      setBefore(data.before);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  useEffect(()=>{ void load(); },[]);
  const current=runs.find(r=>r.seq===selected) ?? runs[0];
  return <div className="run-history">
    {current ? <>
      <label>Saved run
        <select value={current.seq} onChange={e=>setSelected(Number(e.target.value))}>
          {runs.map(r=><option key={r.seq} value={r.seq}>{label(r)} · {r.report.source}</option>)}
        </select>
      </label>
      <Comparison key={current.seq} runs={runs} selected={current}/>
    </> : !busy && !error && <p>No saved runs yet. Complete your test, then tap Save run.</p>}
    {error && <p role="alert">Couldn’t load history. Check your connection and sign-in.</p>}
    {busy ? <p role="status">Loading history…</p> :
      (error || before) && <button onClick={load}>{error?'Retry':'Load older runs'}</button>}
  </div>;
}
