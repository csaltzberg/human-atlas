import {useEffect, useRef, useState} from 'react';
import {Activity, Download, X} from 'lucide-react';
import {MobileProbe, runSource} from './mobile-probe';
import {RunHistory, accountRequest, build} from './run-history';
import './phone-test.css';

export const probe = new MobileProbe();
const browserAutomation = navigator.webdriver || new URLSearchParams(location.search).get('automated') === '1';
const ms = (n:number|null) => n === null ? '—' : n.toFixed(1)+' ms';
const heap = (n:number|null) => n === null ? 'Unavailable' : n+' MiB';

export function PhoneTest() {
  const panel = useRef<HTMLDialogElement>(null);
  const [open,setOpen] = useState(false);
  const [history,setHistory] = useState(false);
  const pending = useRef<string|null>(null);
  const [saving,setSaving] = useState(false);
  const [failed,setFailed] = useState(false);
  const [saved,setSaved] = useState<number>();
  const locked = !!pending.current;
  const [confirmed,setConfirmed] = useState(false);
  const [checks,setChecks] = useState<Record<string,string>>({
    Loading:'Unchecked', Multitouch:'Unchecked', Rendering:'Unchecked', Selection:'Unchecked', Orientation:'Unchecked'
  });
  const [notes,setNotes] = useState('');
  const [reportText,setReportText] = useState('');
  const [data,setData] = useState(()=>probe.snapshot());
  const automated = browserAutomation || probe.touch.untrusted > 0;
  const source = runSource(automated,confirmed);
  const {load,touch,rendering:r,heapMiB:h} = data;
  const tap = data.recentTaps.at(-1);
  const view = data.recentViews.at(-1);
  const screen = data.screenOrientations.at(-1);

  useEffect(()=>{
    if (!open || history) return;
    const timer = setInterval(()=>setData(probe.snapshot()),1000);
    return ()=>clearInterval(timer);
  },[open,history]);

  async function saveRun() {
    if (!build || saving || saved) return;
    setSaving(true);
    setFailed(false);
    try {
      pending.current ??= JSON.stringify({id:crypto.randomUUID(), report:JSON.parse(reportJSON())});
      const result=await accountRequest('',pending.current) as {seq:number};
      if (!Number.isSafeInteger(result.seq)) throw Error();
      setSaved(result.seq);
    } catch { setFailed(true); }
    finally { setSaving(false); }
  }

  function reportJSON() {
    const report = {
      format:'human-atlas-mobile-v1', build, source, exportedAt:new Date().toISOString(),
      browser:navigator.userAgent, dpr:devicePixelRatio, maxTouchPoints:navigator.maxTouchPoints,
      observations:{checks,notes}, measurements:probe.snapshot(),
      pageOpenedAt:new Date(performance.timeOrigin).toISOString()
    };
    return JSON.stringify(report,null,2);
  }

  function download() {
    const link = document.createElement('a');
    link.download = 'human-atlas-'+(automated?'automated':confirmed?'s25-reported':'unverified')+'-'+Date.now()+'.json';
    link.href = URL.createObjectURL(new Blob([reportJSON()],{type:'application/json'}));
    panel.current?.appendChild(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }

  function check(name:string, instruction:string, value:string, detail:string) {
    return <section>
      <label>{name}
        <select disabled={locked} aria-label={name+' observation'} value={checks[name]}
          onChange={e=>setChecks({...checks,[name]:e.target.value})}>
          <option>Unchecked</option><option>Looks good</option><option>Issue</option>
        </select>
      </label>
      <p>{instruction}</p>
      <strong>{value}</strong>
      <small>{detail}</small>
    </section>;
  }

  return <>
    <button className="phone-launch" data-slot="phone-test" onClick={()=>{
      setData(probe.snapshot());
      setOpen(true);
      panel.current?.showModal();
    }}><Activity size={18}/>Phone test</button>
    <dialog className="phone-report" ref={panel} aria-labelledby="phone-title" onClose={()=>setOpen(false)}>
      <header>
        <div><h2 id="phone-title">{history?'Run history':'Phone test'}</h2><small>{history?'Your account':source}</small></div>
        {build && !history && <button className="run-tab" disabled={saving} onClick={()=>setHistory(true)}>History</button>}
        <button aria-label="Return to atlas" onClick={()=>panel.current?.close()}><X size={20}/></button>
      </header>
      {history ? <div className="phone-results" key="history">{open && <RunHistory/>}</div> :
      <div className="phone-results" key="test">
        {build && <small>Viewer build {build}</small>}
        {!automated && <label className="phone-confirm">
          <input disabled={locked} type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>
          I’m testing on a physical Galaxy S25
        </label>}
        <p>Close this panel to try each action. Reopen it to review readings and record what you saw.</p>
        {load.error && <p role="alert">{load.error}</p>}
        {check('Loading','Wait for the complete body to appear.',
          load.readyMs === null ? load.chunks+' of '+(load.total || '…')+' batches' : 'Full scene in '+ms(load.readyMs),
          'Catalogue '+ms(load.catalogueMs)+' · First geometry '+ms(load.firstGeometryMs))}
        {check('Multitouch','Spread and pinch with two fingers. Zoom should follow without opening details.',
          touch.peak+' peak touches · '+touch.zooms+' zooms',
          touch.multi+' multi-touch sequences · '+touch.pinches+' pinches · '+touch.canceled+' cancels · '+touch.unexpectedPicks+' unexpected picks')}
        {check('Rendering','Drag to orbit for 10 seconds. Watch for stalls.',
          r.fps === null ? 'Waiting for motion' : r.fps.toFixed(1)+' FPS · p95 '+ms(r.p95Ms),
          r.intervals+' active frame intervals · '+r.over50Ms+' over 50 ms')}
        {check('Selection','Tap a visible structure. Check the highlight and name, then isolate it.',
          tap ? tap.name ?? 'No hit' : 'No touch taps yet',
          data.hits+' hits · '+data.misses+' misses · Last pick '+ms(tap?.pickMs??null)+' · Highlight '+ms(tap?.highlightMs??null))}
        {check('Orientation','Turn to landscape and back with details open. Check the model, name, and controls.',
          view ? view.width+' × '+view.height+' · '+view.orientation : 'Waiting for canvas',
          (screen ? screen.type+' · ' : '')+data.viewportFlips+' viewport flips · Resize to draw '+ms(view?.drawMs??null))}
        <section>
          <h3>Estimated JS heap</h3>
          <strong>{heap(h.current)}</strong>
          <small>Start {heap(h.start)} · Ready {heap(h.ready)}</small>
          <p>Excludes GPU and total device memory.</p>
        </section>
        <label className="phone-notes">Test notes
          <textarea disabled={locked} rows={3} maxLength={1000} value={notes} placeholder="Browser, repeat load, stalls, or missed taps"
            onChange={e=>setNotes(e.target.value)}/>
        </label>
        <p>{build?'Save one snapshot per run to your account, including browser details and notes.':'Readings stay on this page. JSON includes browser details and notes.'} Reloading clears the current test.</p>
        {build && <button className="export-json" onClick={download}><Download size={16}/>Save JSON</button>}
        <details onToggle={e=>setReportText(e.currentTarget.open ? reportJSON() : '')}>
          <summary>View or copy JSON</summary>
          <p>Tap to select this snapshot, then copy it. Close and reopen to refresh.</p>
          <textarea aria-label="JSON snapshot" readOnly rows={5} value={reportText}
            onClick={e=>e.currentTarget.select()}/>
        </details>
        <div className="phone-links"><a href={location.href}>New run</a>
          <a href="/">Exit diagnostics</a></div>
      </div>}
      {!history && failed && <p className="run-feedback" role="alert">Save unconfirmed. Check your connection and sign-in. Retry sends the same snapshot.</p>}
      {!history && saved && <p className="run-feedback" role="status">Run #{saved} saved. New readings require a new run.</p>}
      <footer>
        <button onClick={()=>panel.current?.close()}>Back to atlas</button>
        {history ? <button onClick={()=>setHistory(false)}>Current test</button> :
         build ? saved ? <button onClick={()=>location.reload()}>New run</button> :
          <button onClick={saveRun} disabled={saving || (!failed && load.readyMs === null && !load.error)}>{saving?'Saving…':failed?'Retry save':'Save run'}</button>
         : <button onClick={download}><Download size={16}/>Save JSON</button>}
      </footer>
    </dialog>
  </>;
}
