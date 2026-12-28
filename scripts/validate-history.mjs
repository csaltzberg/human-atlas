// Synthetic accounts, isolated ephemeral D1, no production requests.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare} from 'miniflare';
import {MobileProbe} from '../app/mobile-probe.ts';

const mf=new Miniflare({
  modules:true,scriptPath:'history/worker.mjs',compatibilityDate:'2025-12-01',d1Databases:['DB']
});
try {
  const db=await mf.getD1Database('DB');
  const sql=await readFile('history/drizzle/0000_phone_runs.sql','utf8');
  for(const statement of sql.split('--> statement-breakpoint')) await db.prepare(statement.trim()).run();
  const probe=new MobileProbe();
  probe.catalogue(1);
  probe.load.chunks=1;
  probe.drawn(true,{selected:[]},{width:360,height:780},false);
  const report={
    format:'human-atlas-mobile-v1',source:'Automated browser',build:'abcd12345678',browser:'Test browser',
    measurements:probe.snapshot(),dpr:1,
    observations:{notes:'Synthetic test',checks:{Loading:'Looks good',Selection:'Issue',
      Rendering:'Unchecked',Multitouch:'Unchecked',Orientation:'Unchecked'}}
  };
  const call=(user,body,query='')=>mf.dispatchFetch('https://example.test/api/runs'+query,{
    method:body?'POST':'GET',body:body && JSON.stringify(body),
    headers:{'content-type':'application/json','X-Atlas-History':'1',
      ...(user?{'oai-authenticated-user-id':user}:{})}
  });
  const sample={id:crypto.randomUUID(),report};
  assert.equal((await call(null)).status,401);
  assert.equal((await call(null,sample)).status,401);
  assert.equal((await call('a',{id:'wrong'})).status,400);
  assert.equal((await call('a',{...sample,report:{...report,measurements:{}}})).status,400);
  assert.equal((await call('a',{notes:'x'.repeat(33000)})).status,413);
  const response=await call('a',sample);
  assert.equal(response.status,200);
  const receipt=await response.json();
  assert.deepEqual(await (await call('a',sample)).json(),receipt);
  assert.equal((await call('a',{...sample,report:{...report,build:'123456789012'}})).status,409);
  const get=async (user,query)=> (await call(user,undefined,query)).json();
  assert.deepEqual(await get('b'),{rows:[],before:null});
  assert.equal((await call('b',sample)).status,200);
  const first=await get('a');
  assert.equal(first.rows.length,1);
  assert.deepEqual(first.rows[0].report,report);
  for(let i=0;i<20;i++) {
    const saved=await call('a',{id:crypto.randomUUID(),report:{...report,build:'123456789012'}});
    assert.equal(saved.status,200);
  }
  const page=await get('a');
  assert.equal(page.rows.length,20);
  assert.equal(page.rows[0].report.build,'123456789012');
  assert.deepEqual(await get('a','?before='+page.before),first);
  assert.equal((await get('b')).rows.length,1);
  assert.equal((await call('a',undefined,'?before=bogus')).status,400);
  const row=await db.prepare('SELECT ready_ms,checks,source,build FROM phone_runs WHERE seq=?').bind(receipt.seq).first();
  assert.equal(row.ready_ms,report.measurements.load.readyMs);
  assert.equal(JSON.parse(row.checks).Selection,'Issue');
  assert.equal(row.source,report.source);
  assert.equal(row.build,report.build);
  console.log('Local D1: schema, sign-in, account separation, validation, idempotent writes, complete reports and multi-build pagination passed.');
} finally {
  await mf.dispose();
}
