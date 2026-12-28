// Deployed behind Sites sign-in. Identity comes only from the trusted dispatcher.
const json = (data, status = 200) => Response.json(data, {
  status, headers: {'Cache-Control':'private, no-store', 'Vary':'Cookie'}
});
const sources = ['Automated browser','Unverified browser','Galaxy S25 · self-reported'];
const count = n => Number.isSafeInteger(n) && n >= 0;
const reading = n => n === null || (Number.isFinite(n) && n >= 0);
const string = (value, max) => typeof value === 'string' && value.length <= max;
const list = (a,max) => Array.isArray(a) && a.length <= max;

function valid(report) {
  const m = report?.measurements, o = report?.observations;
  if (!m || !o || report.format !== 'human-atlas-mobile-v1' ||
      !sources.includes(report.source) || !string(report.browser,512) ||
      !/^[0-9a-f]{12}$/.test(report.build) || typeof report.build !== 'string' ||
      !string(o.notes,1000) || !o.checks || Array.isArray(o.checks) ||
      !['Loading','Rendering','Orientation','Multitouch','Selection'].every(k=>
        ['Looks good','Unchecked','Issue'].includes(o.checks[k]))) return false;
  const {load,rendering:r,heapMiB:h,touch:t} = m;
  return load && r && h && t && string(load.error,1024) &&
    [load.catalogueMs,load.firstGeometryMs,load.readyMs,r.fps,r.p95Ms,h.start,h.ready,h.current].every(reading) &&
    [load.chunks,load.total,m.hits,m.misses,r.intervals,r.over50Ms,t.untrusted,t.peak,t.multi,
      t.pinches,t.zooms,t.canceled,t.unexpectedPicks,m.viewportFlips].every(count) &&
    r.intervals <= 600 && r.over50Ms <= r.intervals && (t.untrusted === 0 || report.source === sources[0]) &&
    list(m.recentViews,20) && m.recentViews.every(v=>count(v?.width) && count(v.height)) &&
    list(m.recentTaps,12) && m.recentTaps.every(p=>reading(p?.highlightMs) && reading(p.pickMs)) &&
    list(m.screenOrientations,20);
}

// Scalar fields are directly reviewable even when the database viewer truncates long JSON.
function columns(report) {
  const m=report.measurements, t=m.touch, r=m.rendering, view=m.recentViews.at(-1);
  const highlights=m.recentTaps.map(p=>p.highlightMs).filter(n=>n!==null);
  return {
    build:report.build, source:report.source, browser:report.browser,
    viewport:view ? view.width+'×'+view.height : null,
    ready_ms:m.load.readyMs, first_geometry_ms:m.load.firstGeometryMs,
    active_fps:r.fps, p95_ms:r.p95Ms, intervals:r.intervals, over_50_ms:r.over50Ms,
    heap_ready_mib:m.heapMiB.ready, heap_review_mib:m.heapMiB.current,
    hits:m.hits, misses:m.misses,
    mean_highlight_ms:highlights.length ? highlights.reduce((a,b)=>a+b,0)/highlights.length : null,
    pinches:t.pinches, zooms:t.zooms, unexpected_picks:t.unexpectedPicks,
    viewport_flips:m.viewportFlips, load_error:m.load.error || null,
    checks:JSON.stringify(report.observations.checks), notes:report.observations.notes,
    report:JSON.stringify(report)
  };
}

async function history(request,db,url) {
  const owner=request.headers.get('oai-authenticated-user-id');
  if (!owner) return json({error:'Sign in to access your history.'},401);
  if (request.method === 'GET') {
    const cursor=Number(url.searchParams.get('before') ?? Number.MAX_SAFE_INTEGER);
    if (!count(cursor)) return json({error:'Invalid history cursor.'},400);
    const {results}=await db.prepare(
      'SELECT seq, saved_at, report FROM phone_runs WHERE owner=? AND seq<? ORDER BY seq DESC LIMIT 21'
    ).bind(owner,cursor).all();
    const rows=results.slice(0,20).map(row=>({
      seq:row.seq, savedAt:row.saved_at, report:JSON.parse(row.report)
    }));
    return json({rows, before:results.length>20 ? rows.at(-1).seq : null});
  }
  if (request.method !== 'POST') return json({error:'Unsupported method.'},405);
  if (request.headers.get('X-Atlas-History') !== '1' ||
      request.headers.get('content-type')?.split(';')[0] !== 'application/json' ||
      request.headers.get('sec-fetch-site') === 'cross-site') return json({error:'Invalid request.'},403);
  if (Number(request.headers.get('content-length')) > 32768) return json({error:'Report too large.'},413);
  const raw=await request.text();
  if (new TextEncoder().encode(raw).length > 32768) return json({error:'Report too large.'},413);
  let body;
  try { body=JSON.parse(raw); } catch { return json({error:'Invalid JSON.'},400); }
  if (!string(body?.id,36) || !/^[0-9a-f-]{36}$/.test(body.id) || !valid(body.report))
    return json({error:'Invalid report.'},400);

  const fields=columns(body.report);
  const keys=Object.keys(fields);
  // Immutable snapshot. Retrying a timed-out save returns its original receipt.
  const [_, receipt]=await db.batch([
    db.prepare(`INSERT INTO phone_runs (owner,run_id,saved_at,${keys.join(',')})
      VALUES (?,?,?,${keys.map(()=>'?').join(',')}) ON CONFLICT(owner,run_id) DO NOTHING`)
      .bind(owner,body.id,new Date().toISOString(),...Object.values(fields)),
    db.prepare('SELECT seq,saved_at,report FROM phone_runs WHERE owner=? AND run_id=?').bind(owner,body.id)
  ]);
  const row=receipt.results[0];
  if (row.report !== fields.report) return json({error:'Run ID conflict.'},409);
  return json({seq:row.seq,savedAt:row.saved_at});
}

export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    if (url.pathname === '/api/runs') {
      try { return await history(request,env.DB,url); }
      catch { return json({error:'History unavailable.'},503); }
    }
    if (url.pathname === '/' || url.pathname === '/index.html')
      return new Response('__ATLAS_HTML__',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'}});
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found',{status:404});
  }
};
